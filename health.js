import { generateJSON, currentModel } from './gemini.js';
import { securityHeaders } from './http.js';

// GET /api/health        → config only
// GET /api/health?ai=1   → also performs one tiny Gemini call to verify the key (no secrets returned)
export default async function handler(req, res) {
  securityHeaders(res);
  const out = {
    ok: true,
    keyConfigured: Boolean(process.env.GEMINI_API_KEY),
    model: currentModel(),
  };
  if (req.query && req.query.ai === '1' && out.keyConfigured) {
    try {
      const r = await generateJSON({
        parts: [{ text: 'Return {"pong": true}' }],
        schema: { type: 'OBJECT', properties: { pong: { type: 'BOOLEAN' } }, required: ['pong'] },
        timeoutMs: 15000,
      });
      out.ai = r && r.pong === true ? 'ok' : 'unexpected';
      out.model = currentModel();
    } catch (e) {
      out.ai = e.code || 'error';
      // Google's error text, with anything key-like masked, so the owner can see why the key was refused.
      out.aiStatus = e.detail ? String(e.detail).slice(0, 600).replace(/(AIza|AQ\.)[A-Za-z0-9._-]{10,}/g, '***') : undefined;
    }
  }
  res.status(200).json(out);
}
