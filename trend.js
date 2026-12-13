// Pure, deterministic helpers shared by the browser and the server.
// Thresholds follow WHO haemoglobin cut-offs (g/dL) for anaemia by age/sex.

const DAY = 86400000;

export function clampHb(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(25, Math.max(2, n)) * 10) / 10;
}

/** WHO cut-offs. ageYears may be fractional. sex: "m" | "f". */
export function thresholds(ageYears, sex) {
  const a = Number(ageYears);
  if (a < 5) return { normal: 11, mild: 10, moderate: 7 };          // 6–59 months
  if (a < 12) return { normal: 11.5, mild: 11, moderate: 8 };
  if (a < 15 || sex === 'f') return { normal: 12, mild: 11, moderate: 8 };
  return { normal: 13, mild: 11, moderate: 8 };                      // males 15+
}

/** Category of a hemoglobin value: normal | mild | moderate | severe */
export function categorize(hb, ageYears, sex) {
  const t = thresholds(ageYears, sex);
  if (hb >= t.normal) return 'normal';
  if (hb >= t.mild) return 'mild';
  if (hb >= t.moderate) return 'moderate';
  return 'severe';
}

export const CATEGORY_AR = {
  normal: 'في المعدل الطبيعي',
  mild: 'ممكن تكون أنيميا خفيفة',
  moderate: 'ممكن تكون أنيميا متوسطة',
  severe: 'ممكن تكون أنيميا شديدة',
};

function toTime(d) {
  if (d === null || d === undefined || d === '' || typeof d === 'boolean') return null;
  const t = new Date(d).getTime();
  return Number.isFinite(t) ? t : null;
}

/** Normalize and sort points [{date, hb}] → valid only, ascending by date. */
export function cleanPoints(points) {
  if (!Array.isArray(points)) return [];
  return points
    .map((p) => ({ t: toTime(p && p.date), hb: clampHb(p && p.hb) }))
    .filter((p) => p.t !== null && p.hb !== null)
    .sort((a, b) => a.t - b.t);
}

/** Least-squares slope in g/dL per week. Needs ≥2 points spanning ≥3 days. */
export function slopePerWeek(pts) {
  if (pts.length < 2) return null;
  const span = pts[pts.length - 1].t - pts[0].t;
  if (span < 3 * DAY) return null;
  const xs = pts.map((p) => (p.t - pts[0].t) / (7 * DAY));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = pts.reduce((s, p) => s + p.hb, 0) / pts.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (pts[i].hb - my); den += (x - mx) ** 2; });
  if (den === 0) return null;
  return Math.round((num / den) * 100) / 100;
}

/**
 * Personal calibration: for each lab CBC, find the app scan closest in time (≤7 days)
 * and average (app − lab). Returns { pairs, meanGap } or null.
 */
export function cbcCalibration(scans, cbc) {
  const pairs = [];
  for (const lab of cbc) {
    let best = null;
    for (const s of scans) {
      const dt = Math.abs(s.t - lab.t);
      if (dt <= 7 * DAY && (!best || dt < best.dt)) best = { dt, s };
    }
    if (best) pairs.push({ lab: lab.hb, app: best.s.hb, gap: Math.round((best.s.hb - lab.hb) * 10) / 10 });
  }
  if (!pairs.length) return null;
  const meanGap = Math.round((pairs.reduce((s, p) => s + p.gap, 0) / pairs.length) * 10) / 10;
  return { pairs, meanGap };
}

/**
 * Full trend analysis. Red flags are rule-based on purpose (never left to the AI).
 * now: timestamp (injectable for tests).
 */
export function analyzeTrend({ scans, cbc, ageYears, sex }, now = Date.now()) {
  const s = cleanPoints(scans);
  const c = cleanPoints(cbc);
  const out = {
    count: s.length,
    latest: null, first: null, change: null, slopePerWeek: null,
    calibration: null, adjustedLatest: null, category: null,
    flags: [], nextCheck: null, daysSinceCbc: null,
  };
  if (c.length) out.daysSinceCbc = Math.floor((now - c[c.length - 1].t) / DAY);
  if (!s.length) {
    if (!c.length) out.flags.push({ level: 'info', code: 'NO_DATA' });
    return out;
  }
  const last = s[s.length - 1];
  out.latest = last.hb;
  out.first = s[0].hb;
  out.change = Math.round((last.hb - s[0].hb) * 10) / 10;
  out.slopePerWeek = slopePerWeek(s);
  out.calibration = cbcCalibration(s, c);
  out.adjustedLatest = out.calibration
    ? Math.round((last.hb - out.calibration.meanGap) * 10) / 10
    : last.hb;
  out.category = categorize(out.adjustedLatest, ageYears, sex);

  // Rules
  if (out.adjustedLatest < 8 || out.category === 'severe') {
    out.flags.push({ level: 'urgent', code: 'VERY_LOW' });
  }
  if (s.length >= 2) {
    const prev = s[s.length - 2];
    if (prev.hb - last.hb >= 1 && last.t - prev.t <= 30 * DAY) {
      out.flags.push({ level: 'warning', code: 'FAST_DROP', drop: Math.round((prev.hb - last.hb) * 10) / 10 });
    }
  }
  if (out.category !== 'normal' && (out.daysSinceCbc === null || out.daysSinceCbc > 90)) {
    out.flags.push({ level: 'warning', code: 'NEEDS_CBC' });
  }
  if (out.calibration && Math.abs(out.calibration.meanGap) >= 1.5) {
    out.flags.push({ level: 'info', code: 'LARGE_GAP', gap: out.calibration.meanGap });
  }
  if (out.slopePerWeek !== null && out.slopePerWeek > 0.05 && out.category !== 'normal') {
    out.flags.push({ level: 'good', code: 'IMPROVING' });
  }

  const urgent = out.flags.some((f) => f.level === 'urgent');
  const warn = out.flags.some((f) => f.level === 'warning');
  const days = urgent ? 0 : warn ? 7 : 14;
  out.nextCheck = new Date(Math.max(now, last.t) + days * DAY).toISOString().slice(0, 10);
  return out;
}

/** Rule-based Arabic summary used when the AI is unavailable. */
export function fallbackSummary(m) {
  if (!m.count) return 'لسه مفيش فحوصات. ابدأ أول فحص عشان نقدر نتابع معاك.';
  const parts = [];
  parts.push(`آخر تقدير ${m.adjustedLatest} جم/ديسيلتر (${CATEGORY_AR[m.category]}).`);
  if (m.count >= 2) {
    if (m.change > 0.2) parts.push(`فيه تحسن بمقدار ${m.change} من أول فحص.`);
    else if (m.change < -0.2) parts.push(`القراءة نزلت ${Math.abs(m.change)} من أول فحص.`);
    else parts.push('القراءات ثابتة تقريبًا من أول فحص.');
  }
  if (m.calibration) parts.push(`قارنّا بتحاليل المعمل: الفرق المتوسط ${m.calibration.meanGap}، وعدّلنا التقدير على أساسه.`);
  if (m.flags.some((f) => f.code === 'VERY_LOW')) parts.push('القراءة واطية جدًا. اعمل تحليل دم وكلّم الدكتور النهارده.');
  else if (m.flags.some((f) => f.code === 'NEEDS_CBC')) parts.push('يُفضّل تعمل تحليل CBC عشان تتأكد.');
  return parts.join(' ');
}

/** Map a simple on-device colour index (mean CIELAB a* across the 3 photos) to a DEMO estimate. */
export function demoEstimateFromRedness(indices) {
  const vals = Object.values(indices || {}).map(Number).filter(Number.isFinite);
  if (vals.length !== 3) return null;
  const r = vals.reduce((s, v) => s + v, 0) / 3;
  const hb = Math.min(15.5, Math.max(7, 7 + ((r - 8) / 22) * 8));
  const v = Math.round(hb * 10) / 10;
  return { hb: v, low: Math.round((v - 0.8) * 10) / 10, high: Math.round((v + 0.8) * 10) / 10, demo: true };
}

/**
 * Combine the on-device colour index with Gemini's per-photo pallor scores into one DEMO estimate.
 * Never refuses: poor or mismatched photos lower the confidence and widen the range instead.
 * photos: { nail|palm|eyelid: { quality 0-100, siteMatch bool, pallorScore 0-100|null } }
 */
export function combineEstimate({ redness, photos }) {
  const sites = ['nail', 'palm', 'eyelid'];
  const colour = demoEstimateFromRedness(redness);
  let wSum = 0, hbSum = 0, qSum = 0, matched = 0;
  for (const s of sites) {
    const p = photos?.[s];
    if (!p) continue;
    const q = Math.max(0, Math.min(100, Number(p.quality) || 0)) / 100;
    qSum += q * (p.siteMatch ? 1 : 0.4);
    if (p.siteMatch) matched++;
    const ps = Number(p.pallorScore);
    if (Number.isFinite(ps) && ps >= 0 && ps <= 100) {
      const w = q * (p.siteMatch ? 1 : 0.3) * (s === 'eyelid' ? 1.4 : 1); // the inner eyelid is the most informative site
      wSum += w; hbSum += w * (15 - ps * 0.08);
    }
  }
  const ai = wSum > 0 ? hbSum / wSum : null;
  let hb;
  if (colour && ai !== null) hb = 0.5 * colour.hb + 0.5 * ai;
  else if (colour) hb = colour.hb;
  else if (ai !== null) hb = ai;
  else return null;
  const avgQ = qSum / sites.length;
  const half = 0.7 + (1 - avgQ) * 1.5;
  const confidence = avgQ >= 0.7 && matched === 3 ? 'high' : avgQ >= 0.45 ? 'medium' : 'low';
  // Confidence as a percentage, from how clear and on-target the photos were (capped: no photo-based estimate is certain).
  const confidencePct = Math.round(Math.min(95, Math.max(20, avgQ * 100)));
  const r = (v) => Math.round(Math.min(17, Math.max(5, v)) * 10) / 10;
  return { hb: r(hb), low: r(hb - half), high: r(hb + half), confidence, confidencePct, demo: true };
}

export const CONFIDENCE_AR = { high: 'ثقة عالية', medium: 'ثقة متوسطة', low: 'ثقة منخفضة' };
