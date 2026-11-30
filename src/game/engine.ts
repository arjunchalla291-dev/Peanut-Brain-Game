import {
  LEVEL_H,
  TILE,
  type ClearStats,
  type EngineEvent,
  type GameSummary,
  type HudState,
  type LevelInfo,
} from "./types";
import { LEVELS, buildGrid } from "./levels";
import type { Grid } from "./grid";
import { Sfx } from "./audio";
import { clearRun, loadRun, saveRun } from "./progress";
import { addPoints, consumeCharge, getLoadout, type Loadout } from "./shop";
import { quipFor } from "./quips";

// ---------- physics tuning ----------
const GRAV = 2400;
const MOVE = 340;
const ACC_G = 3200;
const ACC_A = 2400;
const FRICT = 3200;
const JUMP_V = -830;
const MAX_FALL = 1500;
const COYOTE = 0.1;
const JBUF = 0.12;
const SPRING_V = -1180;
const PW = 26;
const PH = 34;
const LAVA_OFF = 6;
const MAX_PARTICLES = 700;
const MAX_POPUPS = 24;

type Mode = "attract" | "intro" | "play" | "clear" | "over";

interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: number;
  grounded: boolean;
  coyote: number;
  jbuf: number;
  dead: boolean;
  hidden: boolean;
  deathT: number;
  sq: number;
  sqv: number;
  runT: number;
  groundMover: Mover | null;
}

interface HiddenSpike {
  x: number;
  y: number;
  state: "idle" | "windup" | "up" | "down";
  t: number;
}
interface Fake {
  x: number;
  y: number;
  state: "idle" | "shake" | "gone";
  t: number;
}
interface Break {
  x: number;
  y: number;
  state: "idle" | "shake" | "fall" | "respawn";
  t: number;
  fy: number;
  fv: number;
}
interface Timed {
  x: number;
  y: number;
  phase: number;
}
interface Saw {
  x: number;
  y: number;
  phase: number;
  range: number;
}
interface Cannon {
  x: number;
  y: number;
  cool: number;
  tele: number;
  aim: number;
  flash: number;
}
interface Laser {
  x: number;
  y: number;
  dir: "up" | "right";
  len: number;
  phase: number;
}
interface Mover {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
  dir: number;
  pause: number;
  x: number;
  y: number;
  w: number;
  h: number;
  dist: number;
}
interface Spring {
  x: number;
  y: number;
  cd: number;
  anim: number;
}
interface Star {
  x: number;
  y: number;
  got: boolean;
  bob: number;
}
interface Checkpoint {
  x: number;
  y: number;
  active: boolean;
}
interface Door {
  x: number;
  y: number;
  fake: boolean;
  opening: boolean;
  openT: number;
}
interface Proj {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}
interface Particle {
  alive: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  grav: number;
  drag: number;
  rot: number;
  vr: number;
  color: string;
  blend: 0 | 1;
  shape: 0 | 1;
}
interface Popup {
  alive: boolean;
  x: number;
  y: number;
  life: number;
  max: number;
  text: string;
  color: string;
  size: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ov = (ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number) =>
  ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
const circleRect = (cx: number, cy: number, r: number, rx: number, ry: number, rw: number, rh: number) => {
  const nx = clamp(cx, rx, rx + rw);
  const ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
};
const hash = (x: number, y: number) => {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private emit: (e: EngineEvent) => void;
  private sfx = new Sfx();

  private dpr = 1;
  private cssW = 800;
  private cssH = 600;
  private scale = 1;
  private viewW = 800;
  private viewH = 600;

  private raf = 0;
  private last = 0;
  private ro: ResizeObserver;

  private mode: Mode = "attract";
  private paused = false;
  private introT = 0;
  private clearT = 0;
  private attractT = 0;

  private time = 0;
  private timeScale = 1;
  private timeScaleTarget = 1;
  private trauma = 0;
  private flash = 0;

  private cam = { x: 0, y: 0 };
  private grid: Grid | null = null;
  private gridW = 0;
  private wPx = 0;
  private hPx = LEVEL_H * TILE;
  private lavaY = this.hPx + LAVA_OFF;

  private levelIndex = 0;
  private score = 0;
  private deaths = 0;
  private deathsLevel = 0;
  private deathsByCause: Record<string, number> = {};
  private invuln = 0;
  private loadout: Loadout = getLoadout();
  private bombs: Array<{ x: number; y: number; bob: number }> = [];
  private starsGot = 0;
  private starsTotal = 0;
  private levelTime = 0;
  private totalTime = 0;

  private player: Player = {
    x: 0, y: 0, vx: 0, vy: 0, face: 1, grounded: false,
    coyote: 0, jbuf: 0, dead: false, hidden: false, deathT: 0,
    sq: 1, sqv: 0, runT: 0, groundMover: null,
  };
  private spawnPt = { x: 0, y: 0 };
  private respawnPt = { x: 0, y: 0 };

  private input = { left: false, right: false, jump: false };
  private touch = { left: false, right: false, jump: false };

  private hidden: HiddenSpike[] = [];
  private fakes: Fake[] = [];
  private breaks: Break[] = [];
  private timeds: Timed[] = [];
  private saws: Saw[] = [];
  private cannons: Cannon[] = [];
  private lasers: Laser[] = [];
  private movers: Mover[] = [];
  private springs: Spring[] = [];
  private stars: Star[] = [];
  private checkpoints: Checkpoint[] = [];
  private door: Door | null = null;
  private projs: Proj[] = [];

  private fakeMap: (Fake | null)[][] = [];
  private breakMap: (Break | null)[][] = [];
  private timedMap: (Timed | null)[][] = [];
  private hiddenMap: (HiddenSpike | null)[][] = [];

  private staticCanvas: HTMLCanvasElement | null = null;
  private skyCanvas: HTMLCanvasElement | null = null;
  private vignette: HTMLCanvasElement | null = null;
  private layerFar: HTMLCanvasElement | null = null;
  private layerNear: HTMLCanvasElement | null = null;

  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private emberAcc = 0;
  private runDust = 0;
  private hudAcc = 1;

  constructor(canvas: HTMLCanvasElement, emit: (e: EngineEvent) => void) {
    this.canvas = canvas;
    this.emit = emit;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d context");
    this.ctx = ctx;
    for (let i = 0; i < MAX_PARTICLES; i++)
      this.particles.push({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, grav: 0, drag: 0, rot: 0, vr: 0, color: "#fff", blend: 0, shape: 0 });
    for (let i = 0; i < MAX_POPUPS; i++)
      this.popups.push({ alive: false, x: 0, y: 0, life: 0, max: 1, text: "", color: "#fff", size: 16 });

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVis);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onVis);
  }

  // ---------- public API ----------
  ensureAudio() {
    this.sfx.ensure();
  }
  toggleMute(): boolean {
    this.sfx.ensure();
    const m = this.sfx.toggleMute();
    this.emitHud(true);
    return m;
  }
  setTouch(t: Partial<{ left: boolean; right: boolean; jump: boolean }>) {
    Object.assign(this.touch, t);
    if (t.jump === true) this.noteJumpPressed();
    if (t.jump === false) this.noteJumpReleased();
  }
  noteJumpPressed() {
    this.input.jump = true;
    this.player.jbuf = JBUF;
  }
  noteJumpReleased() {
    this.input.jump = false;
    if (this.player.vy < -260) this.player.vy = -260;
  }
  setPaused(p: boolean) {
    if (this.mode !== "play" && this.mode !== "intro") return;
    this.paused = p;
    this.emit({ type: "paused", paused: p });
    this.emitHud(true);
  }
  togglePause() {
    this.setPaused(!this.paused);
  }
  confirm() {
    if (this.mode === "attract" || this.mode === "over") this.startCampaign();
    else if (this.mode === "clear") this.nextLevel();
  }
  /** Start a new run, or resume the saved one when `resume` is true. */
  startCampaign(resume = false) {
    if (this.mode !== "attract" && this.mode !== "over") return;
    this.sfx.ensure();
    this.sfx.click();
    const saved = resume ? loadRun(LEVELS.length) : null;
    this.score = saved ? saved.score : 0;
    this.deaths = saved ? saved.deaths : 0;
    this.deathsByCause = {};
    this.totalTime = saved ? saved.time : 0;
    this.levelIndex = saved ? saved.levelIndex : 0;
    this.paused = false;
    this.loadLevel(this.levelIndex, true);
    this.mode = "intro";
    this.introT = 1.7;
    this.persist();
  }

  /** Persist the current run so it can be continued later (mobile sessions are short). */
  private persist(levelIndex = this.levelIndex) {
    // Level 1 == a fresh run (nothing worth resuming) and the finale == run over:
    // both wipe any older save so "Continue" never points at a stale run.
    if (levelIndex <= 0 || levelIndex >= LEVELS.length) {
      clearRun();
      return;
    }
    saveRun({
      levelIndex,
      score: this.score,
      deaths: this.deaths,
      time: this.totalTime,
      savedAt: new Date().toISOString(),
    });
  }

  private gain(n: number) {
    this.score += n;
    addPoints(n);
  }

  private vibrate(pattern: number | number[]) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(pattern);
    } catch {
      /* unsupported */
    }
  }
  nextLevel() {
    if (this.mode !== "clear") return;
    this.sfx.click();
    if (this.levelIndex + 1 >= LEVELS.length) {
      this.mode = "over";
      this.sfx.win();
      const summary: GameSummary = {
        score: this.score,
        levelsCleared: LEVELS.length,
        totalLevels: LEVELS.length,
        deaths: this.deaths,
        time: this.totalTime,
      };
      this.emit({ type: "over", summary });
      this.emitHud(true);
      clearRun();
      return;
    }
    this.levelIndex++;
    this.paused = false;
    this.loadLevel(this.levelIndex, true);
    this.mode = "intro";
    this.introT = 1.8;
    this.persist();
  }
  restartLevel() {
    if (this.mode !== "play" && this.mode !== "intro" && this.mode !== "clear") return;
    this.sfx.ensure();
    this.sfx.click();
    this.paused = false;
    this.emit({ type: "paused", paused: false });
    this.loadLevel(this.levelIndex, false);
    this.mode = "intro";
    this.introT = 0.8;
  }
  toAttract() {
    this.mode = "attract";
    this.paused = false;
    this.attractT = 0;
    this.loadLevel(0, false);
    this.emit({ type: "attract" });
    this.emitHud(true);
  }

  // ---------- input ----------
  private onKeyDown = (e: KeyboardEvent) => {
    switch (e.code) {
      case "ArrowLeft":
      case "KeyA":
        this.input.left = true;
        e.preventDefault();
        break;
      case "ArrowRight":
      case "KeyD":
        this.input.right = true;
        e.preventDefault();
        break;
      case "ArrowUp":
      case "KeyW":
      case "Space":
        if (!e.repeat) this.noteJumpPressed();
        e.preventDefault();
        break;
      case "KeyR":
        if (!e.repeat) this.restartLevel();
        break;
      case "KeyP":
      case "Escape":
        if (!e.repeat) this.togglePause();
        break;
      case "KeyM":
        if (!e.repeat) this.toggleMute();
        break;
      case "Enter":
        if (!e.repeat) this.confirm();
        break;
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case "ArrowLeft":
      case "KeyA":
        this.input.left = false;
        break;
      case "ArrowRight":
      case "KeyD":
        this.input.right = false;
        break;
      case "ArrowUp":
      case "KeyW":
      case "Space":
      case "KeyZ":
      case "KeyX":
      case "KeyC":
      case "KeyV":
      case "KeyB":
        this.noteJumpReleased();
        break;
    }
  };
  private onBlur = () => {
    this.input.left = this.input.right = this.input.jump = false;
    this.touch.left = this.touch.right = this.touch.jump = false;
  };
  private onVis = () => {
    if (document.hidden && (this.mode === "play" || this.mode === "intro") && !this.paused) this.setPaused(true);
  };

  // ---------- sizing / background ----------
  private resize() {
    const c = this.canvas;
    this.cssW = Math.max(320, c.clientWidth || c.parentElement?.clientWidth || 800);
    this.cssH = Math.max(320, c.clientHeight || c.parentElement?.clientHeight || 600);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(this.cssW * this.dpr);
    c.height = Math.round(this.cssH * this.dpr);
    this.scale = clamp(Math.min(this.cssW / 820, this.cssH / 640), 0.5, 1.35);
    this.viewW = this.cssW / this.scale;
    this.viewH = this.cssH / this.scale;
    this.buildBackdrop();
  }

  private buildBackdrop() {
    const { cssW: W, cssH: H } = this;
    // sky
    const sky = document.createElement("canvas");
    sky.width = Math.max(1, Math.round(W * this.dpr));
    sky.height = Math.max(1, Math.round(H * this.dpr));
    const g = sky.getContext("2d")!;
    g.scale(this.dpr, this.dpr);
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#04161c");
    grad.addColorStop(0.55, "#072a33");
    grad.addColorStop(1, "#0c3d44");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    // stars
    for (let i = 0; i < 90; i++) {
      const x = hash(i, 7) * W;
      const y = hash(i, 13) * H * 0.6;
      const a = 0.25 + hash(i, 29) * 0.6;
      g.fillStyle = `rgba(255,235,200,${a})`;
      const s = hash(i, 31) > 0.85 ? 2 : 1;
      g.fillRect(x, y, s, s);
    }
    // devil moon
    const mx = W * 0.78;
    const my = H * 0.2;
    const mr = Math.min(W, H) * 0.085;
    const glow = g.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 2.6);
    glow.addColorStop(0, "rgba(180,255,230,0.35)");
    glow.addColorStop(1, "rgba(180,255,230,0)");
    g.fillStyle = glow;
    g.fillRect(mx - mr * 3, my - mr * 3, mr * 6, mr * 6);
    g.fillStyle = "#c4fff0";
    g.beginPath();
    g.arc(mx, my, mr, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(40,120,120,0.5)";
    g.beginPath();
    g.arc(mx - mr * 0.3, my - mr * 0.15, mr * 0.18, 0, Math.PI * 2);
    g.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.12, 0, Math.PI * 2);
    g.fill();
    // horns
    g.fillStyle = "#c4fff0";
    g.beginPath();
    g.moveTo(mx - mr * 0.75, my - mr * 0.55);
    g.lineTo(mx - mr * 1.05, my - mr * 1.35);
    g.lineTo(mx - mr * 0.35, my - mr * 0.95);
    g.closePath();
    g.moveTo(mx + mr * 0.75, my - mr * 0.55);
    g.lineTo(mx + mr * 1.05, my - mr * 1.35);
    g.lineTo(mx + mr * 0.35, my - mr * 0.95);
    g.closePath();
    g.fill();
    this.skyCanvas = sky;

    // vignette
    const v = document.createElement("canvas");
    v.width = Math.max(1, Math.round(W * this.dpr));
    v.height = Math.max(1, Math.round(H * this.dpr));
    const vg = v.getContext("2d")!;
    vg.scale(this.dpr, this.dpr);
    const rad = vg.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.75);
    rad.addColorStop(0, "rgba(0,0,0,0)");
    rad.addColorStop(1, "rgba(5,2,10,0.55)");
    vg.fillStyle = rad;
    vg.fillRect(0, 0, W, H);
    this.vignette = v;

    // parallax silhouette layers
    this.layerFar = this.makeHills(1200, H * 0.34, "#0a2a30", 5, 0.5, false);
    this.layerNear = this.makeHills(1200, H * 0.42, "#06191e", 9, 0.9, true);
  }

  private makeHills(w: number, h: number, color: string, spikes: number, rough: number, towers: boolean) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = Math.max(2, Math.round(h));
    const g = c.getContext("2d")!;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, c.height);
    let x = 0;
    while (x < w) {
      const seg = 60 + hash(x | 0, spikes) * 160;
      const y = c.height * (0.35 + hash(x | 0, spikes * 3 + 1) * 0.5 * rough);
      g.lineTo(x + seg / 2, y);
      g.lineTo(x + seg, c.height * (0.5 + hash(x | 0, spikes * 7 + 2) * 0.45 * rough));
      x += seg;
    }
    g.lineTo(w, c.height);
    g.closePath();
    g.fill();
    if (towers) {
      g.fillStyle = color;
      for (let i = 0; i < 6; i++) {
        const tx = hash(i, 99) * w;
        const th = c.height * (0.55 + hash(i, 55) * 0.5);
        const tw = 14 + hash(i, 66) * 16;
        g.fillRect(tx, c.height - th, tw, th);
        g.beginPath();
        g.moveTo(tx - 3, c.height - th);
        g.lineTo(tx + tw / 2, c.height - th - 22 - hash(i, 77) * 18);
        g.lineTo(tx + tw + 3, c.height - th);
        g.closePath();
        g.fill();
        // tiny lit windows
        g.fillStyle = "rgba(255,140,60,0.8)";
        g.fillRect(tx + tw / 2 - 2, c.height - th * 0.6, 4, 6);
        g.fillStyle = color;
      }
    }
    return c;
  }

  // ---------- level loading ----------
  private loadLevel(i: number, banner: boolean) {
    const def = LEVELS[i];
    this.levelIndex = i;
    this.loadout = getLoadout();
    const grid = buildGrid(def);
    this.grid = grid;
    this.gridW = grid.w;
    this.wPx = grid.w * TILE;
    this.lavaY = this.hPx + LAVA_OFF;

    this.hidden = [];
    this.fakes = [];
    this.breaks = [];
    this.timeds = [];
    this.saws = [];
    this.cannons = [];
    this.lasers = [];
    this.movers = [];
    this.springs = [];
    this.stars = [];
    this.bombs = [];
    this.checkpoints = [];
    this.door = null;
    this.projs = [];

    this.fakeMap = Array.from({ length: LEVEL_H }, () => Array(this.gridW).fill(null));
    this.breakMap = Array.from({ length: LEVEL_H }, () => Array(this.gridW).fill(null));
    this.timedMap = Array.from({ length: LEVEL_H }, () => Array(this.gridW).fill(null));
    this.hiddenMap = Array.from({ length: LEVEL_H }, () => Array(this.gridW).fill(null));

    const ps: Array<[number, number]> = [];
    const qs: Array<[number, number]> = [];
    let starsTotal = 0;

    for (let y = 0; y < LEVEL_H; y++) {
      for (let x = 0; x < this.gridW; x++) {
        const c = grid.cells[y][x];
        switch (c) {
          case "P":
            this.spawnPt = { x: x * TILE + TILE / 2 - PW / 2, y: (y + 1) * TILE - PH };
            this.respawnPt = { ...this.spawnPt };
            break;
          case "D":
            this.door = { x, y, fake: false, opening: false, openT: 0 };
            break;
          case "d":
            this.door = this.door ?? null; // only one real door; fake doors tracked separately below
            break;
          case "h":
            this.hidden.push({ x, y, state: "idle", t: 0 });
            this.hiddenMap[y][x] = this.hidden[this.hidden.length - 1];
            break;
          case "f":
            this.fakes.push({ x, y, state: "idle", t: 0 });
            this.fakeMap[y][x] = this.fakes[this.fakes.length - 1];
            break;
          case "B":
            this.breaks.push({ x, y, state: "idle", t: 0, fy: 0, fv: 0 });
            this.breakMap[y][x] = this.breaks[this.breaks.length - 1];
            break;
          case "~":
            this.timeds.push({ x, y, phase: (x * 0.53 + y * 0.31) % 3.2 });
            this.timedMap[y][x] = this.timeds[this.timeds.length - 1];
            break;
          case "s":
            this.saws.push({ x, y, phase: x * 1.7, range: 80 });
            break;
          case "c":
            this.cannons.push({ x, y, cool: 1 + hash(x, y) * 1.2, tele: 0, aim: 0, flash: 0 });
            break;
          case "l":
            this.lasers.push({ x, y, dir: "up", len: this.scanLen(grid, x, y, 0, -1), phase: (x * 0.77 + y * 0.41) % 2.8 });
            break;
          case "L":
            this.lasers.push({ x, y, dir: "right", len: this.scanLen(grid, x, y, 1, 0), phase: (x * 0.77 + y * 0.41) % 2.8 });
            break;
          case "p":
            ps.push([x, y]);
            break;
          case "q":
            qs.push([x, y]);
            break;
          case "!":
            this.springs.push({ x, y, cd: 0, anim: 0 });
            break;
          case "x":
            this.bombs.push({ x, y, bob: hash(x, y) * 6.28 });
            break;
          case "*":
            this.stars.push({ x, y, got: false, bob: hash(x, y) * 6.28 });
            starsTotal++;
            break;
          case "C":
            this.checkpoints.push({ x, y, active: false });
            break;
        }
      }
    }
    // fake doors: collect into a list parallel to door
    this.fakeDoors = [];
    for (let y = 0; y < LEVEL_H; y++)
      for (let x = 0; x < this.gridW; x++)
        if (grid.cells[y][x] === "d") this.fakeDoors.push({ x, y, fake: true, opening: false, openT: 0 });

    for (let k = 0; k < Math.min(ps.length, qs.length); k++) {
      const [x1, y1] = ps[k];
      const [x2, y2] = qs[k];
      const ax = x1 * TILE + TILE / 2;
      const ay = y1 * TILE + TILE / 2;
      const bx = x2 * TILE + TILE / 2;
      const by = y2 * TILE + TILE / 2;
      this.movers.push({
        x0: ax, y0: ay, x1: bx, y1: by, t: 0, dir: 1, pause: 0,
        x: ax, y: ay, w: TILE * 3, h: 18, dist: Math.max(1, Math.hypot(bx - ax, by - ay)),
      });
    }

    this.starsTotal = starsTotal;
    this.starsGot = 0;
    this.deathsLevel = 0;
    this.levelTime = 0;
    const p = this.player;
    p.x = this.spawnPt.x;
    p.y = this.spawnPt.y;
    p.vx = 0;
    p.vy = 0;
    p.dead = false;
    p.hidden = false;
    p.deathT = 0;
    p.sq = 1;
    p.sqv = 0;
    p.grounded = false;
    p.groundMover = null;
    this.trauma = 0;
    this.flash = 0;
    this.timeScale = 1;
    this.timeScaleTarget = 1;
    this.snapCamera();
    this.buildStatic();
    if (banner) {
      const info: LevelInfo = { index: i, total: LEVELS.length, name: def.name, tip: def.tip };
      this.emit({ type: "levelstart", info });
    }
    this.emitHud(true);
  }

  private fakeDoors: Door[] = [];

  private scanLen(grid: Grid, x: number, y: number, dx: number, dy: number): number {
    let k = 1;
    while (k < 16 && grid.get(x + dx * k, y + dy * k) === ".") k++;
    return k;
  }

  // ---------- static layer ----------
  private buildStatic() {
    const c = document.createElement("canvas");
    c.width = this.wPx;
    c.height = this.hPx;
    const g = c.getContext("2d")!;
    const grid = this.grid!;
    for (let y = 0; y < LEVEL_H; y++) {
      for (let x = 0; x < this.gridW; x++) {
        const ch = grid.cells[y][x];
        const px = x * TILE;
        const py = y * TILE;
        if (ch === "#") this.drawTile(g, px, py, grid.get(x, y - 1) !== "#", x, y);
        else if (ch === "^") this.drawSpikes(g, px, py, false);
        else if (ch === "v") this.drawSpikes(g, px, py, true);
        else if (ch === "C") {
          g.strokeStyle = "#94a3b8";
          g.lineWidth = 4;
          g.beginPath();
          g.moveTo(px + TILE / 2, py + TILE);
          g.lineTo(px + TILE / 2, py - 40);
          g.stroke();
          g.fillStyle = "#ff2e88";
          g.beginPath();
          g.arc(px + TILE / 2, py - 42, 4, 0, Math.PI * 2);
          g.fill();
        } else if (ch === "l" || ch === "L") {
          g.fillStyle = "#3b2f4a";
          rr(g, px + 5, py + 5, TILE - 10, TILE - 10, 5);
          g.fill();
          g.strokeStyle = "#6b5590";
          g.lineWidth = 2;
          g.stroke();
          g.fillStyle = "#ff4444";
          g.beginPath();
          g.arc(px + TILE / 2, py + TILE / 2, 5, 0, Math.PI * 2);
          g.fill();
        } else if (ch === "p" || ch === "q") {
          g.fillStyle = "rgba(245,158,11,0.85)";
          g.save();
          g.translate(px + TILE / 2, py + TILE / 2);
          g.rotate(Math.PI / 4);
          g.fillRect(-5, -5, 10, 10);
          g.restore();
        }
      }
    }
    this.staticCanvas = c;
  }

  private drawTile(g: CanvasRenderingContext2D, px: number, py: number, top: boolean, tx: number, ty: number) {
    const hsh = hash(tx, ty);
    const l = 16 + hsh * 8;
    g.fillStyle = `hsl(190, 40%, ${l}%)`;
    g.fillRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
    if (top) {
      g.fillStyle = `hsl(190, 45%, ${l + 14}%)`;
      g.fillRect(px, py, TILE, 8);
      g.fillStyle = "rgba(255,46,136,0.45)";
      g.fillRect(px, py, TILE, 2.5);
    } else {
      g.fillStyle = "rgba(0,0,0,0.18)";
      g.fillRect(px, py, TILE, 3);
    }
    if (hsh < 0.3) {
      g.strokeStyle = "rgba(0,0,0,0.3)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(px + 6 + hsh * 20, py + 12);
      g.lineTo(px + 12 + hsh * 14, py + 22 + hsh * 8);
      g.lineTo(px + 8 + hsh * 22, py + 34);
      g.stroke();
    }
  }

  private drawSpikes(g: CanvasRenderingContext2D, px: number, py: number, down: boolean) {
    g.fillStyle = "#1e1b2e";
    if (down) g.fillRect(px + 2, py, TILE - 4, 8);
    else g.fillRect(px + 2, py + TILE - 8, TILE - 4, 8);
    const grad = g.createLinearGradient(0, py, 0, py + TILE);
    grad.addColorStop(0, "#e2e8f0");
    grad.addColorStop(1, "#64748b");
    g.fillStyle = grad;
    g.strokeStyle = "#0f172a";
    g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const bx = px + 3 + i * 9;
      g.beginPath();
      if (down) {
        g.moveTo(bx, py + 8);
        g.lineTo(bx + 4.5, py + TILE - 6);
        g.lineTo(bx + 9, py + 8);
      } else {
        g.moveTo(bx, py + TILE - 8);
        g.lineTo(bx + 4.5, py + 6);
        g.lineTo(bx + 9, py + TILE - 8);
      }
      g.closePath();
      g.fill();
      g.stroke();
    }
  }

  // ---------- collision ----------
  private solidAt(tx: number, ty: number): boolean {
    if (!this.grid) return false;
    if (tx < 0 || tx >= this.gridW || ty < 0) return true;
    if (ty >= LEVEL_H) return false;
    const c = this.grid.cells[ty][tx];
    if (c === "#") return true;
    if (c === "f") {
      const f = this.fakeMap[ty][tx];
      return f ? f.state !== "gone" : false;
    }
    if (c === "B") {
      const b = this.breakMap[ty][tx];
      return b ? b.state === "idle" || b.state === "shake" : false;
    }
    return false;
  }

  private timedVisible(t: Timed): boolean {
    const cyc = 3.2;
    const l = (this.time + t.phase) % cyc;
    return l < 1.9;
  }

  private collideX() {
    const p = this.player;
    const top = Math.floor(p.y / TILE);
    const bottom = Math.floor((p.y + PH - 0.01) / TILE);
    if (p.vx > 0) {
      const tx = Math.floor((p.x + PW) / TILE);
      for (let ty = top; ty <= bottom; ty++)
        if (this.solidAt(tx, ty)) {
          p.x = tx * TILE - PW - 0.01;
          p.vx = 0;
          return;
        }
    } else if (p.vx < 0) {
      const tx = Math.floor(p.x / TILE);
      for (let ty = top; ty <= bottom; ty++)
        if (this.solidAt(tx, ty)) {
          p.x = (tx + 1) * TILE + 0.01;
          p.vx = 0;
          return;
        }
    }
  }

  private collideY(prevBottom: number, fallSpeed: number) {
    const p = this.player;
    p.grounded = false;
    p.groundMover = null;
    const left = Math.floor(p.x / TILE);
    const right = Math.floor((p.x + PW - 0.01) / TILE);
    if (p.vy >= 0) {
      const ty = Math.floor((p.y + PH) / TILE);
      let landedOn = -1; // tile top y
      let landedIdx = -1;
      for (let tx = left; tx <= right; tx++) {
        if (this.solidAt(tx, ty)) {
          landedOn = ty * TILE;
          landedIdx = ty * this.gridW + tx;
          break;
        }
        const tm = ty < LEVEL_H ? this.timedMap[ty][tx] : null;
        if (tm && this.timedVisible(tm) && prevBottom <= ty * TILE + 8 + 4) {
          landedOn = ty * TILE + 8;
          landedIdx = -2;
          break;
        }
      }
      if (landedOn < 0) {
        for (const m of this.movers) {
          if (prevBottom <= m.y + 4 && p.y + PH >= m.y && p.x + PW > m.x - m.w / 2 + 3 && p.x < m.x + m.w / 2 - 3) {
            landedOn = m.y;
            p.groundMover = m;
            break;
          }
        }
      }
      if (landedOn >= 0) {
        p.y = landedOn - PH;
        p.vy = 0;
        p.grounded = true;
        p.coyote = COYOTE + this.loadout.coyote;
        if (fallSpeed > 620) {
          p.sq = fallSpeed > 1050 ? 0.5 : 0.66;
          p.sqv = 0;
          this.trauma = Math.min(1, this.trauma + fallSpeed / 8000);
          this.sfx.land(fallSpeed > 1050);
          this.burst(p.x + PW / 2, p.y + PH, Math.min(10, Math.floor(fallSpeed / 130)), {
            colors: ["#7fd6dc", "#2f6b72"], speed: 150, grav: 500, life: 0.5, size: 3, shape: 0, blend: 0, spread: 1,
          });
        }
        if (landedIdx >= 0) {
          const ty = Math.floor(landedIdx / this.gridW);
          const tx = landedIdx % this.gridW;
          const f = this.fakeMap[ty][tx];
          if (f && f.state === "idle") {
            f.state = "shake";
            f.t = 0.32;
          }
          const b = this.breakMap[ty][tx];
          if (b && b.state === "idle") {
            b.state = "shake";
            b.t = 0.32;
          }
        }
      }
    } else {
      const ty = Math.floor(p.y / TILE);
      for (let tx = left; tx <= right; tx++)
        if (this.solidAt(tx, ty)) {
          p.y = (ty + 1) * TILE + 0.01;
          p.vy = 0;
          return;
        }
    }
  }

  // ---------- gameplay step ----------
  private step(h: number) {
    const p = this.player;
    this.updateTraps(h);
    if (this.mode !== "play" || p.dead) return;
    p.coyote -= h;
    p.jbuf -= h;
    const left = this.input.left || this.touch.left;
    const right = this.input.right || this.touch.right;
    const ax = (right ? 1 : 0) - (left ? 1 : 0);
    const acc = p.grounded ? ACC_G : ACC_A;
    if (ax !== 0) {
      p.vx += ax * acc * h;
      p.face = ax;
    } else {
      const f = FRICT * h;
      p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
    }
    p.vx = clamp(p.vx, -MOVE, MOVE);
    if (p.jbuf > 0 && p.coyote > 0) {
      p.vy = JUMP_V * this.loadout.jumpMul;
      p.jbuf = 0;
      p.coyote = 0;
      p.grounded = false;
      p.groundMover = null;
      p.sq = 1.35;
      p.sqv = 0;
      this.sfx.jump();
      this.burst(p.x + PW / 2, p.y + PH, 6, {
        colors: ["#5ef0ff", "#3d8a92"], speed: 110, grav: 400, life: 0.45, size: 3, shape: 0, blend: 0, spread: 1,
      });
    }
    p.vy = Math.min(p.vy + GRAV * h, MAX_FALL);
    p.x += p.vx * h;
    if (p.x < 0) { p.x = 0; p.vx = 0; }
    if (p.x > this.wPx - PW) { p.x = this.wPx - PW; p.vx = 0; }
    this.collideX();
    const prevBottom = p.y + PH;
    const fallSpeed = p.vy;
    p.y += p.vy * h;
    this.collideY(prevBottom, fallSpeed);
    this.checkInteractions();
    if (p.y > this.lavaY - 14) this.die("pit");
    if (p.grounded && Math.abs(p.vx) > 20) {
      p.runT += h * (Math.abs(p.vx) / 30);
      this.runDust -= h;
      if (this.runDust <= 0) {
        this.runDust = 0.09;
        this.burst(p.x + PW / 2 - p.face * 10, p.y + PH - 2, 1, {
          colors: ["#3d8a92"], speed: 60, grav: -40, life: 0.4, size: 3, shape: 0, blend: 0, spread: 1,
        });
      }
    }
  }

  private updateTraps(h: number) {
    const p = this.player;
    const pcx = p.x + PW / 2;
    const pcy = p.y + PH / 2;
    // movers
    for (const m of this.movers) {
      if (m.pause > 0) m.pause -= h;
      else {
        m.t += (m.dir * h * 90) / m.dist;
        if (m.t >= 1) { m.t = 1; m.dir = -1; m.pause = 0.5; }
        else if (m.t <= 0) { m.t = 0; m.dir = 1; m.pause = 0.5; }
      }
      const s = m.t * m.t * (3 - 2 * m.t);
      const nx = m.x0 + (m.x1 - m.x0) * s;
      const ny = m.y0 + (m.y1 - m.y0) * s;
      const dx = nx - m.x;
      const dy = ny - m.y;
      m.x = nx;
      m.y = ny;
      if (p.groundMover === m && !p.dead) {
        p.x += dx;
        p.y += dy;
      }
    }
    // hidden spikes
    for (const hs of this.hidden) {
      if (hs.state === "idle") {
        const cx = hs.x * TILE + TILE / 2;
        const cy = hs.y * TILE + TILE / 2;
        if (!p.dead && Math.abs(pcx - cx) < 170 && Math.abs(pcy - cy) < 230) {
          hs.state = "windup";
          hs.t = 0.26;
          this.sfx.spikeWarn();
        }
      } else if (hs.state === "windup") {
        hs.t -= h;
        if (hs.t <= 0) { hs.state = "up"; hs.t = 1.5; }
      } else if (hs.state === "up") {
        hs.t -= h;
        if (hs.t <= 0) { hs.state = "down"; hs.t = 0.8; }
      } else {
        hs.t -= h;
        if (hs.t <= 0) hs.state = "idle";
      }
    }
    // fake floors
    for (const f of this.fakes) {
      if (f.state === "shake") {
        f.t -= h;
        if (f.t <= 0) {
          f.state = "gone";
          this.sfx.land(false);
          this.burst(f.x * TILE + TILE / 2, f.y * TILE + TILE / 2, 10, {
            colors: ["#4a3a63", "#2b2136", "#ff6a3d"], speed: 200, grav: 900, life: 0.7, size: 4, shape: 1, blend: 0, spread: 1,
          });
        }
      }
    }
    // breakables
    for (const b of this.breaks) {
      if (b.state === "shake") {
        b.t -= h;
        if (b.t <= 0) { b.state = "fall"; b.fy = 0; b.fv = 0; this.sfx.land(false); }
      } else if (b.state === "fall") {
        b.fv += 2000 * h;
        b.fy += b.fv * h;
        if (b.fy > 260) { b.state = "respawn"; b.t = 3; }
      } else if (b.state === "respawn") {
        b.t -= h;
        if (b.t <= 0) {
          b.state = "idle";
          this.burst(b.x * TILE + TILE / 2, b.y * TILE + TILE / 2, 8, {
            colors: ["#5ef0ff", "#3d8a92"], speed: 120, grav: 200, life: 0.5, size: 3, shape: 0, blend: 0, spread: 1,
          });
        }
      }
    }
    // cannons
    for (const c of this.cannons) {
      c.flash = Math.max(0, c.flash - h);
      const cx = c.x * TILE + TILE / 2;
      const cy = c.y * TILE + TILE - 14;
      if (c.tele > 0) {
        c.tele -= h;
        c.aim = Math.atan2(pcy - cy, pcx - cx);
        if (c.tele <= 0) {
          const a = c.aim + (Math.random() - 0.5) * 0.09;
          this.projs.push({
            x: cx + Math.cos(a) * 28,
            y: cy + Math.sin(a) * 28,
            vx: Math.cos(a) * 440,
            vy: Math.sin(a) * 440,
            life: 3,
          });
          c.cool = 1.5 + Math.random() * 0.8;
          c.flash = 0.15;
          this.sfx.shoot();
          this.burst(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28, 6, {
            colors: ["#e6ff5c", "#ff6a00", "#fff"], speed: 220, grav: 0, life: 0.25, size: 3, shape: 0, blend: 1, spread: 1,
          });
        }
      } else {
        c.cool -= h;
        if (c.cool <= 0 && this.mode === "play" && !p.dead) {
          const d = Math.hypot(pcx - cx, pcy - cy);
          if (d < 580) c.tele = 0.42;
          else c.cool = 0.3;
        }
      }
    }
    // projectiles
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i];
      pr.x += pr.vx * h;
      pr.y += pr.vy * h;
      pr.life -= h;
      if (pr.life <= 0 || pr.x < 0 || pr.x > this.wPx || pr.y < 0 || pr.y > this.lavaY || this.solidAt(Math.floor(pr.x / TILE), Math.floor(pr.y / TILE))) {
        this.burst(pr.x, pr.y, 5, {
          colors: ["#e6ff5c", "#ff6a00"], speed: 160, grav: 200, life: 0.3, size: 3, shape: 0, blend: 1, spread: 1,
        });
        this.projs.splice(i, 1);
      }
    }
    // springs
    for (const s of this.springs) {
      s.cd = Math.max(0, s.cd - h);
      s.anim = Math.max(0, s.anim - h * 4);
    }
  }

  private checkInteractions() {
    const p = this.player;
    if (this.mode !== "play" || p.dead) return;
    const px = p.x, py = p.y;
    // doors (real + fake)
    const doors: Door[] = [];
    if (this.door) doors.push(this.door);
    doors.push(...this.fakeDoors);
    for (const d of doors) {
      const rx = d.x * TILE + 3;
      const ry = d.y * TILE - TILE + 2;
      if (ov(px, py, PW, PH, rx, ry, TILE - 6, TILE * 2 - 2)) {
        if (d.fake) {
          this.die("fake", d.x * TILE + TILE / 2, d.y * TILE);
          return;
        }
        this.winLevel();
        return;
      }
    }
    // visible spikes
    const grid = this.grid!;
    const x0 = Math.floor(px / TILE) - 1;
    const x1 = Math.floor((px + PW) / TILE) + 1;
    const y0 = Math.floor(py / TILE) - 1;
    const y1 = Math.floor((py + PH) / TILE) + 1;
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tx < 0 || ty < 0 || tx >= this.gridW || ty >= LEVEL_H) continue;
        const c = grid.cells[ty][tx];
        if (c === "^" && ov(px, py, PW, PH, tx * TILE + 7, ty * TILE + 18, TILE - 14, TILE - 18)) return this.die("spike");
        if (c === "v" && ov(px, py, PW, PH, tx * TILE + 7, ty * TILE, TILE - 14, TILE - 18)) return this.die("spike");
      }
    }
    // hidden spikes
    for (const hs of this.hidden) {
      if (hs.state === "up" && ov(px, py, PW, PH, hs.x * TILE + 6, hs.y * TILE + 14, TILE - 12, TILE - 14)) return this.die("hidden");
    }
    // saws
    for (const s of this.saws) {
      const sx = s.x * TILE + TILE / 2 + Math.sin(this.time * 1.7 + s.phase) * s.range;
      const sy = s.y * TILE + TILE / 2;
      if (circleRect(sx, sy, 15, px, py, PW, PH)) return this.die("saw");
    }
    // projectiles
    for (const pr of this.projs) {
      if (circleRect(pr.x, pr.y, 8, px, py, PW, PH)) return this.die("cannon");
    }
    // lasers
    for (const l of this.lasers) {
      if (!this.laserOn(l)) continue;
      if (l.dir === "up") {
        if (ov(px, py, PW, PH, l.x * TILE + TILE / 2 - 6, (l.y - l.len) * TILE, 12, l.len * TILE)) return this.die("laser");
      } else {
        if (ov(px, py, PW, PH, (l.x + 1) * TILE, l.y * TILE + TILE / 2 - 6, l.len * TILE, 12)) return this.die("laser");
      }
    }
    // springs
    for (const s of this.springs) {
      if (s.cd <= 0 && ov(px, py, PW, PH, s.x * TILE + 4, s.y * TILE + 10, TILE - 8, TILE - 10)) {
        if (p.vy > SPRING_V + 200) {
          p.vy = SPRING_V;
          p.grounded = false;
          p.groundMover = null;
          p.sq = 1.4;
          p.sqv = 0;
          s.cd = 0.25;
          s.anim = 1;
          this.sfx.spring();
          this.burst(px + PW / 2, py + PH, 10, {
            colors: ["#fbbf24", "#ff2e88", "#fff"], speed: 200, grav: 300, life: 0.4, size: 3, shape: 0, blend: 1, spread: 1,
          });
        }
      }
    }
    // bombs: disguised stars that explode
    for (const b of this.bombs) {
      const bx = b.x * TILE + TILE / 2;
      const by = b.y * TILE + TILE / 2;
      if (circleRect(bx, by, 16, px, py, PW, PH)) return this.die("bomb", bx, by);
    }
    // stars
    for (const s of this.stars) {
      if (s.got) continue;
      const cx = s.x * TILE + TILE / 2;
      const cy = s.y * TILE + TILE / 2 + Math.sin(this.time * 3 + s.bob) * 4;
      if (circleRect(cx, cy, 20 + this.loadout.magnet, px, py, PW, PH)) {
        s.got = true;
        this.starsGot++;
        this.gain(100);
        this.sfx.star();
        this.popup(cx, cy - 14, "+100", "#ffd166", 18);
        this.burst(cx, cy, 10, {
          colors: ["#ffd166", "#fff7cc", "#e6ff5c"], speed: 180, grav: 100, life: 0.5, size: 3, shape: 0, blend: 1, spread: 1,
        });
        this.emitHud(true);
      }
    }
    // checkpoints
    for (const c of this.checkpoints) {
      if (c.active) continue;
      if (ov(px, py, PW, PH, c.x * TILE + 2, c.y * TILE - 44, TILE - 4, TILE + 44)) {
        c.active = true;
        this.respawnPt = { x: c.x * TILE + TILE / 2 - PW / 2, y: (c.y + 1) * TILE - PH };
        this.sfx.check();
        this.popup(c.x * TILE + TILE / 2, c.y * TILE - 52, "CHECKPOINT", "#4ade80", 16);
        this.burst(c.x * TILE + TILE / 2, c.y * TILE, 12, {
          colors: ["#4ade80", "#bbf7d0"], speed: 160, grav: 100, life: 0.6, size: 3, shape: 0, blend: 1, spread: 1,
        });
      }
    }
  }

  private laserOn(l: Laser): boolean {
    const cyc = 2.8;
    const v = (this.time + l.phase) % cyc;
    return v >= 1.6;
  }
  private laserWarn(l: Laser): boolean {
    const cyc = 2.8;
    const v = (this.time + l.phase) % cyc;
    return v >= 1.1 && v < 1.6;
  }

  private die(cause: string, fx?: number, fy?: number) {
    const p = this.player;
    if (this.mode !== "play" || p.dead) return;
    if (cause !== "fake" && cause !== "bomb" && this.invuln <= 0 && this.loadout.charges > 0) {
      this.loadout.charges = consumeCharge();
      this.invuln = 1.2;
      p.vy = -640;
      p.grounded = false;
      p.sq = 0.7;
      p.sqv = 0;
      this.sfx.spring();
      this.vibrate(20);
      this.popup(p.x + PW / 2, p.y - 12, "SECOND CHANCE!", "#b6ff3b", 18);
      this.burst(p.x + PW / 2, p.y + PH / 2, 18, {
        colors: ["#b6ff3b", "#22d3ee", "#ffffff"], speed: 260, grav: 200, life: 0.6, size: 4, shape: 0, blend: 1, spread: 1,
      });
      this.emitHud(true);
      return;
    }
    if (this.invuln > 0) return;
    p.dead = true;
    p.deathT = 0;
    this.deaths++;
    this.deathsLevel++;
    this.trauma = 1;
    this.timeScaleTarget = 0.22;
    this.vibrate(cause === "fake" ? [30, 40, 60] : 45);
    const cx = fx ?? p.x + PW / 2;
    const cy = fy ?? p.y + PH / 2;
    if (cause === "fake" || cause === "bomb") {
      this.sfx.explosion();
      this.trauma = 1;
      this.burst(cx, cy, 26, {
        colors: ["#e6ff5c", "#ff3d00", "#7a1000", "#fff"], speed: 420, grav: 500, life: 0.9, size: 6, shape: 1, blend: 1, spread: 1,
      });
      this.burst(cx, cy, 14, {
        colors: ["#ef4444", "#991b1b", "#450a0a"], speed: 300, grav: 1400, life: 1.1, size: 5, shape: 1, blend: 0, spread: 1,
      });
    } else {
      this.sfx.death();
      this.burst(cx, cy, 16, {
        colors: ["#ef4444", "#dc2626", "#991b1b", "#fca5a5"], speed: 380, grav: 1500, life: 1.1, size: 5, shape: 1, blend: 0, spread: 1,
      });
      this.burst(cx, cy, 10, {
        colors: ["#e6ff5c", "#fff", "#ff6a00"], speed: 260, grav: 100, life: 0.35, size: 4, shape: 0, blend: 1, spread: 1,
      });
    }
    const same = (this.deathsByCause[cause] = (this.deathsByCause[cause] ?? 0) + 1);
    const quip = quipFor(cause, same);
    this.emit({ type: "death", quip, cause });
    this.emitHud(true);
  }

  private respawn() {
    const p = this.player;
    p.x = this.respawnPt.x;
    p.y = this.respawnPt.y;
    p.vx = 0;
    p.vy = 0;
    p.dead = false;
    p.hidden = false;
    p.sq = 1;
    p.sqv = 0;
    p.groundMover = null;
    // reset dynamic traps but keep stars & checkpoints
    for (const hs of this.hidden) { hs.state = "idle"; hs.t = 0; }
    for (const f of this.fakes) { f.state = "idle"; f.t = 0; }
    for (const b of this.breaks) { b.state = "idle"; b.t = 0; b.fy = 0; b.fv = 0; }
    this.projs.length = 0;
    for (const s of this.springs) { s.cd = 0; s.anim = 0; }
    this.timeScaleTarget = 1;
    this.snapCamera();
  }

  private winLevel() {
    if (this.mode !== "play" || !this.door) return;
    this.mode = "clear";
    this.clearT = 0;
    this.door.opening = true;
    this.flash = 0.45;
    const p = this.player;
    p.vx = 0;
    p.vy = 0;
    const timeBonus = Math.max(0, Math.round(900 - this.levelTime * 15));
    const deathBonus = Math.max(0, 150 - this.deathsLevel * 50);
    const bonus = 500 + timeBonus + deathBonus;
    this.gain(bonus);
    this.sfx.door();
    this.sfx.clear();
    this.vibrate([20, 40, 20]);
    // Save progress pointing at the NEXT level, so "Continue" never replays a cleared level.
    this.persist(this.levelIndex + 1);
    const cx = this.door.x * TILE + TILE / 2;
    const cy = this.door.y * TILE;
    this.confetti(cx, cy);
    this.trauma = Math.min(1, this.trauma + 0.25);
    const stats: ClearStats = {
      levelIndex: this.levelIndex,
      name: LEVELS[this.levelIndex].name,
      time: this.levelTime,
      deaths: this.deathsLevel,
      stars: this.starsGot,
      starsTotal: this.starsTotal,
      bonus,
      score: this.score,
      last: this.levelIndex === LEVELS.length - 1,
    };
    this.emit({ type: "clear", stats });
    this.emitHud(true);
  }

  // ---------- particles / popups ----------
  private burst(x: number, y: number, n: number, o: {
    colors: string[]; speed: number; grav: number; life: number; size: number; shape: 0 | 1; blend: 0 | 1; spread: number;
  }) {
    for (let i = 0; i < n; i++) {
      const slot = this.particles.find((q) => !q.alive);
      if (!slot) return;
      const a = Math.random() * Math.PI * 2;
      const sp = o.speed * (0.3 + Math.random() * 0.7) * o.spread;
      slot.alive = true;
      slot.x = x;
      slot.y = y;
      slot.vx = Math.cos(a) * sp;
      slot.vy = Math.sin(a) * sp - o.speed * 0.15;
      slot.max = slot.life = o.life * (0.6 + Math.random() * 0.8);
      slot.size = o.size * (0.6 + Math.random() * 0.8);
      slot.grav = o.grav;
      slot.drag = 1.6;
      slot.rot = Math.random() * 6.28;
      slot.vr = (Math.random() - 0.5) * 14;
      slot.color = o.colors[Math.floor(Math.random() * o.colors.length)];
      slot.blend = o.blend;
      slot.shape = o.shape;
    }
  }

  private confetti(x: number, y: number) {
    this.burst(x, y, 46, {
      colors: ["#ffd166", "#ef476f", "#06d6a0", "#118ab2", "#f78c6b", "#c084fc"],
      speed: 520, grav: 620, life: 2.2, size: 5, shape: 1, blend: 0, spread: 1,
    });
    this.burst(x, y, 14, {
      colors: ["#fff7cc", "#ffd166"], speed: 300, grav: 0, life: 0.8, size: 4, shape: 0, blend: 1, spread: 1,
    });
  }

  private popup(x: number, y: number, text: string, color: string, size: number) {
    const slot = this.popups.find((q) => !q.alive);
    if (!slot) return;
    slot.alive = true;
    slot.x = x;
    slot.y = y;
    slot.life = slot.max = 1;
    slot.text = text;
    slot.color = color;
    slot.size = size;
  }

  private updateParticles(dt: number) {
    for (const q of this.particles) {
      if (!q.alive) continue;
      q.life -= dt;
      if (q.life <= 0) { q.alive = false; continue; }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += q.grav * dt;
      q.vx -= q.vx * q.drag * dt;
      q.vy -= q.vy * q.drag * dt * 0.4;
      q.rot += q.vr * dt;
    }
    for (const q of this.popups) {
      if (!q.alive) continue;
      q.life -= dt;
      if (q.life <= 0) { q.alive = false; continue; }
      q.y -= 34 * dt;
    }
  }

  private spawnEmbers(dt: number) {
    this.emberAcc -= dt;
    if (this.emberAcc <= 0) {
      this.emberAcc = 0.1;
      const slot = this.particles.find((q) => !q.alive);
      if (slot && this.particles.filter((q) => q.alive).length < 420) {
        slot.alive = true;
        slot.x = this.cam.x + Math.random() * this.viewW;
        slot.y = this.cam.y + this.viewH + 10;
        slot.vx = (Math.random() - 0.5) * 24;
        slot.vy = -(30 + Math.random() * 55);
        slot.max = slot.life = 2.5 + Math.random() * 2.5;
        slot.size = 1.5 + Math.random() * 2.5;
        slot.grav = -12;
        slot.drag = 0.2;
        slot.rot = 0;
        slot.vr = 0;
        slot.color = Math.random() > 0.4 ? "#b6ff3b" : "#ffd166";
        slot.blend = 1;
        slot.shape = 0;
      }
    }
    // lava bubbles
    if (this.cam.y + this.viewH > this.lavaY - 4 && Math.random() < dt * 6) {
      const slot = this.particles.find((q) => !q.alive);
      if (slot) {
        slot.alive = true;
        slot.x = this.cam.x + Math.random() * this.viewW;
        slot.y = this.lavaY + 6;
        slot.vx = (Math.random() - 0.5) * 20;
        slot.vy = -(60 + Math.random() * 80);
        slot.max = slot.life = 0.5 + Math.random() * 0.6;
        slot.size = 2 + Math.random() * 3;
        slot.grav = -160;
        slot.drag = 0.5;
        slot.rot = 0;
        slot.vr = 0;
        slot.color = "#7dff3a";
        slot.blend = 1;
        slot.shape = 0;
      }
    }
  }

  // ---------- camera ----------
  private snapCamera() {
    const p = this.player;
    const maxX = Math.max(0, this.wPx - this.viewW);
    this.cam.x = clamp(p.x + PW / 2 - this.viewW * 0.42, 0, maxX);
    const maxY = this.hPx - this.viewH;
    this.cam.y = maxY < 0 ? maxY / 2 : clamp(p.y + PH / 2 - this.viewH * 0.58, 0, maxY);
  }

  private updateCamera(dt: number) {
    if (this.mode === "attract") {
      const maxX = Math.max(0, this.wPx - this.viewW);
      this.cam.x = maxX * (0.5 - 0.5 * Math.cos(this.attractT * 0.22));
      const maxY = this.hPx - this.viewH;
      this.cam.y = maxY < 0 ? maxY / 2 : clamp(this.hPx * 0.55 - this.viewH * 0.5, 0, maxY);
      return;
    }
    const p = this.player;
    const maxX = Math.max(0, this.wPx - this.viewW);
    const tx = clamp(p.x + PW / 2 - this.viewW * 0.42 + p.face * 30, 0, maxX);
    this.cam.x += (tx - this.cam.x) * (1 - Math.exp(-dt * 7));
    const maxY = this.hPx - this.viewH;
    if (maxY < 0) this.cam.y = maxY / 2;
    else {
      const ty = clamp(p.y + PH / 2 - this.viewH * 0.58, 0, maxY);
      this.cam.y += (ty - this.cam.y) * (1 - Math.exp(-dt * 6));
    }
  }

  // ---------- main loop ----------
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dtReal = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.timeScale += (this.timeScaleTarget - this.timeScale) * Math.min(1, dtReal * 9);
    const dt = dtReal * this.timeScale;
    this.time += dt;
    if (!this.paused) this.update(dt, dtReal);
    this.render();
  };

  private update(dt: number, dtReal: number) {
    this.trauma = Math.max(0, this.trauma - dtReal * 1.6);
    this.flash = Math.max(0, this.flash - dtReal * 1.4);
    this.updateParticles(dt);
    this.spawnEmbers(dt);
    switch (this.mode) {
      case "attract":
        this.attractT += dtReal;
        this.updateCamera(dtReal);
        break;
      case "intro":
        this.introT -= dtReal;
        this.updateCamera(dtReal);
        if (this.introT <= 0) this.mode = "play";
        break;
      case "play": {
        this.invuln = Math.max(0, this.invuln - dt);
        this.totalTime += dtReal;
        this.levelTime += dtReal;
        const p = this.player;
        if (p.dead) {
          p.deathT += dtReal;
          this.timeScaleTarget = p.deathT < 0.45 ? 0.22 : 1;
          if (p.deathT > 0.62) this.respawn();
        } else {
          const n = Math.max(1, Math.ceil(dt / (1 / 120)));
          const h = dt / n;
          for (let i = 0; i < n; i++) this.step(h);
        }
        // squash spring
        p.sqv += ((1 - p.sq) * 170 - p.sqv * 11) * dt;
        p.sq = clamp(p.sq + p.sqv * dt, 0.5, 1.6);
        this.updateCamera(dt);
        break;
      }
      case "clear": {
        this.clearT += dtReal;
        const d = this.door;
        if (d) d.openT = Math.min(1, this.clearT / 0.7);
        const p = this.player;
        if (d && !p.hidden) {
          const cx = d.x * TILE + TILE / 2;
          const dir = Math.sign(cx - (p.x + PW / 2)) || 1;
          p.x += dir * Math.min(Math.abs(cx - (p.x + PW / 2)), 150 * dt);
          p.face = dir;
          p.runT += dt * 8;
          if (this.clearT > 1.15) p.hidden = true;
          if (this.clearT < 1.2 && Math.random() < dt * 20) {
            this.burst(d.x * TILE + TILE / 2, d.y * TILE - TILE / 2, 2, {
              colors: ["#ffd166", "#fff7cc", "#b6ff3b"], speed: 140, grav: -60, life: 0.7, size: 3, shape: 0, blend: 1, spread: 1,
            });
          }
        }
        this.updateCamera(dt);
        break;
      }
      case "over":
        this.updateCamera(dt);
        break;
    }
    this.hudAcc += dtReal;
    if (this.hudAcc > 0.12) this.emitHud(false);
  }

  private emitHud(force: boolean) {
    if (!force && this.hudAcc <= 0.12) return;
    this.hudAcc = 0;
    const hud: HudState = {
      levelIndex: this.levelIndex,
      levelName: LEVELS[this.levelIndex]?.name ?? "",
      levelTotal: LEVELS.length,
      score: this.score,
      deaths: this.deaths,
      deathsLevel: this.deathsLevel,
      stars: this.starsGot,
      starsTotal: this.starsTotal,
      time: this.totalTime,
      levelTime: this.levelTime,
      muted: this.sfx.muted,
    };
    this.emit({ type: "hud", hud });
  }

  // ---------- rendering ----------
  private render() {
    const ctx = this.ctx;
    const { cssW: W, cssH: H, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.skyCanvas) ctx.drawImage(this.skyCanvas, 0, 0, W, H);
    else { ctx.fillStyle = "#04161c"; ctx.fillRect(0, 0, W, H); }
    this.drawLayer(ctx, this.layerFar, 0.15);
    this.drawLayer(ctx, this.layerNear, 0.35);

    ctx.save();
    ctx.scale(this.scale, this.scale);
    const mag = 16 * this.trauma * this.trauma;
    const t = this.time;
    const sx = (Math.sin(t * 91.7) + Math.sin(t * 57.3 + 1.3)) * 0.5 * mag;
    const sy = (Math.cos(t * 83.1) + Math.sin(t * 49.7 + 2.1)) * 0.5 * mag;
    ctx.translate(-this.cam.x + sx, -this.cam.y + sy);
    this.drawLava(ctx);
    if (this.staticCanvas) ctx.drawImage(this.staticCanvas, 0, 0);
    this.drawDynamic(ctx);
    this.drawBombs(ctx);
    this.drawPlayer(ctx);
    this.drawParticles(ctx);
    this.drawPopups(ctx);
    ctx.restore();

    if (this.vignette) ctx.drawImage(this.vignette, 0, 0, W, H);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,240,220,${this.flash * 0.8})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawLayer(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement | null, factor: number) {
    if (!layer) return;
    const W = this.cssW;
    const H = this.cssH;
    const w = layer.width;
    const h = layer.height;
    const off = -(((this.cam.x * factor) % w) + w) % w;
    const y = H - h;
    for (let x = off - w; x < W + w; x += w) ctx.drawImage(layer, x, y);
  }

  private drawLava(ctx: CanvasRenderingContext2D) {
    const x0 = this.cam.x - 80;
    const x1 = this.cam.x + this.viewW + 80;
    const y0 = this.lavaY;
    const t = this.time;
    // glow
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const glow = ctx.createLinearGradient(0, y0 - 150, 0, y0);
    glow.addColorStop(0, "rgba(90,255,80,0)");
    glow.addColorStop(1, "rgba(90,255,80,0.35)");
    ctx.fillStyle = glow;
    ctx.fillRect(x0, y0 - 150, x1 - x0, 150);
    ctx.restore();
    // body
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + 300);
    grad.addColorStop(0, "#e6ff5c");
    grad.addColorStop(0.15, "#7dff3a");
    grad.addColorStop(0.5, "#14a33a");
    grad.addColorStop(1, "#063d1a");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 300);
    for (let x = x0; x <= x1; x += 24) {
      ctx.lineTo(x, y0 + Math.sin(x * 0.045 + t * 3.2) * 5 + Math.sin(x * 0.013 - t * 1.7) * 4);
    }
    ctx.lineTo(x1, y0 + 300);
    ctx.closePath();
    ctx.fill();
    // bright surface line
    ctx.strokeStyle = "rgba(230,255,160,0.9)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 24) {
      const y = y0 + Math.sin(x * 0.045 + t * 3.2) * 5 + Math.sin(x * 0.013 - t * 1.7) * 4;
      if (x === x0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  private drawDynamic(ctx: CanvasRenderingContext2D) {
    const t = this.time;
    // fake floors
    for (const f of this.fakes) {
      if (f.state === "gone") continue;
      const jx = f.state === "shake" ? Math.sin(t * 70) * 2.2 : 0;
      this.drawTile(ctx, f.x * TILE + jx, f.y * TILE, true, f.x, f.y);
    }
    // breakables
    for (const b of this.breaks) {
      const px = b.x * TILE;
      const py = b.y * TILE;
      if (b.state === "fall") {
        ctx.save();
        ctx.globalAlpha = clamp(1 - b.fy / 240, 0, 1);
        this.drawTile(ctx, px, py + b.fy, true, b.x, b.y);
        ctx.restore();
      } else if (b.state !== "respawn") {
        const jx = b.state === "shake" ? Math.sin(t * 80) * 2 : 0;
        ctx.save();
        ctx.strokeStyle = "#ff2e88";
        ctx.lineWidth = 2;
        this.drawTile(ctx, px + jx, py, true, b.x, b.y);
        ctx.strokeRect(px + 2 + jx, py + 2, TILE - 4, TILE - 4);
        ctx.restore();
      }
    }
    // timed platforms
    for (const tm of this.timeds) {
      const px = tm.x * TILE;
      const py = tm.y * TILE + 8;
      const cyc = 3.2;
      const l = (t + tm.phase) % cyc;
      if (l >= 1.9) {
        ctx.save();
        ctx.globalAlpha = 0.13;
        ctx.strokeStyle = "#5ef0ff";
        ctx.setLineDash([4, 5]);
        rr(ctx, px + 1, py, TILE - 2, 20, 6);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const blink = l > 1.4;
      ctx.save();
      ctx.globalAlpha = blink ? 0.45 + 0.4 * Math.sin(t * 30) : 1;
      ctx.fillStyle = "#0e5a66";
      rr(ctx, px + 1, py, TILE - 2, 20, 6);
      ctx.fill();
      ctx.fillStyle = "#5ef0ff";
      ctx.fillRect(px + 1, py, TILE - 2, 5);
      ctx.strokeStyle = "#b8fbff";
      ctx.lineWidth = 1.5;
      rr(ctx, px + 1, py, TILE - 2, 20, 6);
      ctx.stroke();
      ctx.restore();
    }
    // movers
    for (const m of this.movers) {
      ctx.save();
      ctx.fillStyle = "#155e75";
      rr(ctx, m.x - m.w / 2, m.y, m.w, m.h, 8);
      ctx.fill();
      ctx.fillStyle = "#67e8f9";
      ctx.fillRect(m.x - m.w / 2 + 3, m.y + 2, m.w - 6, 5);
      ctx.strokeStyle = "#a5f3fc";
      ctx.lineWidth = 2;
      rr(ctx, m.x - m.w / 2, m.y, m.w, m.h, 8);
      ctx.stroke();
      ctx.fillStyle = "rgba(165,243,252,0.9)";
      const dir = Math.sign(m.x1 - m.x0) || 1;
      ctx.beginPath();
      ctx.moveTo(m.x - dir * 8, m.y + m.h / 2);
      ctx.lineTo(m.x - dir * 2 + dir * 6, m.y + m.h / 2 - 5);
      ctx.lineTo(m.x - dir * 2 + dir * 6, m.y + m.h / 2 + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // hidden spikes
    for (const hs of this.hidden) {
      const px = hs.x * TILE;
      const py = hs.y * TILE;
      if (hs.state === "idle") {
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        rr(ctx, px + 5, py + TILE - 8, TILE - 10, 8, 3);
        ctx.fill();
        ctx.fillStyle = "rgba(255,70,40,0.22)";
        ctx.beginPath();
        ctx.arc(px + 12, py + TILE - 4, 2, 0, Math.PI * 2);
        ctx.arc(px + 24, py + TILE - 5, 1.6, 0, Math.PI * 2);
        ctx.arc(px + 32, py + TILE - 4, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        let f = 1;
        if (hs.state === "windup") f = 1 - hs.t / 0.26;
        else if (hs.state === "down") f = hs.t / 0.8;
        f = clamp(f, 0, 1);
        ctx.fillStyle = "#1e1b2e";
        ctx.fillRect(px + 2, py + TILE - 8, TILE - 4, 8);
        const grad = ctx.createLinearGradient(0, py, 0, py + TILE);
        grad.addColorStop(0, "#f8fafc");
        grad.addColorStop(1, "#7c8aa0");
        ctx.fillStyle = grad;
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.5;
        const hh = (TILE - 14) * f;
        for (let i = 0; i < 4; i++) {
          const bx = px + 3 + i * 9;
          ctx.beginPath();
          ctx.moveTo(bx, py + TILE - 8);
          ctx.lineTo(bx + 4.5, py + TILE - 8 - hh);
          ctx.lineTo(bx + 9, py + TILE - 8);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        if (hs.state === "windup") {
          ctx.fillStyle = `rgba(255,60,40,${0.3 + 0.4 * Math.sin(t * 40)})`;
          ctx.fillRect(px + 2, py + TILE - 8 - hh - 3, TILE - 4, 3);
        }
      }
    }
    // springs
    for (const s of this.springs) {
      const px = s.x * TILE;
      const py = s.y * TILE;
      const comp = s.anim * 8;
      ctx.fillStyle = "#475569";
      rr(ctx, px + 4, py + TILE - 8, TILE - 8, 8, 3);
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      const topY = py + 12 + comp;
      for (let i = 0; i <= 4; i++) {
        const yy = topY + ((py + TILE - 8) - topY) * (i / 4);
        const xx = i % 2 === 0 ? px + 8 : px + TILE - 8;
        if (i === 0) ctx.moveTo(px + TILE / 2, topY);
        else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
      ctx.fillStyle = "#ff2e88";
      rr(ctx, px + 5, topY - 5, TILE - 10, 8, 3);
      ctx.fill();
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 1.5;
      rr(ctx, px + 5, topY - 5, TILE - 10, 8, 3);
      ctx.stroke();
    }
    // stars
    for (const s of this.stars) {
      if (s.got) continue;
      const cx = s.x * TILE + TILE / 2;
      const cy = s.y * TILE + TILE / 2 + Math.sin(t * 3 + s.bob) * 4;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22);
      g.addColorStop(0, "rgba(255,209,102,0.55)");
      g.addColorStop(1, "rgba(255,209,102,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.sin(t * 2 + s.bob) * 0.25);
      ctx.fillStyle = "#ffd166";
      ctx.strokeStyle = "#b45309";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 12 : 5.5;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // checkpoint flags
    for (const c of this.checkpoints) {
      const cx = c.x * TILE + TILE / 2;
      const top = c.y * TILE - 40;
      ctx.fillStyle = c.active ? "#4ade80" : "#64748b";
      ctx.beginPath();
      const w = Math.sin(t * 6 + c.x) * 3;
      ctx.moveTo(cx, top);
      ctx.lineTo(cx + 20 + w, top + 7);
      ctx.lineTo(cx, top + 14);
      ctx.closePath();
      ctx.fill();
    }
    // doors
    if (this.door) this.drawDoor(ctx, this.door);
    for (const d of this.fakeDoors) this.drawDoor(ctx, d);
    // cannons
    for (const c of this.cannons) {
      const cx = c.x * TILE + TILE / 2;
      const cy = c.y * TILE + TILE - 14;
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(c.tele > 0 ? c.aim : -Math.PI / 2);
      ctx.fillStyle = c.tele > 0 ? "#64748b" : "#475569";
      rr(ctx, 0, -6, 30, 12, 4);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(24, -7, 5, 14);
      ctx.restore();
      if (c.tele > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 30);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(255,70,40,${0.5 + pulse * 0.5})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(c.aim) * 30, cy + Math.sin(c.aim) * 30, 6 + pulse * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,90,60,${0.25 + pulse * 0.3})`;
        ctx.setLineDash([6, 8]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(c.aim) * 30, cy + Math.sin(c.aim) * 30);
        ctx.lineTo(cx + Math.cos(c.aim) * 130, cy + Math.sin(c.aim) * 130);
        ctx.stroke();
        ctx.restore();
      }
      if (c.flash > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(255,180,80,${c.flash * 5})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(c.aim) * 30, cy + Math.sin(c.aim) * 30, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    // saws
    for (const s of this.saws) {
      const sx = s.x * TILE + TILE / 2 + Math.sin(t * 1.7 + s.phase) * s.range;
      const sy = s.y * TILE + TILE / 2;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(sx, sy, 4, sx, sy, 30);
      g.addColorStop(0, "rgba(255,80,60,0.5)");
      g.addColorStop(1, "rgba(255,80,60,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(t * 12 + s.phase);
      ctx.fillStyle = "#cbd5e1";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6);
        ctx.beginPath();
        ctx.moveTo(8, -3.5);
        ctx.lineTo(18, 0);
        ctx.lineTo(8, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // lasers
    for (const l of this.lasers) {
      const on = this.laserOn(l);
      const warn = this.laserWarn(l);
      const x = l.x * TILE;
      const y = l.y * TILE;
      if (l.dir === "up") {
        const bx = x + TILE / 2;
        const by0 = (l.y - l.len) * TILE;
        const bh = l.len * TILE;
        if (on) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = "rgba(255,50,60,0.28)";
          ctx.fillRect(bx - 11, by0, 22, bh);
          ctx.fillStyle = "rgba(255,80,80,0.6)";
          ctx.fillRect(bx - 6, by0, 12, bh);
          ctx.fillStyle = "#fff";
          ctx.fillRect(bx - 2.5, by0, 5, bh);
          ctx.restore();
        } else if (warn) {
          ctx.save();
          ctx.strokeStyle = `rgba(255,90,90,${0.35 + 0.35 * Math.sin(t * 40)})`;
          ctx.setLineDash([5, 6]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx, by0);
          ctx.lineTo(bx, y);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        const by = y + TILE / 2;
        const bx0 = x;
        const bw = (l.len + 1) * TILE;
        if (on) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = "rgba(255,50,60,0.28)";
          ctx.fillRect(bx0, by - 11, bw, 22);
          ctx.fillStyle = "rgba(255,80,80,0.6)";
          ctx.fillRect(bx0, by - 6, bw, 12);
          ctx.fillStyle = "#fff";
          ctx.fillRect(bx0, by - 2.5, bw, 5);
          ctx.restore();
        } else if (warn) {
          ctx.save();
          ctx.strokeStyle = `rgba(255,90,90,${0.35 + 0.35 * Math.sin(t * 40)})`;
          ctx.setLineDash([5, 6]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx0, by);
          ctx.lineTo(bx0 + bw, by);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    // projectiles
    for (const pr of this.projs) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = "rgba(255,150,50,0.8)";
      ctx.beginPath();
      ctx.arc(pr.x - pr.vx * 0.03, pr.y - pr.vy * 0.03, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#1f2937";
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#e6ff5c";
      ctx.beginPath();
      ctx.arc(pr.x - Math.sign(pr.vx) * 8, pr.y - Math.sign(pr.vy) * 8, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawDoor(ctx: CanvasRenderingContext2D, d: Door) {
    const x = d.x * TILE;
    const y = d.y * TILE;
    const w = TILE;
    const h = TILE * 2;
    // frame
    ctx.fillStyle = "#2b1a10";
    rr(ctx, x - 2, y - TILE - 2, w + 4, h + 4, 6);
    ctx.fill();
    ctx.strokeStyle = "#ff2e88";
    ctx.lineWidth = 2.5;
    rr(ctx, x - 2, y - TILE - 2, w + 4, h + 4, 6);
    ctx.stroke();
    // light inside when opening
    if (d.opening) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(x + w / 2, y, 4, x + w / 2, y, 70 * d.openT + 10);
      g.addColorStop(0, `rgba(180,255,230,${0.9 * d.openT})`);
      g.addColorStop(1, "rgba(255,180,80,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x + w / 2, y, 70 * d.openT + 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = `rgba(255,230,170,${d.openT})`;
      ctx.fillRect(x + 4, y - TILE + 4, w - 8, h - 8);
    }
    // panel
    ctx.save();
    ctx.translate(x + 4, y - TILE + 4);
    if (d.opening) {
      ctx.rotate(-d.openT * 1.75);
      ctx.globalAlpha = 1 - d.openT * 0.85;
    }
    const grad = ctx.createLinearGradient(0, 0, w - 8, 0);
    grad.addColorStop(0, "#7a0f4a");
    grad.addColorStop(0.5, "#b0196a");
    grad.addColorStop(1, "#4a0a33");
    ctx.fillStyle = grad;
    rr(ctx, 0, 0, w - 8, h - 8, 4);
    ctx.fill();
    ctx.strokeStyle = "#2a0520";
    ctx.lineWidth = 2;
    rr(ctx, 0, 0, w - 8, h - 8, 4);
    ctx.stroke();
    // planks
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo((w - 8) * (i / 4), 4);
      ctx.lineTo((w - 8) * (i / 4), h - 12);
      ctx.stroke();
    }
    // devil face
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(w / 2 - 8, h / 2 - 14, 3, 0, Math.PI * 2);
    ctx.arc(w / 2 + 8 - 8, h / 2 - 14, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffd166";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2 - 4, h / 2 - 2, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // knob
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(w - 12, h / 2 + 8, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBombs(ctx: CanvasRenderingContext2D) {
    const t = this.time;
    for (const b of this.bombs) {
      const cx = b.x * TILE + TILE / 2;
      const cy = b.y * TILE + TILE / 2 + Math.sin(t * 4 + b.bob) * 3;
      const blink = Math.sin(t * 14 + b.bob) > 0.3;
      ctx.save();
      // looks like a star from a distance
      ctx.fillStyle = "#ffe14d";
      ctx.strokeStyle = "#7c5a00";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 12 : 5.5;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // the twist: a lit fuse and a blinking spark
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + 4, cy - 10);
      ctx.quadraticCurveTo(cx + 12, cy - 22, cx + 9, cy - 27);
      ctx.stroke();
      ctx.fillStyle = blink ? "#ff2e88" : "#fbbf24";
      ctx.beginPath();
      ctx.arc(cx + 9, cy - 27, 3.5 + (blink ? 1.5 : 0), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    const p = this.player;
    if (p.dead || p.hidden) return;
    const sk = this.loadout.skin;
    const cx = p.x + PW / 2;
    const by = p.y + PH;
    const sq = p.sq;
    const sx = 1 + (1 - sq) * 0.55;
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(sx, sq);
    const running = p.grounded && Math.abs(p.vx) > 20;
    const step = running ? Math.sin(p.runT) * 5 : 0;
    // tail
    ctx.strokeStyle = sk.tail;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    const wag = Math.sin(this.time * 6) * 3;
    ctx.beginPath();
    ctx.moveTo(-PW / 2 + 2, -12);
    ctx.quadraticCurveTo(-PW / 2 - 8, -16 + wag, -PW / 2 - 12, -26 + wag);
    ctx.stroke();
    ctx.fillStyle = sk.body[1];
    ctx.beginPath();
    ctx.moveTo(-PW / 2 - 16, -30 + wag);
    ctx.lineTo(-PW / 2 - 8, -28 + wag);
    ctx.lineTo(-PW / 2 - 12, -22 + wag);
    ctx.closePath();
    ctx.fill();
    // feet
    ctx.fillStyle = sk.body[2];
    rr(ctx, -PW / 2 + 2 + step * 0.6, -6, 10, 6, 3);
    ctx.fill();
    rr(ctx, PW / 2 - 12 - step * 0.6, -6, 10, 6, 3);
    ctx.fill();
    // body
    const grad = ctx.createLinearGradient(0, -PH, 0, 0);
    grad.addColorStop(0, sk.body[0]);
    grad.addColorStop(0.5, sk.body[1]);
    grad.addColorStop(1, sk.body[2]);
    ctx.fillStyle = grad;
    rr(ctx, -PW / 2 + 1, -PH + 5, PW - 2, PH - 7, 9);
    ctx.fill();
    ctx.strokeStyle = sk.outline;
    ctx.lineWidth = 2;
    rr(ctx, -PW / 2 + 1, -PH + 5, PW - 2, PH - 7, 9);
    ctx.stroke();
    // belly
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.ellipse(0, -10, 7, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    // horns
    ctx.fillStyle = sk.horn;
    ctx.strokeStyle = sk.body[2];
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-PW / 2 + 4, -PH + 7);
    ctx.lineTo(-PW / 2 + 1, -PH - 3);
    ctx.lineTo(-PW / 2 + 9, -PH + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(PW / 2 - 4, -PH + 7);
    ctx.lineTo(PW / 2 - 1, -PH - 3);
    ctx.lineTo(PW / 2 - 9, -PH + 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // eyes
    const blink = this.time % 3.4 < 0.11;
    const lookX = p.face * 1.6;
    if (blink) {
      ctx.strokeStyle = sk.outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, -PH + 14);
      ctx.lineTo(-3, -PH + 14);
      ctx.moveTo(3, -PH + 14);
      ctx.lineTo(9, -PH + 14);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(-6, -PH + 14, 4, 0, Math.PI * 2);
      ctx.arc(6, -PH + 14, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(-6 + lookX, -PH + 14.5, 1.9, 0, Math.PI * 2);
      ctx.arc(6 + lookX, -PH + 14.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    // smirk
    ctx.strokeStyle = sk.outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.face * 2, -PH + 22, 5, 0.15 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D) {
    // normal pass
    for (const q of this.particles) {
      if (!q.alive || q.blend !== 0) continue;
      const a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = q.color;
      if (q.shape === 0) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.size * (0.5 + a * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.rot);
        ctx.fillRect(-q.size / 2, -q.size / 2, q.size, q.size * 0.6);
        ctx.restore();
      }
    }
    // additive pass
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const q of this.particles) {
      if (!q.alive || q.blend !== 1) continue;
      const a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.size * (0.5 + a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  private drawPopups(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = "center";
    for (const q of this.popups) {
      if (!q.alive) continue;
      const a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = `900 ${q.size}px Nunito, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(10,4,16,0.9)";
      ctx.strokeText(q.text, q.x, q.y);
      ctx.fillStyle = q.color;
      ctx.fillText(q.text, q.x, q.y);
    }
    ctx.globalAlpha = 1;
  }
}
