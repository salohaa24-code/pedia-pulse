// Capture-device layer. Both adapters speak the same protocol (see docs/DEVICE_PROTOCOL.md):
// newline-delimited JSON. The app only talks to the DeviceAdapter interface, so swapping the
// simulator for real hardware (Arduino / ESP32 / Raspberry Pi over USB serial) changes nothing else.
//
// Events emitted (CustomEvent 'message', detail = parsed JSON):
//   hello {fw, device} · status {led, lux, cct, ready} · calibration {deltaE, ok}
//   capture {site} (device asks the app to grab a frame now) · button · error {code} · log {text}
// Plus 'state' events: detail = 'disconnected' | 'connecting' | 'connected'

export const SITES = ['nail', 'palm', 'eyelid'];

class DeviceAdapter extends EventTarget {
  constructor() { super(); this.state = 'disconnected'; }
  setState(s) { this.state = s; this.dispatchEvent(new CustomEvent('state', { detail: s })); }
  emit(msg) { this.dispatchEvent(new CustomEvent('message', { detail: msg })); }
  // eslint-disable-next-line no-unused-vars
  async send(cmd) { throw new Error('not implemented'); }
  async connect() { throw new Error('not implemented'); }
  async disconnect() { this.setState('disconnected'); }
}

/** Parse one protocol line safely. Returns object or null. */
export function parseLine(line) {
  if (typeof line !== 'string' || line.length > 512) return null;
  try {
    const o = JSON.parse(line.trim());
    if (!o || typeof o !== 'object' || typeof o.type !== 'string') return null;
    return o;
  } catch { return null; }
}

/* ---------------- Simulator: behaves like the planned clinic device ---------------- */
export class SimulatedDevice extends DeviceAdapter {
  constructor() {
    super();
    this.led = 0; this.timers = []; this.ambient = 120 + Math.random() * 60;
  }
  later(ms, fn) { const t = setTimeout(fn, ms); this.timers.push(t); return t; }
  async connect() {
    this.setState('connecting');
    await new Promise((r) => this.later(700, r));
    this.setState('connected');
    this.emit({ type: 'hello', fw: 'pp-sim-0.1', device: 'pedia-pulse-capture (simulated)' });
    this.tick = setInterval(() => this.status(), 1000);
    this.status();
  }
  status() {
    const lux = Math.round(this.ambient * 0.15 + this.led * 3.1 + (Math.random() * 8 - 4));
    const cct = Math.round(this.led > 0 ? 5000 + (Math.random() * 120 - 60) : 3600 + Math.random() * 400);
    this.emit({ type: 'status', led: this.led, lux, cct, ready: this.led >= 180 });
  }
  async send(cmd) {
    if (this.state !== 'connected') throw new Error('not connected');
    switch (cmd.cmd) {
      case 'ping': this.emit({ type: 'log', text: 'pong' }); break;
      case 'led': this.led = Math.max(0, Math.min(255, Math.round(cmd.value))); this.status(); break;
      case 'calibrate':
        this.emit({ type: 'log', text: 'calibrating colour card…' });
        this.later(1400, () => {
          const deltaE = this.led >= 180 ? +(1 + Math.random() * 1.6).toFixed(1) : +(4 + Math.random() * 3).toFixed(1);
          this.emit({ type: 'calibration', deltaE, ok: deltaE < 3 });
        });
        break;
      case 'capture':
        if (!SITES.includes(cmd.site)) { this.emit({ type: 'error', code: 'BAD_SITE' }); break; }
        if (this.led < 180) { this.emit({ type: 'error', code: 'LIGHT_NOT_READY' }); break; }
        this.emit({ type: 'log', text: `positioning ${cmd.site}…` });
        this.later(900, () => this.emit({ type: 'capture', site: cmd.site }));
        break;
      default: this.emit({ type: 'error', code: 'UNKNOWN_CMD' });
    }
  }
  /** Simulate the physical button on the device. */
  pressButton() { if (this.state === 'connected') this.emit({ type: 'button' }); }
  async disconnect() {
    clearInterval(this.tick); this.timers.forEach(clearTimeout); this.timers = [];
    this.led = 0; this.setState('disconnected');
  }
}

/* ---------------- Real hardware over Web Serial (Chrome / Edge desktop) ---------------- */
export class SerialDevice extends DeviceAdapter {
  static supported() { return typeof navigator !== 'undefined' && 'serial' in navigator; }
  async connect({ baudRate = 115200 } = {}) {
    if (!SerialDevice.supported()) throw new Error('WEB_SERIAL_UNSUPPORTED');
    this.setState('connecting');
    try {
      this.port = await navigator.serial.requestPort();
      await this.port.open({ baudRate });
    } catch (e) {
      this.setState('disconnected');
      throw e;
    }
    this.encoder = new TextEncoder();
    this.writer = this.port.writable.getWriter();
    this.setState('connected');
    this.readLoop();
    await this.send({ cmd: 'ping' });
  }
  async readLoop() {
    const decoder = new TextDecoderStream();
    this.closed = this.port.readable.pipeTo(decoder.writable).catch(() => {});
    this.reader = decoder.readable.getReader();
    let buf = '';
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        buf += value;
        if (buf.length > 4096) buf = buf.slice(-1024);
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          const msg = parseLine(line);
          if (msg) this.emit(msg); else if (line.trim()) this.emit({ type: 'log', text: line.trim().slice(0, 120) });
        }
      }
    } catch (e) {
      this.emit({ type: 'error', code: 'SERIAL_READ', text: String(e && e.message) });
    } finally {
      this.setState('disconnected');
    }
  }
  async send(cmd) {
    if (!this.writer) throw new Error('not connected');
    await this.writer.write(this.encoder.encode(JSON.stringify(cmd) + '\n'));
  }
  async disconnect() {
    try { await this.reader?.cancel(); } catch { /* ignore */ }
    try { await this.closed; } catch { /* ignore */ }
    try { this.writer?.releaseLock(); } catch { /* ignore */ }
    try { await this.port?.close(); } catch { /* ignore */ }
    this.writer = null; this.setState('disconnected');
  }
}
