# نبض الحياة · Pedia Pulse (prototype v0.1)

A prototype for anaemia screening support: 3 photos (fingernail, palm, inner lower eyelid) → Gemini checks each photo → a hemoglobin estimate (a **demo** until the trained model is connected) → tracking with CBC calibration and an AI summary. It also includes a capture-device simulator and a reserved Web Serial slot for an Arduino.

> Screening-support demo only. Not a diagnosis, and not a replacement for a CBC test.

## Run locally
```bash
GEMINI_API_KEY=... npm run dev     # http://localhost:3000
npm test                           # unit + API tests (Gemini mocked)
```

## Deploy (Vercel)
- Framework preset: **Other**, no build command, output directory `public` (already in `vercel.json`).
- Environment variables: `GEMINI_API_KEY` (required), `GEMINI_MODEL` (optional, default `gemini-2.5-flash`), `GEMINI_ENDPOINT` (optional, default Vertex AI).
- Check the deployment: `GET /api/health?ai=1` should return `"ai":"ok"`.

## Structure
```
public/            static app (index.html, app.js, styles.css, lib/, fonts/, firmware/)
public/lib/trend.js   pure trend + WHO thresholds (shared with the server)
public/lib/device.js  device adapters: SimulatedDevice, SerialDevice (Web Serial)
api/analyze.js     POST: photo validity via Gemini + demo estimate
api/insight.js     POST: server-computed trend + Gemini-written Arabic summary
api/health.js      GET: config / AI check
docs/              PRD, architecture, QA report
```

## Connecting the trained model (next step)
Replace `demoEstimateFromRedness` in `api/analyze.js` with a call to the model endpoint (for example an ONNX model on a small server), and return `{hb, low, high, demo:false}`.

## Device
See the "Protocol" panel in the app, and `public/firmware/pedia_pulse_device.ino`. Web Serial works in desktop Chrome or Edge.
