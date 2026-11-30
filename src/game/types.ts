export const TILE = 40;
export const LEVEL_H = 15; // rows per level

export interface HudState {
  levelIndex: number;
  levelName: string;
  levelTotal: number;
  score: number;
  deaths: number;
  deathsLevel: number;
  stars: number;
  starsTotal: number;
  time: number; // total run time (s)
  levelTime: number; // current level time (s)
  muted: boolean;
}

export interface LevelInfo {
  index: number;
  total: number;
  name: string;
  tip: string;
}

export interface ClearStats {
  levelIndex: number;
  name: string;
  time: number;
  deaths: number;
  stars: number;
  starsTotal: number;
  bonus: number;
  score: number;
  last: boolean;
}

export interface GameSummary {
  score: number;
  levelsCleared: number;
  totalLevels: number;
  deaths: number;
  time: number;
}

export type EngineEvent =
  | { type: "hud"; hud: HudState }
  | { type: "levelstart"; info: LevelInfo }
  | { type: "death"; quip: string; cause: string }
  | { type: "clear"; stats: ClearStats }
  | { type: "over"; summary: GameSummary }
  | { type: "attract" }
  | { type: "paused"; paused: boolean };

