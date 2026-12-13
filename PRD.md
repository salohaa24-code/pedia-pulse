# Pedia Pulse — Prototype PRD (v0.1, 2026-12-13)

> **Prototype.** A screening-support demo. It does not diagnose, and its hemoglobin number is a placeholder until the team's trained model is connected.

## Problem
Parents in Egypt often can't tell whether a child is anemic: confirming it needs a CBC blood test, and repeating the test to follow treatment costs time and money. The prototype shows how three photos (fingernail, palm, inner lower eyelid) could guide families to a CBC test sooner and help them follow treatment between lab visits.

## Goals (prototype)
1. A parent can capture or upload 3 photos and gets a per-photo validity check (right body site, sharp, well lit) **from Gemini** in ≤ 15 s (p50) on 4G.
2. Results always show: the estimate (clearly marked as a demo until the model is connected), a plain-language meaning, and a next step (CBC test, doctor, general food tips).
3. Tracking: a history saved on the device, a trend chart, comparison against CBC results the user enters, and an AI-written summary of the progress.
4. Arabic-first, RTL, mobile-first, accessible (AA contrast, keyboard, honors reduced motion).

## Non-goals (prototype)
- Clinical diagnosis, drug or dose advice.
- Accounts, server-side storage of photos or health data.
- Clinic dashboard and the capture device (next release).
- Payments / freemium gating.

## Personas & roles
- **Parent (end user and buyer, consumer tier):** wants fast reassurance, no needles.
- **Patient under treatment:** wants to see whether treatment is working.
- **Supervising pediatrician (reviewer):** needs clear limits and CBC comparison.

## User journey
Home → consent → capture 3 photos (on-device pre-check for brightness and blur) → Gemini validity check per photo → fix any rejected photo → result → saved to history → tracking (chart, CBC entries, AI insight, next check date).

## Functional requirements & acceptance criteria
| ID | Requirement | Acceptance |
|---|---|---|
| F1 | Capture/upload per site | Accepts JPEG/PNG/HEIC-from-camera; resized to ≤ 1024 px JPEG on device before upload |
| F2 | On-device pre-check | Flags too-dark (mean luma < 60), too-bright (> 225) or blurry (Laplacian var below threshold) before upload, with a tip |
| F3 | Gemini validity check | For each photo returns `{site_match, usable, quality 0–100, issues[], tip_ar}`; the "Calculate" button is enabled only when all 3 are usable |
| F4 | Server validation | Rejects non-image, > 1.5 MB per image after decode, missing sites, unknown fields → 400 with an Arabic message |
| F5 | Result | Gauge + range + category + next steps + disclaimer; a "demo" badge while no model is connected |
| F6 | History | Saved in localStorage; delete one / delete all; survives reload; works when storage is blocked (in-memory fallback + notice) |
| F7 | CBC entry | The user adds lab Hb + date; the chart shows lab points distinctly |
| F8 | AI tracking insight | Trend math computed deterministically on the device (slope g/dL per week, change since first, app vs. CBC gap); Gemini only writes the Arabic summary; red-flag rules (Hb < 8, or a drop ≥ 1 g/dL) are rule-based and never left to the model |
| F9 | Next-check reminder | Suggested date (14 days, 7 if flagged), downloadable as a .ics calendar file |

## Non-functional
- Key never in the client; only `GEMINI_API_KEY` in Vercel env.
- Photos are not stored server-side; nothing about the user is logged.
- Per-IP limit: 20 analyze calls / 10 min per warm instance (best effort; documented limitation).
- Empty, loading, error, offline and timeout (25 s) states on every async action.
- `prefers-reduced-motion` disables non-essential animation.

## Analytics (later)
`scan_started`, `photo_rejected{site,reason}`, `scan_completed`, `cbc_added`, `insight_viewed`. Not implemented in the prototype.

## Risks
- Gemini validity checks are not clinically validated; they judge photo suitability only.
- The hemoglobin estimate is a placeholder until the trained model is integrated (the team reports 87% accuracy, which looks like classification accuracy and needs MAE in g/dL for an estimate).
- localStorage history is per device and can be lost.

## Release plan
- **v0.1 (this):** web prototype on Vercel.
- **v0.2:** connect the trained model (ONNX endpoint), MAE / sensitivity reporting.
- **v0.3:** accounts + encrypted DB, clinic dashboard.
