import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.GEMINI_MOCK = '1';
process.env.GEMINI_API_KEY = 'test-key';

const { createServer } = await import('../scripts/dev-server.js');
let server, base;
before(async () => { server = createServer(); await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

// Tiny valid JPEG header + padding (magic bytes are what we validate).
const jpeg = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString('base64');
const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]).toString('base64');
const good = () => ({ consent: true, ageYears: 6, sex: 'm', images: { nail: jpeg, palm: png, eyelid: jpeg }, redness: { nail: 15, palm: 14, eyelid: 20 } });
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('analyze: happy path returns per-photo checks and a demo estimate', async () => {
  const r = await post('/api/analyze', good());
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.allUsable, true);
  assert.equal(d.estimate.demo, true);
  assert.ok(d.estimate.hb >= 7 && d.estimate.hb <= 15.5);
  for (const s of ['nail', 'palm', 'eyelid']) assert.equal(typeof d.photos[s].quality, 'number');
});

test('analyze: wrong site → not usable, no estimate', async () => {
  process.env.MOCK_BAD_SITE = 'palm';
  const r = await post('/api/analyze', good());
  delete process.env.MOCK_BAD_SITE;
  const d = await r.json();
  assert.equal(d.allUsable, false);
  assert.equal(d.estimate, null);
  assert.equal(d.photos.palm.usable, false);
});

test('analyze: consent required', async () => {
  const r = await post('/api/analyze', { ...good(), consent: false });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, 'CONSENT');
});

test('analyze: rejects fake image (bad magic bytes) and names the site', async () => {
  const b = good(); b.images.palm = 'data:image/jpeg;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
  const r = await post('/api/analyze', b);
  assert.equal(r.status, 400);
  const e = (await r.json()).error;
  assert.equal(e.code, 'NOT_IMAGE'); assert.equal(e.site, 'palm');
});

test('analyze: rejects svg / unsupported mime', async () => {
  const b = good(); b.images.nail = 'data:image/svg+xml;base64,PHN2Zz4=';
  assert.equal((await post('/api/analyze', b)).status, 400);
});

test('analyze: rejects oversize image', async () => {
  const b = good(); b.images.eyelid = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1.6 * 1024 * 1024)]).toString('base64');
  const r = await post('/api/analyze', b);
  assert.equal(r.status, 400);
  assert.equal((await r.json()).error.code, 'TOO_LARGE');
});

test('analyze: invalid age/sex/missing images and bad JSON', async () => {
  assert.equal((await post('/api/analyze', { ...good(), ageYears: 0 })).status, 400);
  assert.equal((await post('/api/analyze', { ...good(), sex: 'x' })).status, 400);
  assert.equal((await post('/api/analyze', { ...good(), images: { nail: jpeg } })).status, 400);
  assert.equal((await post('/api/analyze', '{not json')).status, 400);
});

test('analyze: GET not allowed, cross-origin blocked', async () => {
  assert.equal((await fetch(base + '/api/analyze')).status, 405);
  assert.equal((await post('/api/analyze', good(), { Origin: 'https://evil.example' })).status, 403);
});

test('insight: computes metrics server-side and returns AI summary', async () => {
  const now = Date.now(), D = 86400000;
  const r = await post('/api/insight', { scans: [{ date: new Date(now - 14 * D).toISOString(), hb: 7.4 }, { date: new Date(now).toISOString(), hb: 7.6 }], cbc: [], ageYears: 6, sex: 'f' });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.aiUsed, true);
  assert.ok(d.metrics.flags.some((f) => f.code === 'VERY_LOW'));
});

test('insight: validates input', async () => {
  assert.equal((await post('/api/insight', { scans: [{ date: 'x', hb: 9 }], cbc: [], ageYears: 6, sex: 'm' })).status, 400);
  assert.equal((await post('/api/insight', { scans: [{ date: new Date().toISOString(), hb: 99 }], cbc: [], ageYears: 6, sex: 'm' })).status, 400);
  assert.equal((await post('/api/insight', { scans: new Array(201).fill({ date: new Date().toISOString(), hb: 10 }), cbc: [], ageYears: 6, sex: 'm' })).status, 400);
});

test('health: never leaks the key', async () => {
  const r = await fetch(base + '/api/health?ai=1');
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.ok(!t.includes('test-key'));
  assert.equal(JSON.parse(t).ai, 'ok');
});

test('static: security headers and path traversal', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  const t = await fetch(base + '/../package.json');
  assert.notEqual(t.status, 200);
  const t2 = await fetch(base + '/%2e%2e/api/_lib/http.js');
  assert.notEqual(t2.status, 200);
});
