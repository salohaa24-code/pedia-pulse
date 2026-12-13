// Single place that talks to Gemini. The key never leaves the server.
const DEFAULT_MODEL = 'gemini-2.5-flash';

export class AIError extends Error {
  constructor(code, status, detail) {
    super(code);
    this.code = code;       // AI_UNAVAILABLE | AI_TIMEOUT | AI_BAD_OUTPUT | AI_NOT_CONFIGURED
    this.status = status;   // HTTP status we return to our client
    this.detail = detail;   // internal only, never sent to the client
  }
}

function endpointFor(model) {
  const base = process.env.GEMINI_ENDPOINT || 'https://aiplatform.googleapis.com/v1/publishers/google/models';
  return `${base.replace(/\/$/, '')}/${encodeURIComponent(model)}:generateContent`;
}

/**
 * Call Gemini and return parsed JSON that matches `schema`.
 * parts: Gemini content parts (text / inlineData).
 */
export async function generateJSON({ parts, schema, system, timeoutMs = 25000, temperature = 0.1 }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AIError('AI_NOT_CONFIGURED', 503, 'GEMINI_API_KEY missing');
  if (process.env.GEMINI_MOCK === '1' && process.env.NODE_ENV === 'test') {
    const { mockResponse } = await import('./mock.js');
    return mockResponse(parts, schema);
  }
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature, responseMimeType: 'application/json', responseSchema: schema },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(endpointFor(model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') throw new AIError('AI_TIMEOUT', 504, 'timeout');
    throw new AIError('AI_UNAVAILABLE', 502, String(e && e.message));
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let txt = '';
    try { txt = (await res.text()).slice(0, 300); } catch { /* ignore */ }
    throw new AIError('AI_UNAVAILABLE', res.status === 429 ? 429 : 502, `upstream ${res.status}: ${txt}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  try {
    return JSON.parse(text);
  } catch {
    throw new AIError('AI_BAD_OUTPUT', 502, `unparseable: ${text.slice(0, 200)}`);
  }
}
