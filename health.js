import { generateJSON } from './_lib/gemini.js';
import { securityHeaders } from './_lib/http.js';

// GET /api/health        → config only
// GET /api/health?ai=1   → also performs one tiny Gemini call to verify the key (no secrets returned)
export default async function handler(req, res) {
  securityHeaders(res);
  const out = {
    ok: true,
    keyConfigured: Boolean(process.env.GEMINI_API_KEY),
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  };
  if (req.query && req.query.ai === '1' && out.keyConfigured) {
    try {
      const r = await generateJSON({
        parts: [{ text: 'Return {"pong": true}' }],
        schema: { type: 'OBJECT', properties: { pong: { type: 'BOOLEAN' } }, required: ['pong'] },
        timeoutMs: 15000,
      });
      out.ai = r && r.pong === true ? 'ok' : 'unexpected';
    } catch (e) {
      out.ai = e.code || 'error';
      out.aiStatus = e.detail ? String(e.detail).slice(0, 40).replace(/[A-Za-z0-9_-]{30,}/g, '***') : undefined;
    }
  }
  res.status(200).json(out);
}
