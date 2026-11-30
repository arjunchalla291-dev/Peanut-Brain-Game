import { LEVEL_H } from "./types";

// A level is built on a coordinate grid (tile = 40px, 15 rows tall).
// Legend:
//  #  solid block          ^  spikes (up)         v  spikes (down)
//  h  hidden spikes        f  fake floor          B  breakable block
//  ~  timed platform       !  spring              *  star
//  P  player spawn         D  exit door           d  FAKE door (boom)
//  s  saw blade            c  cannon              l  vertical laser
//  L  horizontal laser     p/q moving platform anchors   C  checkpoint

export class Grid {
  w: number;
  h: number = LEVEL_H;
  cells: string[][];

  constructor(w: number) {
    this.w = w;
    this.cells = Array.from({ length: this.h }, () => Array<string>(w).fill("."));
  }

  set(x: number, y: number, c: string) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.cells[y][x] = c;
  }

  get(x: number, y: number): string {
    if (x < 0 || x >= this.w || y < 0) return "#";
    if (y >= this.h) return ".";
    return this.cells[y][x];
  }

  solid(x: number, y: number, w = 1, h = 1) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, "#");
  }
  ground(x: number, w: number) {
    this.solid(x, LEVEL_H - 2, w, 2);
  }
  pit(x: number, w: number) {
    for (let i = 0; i < w; i++) for (let y = 0; y < this.h; y++) this.set(x + i, y, ".");
  }
  plat(x: number, y: number, w: number) {
    this.solid(x, y, w, 1);
  }
  spike(x: number, n = 1, y = LEVEL_H - 3) {
    for (let i = 0; i < n; i++) this.set(x + i, y, "^");
  }
  cspike(x: number, n: number, y: number) {
    for (let i = 0; i < n; i++) this.set(x + i, y, "v");
  }
  hidden(x: number, n = 1, y = LEVEL_H - 3) {
    for (let i = 0; i < n; i++) this.set(x + i, y, "h");
  }
  fake(x: number, n: number) {
    // looks like floor, collapses into a lava pit
    for (let i = 0; i < n; i++) {
      this.set(x + i, LEVEL_H - 2, "f");
      this.set(x + i, LEVEL_H - 1, ".");
    }
  }
  timed(x: number, y: number, w: number) {
    for (let i = 0; i < w; i++) this.set(x + i, y, "~");
  }
  spring(x: number, y = LEVEL_H - 3) {
    this.set(x, y, "!");
  }
  star(x: number, y: number) {
    this.set(x, y, "*");
  }
  spawn(x: number, y = LEVEL_H - 3) {
    this.set(x, y, "P");
  }
  door(x: number, y = LEVEL_H - 3) {
    this.set(x, y, "D");
  }
  fakeDoor(x: number, y = LEVEL_H - 3) {
    this.set(x, y, "d");
  }
  saw(x: number, y: number) {
    this.set(x, y, "s");
  }
  cannon(x: number, y = LEVEL_H - 3) {
    this.set(x, y, "c");
  }
  laserV(x: number, y: number) {
    this.set(x, y, "l");
  }
  laserH(x: number, y: number) {
    this.set(x, y, "L");
  }
  mover(x1: number, y1: number, x2: number, y2: number) {
    this.set(x1, y1, "p");
    this.set(x2, y2, "q");
  }
  breakable(x: number, y: number, w: number) {
    for (let i = 0; i < w; i++) this.set(x + i, y, "B");
  }
  checkpoint(x: number, y = LEVEL_H - 3) {
    this.set(x, y, "C");
  }
}

export interface LevelDef {
  name: string;
  tip: string;
  w: number;
  build: (g: Grid) => void;
}
