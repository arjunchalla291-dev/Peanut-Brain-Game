import { Grid, type LevelDef } from "./grid";

// Procedural levels 11-100. Difficulty `t` climbs from 0 (level 11) to 1 (level 100):
// more trap types unlock, trap density rises, jump gaps widen, checkpoints thin out,
// and "shiny" stars turn into bombs. Every segment stays beatable by construction and
// levelgen.ts is deterministic, so the same level always looks the same.

function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ADJ = [
  "Sneaky", "Spiky", "Bouncy", "Fiery", "Nutty", "Cursed", "Golden", "Turbo",
  "Mega", "Ultra", "Electric", "Molten", "Shadow", "Crazy", "Wicked", "Blazing",
  "Slippery", "Chaotic", "Rusty", "Neon", "Frozen", "Savage", "Lucky", "Grumpy",
];
const NOUN = [
  "Alley", "Gauntlet", "Corridor", "Bridge", "Tower", "Workshop", "Slide", "Run",
  "Express", "Labyrinth", "Circuit", "Mile", "Dash", "Hunt", "Passage", "Sprint",
  "Circus", "Stairwell", "Funnel", "Furnace",
];

/** Unique for every level index 0..119 (24 x 20 combinations, coprime strides). */
export function levelName(n: number): string {
  return `${ADJ[n % ADJ.length]} ${NOUN[(n * 7) % NOUN.length]}`;
}

export function genLevel(index: number, salt = 0): LevelDef {
  const n = index;
  const rng = mulberry32((Math.imul(n + 1, 0x9e3779b1) ^ Math.imul(salt + 13, 0x85ebca6b)) >>> 0);
  const t = Math.min(1, Math.max(0, (n - 10) / 89));
  const pick = <T,>(a: T[]): T => a[Math.floor(rng() * a.length)];
  const chance = (p: number) => rng() < p;

  const w = Math.min(100, Math.round(46 + 50 * t + rng() * 4));
  const g = new Grid(w);
  const density = 0.56 + 0.4 * t;
  const gap = t < 0.45 ? 4 : 3;
  const maxPit = t < 0.4 ? 3 : 4;
  const bombP = t < 0.15 ? 0 : 0.2 + 0.6 * t;
  const cpEvery = t < 0.5 ? 4 : 5;
  let bombs = 0;

  const traps: string[] = ["spike", "hidden", "fake"];
  if (n >= 14) traps.push("saw");
  if (n >= 18) traps.push("cannon");
  if (n >= 26) traps.push("laserV", "hidden", "spike");
  if (n >= 42) traps.push("saw", "cannon", "fake", "hidden");
  if (n >= 60) traps.push("laserV", "cannon", "saw", "spike");

  const starOrBomb = (x: number, y: number) => {
    if (chance(bombP)) {
      g.set(x, y, "x");
      bombs++;
    } else g.star(x, y);
  };

  // ---------- segments: each returns the next free x ----------
  const segFlat = (x: number): number => {
    const len = 10 + Math.floor(rng() * 8);
    g.ground(x, len);
    let tx = x + 2;
    const end = x + len - 3;
    while (tx < end) {
      if (chance(density)) {
        const k = pick(traps);
        if (k === "spike" || k === "hidden") {
          const wd = 1 + (chance(0.35 + 0.3 * t) ? 1 : 0);
          if (k === "spike") g.spike(tx, wd);
          else g.hidden(tx, wd);
          if (chance(0.4)) starOrBomb(tx, 9);
          tx += wd + gap;
        } else if (k === "fake") {
          const wd = 2 + (chance(0.3) ? 1 : 0);
          g.fake(tx, wd);
          if (chance(0.4)) g.star(tx + 1, 10);
          tx += wd + gap;
        } else if (k === "saw") {
          if (x + len - tx < 9) break;
          g.saw(tx + 1, 12);
          if (chance(0.35)) starOrBomb(tx + 1, 9);
          tx += gap + 3;
        } else if (k === "cannon") {
          g.cannon(tx + 1, 12);
          if (chance(0.35)) g.star(tx + 1, 9);
          tx += gap + 2;
        } else {
          g.laserV(tx + 1, 12);
          tx += gap + 1;
        }
      } else tx += 2;
    }
    return x + len;
  };

  const segPit = (x: number): number => {
    const pw = 2 + Math.floor(rng() * (maxPit - 1));
    g.pit(x, pw);
    if (chance(0.5)) g.star(x + (pw >> 1), 10);
    if (n >= 60 && chance(0.4)) g.saw(x + (pw >> 1), 10); // saw swinging over the lava
    const rest = 3 + Math.floor(rng() * 4);
    g.ground(x + pw, rest);
    return x + pw + rest;
  };

  // Twist: a pit whose landing tile hides a spike that pops the moment you arrive.
  const segPitTrap = (x: number): number => {
    g.pit(x, 3);
    g.ground(x + 3, 6);
    g.hidden(x + 5, 1);
    if (chance(0.5)) g.star(x + 4, 10);
    return x + 9;
  };

  const segTimed = (x: number): number => {
    const pw = 4 + Math.floor(rng() * 3);
    g.pit(x, pw);
    let tx = x + 1;
    while (tx <= x + pw - 3) {
      g.timed(tx, 11, 2);
      tx += 3;
    }
    if (chance(0.6)) g.star(x + (pw >> 1), 8);
    g.ground(x + pw, 3);
    return x + pw + 3;
  };

  const segMover = (x: number): number => {
    const pw = 4 + Math.floor(rng() * 3);
    g.pit(x, pw);
    g.mover(x + 1, 11, x + pw - 2, 11);
    if (pw >= 6 && chance(0.5)) g.mover(x + 2, 9, x + pw - 3, 9);
    if (chance(0.5)) g.star(x + (pw >> 1), 7);
    g.ground(x + pw, 3);
    return x + pw + 3;
  };

  const segSpringPit = (x: number): number => {
    g.ground(x, 14);
    g.spring(x + 1, 12);
    const pw = 4 + Math.floor(rng() * 2);
    g.pit(x + 3, pw);
    g.star(x + 4, 5);
    return x + 3 + pw + 3;
  };

  const segSpringTower = (x: number): number => {
    g.ground(x, 14);
    g.spring(x + 1, 12);
    const platX = x + 4 + Math.floor(rng() * 2);
    const platY = 6 + Math.floor(rng() * 2);
    g.plat(platX, platY, 4);
    if (chance(0.7)) g.star(platX + 1, platY - 2);
    return x + 14;
  };

  const segLaserH = (x: number): number => {
    const len = 8 + Math.floor(rng() * 4);
    g.ground(x, len);
    g.laserH(x + 2, 12);
    g.solid(x + len - 2, 12, 1, 2);
    if (chance(0.5)) g.star(x + 4, 9);
    return x + len;
  };

  const segCeiling = (x: number): number => {
    const len = 6 + Math.floor(rng() * 4);
    g.ground(x, len);
    g.solid(x, 10, len, 1); // ceiling: walk through, don't jump
    let tx = x + 1;
    while (tx < x + len - 1) {
      if (chance(0.4)) {
        g.cspike(tx, 1, 11);
        tx += 2;
      } else tx += 1;
    }
    if (chance(0.5)) g.star(x + (len >> 1), 12);
    return x + len;
  };

  const segFakeDoor = (x: number): number => {
    g.ground(x, 6);
    g.fakeDoor(x + 2, 12);
    if (chance(0.5)) g.star(x + 2, 9);
    return x + 6;
  };

  // ---------- compose ----------
  type Seg = (x: number) => number;
  const pool: Array<[Seg, number]> = [
    [segFlat, 10],
    [segPit, 6],
  ];
  if (n >= 24) pool.push([segTimed, 5]);
  if (n >= 28) pool.push([segPitTrap, 4]);
  if (n >= 30) pool.push([segFakeDoor, 2]);
  if (n >= 36) pool.push([segMover, 4]);
  if (n >= 44) pool.push([segSpringPit, 3], [segSpringTower, 3]);
  if (n >= 50) pool.push([segLaserH, 3]);
  if (n >= 60) pool.push([segCeiling, 4]);

  const totalW = pool.reduce((s, p) => s + p[1], 0);
  const pickSeg = (): Seg => {
    let r = rng() * totalW;
    for (const [s, wt] of pool) {
      r -= wt;
      if (r <= 0) return s;
    }
    return segFlat;
  };

  g.ground(0, 6);
  g.spawn(2);
  g.star(4, 9);
  let x = 6;
  const endX = w - 8;
  let segs = 0;
  while (x < endX) {
    x = Math.min(pickSeg()(x), endX);
    segs++;
    if (segs % cpEvery === 0) g.checkpoint(Math.max(3, x - 1), 12);
  }
  g.ground(x, w - x);
  if (chance(Math.min(0.9, 0.3 + 0.6 * t))) g.fakeDoor(x + 2, 12); // decoy before the exit
  g.door(w - 3, 12);

  // Late game guarantee: shiny bombs over solid ground (never over a pit), so the
  // closing stretch always has a few disguised threats.
  if (t >= 0.8) {
    let placed = 0;
    for (let bx = w - 10; bx > 10 && placed < 3; bx -= 6) {
      let solidRun = true;
      for (let d = -3; d <= 3; d++) if (g.get(bx + d, 13) !== "#") solidRun = false;
      if (solidRun && g.get(bx, 9) === ".") {
        g.set(bx, 9, "x");
        bombs++;
        placed++;
      }
    }
  }

  // ---------- tip ----------
  const chars = new Set<string>();
  for (let y = 0; y < g.h; y++) for (let xx = 0; xx < g.w; xx++) chars.add(g.cells[y][xx]);
  const tips: string[] = [];
  if (chars.has("h")) tips.push("Something is hiding in the floor... watch for the shake!");
  if (chars.has("f")) tips.push("Some floors collapse. Jump, don't stand!");
  if (chars.has("s")) tips.push("Saws patrol back and forth. Time your run!");
  if (chars.has("c")) tips.push("Cannons aim at YOU. Jump the cannonballs!");
  if (chars.has("~")) tips.push("These platforms vanish on a timer. Keep moving!");
  if (chars.has("p")) tips.push("Ride the moving platforms across the lava!");
  if (chars.has("!")) tips.push("Springs launch you sky-high. Boing!");
  if (chars.has("l") || chars.has("L")) tips.push("Lasers telegraph, then fire. Limbo!");
  if (chars.has("d")) tips.push("One of the doors is FAKE. Jump over decoys!");
  if (chars.has("v")) tips.push("Ceiling spikes! Don't jump in low corridors.");
  if (bombs > 0) tips.push("Not every shiny star is your friend. Some are bombs.");
  const tip = tips.length > 0 ? pick(tips) : "Watch, wait, then move.";

  return {
    name: levelName(n),
    tip,
    w,
    build: (gg: Grid) => {
      for (let y = 0; y < g.h; y++) for (let xx = 0; xx < g.w; xx++) gg.cells[y][xx] = g.cells[y][xx];
    },
  };
}
