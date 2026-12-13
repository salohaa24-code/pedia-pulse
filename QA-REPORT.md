# QA & Security Review — Pedia Pulse v0.1 (2026-12-13)

**Scope:** static app (`public/`), functions `api/analyze`, `api/insight`, `api/health`, `vercel.json`, device layer (simulator + Web Serial).
**Executed:** 21 automated tests (`npm test`: 9 unit, 12 API/static, with Gemini mocked) plus a Playwright end-to-end run at mobile and desktop widths (scan → result → tracking → CBC entry → device simulator auto-capture). Console errors: 0. All of these ran and passed locally.
**Not tested yet:** real Gemini responses (the build sandbox can't reach Google; verify on Vercel with `/api/health?ai=1`), a real Arduino, iOS Safari camera capture, load.

## Fixed during review
| # | Finding | Severity | Fix |
|---|---|---|---|
| F1 | `null` or empty dates were accepted as 1 Jan 1970 in the trend math and in `/api/insight` | Medium | Reject non-string or empty dates (unit test added) |
| F2 | The gauge number overlapped the needle; the range read reversed in RTL | Low | Layout + `<bdi dir="ltr">` |
| F3 | Chart labels too small on phones | Low | Smaller viewBox |

## Open findings
| # | Title | Severity | Component | Impact | Recommendation | Verify |
|---|---|---|---|---|---|---|
| O1 | The API key was shared in chat | High (operational) | Secrets | Anyone who can read the chat can use the key | Store it only as a Vercel env var; **rotate it after the demo** and restrict it to the Vertex AI API | Old key returns 401/403 |
| O2 | The hemoglobin number is a placeholder | Medium (by design) | `analyze.js` | Users could over-trust it | Badged "تجريبي" in the UI and `demo:true` in the API; replace with the trained model | `demo:false` only once the model is wired in |
| O3 | Rate limit is per warm instance | Medium | `_lib/http.js` | A determined abuser can still consume Gemini quota | Accepted for the prototype; use Vercel KV/Upstash before a public launch | Load test |
| O4 | Gemini judgements are unvalidated | Medium | analyze | Wrong accept/reject of photos | Log anonymised accept/reject stats in the pilot; compare with the pediatrician's review | Pilot metrics |
| O5 | Blur/brightness thresholds are not tuned | Low | `app.js inspect()` | False warnings (they are advisory only, never blocking) | Tune on the team's Egyptian dataset | — |
| O6 | History is unencrypted in localStorage | Low/Info | Client | Visible on shared devices | "Delete all" is provided; move to accounts + encrypted DB in v0.3 | — |

## Security controls checked
The key stays server-side (sent in a header, never in the URL or the client). Images are validated by MIME and magic bytes, ≤ 1.5 MB, with SVG rejected. Consent is required. A same-origin check runs in production. All model and user text is rendered with `textContent` (no `innerHTML`). Strict CSP, `frame-ancestors 'none'`, `nosniff`, and a Permissions-Policy limited to camera and serial on self. Errors return generic Arabic messages, and logs contain no images or user data. Path traversal was blocked in the local server test.

## Release gate
**Release with documented accepted risks.** This holds for a demo or competition prototype, provided O1 is handled (env var now, rotation after the demo) and the live `/api/health?ai=1` returns `ok`. It is not for clinical use.
