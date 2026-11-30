import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GameCanvas from "@/components/GameCanvas";
import type { GameEngine } from "@/game/engine";
import type { ClearStats, EngineEvent, GameSummary, HudState, LevelInfo } from "@/game/types";
import { addScore, fmtDate, loadScores, type ScoreEntry } from "@/game/scores";
import { LEVELS } from "@/game/levels";
import { loadRun, type SavedRun } from "@/game/progress";
import { exitApp, initNative, isNative, tryLockLandscape } from "@/platform/native";
import Shop from "@/components/Shop";
import { loadShop } from "@/game/shop";

type Screen = "menu" | "playing" | "paused" | "clear" | "over";

const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, "0")}`;
};

function DevilIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden>
      <path d="M14 22 L8 6 L24 14 Z" fill="#fde68a" stroke="#92400e" strokeWidth="2" strokeLinejoin="round" />
      <path d="M50 22 L56 6 L40 14 Z" fill="#fde68a" stroke="#92400e" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="32" cy="36" r="22" fill="#ef4444" stroke="#450a0a" strokeWidth="3" />
      <circle cx="24" cy="32" r="4.5" fill="#fff" />
      <circle cx="40" cy="32" r="4.5" fill="#fff" />
      <circle cx="25" cy="33" r="2" fill="#1e293b" />
      <circle cx="41" cy="33" r="2" fill="#1e293b" />
      <path d="M24 44 Q32 51 40 44" stroke="#450a0a" strokeWidth="3" strokeLinecap="round" />
      <path d="M10 40 Q2 36 6 28" stroke="#b91c1c" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M6 28 L2 22 L10 24 Z" fill="#ef4444" />
    </svg>
  );
}

function HighScores({ scores, highlightFirst }: { scores: ScoreEntry[]; highlightFirst?: boolean }) {
  return (
    <div>
      <h3 className="font-display text-xs tracking-widest text-pink-300 mb-2">HIGH SCORES</h3>
      {scores.length === 0 ? (
        <p className="text-white/40 text-sm">No runs yet. Somebody has to go first.</p>
      ) : (
        <ol className="space-y-1">
          {scores.map((s, i) => (
            <li
              key={i}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm ${
                highlightFirst && i === 0
                  ? "bg-pink-500/25 border border-pink-400/50"
                  : "bg-white/5 border border-transparent"
              }`}
            >
              <span className="font-black text-white/70 w-6 shrink-0">#{i + 1}</span>
              <span className="font-black text-pink-300 tabular-nums">{s.score.toLocaleString()}</span>
              <span className="text-white/45 text-xs ml-auto whitespace-nowrap">
                {s.levels} lv · 💀 {s.deaths}
              </span>
              <span className="text-white/30 text-xs w-12 text-right">{fmtDate(s.date)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-center">
      <div className="text-[10px] font-extrabold tracking-widest text-white/40">{label}</div>
      <div className={`text-lg font-black tabular-nums ${accent ? "text-pink-300" : "text-white"}`}>{value}</div>
    </div>
  );
}

function TouchButton({
  onDown,
  onUp,
  big,
  label,
  children,
}: {
  onDown: () => void;
  onUp: () => void;
  big?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`touch-btn ${big ? "big" : ""}`}
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        onDown();
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        onUp();
      }}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      onPointerLeave={onUp}
      // touch fallback (idempotent with pointer events; page scroll is already
      // blocked by `touch-action: none` on body and React registers touch
      // handlers as passive, so no preventDefault here)
      onTouchStart={onDown}
      onTouchEnd={onUp}
      onTouchCancel={onUp}
      // mouse fallback for browsers without pointer events
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        onDown();
      }}
      onMouseUp={onUp}
      onMouseLeave={onUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export default function App() {
  const engineRef = useRef<GameEngine | null>(null);
  const [screen, setScreen] = useState<Screen>("menu");
  const [hud, setHud] = useState<HudState | null>(null);
  const [banner, setBanner] = useState<LevelInfo | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [clearStats, setClearStats] = useState<ClearStats | null>(null);
  const [summary, setSummary] = useState<GameSummary | null>(null);
  const [scores, setScores] = useState<ScoreEntry[]>(() => loadScores());
  const [newHigh, setNewHigh] = useState(false);
  const [saved, setSaved] = useState<SavedRun | null>(() => loadRun(LEVELS.length));
  const bannerTimer = useRef(0);
  const toastTimer = useRef(0);
  const screenRef = useRef<Screen>("menu");
  screenRef.current = screen;
  const [shopOpen, setShopOpen] = useState(false);
  const shopOpenRef = useRef(false);
  shopOpenRef.current = shopOpen;
  const [wallet, setWallet] = useState(() => loadShop().wallet);
  // refresh the wallet whenever the menu is shown (points are earned during runs)
  useEffect(() => {
    if (screen === "menu") setWallet(loadShop().wallet);
  }, [screen, shopOpen]);

  const onEvent = useCallback((e: EngineEvent) => {
    switch (e.type) {
      case "hud":
        setHud(e.hud);
        break;
      case "levelstart":
        setScreen("playing");
        setSaved(loadRun(LEVELS.length));
        setBanner(e.info);
        window.clearTimeout(bannerTimer.current);
        bannerTimer.current = window.setTimeout(() => setBanner(null), 2600);
        break;
      case "death":
        setToast(e.quip);
        window.clearTimeout(toastTimer.current);
        // longer roasts stay on screen longer so they can be read
        toastTimer.current = window.setTimeout(() => setToast(null), Math.min(3400, 1500 + e.quip.length * 35));
        break;
      case "clear":
        setClearStats(e.stats);
        setScreen("clear");
        break;
      case "over": {
        setSummary(e.summary);
        setScreen("over");
        const entry: ScoreEntry = {
          score: e.summary.score,
          levels: e.summary.levelsCleared,
          deaths: e.summary.deaths,
          date: new Date().toISOString(),
        };
        const { list, rank } = addScore(entry);
        setScores(list);
        setNewHigh(rank === 0);
        setSaved(null);
        break;
      }
      case "attract":
        setScreen("menu");
        setBanner(null);
        setSaved(loadRun(LEVELS.length));
        break;
      case "paused":
        setScreen(e.paused ? "paused" : "playing");
        break;
    }
  }, []);

  useEffect(() => () => {
    window.clearTimeout(bannerTimer.current);
    window.clearTimeout(toastTimer.current);
  }, []);

  // Android: hardware back button + auto-pause when backgrounded.
  useEffect(() => {
    tryLockLandscape();
    return initNative({
      onBack: () => {
        if (shopOpenRef.current) {
          setShopOpen(false);
          return;
        }
        const e = engineRef.current;
        if (!e) return;
        switch (screenRef.current) {
          case "playing":
            e.setPaused(true);
            break;
          case "paused":
            e.setPaused(false);
            break;
          case "clear":
          case "over":
            e.toAttract();
            break;
          case "menu":
            exitApp();
            break;
        }
      },
      onBackground: () => engineRef.current?.setPaused(true),
    });
  }, []);

  const eng = () => engineRef.current;
  const act = (fn: (e: GameEngine) => void) => {
    const e = eng();
    if (!e) return;
    e.ensureAudio();
    fn(e);
  };

  const isTouch = useMemo(
    () =>
      isNative ||
      (typeof window !== "undefined" &&
        (window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window)),
    [],
  );

  const showHud = hud !== null && screen !== "menu";

  return (
    <div
      className="relative h-[100dvh] w-full overflow-hidden bg-[#04121a] text-white"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={() => eng()?.ensureAudio()}
    >
      <GameCanvas engineRef={engineRef} onEvent={onEvent} />

      {/* ---------- HUD ---------- */}
      {showHud && (
        <div className="safe-x pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2 sm:p-3">
          <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3 py-1.5 text-xs font-black backdrop-blur">
            <span className="text-pink-400">LV {hud.levelIndex + 1}</span>
            <span className="text-white/30">/{hud.levelTotal}</span>
            <span className="hidden text-white/70 sm:inline">· {hud.levelName}</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="rounded-full border border-white/10 bg-black/45 px-2.5 py-1.5 text-xs font-black tabular-nums backdrop-blur">
              ⭐ {hud.stars}/{hud.starsTotal}
            </span>
            <span className="hidden rounded-full border border-white/10 bg-black/45 px-2.5 py-1.5 text-xs font-black tabular-nums backdrop-blur sm:inline">
              💀 {hud.deaths}
            </span>
            <span className="hidden rounded-full border border-white/10 bg-black/45 px-2.5 py-1.5 text-xs font-black tabular-nums backdrop-blur md:inline">
              ⏱ {fmtTime(hud.levelTime)}
            </span>
            <span className="rounded-full border border-pink-400/30 bg-black/45 px-2.5 py-1.5 text-xs font-black tabular-nums text-pink-300 backdrop-blur">
              💰 {hud.score.toLocaleString()}
            </span>
            <button
              className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/45 text-sm backdrop-blur transition hover:bg-white/15"
              onClick={() => act((e) => e.toggleMute())}
              aria-label="Mute"
            >
              {hud.muted ? "🔇" : "🔊"}
            </button>
            {(screen === "playing" || screen === "paused") && (
              <button
                className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/45 text-sm backdrop-blur transition hover:bg-white/15"
                onClick={() => act((e) => e.togglePause())}
                aria-label="Pause"
              >
                ⏸
              </button>
            )}
          </div>
        </div>
      )}

      {/* ---------- level banner ---------- */}
      {banner && screen === "playing" && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-4">
          <div key={banner.index} className="animate-banner-in panel max-w-lg px-6 py-4 text-center">
            <div className="font-display text-2xl text-pink-400 sm:text-3xl">
              LEVEL {banner.index + 1}
            </div>
            <div className="font-display text-lg text-white">{banner.name}</div>
            <div className="mt-1 text-xs font-bold text-white/60 sm:text-sm">{banner.tip}</div>
          </div>
        </div>
      )}

      {/* ---------- death toast ---------- */}
      {toast && screen === "playing" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-28 z-20 flex justify-center px-4 sm:bottom-24">
          <div key={toast} className="animate-toast-in rounded-full border border-red-500/40 bg-red-950/80 px-5 py-2 text-sm font-black text-red-200 shadow-lg shadow-red-900/40">
            {toast}
          </div>
        </div>
      )}

      {/* ---------- touch controls ---------- */}
      {isTouch && screen === "playing" && (
        <div className="safe-x pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto flex gap-3">
            <TouchButton
              label="Move left"
              onDown={() => eng()?.setTouch({ left: true })}
              onUp={() => eng()?.setTouch({ left: false })}
            >
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 5 L8 12 L15 19" />
              </svg>
            </TouchButton>
            <TouchButton
              label="Move right"
              onDown={() => eng()?.setTouch({ right: true })}
              onUp={() => eng()?.setTouch({ right: false })}
            >
              <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5 L16 12 L9 19" />
              </svg>
            </TouchButton>
          </div>
          <div className="pointer-events-auto">
            <TouchButton
              big
              label="Jump"
              onDown={() => eng()?.setTouch({ jump: true })}
              onUp={() => eng()?.setTouch({ jump: false })}
            >
              <svg viewBox="0 0 24 24" className="h-9 w-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 19 V6 M6 11 L12 5 L18 11" />
              </svg>
            </TouchButton>
          </div>
        </div>
      )}

      {/* ---------- shop ---------- */}
      {shopOpen && <Shop onClose={() => setShopOpen(false)} />}

      {/* ---------- menu ---------- */}
      {screen === "menu" && (
        <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/45 p-4">
          <div className="animate-pop-in panel w-full max-w-lg p-6 sm:p-8">
            <div className="flex flex-col items-center text-center">
              <DevilIcon className="animate-floaty h-20 w-20 drop-shadow-[0_6px_18px_rgba(239,68,68,0.5)]" />
              <h1 className="title-flame font-display mt-2 text-5xl leading-none sm:text-6xl">PEANUT BRAIN</h1>
              <p className="mt-3 text-sm font-bold text-white/60">
                {LEVELS.length} levels. 0 mercy. One peanut-sized brain against the whole underworld.
              </p>
              {saved ? (
                <>
                  <button
                    className="btn-primary font-display mt-6 rounded-2xl px-10 py-4 text-2xl tracking-wider text-white"
                    onClick={() => act((e) => e.startCampaign(true))}
                  >
                    ▶ CONTINUE
                    <span className="ml-2 text-sm text-white/70">LV {saved.levelIndex + 1}</span>
                  </button>
                  <div className="mt-2 text-[11px] font-bold text-white/45">
                    {saved.score.toLocaleString()} pts · 💀 {saved.deaths} · {fmtTime(saved.time)}
                  </div>
                  <button
                    className="btn-ghost font-display mt-3 rounded-xl px-6 py-2.5 text-sm text-white"
                    onClick={() => act((e) => e.startCampaign(false))}
                  >
                    NEW GAME
                  </button>
                </>
              ) : (
                <button
                  className="btn-primary font-display mt-6 rounded-2xl px-12 py-4 text-2xl tracking-wider text-white"
                  onClick={() => act((e) => e.startCampaign(false))}
                >
                  ▶ PLAY
                </button>
              )}
              {scores.length > 0 && (
                <div className="mt-3 text-xs font-black tracking-widest text-pink-300/80">
                  BEST: {scores[0].score.toLocaleString()} PTS
                </div>
              )}
              <button
                className="btn-ghost font-display mt-3 flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm text-white"
                onClick={() => act(() => setShopOpen(true))}
              >
                🛒 SHOP <span className="rounded-full bg-lime-400/20 px-2 py-0.5 text-xs text-lime-200">🪙 {wallet.toLocaleString()}</span>
              </button>
              {isNative && (
                <button
                  className="mt-3 text-xs font-extrabold tracking-widest text-white/40 transition hover:text-white/70"
                  onClick={() => exitApp()}
                >
                  EXIT GAME
                </button>
              )}
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <h3 className="font-display text-xs tracking-widest text-pink-300 mb-2">HOW TO PLAY</h3>
                <ul className="space-y-1.5 text-xs font-bold text-white/70">
                  <li>
                    <span className="kbd">←</span> <span className="kbd">→</span> or <span className="kbd">A</span>{" "}
                    <span className="kbd">D</span> move
                  </li>
                  <li>
                    <span className="kbd">Space</span> / <span className="kbd">W</span> / <span className="kbd">↑</span> /{" "}
                    <span className="kbd">Z</span> jump
                  </li>
                  <li>
                    <span className="kbd">R</span> restart level · <span className="kbd">P</span> pause ·{" "}
                    <span className="kbd">M</span> mute
                  </li>
                  <li className="text-white/45">📱 Touch: on-screen buttons</li>
                </ul>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <HighScores scores={scores} />
              </div>
            </div>
            <p className="mt-4 text-center text-[11px] font-bold text-white/35">
              Death is cheap. Restart is instant. Your peanut brain will recover.
            </p>
          </div>
        </div>
      )}

      {/* ---------- pause ---------- */}
      {screen === "paused" && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="animate-pop-in panel w-full max-w-sm p-6 text-center sm:p-8">
            <h2 className="title-flame font-display text-4xl">PAUSED</h2>
            <p className="mt-2 text-xs font-bold text-white/50">
              {hud ? `Level ${hud.levelIndex + 1} — ${hud.levelName}` : ""}
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                className="btn-primary font-display rounded-xl px-6 py-3 text-lg text-white"
                onClick={() => act((e) => e.setPaused(false))}
              >
                RESUME <span className="text-white/60 text-sm">(Esc)</span>
              </button>
              <button
                className="btn-ghost font-display rounded-xl px-6 py-3 text-sm text-white"
                onClick={() => act((e) => e.restartLevel())}
              >
                RESTART LEVEL <span className="text-white/40 text-xs">(R)</span>
              </button>
              <button
                className="btn-ghost font-display rounded-xl px-6 py-3 text-sm text-white"
                onClick={() => act((e) => e.toAttract())}
              >
                QUIT TO MENU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- level clear ---------- */}
      {screen === "clear" && clearStats && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[3px]">
          <div className="animate-pop-in panel w-full max-w-md p-6 text-center sm:p-8">
            <div className="font-display text-4xl text-green-400 drop-shadow-[0_4px_18px_rgba(74,222,128,0.4)]">
              LEVEL CLEAR!
            </div>
            <div className="mt-1 font-display text-sm text-white/70">{clearStats.name}</div>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="TIME" value={fmtTime(clearStats.time)} />
              <Stat label="DEATHS" value={String(clearStats.deaths)} />
              <Stat label="STARS" value={`${clearStats.stars}/${clearStats.starsTotal}`} />
              <Stat label="BONUS" value={`+${clearStats.bonus}`} accent />
            </div>
            <div className="mt-4 rounded-xl border border-pink-400/30 bg-pink-500/10 px-4 py-2">
              <span className="text-xs font-extrabold tracking-widest text-white/50">TOTAL SCORE </span>
              <span className="font-display text-2xl text-pink-300 tabular-nums">
                {clearStats.score.toLocaleString()}
              </span>
            </div>
            <button
              className="btn-primary font-display mt-6 w-full rounded-xl px-6 py-3.5 text-lg text-white"
              onClick={() => act((e) => e.nextLevel())}
            >
              {clearStats.last ? "FINISH 🏁" : "NEXT LEVEL ▶"} <span className="text-white/60 text-xs">(Enter)</span>
            </button>
          </div>
        </div>
      )}

      {/* ---------- run complete ---------- */}
      {screen === "over" && summary && (
        <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm">
          <div className="animate-pop-in panel w-full max-w-md p-6 text-center sm:p-8">
            <DevilIcon className="animate-floaty mx-auto h-16 w-16" />
            <h2 className="title-flame font-display mt-2 text-4xl sm:text-5xl">PEANUT BRAIN PREVAILS!</h2>
            <p className="mt-1 text-xs font-bold text-white/50">100 levels. We're as surprised as you are.</p>
            {newHigh && (
              <div className="animate-pop-in mx-auto mt-3 w-fit rounded-full border border-yellow-300/60 bg-yellow-400/20 px-4 py-1 text-xs font-black tracking-widest text-yellow-200">
                ★ NEW HIGH SCORE ★
              </div>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="SCORE" value={summary.score.toLocaleString()} accent />
              <Stat label="LEVELS" value={`${summary.levelsCleared}/${summary.totalLevels}`} />
              <Stat label="DEATHS" value={String(summary.deaths)} />
              <Stat label="TIME" value={fmtTime(summary.time)} />
            </div>
            <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-left">
              <HighScores scores={scores} highlightFirst={newHigh} />
            </div>
            <div className="mt-6 flex gap-3">
              <button
                className="btn-primary font-display flex-1 rounded-xl px-6 py-3 text-lg text-white"
                onClick={() => act((e) => e.startCampaign(false))}
              >
                PLAY AGAIN
              </button>
              <button
                className="btn-ghost font-display rounded-xl px-6 py-3 text-sm text-white"
                onClick={() => act((e) => e.toAttract())}
              >
                MENU
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
