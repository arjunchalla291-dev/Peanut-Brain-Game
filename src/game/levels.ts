import { Grid, type LevelDef } from "./grid";
import { genLevel } from "./levelgen";

// Hand-crafted levels 1-10. Levels 11-100 are generated deterministically
// (see levelgen.ts) — every segment is beatable by construction.

const HAND_LEVELS: LevelDef[] = [
  {
    name: "First Steps",
    tip: "Run (← →) and jump (Space). Reach the door. Don't touch the spikes!",
    w: 30,
    build: (g) => {
      g.ground(0, 30);
      g.pit(15, 3);
      g.pit(23, 2);
      g.spike(9, 1);
      g.star(5, 9);
      g.star(16, 10);
      g.spawn(2);
      g.door(27);
    },
  },
  {
    name: "Sneaky Spikes",
    tip: "Something is hiding in the floor... watch for the shake!",
    w: 34,
    build: (g) => {
      g.ground(0, 34);
      g.hidden(8, 2);
      g.hidden(13, 2);
      g.spike(19, 1);
      g.pit(23, 3);
      g.hidden(29, 2);
      g.star(9, 9);
      g.star(16, 9);
      g.star(24, 10);
      g.spawn(2);
      g.door(31);
    },
  },
  {
    name: "The Floor Is a Lie",
    tip: "Some floors collapse. Jump over them — don't stand still!",
    w: 36,
    build: (g) => {
      g.ground(0, 12);
      g.fake(12, 3);
      g.ground(15, 9);
      g.pit(24, 2);
      g.ground(26, 10);
      g.spike(17, 1);
      g.hidden(29, 2);
      g.star(13, 9);
      g.star(20, 9);
      g.star(25, 10);
      g.spawn(2);
      g.door(33);
    },
  },
  {
    name: "Sawdust",
    tip: "Saws patrol back and forth. Time your run!",
    w: 38,
    build: (g) => {
      g.ground(0, 38);
      g.spawn(2);
      g.checkpoint(6);
      g.saw(9, 12);
      g.pit(14, 3);
      g.saw(19, 12);
      g.plat(21, 10, 3);
      g.pit(24, 2);
      g.saw(28, 12);
      g.star(11, 9);
      g.star(22, 8);
      g.star(30, 9);
      g.door(35);
    },
  },
  {
    name: "Crossfire",
    tip: "Cannons aim at YOU. Jump over the cannonballs!",
    w: 40,
    build: (g) => {
      g.ground(0, 40);
      g.spawn(2);
      g.checkpoint(5);
      g.cannon(10, 12);
      g.cannon(19, 12);
      g.pit(25, 3);
      g.cannon(30, 12);
      g.spike(34, 1);
      g.star(14, 9);
      g.star(27, 10);
      g.star(33, 9);
      g.door(37);
    },
  },
  {
    name: "Blink and You Miss It",
    tip: "These platforms vanish on a timer. Keep moving!",
    w: 42,
    build: (g) => {
      g.ground(0, 8);
      g.spawn(2);
      g.checkpoint(5);
      g.pit(8, 26);
      g.timed(10, 11, 2);
      g.timed(14, 10, 2);
      g.timed(18, 11, 2);
      g.timed(22, 10, 2);
      g.timed(26, 11, 2);
      g.timed(30, 10, 2);
      g.ground(34, 8);
      g.star(11, 8);
      g.star(19, 8);
      g.star(27, 8);
      g.star(31, 8);
      g.door(39);
    },
  },
  {
    name: "Moving On Up",
    tip: "Ride the moving platforms. Don't fall in the lava!",
    w: 44,
    build: (g) => {
      g.ground(0, 6);
      g.spawn(2);
      g.pit(6, 8);
      g.mover(8, 11, 12, 11);
      g.ground(14, 6);
      g.checkpoint(16);
      g.pit(20, 10);
      g.mover(21, 11, 25, 11);
      g.plat(27, 9, 3);
      g.mover(30, 7, 33, 7);
      g.ground(34, 10);
      g.star(10, 8);
      g.star(23, 8);
      g.star(28, 6);
      g.star(31, 4);
      g.door(41);
    },
  },
  {
    name: "Laser Limbo",
    tip: "Lasers charge up (thin line) then FIRE. Limbo under them!",
    w: 40,
    build: (g) => {
      g.ground(0, 40);
      g.spawn(2);
      g.checkpoint(4);
      g.laserV(8, 12);
      g.laserV(14, 12);
      g.laserH(20, 12);
      g.pit(26, 3);
      g.laserV(30, 12);
      g.laserV(34, 12);
      g.star(11, 8);
      g.star(17, 9);
      g.star(23, 10);
      g.star(32, 8);
      g.door(37);
    },
  },
  {
    // FIXED: the spring used to sit directly under the solid platform, so the
    // player bounced into its underside and could never reach the door.
    // Now the platform is offset to the right — the spring arc lands on it.
    name: "Spring Cleaning",
    tip: "Springs launch you sky-high. Hold → while bouncing to land on the high platform!",
    w: 44,
    build: (g) => {
      g.ground(0, 44);
      g.pit(10, 4);
      g.spawn(2);
      g.spring(8, 12);
      g.star(12, 6);
      g.checkpoint(18);
      g.solid(22, 10, 2, 3); // pillar (top row 10, jumpable from ground)
      g.spring(22, 9); // on top of the pillar
      g.plat(25, 4, 4); // high platform, offset right of the spring
      g.door(27, 3); // stands on the platform
      g.star(26, 2);
      g.star(32, 9);
      g.hidden(34, 2);
      g.star(38, 9);
    },
  },
  {
    name: "The Last Door",
    tip: "Everything you've learned. And one door is... not real.",
    w: 48,
    build: (g) => {
      g.ground(0, 48);
      g.spawn(2);
      g.checkpoint(5);
      g.hidden(8, 2);
      g.spike(12, 1);
      g.fakeDoor(14);
      g.pit(17, 3);
      g.cannon(22, 12);
      g.saw(25, 12);
      g.pit(27, 4);
      g.timed(28, 10, 2);
      g.laserV(33, 12);
      g.fakeDoor(36);
      g.spring(39, 12);
      // FIXED: platform moved off the spring's column so the bounce isn't blocked
      g.plat(42, 6, 4);
      g.star(43, 4);
      g.star(10, 9);
      g.star(18, 10);
      g.star(29, 7);
      g.star(44, 9);
      g.door(46);
    },
  },
];

// Guarantee no two levels share a layout: if a generated layout matches one already
// in the list, regenerate it with a new salt until it is unique.
function layoutSig(def: LevelDef): string {
  return buildGrid(def).cells.map((row) => row.join("")).join("|");
}

const seenLayouts = new Set<string>();
for (const d of HAND_LEVELS) seenLayouts.add(layoutSig(d));

const GENERATED: LevelDef[] = [];
for (let i = 10; i < 100; i++) {
  let salt = 0;
  let def = genLevel(i, salt);
  while (seenLayouts.has(layoutSig(def))) def = genLevel(i, ++salt);
  seenLayouts.add(layoutSig(def));
  GENERATED.push(def);
}

export const LEVELS: LevelDef[] = [...HAND_LEVELS, ...GENERATED];

export function buildGrid(def: LevelDef): Grid {
  const g = new Grid(def.w);
  def.build(g);
  return g;
}
