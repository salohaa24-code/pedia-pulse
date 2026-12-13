# Pedia Pulse — Architecture (prototype)

## Overview
```
Browser (static SPA, Arabic RTL)
  ├─ on-device: resize, brightness/blur pre-check, history (localStorage), trend math
  └─ HTTPS → Vercel Functions (Node 20)
        ├─ POST /api/analyze   → Gemini (Vertex AI, key in env) → per-photo validity
        ├─ POST /api/insight   → Gemini → Arabic summary of computed trend
        └─ GET  /api/health    → config check (no secrets)
```
No database, no build step. Static files + 3 functions.

## Components
| Component | Responsibility |
|---|---|
| `public/index.html`, `app.js`, `styles.css` | UI, motion, state machine, on-device checks, storage |
| `lib/trend.js` | Pure functions: slope, deltas, red flags, next-check date (shared by browser and tests) |
| `api/_lib/gemini.js` | One place that calls Gemini, with timeout, JSON schema, error mapping |
| `api/_lib/validate.js` | Request validation, size limits, rate limit |
| `api/analyze.js` | Validates the 3 photos, asks Gemini for suitability, returns a normalized result + demo estimate |
| `api/insight.js` | Validates the history payload, recomputes trend server-side, asks Gemini to phrase it |

## Data (on device only)
`scan { id, date, ageYears, sex, hb, hbLow, hbHigh, demo:boolean, quality{nail,palm,eyelid} }`
`cbc  { id, date, hb }`
Photos are never stored or logged.

## API contract
`POST /api/analyze`
```json
{ "ageYears": 6, "sex": "m", "consent": true,
  "images": { "nail": "data:image/jpeg;base64,...", "palm": "...", "eyelid": "..." } }
```
200 → `{ "photos": { "nail": {"siteMatch":true,"usable":true,"quality":82,"issues":[],"tip":"..."}, ... },
         "allUsable": true, "estimate": { "hb":10.4,"low":9.6,"high":11.2,"demo":true } | null }`
Errors → `{ "error": { "code": "BAD_REQUEST|RATE_LIMITED|AI_UNAVAILABLE|AI_TIMEOUT", "message": "<Arabic>" } }` with 400/429/502/504.

`POST /api/insight` → `{ scans:[{date,hb}], cbc:[{date,hb}], ageYears }` → `{ "metrics": {...}, "flags": [...], "summary": "<Arabic>", "aiUsed": true }`. If Gemini fails, the summary falls back to a rule-based template (`aiUsed:false`).

## Auth
None in the prototype (no personal data on the server). Abuse is controlled with the rate limit, body-size caps and a same-origin check.

## Security & privacy
- Key only in `process.env.GEMINI_API_KEY`, sent as the `x-goog-api-key` header (not in the URL).
- The consent flag is required before upload; the UI says the photos are sent to Google's AI for checking and are not stored by us.
- Strict CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy: camera=(self)` via `vercel.json`.
- Model output is parsed against the expected schema; free text is rendered with `textContent`, never `innerHTML`.

## Deployment
Vercel project, env vars: `GEMINI_API_KEY` (required), `GEMINI_MODEL` (default `gemini-2.5-flash`), `GEMINI_ENDPOINT` (default Vertex AI express).

## ADRs
**ADR-1 Static SPA + functions, no framework.** Context: deploy must work without Git or a build. Options: Next.js, Vite+React, vanilla. Decision: vanilla JS + Vercel Functions. Consequence: less tooling, fewer dependencies, a small attack surface. Revisit when accounts or a dashboard arrive.

**ADR-2 History in localStorage.** Context: no auth yet; health data is sensitive. Decision: keep it on the device. Consequence: no sync across devices. Revisit when accounts and an encrypted DB are added (v0.3).

**ADR-3 Gemini judges photo suitability only; red flags are rules.** Context: a general LLM is not a validated medical device. Decision: the model checks suitability and writes summaries; thresholds are deterministic code. Revisit after clinical validation.

**ADR-4 Demo estimate until the trained model is wired in.** Clearly badged in the UI and in the API (`demo:true`).
