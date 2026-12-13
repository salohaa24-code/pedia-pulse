// Single place that talks to Gemini. The key never leaves the server.
// Google retires models; try the configured one first, then current ones. The first that works is remembered.
const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash'];
let workingModel = null;
function models() {
  if (workingModel) return [workingModel];
  return [...new Set([process.env.GEMINI_MODEL, ...MODELS].filter(Boolean))];
}

export class AIError extends Error {
  constructor(code, status, detail) {
    super(code);
    this.code = code;       // AI_UNAVAILABLE | AI_TIMEOUT | AI_BAD_OUTPUT | AI_NOT_CONFIGURED
    this.status = status;   // HTTP status we return to our client
    this.detail = detail;   // internal only, never sent to the client
  }
}

// Google issues keys for two different Gemini services. Try the configured one first, then the other.
const ENDPOINTS = {
  vertex: 'https://aiplatform.googleapis.com/v1/publishers/google/models',
  aistudio: 'https://generativelanguage.googleapis.com/v1beta/models',
};
let workingBase = null; // remembered after the first success
function bases() {
  if (process.env.GEMINI_ENDPOINT) return [process.env.GEMINI_ENDPOINT];
  if (workingBase) return [workingBase];
  return [ENDPOINTS.vertex, ENDPOINTS.aistudio];
}
const urlFor = (base, model) => `${base.replace(/\/$/, '')}/${encodeURIComponent(model)}:generateContent`;
const mask = (t) => String(t).replace(/(AIza|AQ\.)[A-Za-z0-9._-]{10,}/g, '***');

/**
 * Call Gemini and return parsed JSON that matches `schema`.
 * parts: Gemini content parts (text / inlineData).
 */
export const currentModel = () => workingModel || models()[0];

export async function generateJSON({ parts, schema, system, timeoutMs = 25000, temperature = 0.1 }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AIError('AI_NOT_CONFIGURED', 503, 'GEMINI_API_KEY missing');
  if (process.env.GEMINI_MOCK === '1' && process.env.NODE_ENV === 'test') {
    const { mockResponse } = await import('./mock.js');
    return mockResponse(parts, schema);
  }
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res, lastErr = null;
  try {
    outer: for (const base of bases()) for (const model of models()) {
      try {
        res = await fetch(urlFor(base, model), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (e.name === 'AbortError') throw new AIError('AI_TIMEOUT', 504, 'timeout');
        lastErr = new AIError('AI_UNAVAILABLE', 502, mask(e && e.message));
        continue;
      }
      if (res.ok) { workingBase = base; workingModel = model; lastErr = null; break outer; }
      let msg = '';
      try { const j = await res.json(); msg = j?.error ? `${j.error.status || ''} ${j.error.message || ''}` : ''; } catch { /* ignore */ }
      lastErr = new AIError('AI_UNAVAILABLE', res.status === 429 ? 429 : 502,
        mask(`${base.includes('aiplatform') ? 'vertex' : 'aistudio'} ${model} ${res.status}: ${msg}`.slice(0, 400)));
      if (res.status === 404) continue;                      // model retired or unknown here: try the next model
      if ([400, 401, 403].includes(res.status)) continue outer; // key not valid for this service: try the other one
      break outer;
    }
  } finally {
    clearTimeout(timer);
  }
  if (lastErr) throw lastErr;
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  try {
    return JSON.parse(text);
  } catch {
    throw new AIError('AI_BAD_OUTPUT', 502, `unparseable: ${text.slice(0, 200)}`);
  }
}
