import { generateJSON, AIError } from './gemini.js';
import { sendError, securityHeaders, originAllowed, rateLimited, num } from './http.js';
import { analyzeTrend, fallbackSummary, CATEGORY_AR } from './trend.js';

const schema = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: '2-4 short sentences in Egyptian Arabic' },
    tips: { type: 'ARRAY', items: { type: 'STRING' }, description: 'up to 3 short practical, non-medication tips in Egyptian Arabic' },
  },
  required: ['summary', 'tips'],
};

const SYSTEM = [
  'You write the progress summary for Pedia Pulse, an anaemia screening-support prototype used by parents in Egypt.',
  'You receive metrics that were ALREADY computed by code. Do not recompute, invent or change any number; only use numbers given.',
  'Write in warm, simple Egyptian Arabic. Never diagnose, never recommend medicines, supplements or doses.',
  'If flags include VERY_LOW, the first sentence must tell them to do a CBC test and contact a doctor today.',
  'Always remind that this is an estimate and the CBC lab test is the reference, in a few words.',
  'Tips: general food/lifestyle or photo-taking consistency tips only.',
  'changeSinceFirst is the change since the FIRST scan, not since the previous one. Write dates as given (already in Arabic). Start directly with the finding, no greeting.',
].join(' ');

function sanitizeSeries(arr, max) {
  if (!Array.isArray(arr)) return null;
  if (arr.length > max) return null;
  const out = [];
  for (const p of arr) {
    if (!p || typeof p !== 'object') return null;
    const hb = num(p.hb, 2, 25);
    if (typeof p.date !== 'string' || p.date.length > 40) return null;
    const t = new Date(p.date).getTime();
    if (hb === null || !Number.isFinite(t)) return null;
    out.push({ date: new Date(t).toISOString(), hb });
  }
  return out;
}

export default async function handler(req, res) {
  securityHeaders(res);
  if (req.method !== 'POST') return sendError(res, 405, 'METHOD');
  if (!originAllowed(req)) return sendError(res, 403, 'FORBIDDEN');
  if (rateLimited(req, { limit: 40 })) return sendError(res, 429, 'RATE_LIMITED');

  const b = req.body && typeof req.body === 'object' ? req.body : null;
  const scans = b && sanitizeSeries(b.scans, 200);
  const cbc = b && sanitizeSeries(b.cbc || [], 100);
  const ageYears = b && num(b.ageYears, 0.5, 120);
  const sex = b && (b.sex === 'f' || b.sex === 'm') ? b.sex : null;
  if (!scans || !cbc || ageYears === null || !sex) return sendError(res, 400, 'BAD_REQUEST');

  const metrics = analyzeTrend({ scans, cbc, ageYears, sex });
  let summary = fallbackSummary(metrics);
  let tips = [];
  let aiUsed = false;

  if (metrics.count > 0) {
    const facts = {
      ageYears, sex,
      scans: metrics.count,
      latestEstimate: metrics.latest,
      adjustedLatestUsingLabCalibration: metrics.adjustedLatest,
      categoryArabic: CATEGORY_AR[metrics.category],
      changeSinceFirst: metrics.change,
      slopePerWeek: metrics.slopePerWeek,
      labCalibrationMeanGap: metrics.calibration ? metrics.calibration.meanGap : null,
      daysSinceLastCbc: metrics.daysSinceCbc,
      flags: metrics.flags.map((f) => f.code),
      nextCheckDate: metrics.nextCheck ? new Date(metrics.nextCheck + 'T12:00:00Z').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' }) : null,
    };
    try {
      const ai = await generateJSON({
        parts: [{ text: `Metrics (JSON): ${JSON.stringify(facts)}` }],
        schema, system: SYSTEM, temperature: 0.4, timeoutMs: 20000,
      });
      if (ai && typeof ai.summary === 'string' && ai.summary.trim()) {
        summary = ai.summary.trim().slice(0, 600);
        tips = Array.isArray(ai.tips) ? ai.tips.filter((t) => typeof t === 'string').map((t) => t.slice(0, 140)).slice(0, 3) : [];
        aiUsed = true;
      }
    } catch (e) {
      console.error('insight AI fallback', e instanceof AIError ? e.code : e && e.message);
    }
  }

  res.status(200).json({ metrics, summary, tips, aiUsed });
}
