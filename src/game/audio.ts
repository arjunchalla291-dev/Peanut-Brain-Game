// Procedural WebAudio sound effects — no audio assets needed.
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted: boolean;

  constructor() {
    this.muted = typeof localStorage !== "undefined" && localStorage.getItem("ld_mute") === "1";
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem("ld_mute", m ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.01);
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private tone(o: {
    type?: OscillatorType;
    f0: number;
    f1?: number;
    dur: number;
    vol?: number;
    delay?: number;
    attack?: number;
  }) {
    if (!this.ctx || !this.master) return;
    const t0 = this.ctx.currentTime + (o.delay ?? 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = o.type ?? "square";
    osc.frequency.setValueAtTime(Math.max(1, o.f0), t0);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + o.dur);
    const vol = o.vol ?? 0.2;
    const atk = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  private noise(o: { dur: number; vol?: number; delay?: number; freq?: number; q?: number; type?: BiquadFilterType }) {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + (o.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = o.type ?? "lowpass";
    f.frequency.setValueAtTime(o.freq ?? 800, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, (o.freq ?? 800) * 0.25), t0 + o.dur);
    f.Q.value = o.q ?? 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + o.dur + 0.05);
  }

  click() {
    this.ensure();
    this.tone({ type: "square", f0: 660, f1: 440, dur: 0.06, vol: 0.12 });
  }
  jump() {
    this.ensure();
    this.tone({ type: "square", f0: 300, f1: 640, dur: 0.14, vol: 0.16 });
  }
  land(hard: boolean) {
    this.ensure();
    this.noise({ dur: hard ? 0.14 : 0.07, vol: hard ? 0.22 : 0.1, freq: hard ? 500 : 350 });
    if (hard) this.tone({ type: "sine", f0: 140, f1: 60, dur: 0.12, vol: 0.2 });
  }
  spring() {
    this.ensure();
    this.tone({ type: "sine", f0: 200, f1: 900, dur: 0.22, vol: 0.22 });
    this.tone({ type: "square", f0: 500, f1: 1400, dur: 0.12, vol: 0.08, delay: 0.03 });
  }
  star() {
    this.ensure();
    this.tone({ type: "sine", f0: 880, dur: 0.09, vol: 0.18 });
    this.tone({ type: "sine", f0: 1320, dur: 0.14, vol: 0.18, delay: 0.07 });
  }
  check() {
    this.ensure();
    this.tone({ type: "triangle", f0: 523, dur: 0.1, vol: 0.2 });
    this.tone({ type: "triangle", f0: 784, dur: 0.16, vol: 0.2, delay: 0.09 });
  }
  shoot() {
    this.ensure();
    this.tone({ type: "square", f0: 220, f1: 90, dur: 0.12, vol: 0.16 });
    this.noise({ dur: 0.1, vol: 0.14, freq: 1200 });
  }
  spikeWarn() {
    this.ensure();
    this.tone({ type: "sawtooth", f0: 180, f1: 320, dur: 0.12, vol: 0.07 });
  }
  death() {
    this.ensure();
    this.noise({ dur: 0.4, vol: 0.4, freq: 2400 });
    this.tone({ type: "sawtooth", f0: 400, f1: 50, dur: 0.45, vol: 0.25 });
    this.tone({ type: "square", f0: 200, f1: 40, dur: 0.4, vol: 0.15, delay: 0.05 });
  }
  explosion() {
    this.ensure();
    this.noise({ dur: 0.6, vol: 0.5, freq: 1800, q: 0.4 });
    this.tone({ type: "sine", f0: 120, f1: 30, dur: 0.5, vol: 0.4 });
  }
  door() {
    this.ensure();
    this.tone({ type: "triangle", f0: 392, dur: 0.12, vol: 0.2 });
    this.tone({ type: "triangle", f0: 523, dur: 0.12, vol: 0.2, delay: 0.1 });
    this.tone({ type: "triangle", f0: 659, dur: 0.12, vol: 0.2, delay: 0.2 });
    this.tone({ type: "triangle", f0: 880, dur: 0.3, vol: 0.22, delay: 0.3 });
  }
  clear() {
    this.ensure();
    const seq = [523, 659, 784, 1047, 784, 1047, 1319];
    seq.forEach((f, i) => this.tone({ type: "square", f0: f, dur: 0.13, vol: 0.14, delay: i * 0.09 }));
  }
  win() {
    this.ensure();
    const seq = [523, 659, 784, 1047, 1319, 1568, 2093];
    seq.forEach((f, i) => this.tone({ type: "triangle", f0: f, dur: 0.22, vol: 0.2, delay: i * 0.13 }));
  }
}
