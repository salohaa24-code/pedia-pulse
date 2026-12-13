// Request helpers: validation, rate limiting, uniform Arabic errors.

export const MESSAGES = {
  BAD_REQUEST: 'البيانات المبعوتة ناقصة أو مش مظبوطة.',
  METHOD: 'الطلب ده مش مدعوم.',
  RATE_LIMITED: 'طلبات كتير في وقت قصير. استنى دقايق وجرب تاني.',
  AI_UNAVAILABLE: 'خدمة التحليل مش متاحة دلوقتي. جرب تاني بعد شوية.',
  AI_TIMEOUT: 'التحليل خد وقت أطول من اللازم. جرب تاني.',
  AI_BAD_OUTPUT: 'حصلت مشكلة في قراءة نتيجة التحليل. جرب تاني.',
  AI_NOT_CONFIGURED: 'الخدمة لسه مش متظبطة على السيرفر.',
  FORBIDDEN: 'الطلب ده مش مسموح.',
  CONSENT: 'لازم توافق على شروط الخصوصية الأول.',
  TOO_LARGE: 'حجم الصورة كبير. صغّرها وجرب تاني.',
  NOT_IMAGE: 'الملف ده مش صورة مدعومة (JPEG أو PNG أو WebP).',
};

export function sendError(res, status, code, extra = {}) {
  res.status(status).json({ error: { code, message: MESSAGES[code] || MESSAGES.BAD_REQUEST, ...extra } });
}

export function securityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

/** Same-origin check: allow requests without Origin (curl/tests) only outside production. */
export function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return process.env.VERCEL_ENV !== 'production';
  try {
    const host = new URL(origin).host;
    // share.bat runs a temporary public tunnel to the local server; allow only those hosts, only in that mode.
    if (process.env.ALLOW_TUNNEL === '1' && process.env.VERCEL_ENV !== 'production' &&
        new URL(origin).protocol === 'https:' && /\.(trycloudflare\.com|loca\.lt)$/.test(host)) return true;
    return host === req.headers.host || host === req.headers['x-forwarded-host'];
  } catch {
    return false;
  }
}

// Best-effort, per warm instance. Documented limitation: not global across instances.
const buckets = new Map();
export function rateLimited(req, { limit = 20, windowMs = 10 * 60 * 1000 } = {}) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const b = buckets.get(ip) || { start: now, n: 0 };
  if (now - b.start > windowMs) { b.start = now; b.n = 0; }
  b.n += 1;
  buckets.set(ip, b);
  if (buckets.size > 5000) buckets.clear();
  return b.n > limit;
}

const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Validate a data URL and return { mime, base64 } or throw a code. */
export function parseImage(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_IMAGE_BYTES * 1.4 + 100) throw 'TOO_LARGE';
  const m = DATA_URL.exec(dataUrl);
  if (!m) throw 'NOT_IMAGE';
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_IMAGE_BYTES) throw 'TOO_LARGE';
  const sig = buf.subarray(0, 12);
  const isJpeg = sig[0] === 0xff && sig[1] === 0xd8 && sig[2] === 0xff;
  const isPng = sig[0] === 0x89 && sig[1] === 0x50 && sig[2] === 0x4e && sig[3] === 0x47;
  const isWebp = sig.subarray(0, 4).toString('ascii') === 'RIFF' && sig.subarray(8, 12).toString('ascii') === 'WEBP';
  const mime = `image/${m[1]}`;
  if ((m[1] === 'jpeg' && !isJpeg) || (m[1] === 'png' && !isPng) || (m[1] === 'webp' && !isWebp)) throw 'NOT_IMAGE';
  return { mime, base64: m[2] };
}

export function num(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
