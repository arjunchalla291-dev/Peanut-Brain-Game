// Persisted "current run" so players can quit and continue later
// (essential on mobile, where sessions are short).
export interface SavedRun {
  levelIndex: number;
  score: number;
  deaths: number;
  time: number;
  savedAt: string;
}

const KEY = "peanutbrain_run_v1";
// pre-rename save slot, read once so an in-progress run carries over
const LEGACY_KEY = "leveldevil_run_v1";

export function loadRun(totalLevels: number): SavedRun | null {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as Partial<SavedRun>;
    if (
      typeof r.levelIndex !== "number" ||
      r.levelIndex < 1 ||
      r.levelIndex >= totalLevels ||
      typeof r.score !== "number"
    )
      return null;
    return {
      levelIndex: Math.floor(r.levelIndex),
      score: r.score,
      deaths: typeof r.deaths === "number" ? r.deaths : 0,
      time: typeof r.time === "number" ? r.time : 0,
      savedAt: typeof r.savedAt === "string" ? r.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveRun(run: SavedRun) {
  try {
    localStorage.setItem(KEY, JSON.stringify(run));
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearRun() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
