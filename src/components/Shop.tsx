import { useState } from "react";
import {
  BUFFS,
  CHARGE_COST,
  CHARGE_MAX,
  SKINS,
  buyBuff,
  buyCharge,
  buySkin,
  equipSkin,
  loadShop,
  type BuffKind,
  type ShopState,
  type SkinId,
} from "@/game/shop";

type Tab = "chars" | "buffs";

export default function Shop({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<ShopState>(() => loadShop());
  const [tab, setTab] = useState<Tab>("chars");
  const [flash, setFlash] = useState<string | null>(null);

  const refresh = () => setS(loadShop());
  const notify = (msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(null), 1400);
  };

  const onSkin = (id: SkinId) => {
    if (s.owned.includes(id)) {
      equipSkin(id);
      notify("Equipped!");
    } else if (buySkin(id)) notify("Unlocked! 🎉");
    else notify("Not enough points");
    refresh();
  };

  const onBuff = (kind: BuffKind) => {
    if (s[kind] >= BUFFS[kind].max) return;
    notify(buyBuff(kind) ? "Upgraded! ⬆" : "Not enough points");
    refresh();
  };

  const onCharge = () => {
    notify(buyCharge() ? "Second Chance acquired" : s.charges >= CHARGE_MAX ? "Stock full" : "Not enough points");
    refresh();
  };

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/65 p-3 backdrop-blur-sm">
      <div className="animate-pop-in panel flex max-h-[96dvh] w-full max-w-2xl flex-col p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="title-flame font-display text-3xl leading-none">SHOP</h2>
            <p className="mt-1 text-[11px] font-bold text-white/50">Spend the points you earn in-game</p>
          </div>
          <div className="rounded-xl border border-lime-300/40 bg-lime-400/10 px-3 py-1.5 text-right">
            <div className="text-[10px] font-extrabold tracking-widest text-white/50">WALLET</div>
            <div className="font-display text-xl tabular-nums text-lime-300">🪙 {s.wallet.toLocaleString()}</div>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          {(["chars", "buffs"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`font-display flex-1 rounded-xl px-3 py-2 text-sm tracking-wider transition ${
                tab === t ? "btn-primary text-white" : "btn-ghost text-white/70"
              }`}
            >
              {t === "chars" ? "CHARACTERS" : "BUFFS & ITEMS"}
            </button>
          ))}
        </div>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === "chars" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {SKINS.map((k) => {
                const owned = s.owned.includes(k.id);
                const equipped = s.equipped === k.id;
                const canAfford = s.wallet >= k.cost;
                return (
                  <div key={k.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="relative h-14 w-14 shrink-0 rounded-2xl shadow-lg"
                        style={{
                          background: `linear-gradient(180deg, ${k.body[0]}, ${k.body[1]} 55%, ${k.body[2]})`,
                          boxShadow: `0 0 0 2px ${k.outline}, 0 8px 22px ${k.body[1]}66`,
                        }}
                      >
                        <span
                          className="absolute -top-2 left-1.5 h-3 w-3 rotate-[-20deg] rounded-sm"
                          style={{ background: k.horn, boxShadow: `0 0 0 1.5px ${k.body[2]}` }}
                        />
                        <span
                          className="absolute -top-2 right-1.5 h-3 w-3 rotate-[20deg] rounded-sm"
                          style={{ background: k.horn, boxShadow: `0 0 0 1.5px ${k.body[2]}` }}
                        />
                        <span className="absolute left-3 top-5 h-2.5 w-2.5 rounded-full bg-white" />
                        <span className="absolute right-3 top-5 h-2.5 w-2.5 rounded-full bg-white" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-sm leading-tight">{k.name}</div>
                        <div className="text-[11px] font-bold text-white/55">{k.blurb}</div>
                      </div>
                    </div>
                    <button
                      disabled={equipped || (!owned && !canAfford)}
                      onClick={() => onSkin(k.id)}
                      className={`font-display mt-3 w-full rounded-lg px-3 py-2 text-xs tracking-wider transition disabled:opacity-60 ${
                        equipped ? "bg-lime-400/20 text-lime-200 border border-lime-300/40" : owned ? "btn-ghost text-white" : canAfford ? "btn-primary text-white" : "btn-ghost text-white/40"
                      }`}
                    >
                      {equipped ? "✔ EQUIPPED" : owned ? "EQUIP" : `UNLOCK · 🪙 ${k.cost.toLocaleString()}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "buffs" && (
            <div className="space-y-3">
              {(Object.keys(BUFFS) as BuffKind[]).map((kind) => {
                const def = BUFFS[kind];
                const lvl = s[kind];
                const maxed = lvl >= def.max;
                const cost = maxed ? 0 : def.costs[lvl];
                const can = !maxed && s.wallet >= cost;
                return (
                  <div key={kind} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-sm">{def.name}</div>
                      <div className="text-[11px] font-bold text-white/55">{def.blurb}</div>
                      <div className="mt-1.5 flex gap-1">
                        {Array.from({ length: def.max }).map((_, i) => (
                          <span
                            key={i}
                            className={`h-2 w-7 rounded-full ${i < lvl ? "bg-lime-300" : "bg-white/15"}`}
                          />
                        ))}
                      </div>
                    </div>
                    <button
                      disabled={!can}
                      onClick={() => onBuff(kind)}
                      className={`font-display shrink-0 rounded-lg px-3 py-2 text-xs tracking-wider transition disabled:opacity-50 ${
                        can ? "btn-primary text-white" : "btn-ghost text-white/50"
                      }`}
                    >
                      {maxed ? "MAXED" : `UPGRADE · 🪙 ${cost.toLocaleString()}`}
                    </button>
                  </div>
                );
              })}

              <div className="flex items-center gap-3 rounded-xl border border-lime-300/30 bg-lime-400/5 p-3">
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm">Second Chance</div>
                  <div className="text-[11px] font-bold text-white/55">
                    Survive one ordinary death (not bombs or fake doors). Stock: {s.charges}/{CHARGE_MAX}
                  </div>
                </div>
                <button
                  disabled={s.charges >= CHARGE_MAX || s.wallet < CHARGE_COST}
                  onClick={onCharge}
                  className="font-display shrink-0 rounded-lg btn-primary px-3 py-2 text-xs tracking-wider text-white disabled:opacity-50"
                >
                  {s.charges >= CHARGE_MAX ? "FULL" : `BUY · 🪙 ${CHARGE_COST}`}
                </button>
              </div>
            </div>
          )}
        </div>

        {flash && (
          <div className="animate-toast-in mt-3 self-center rounded-full border border-lime-300/50 bg-black/70 px-4 py-1.5 text-xs font-black text-lime-200">
            {flash}
          </div>
        )}

        <button className="btn-ghost font-display mt-4 w-full rounded-xl px-6 py-3 text-sm text-white" onClick={onClose}>
          BACK
        </button>
      </div>
    </div>
  );
}
