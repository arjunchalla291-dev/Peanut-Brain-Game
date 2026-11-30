export interface ScoreEntry {
  score: number;
  levels: number;
  deaths: number;
  date: string;
}

const KEY = "peanutbrain_scores_v1";
// pre-rename save slot, read once so existing players keep their records
const LEGACY_KEY = "leveldevil_scores_v1";
const MAX = 5;

export function loadScores(): ScoreEntry[] {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e) => e && typeof e.score === "number" && typeof e.levels === "number",
    ) as ScoreEntry[];
  } catch {
    return [];
  }
}

export function addScore(entry: ScoreEntry): { list: ScoreEntry[]; rank: number } {
  const list = loadScores();
  list.push(entry);
  list.sort((a, b) => b.score - a.score || a.deaths - b.deaths || a.date.localeCompare(b.date));
  const trimmed = list.slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
  const rank = trimmed.findIndex(
    (e) => e.date === entry.date && e.score === entry.score && e.levels === entry.levels,
  );
  return { list: trimmed, rank };
}

export function bestScore(): number {
  const list = loadScores();
  return list.length > 0 ? list[0].score : 0;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
