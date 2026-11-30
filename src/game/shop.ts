// Persistent shop: points earned in-run go into a wallet; spend it on
// characters (cosmetic + tiny perks) and buffs (gameplay upgrades).

export type SkinId = "pink" | "frost" | "gold" | "toxic";

export interface Skin {
  id: SkinId;
  name: string;
  cost: number;
  body: [string, string, string];
  horn: string;
  tail: string;
  outline: string;
  blurb: string;
}

export const SKINS: Skin[] = [
  { id: "pink", name: "Neon Imp", cost: 0, body: ["#ff8ad0", "#ff2e88", "#b0105a"], horn: "#b6ff3b", tail: "#ff2e88", outline: "#3a0422", blurb: "The original troublemaker." },
  { id: "frost", name: "Frost Fiend", cost: 400, body: ["#e0fbff", "#22d3ee", "#0e7490"], horn: "#ffffff", tail: "#67e8f9", outline: "#082f49", blurb: "Slides a little. Lands a lot." },
  { id: "gold", name: "Golden Sinner", cost: 1500, body: ["#fff3a3", "#facc15", "#a16207"], horn: "#fff7cc", tail: "#fde047", outline: "#422006", blurb: "Expensive. Obviously." },
  { id: "toxic", name: "Toxic Toad", cost: 4000, body: ["#d9ff6b", "#84cc16", "#3f6212"], horn: "#ecfccb", tail: "#a3e635", outline: "#1a2e05", blurb: "Bounces higher. Smells like victory." },
];

export const BUFFS = {
  jump: { name: "Hyper Hops", blurb: "+8% jump height per level", max: 3, costs: [300, 800, 1600] },
  feather: { name: "Feather Feet", blurb: "Longer coyote time & jump buffer", max: 3, costs: [250, 600, 1200] },
  magnet: { name: "Star Magnet", blurb: "Stars are pulled toward you", max: 2, costs: [500, 1200] },
} as const;
export type BuffKind = keyof typeof BUFFS;

export const CHARGE_COST = 350;
export const CHARGE_MAX = 5;
const MAGNET_RADIUS = [0, 60, 120];

export interface ShopState {
  wallet: number;
  earned: number;
  owned: SkinId[];
  equipped: SkinId;
  jump: number;
  feather: number;
  magnet: number;
  charges: number;
}

const KEY = "peanutbrain_shop_v1";
// pre-rename save slot, read once so wallet and unlocks carry over
const LEGACY_KEY = "leveldevil_shop_v1";
const DEFAULT: ShopState = {
  wallet: 0,
  earned: 0,
  owned: ["pink"],
  equipped: "pink",
  jump: 0,
  feather: 0,
  magnet: 0,
  charges: 0,
};

export function loadShop(): ShopState {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    if (!raw) return { ...DEFAULT, owned: [...DEFAULT.owned] };
    const p = JSON.parse(raw) as Partial<ShopState>;
    const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? Math.max(0, Math.floor(v)) : d);
    const owned = Array.isArray(p.owned)
      ? (p.owned.filter((id) => SKINS.some((s) => s.id === id)) as SkinId[])
      : [];
    if (!owned.includes("pink")) owned.unshift("pink");
    const equipped = owned.includes(p.equipped as SkinId) ? (p.equipped as SkinId) : "pink";
    return {
      wallet: num(p.wallet, 0),
      earned: num(p.earned, 0),
      owned,
      equipped,
      jump: Math.min(BUFFS.jump.max, num(p.jump, 0)),
      feather: Math.min(BUFFS.feather.max, num(p.feather, 0)),
      magnet: Math.min(BUFFS.magnet.max, num(p.magnet, 0)),
      charges: Math.min(CHARGE_MAX, num(p.charges, 0)),
    };
  } catch {
    return { ...DEFAULT, owned: [...DEFAULT.owned] };
  }
}

function save(s: ShopState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Called by the engine every time points are scored. */
export function addPoints(n: number) {
  if (n <= 0) return;
  const s = loadShop();
  s.wallet += Math.round(n);
  s.earned += Math.round(n);
  save(s);
}

export function buySkin(id: SkinId): boolean {
  const s = loadShop();
  const skin = SKINS.find((k) => k.id === id);
  if (!skin || s.owned.includes(id) || s.wallet < skin.cost) return false;
  s.wallet -= skin.cost;
  s.owned.push(id);
  s.equipped = id;
  save(s);
  return true;
}

export function equipSkin(id: SkinId): boolean {
  const s = loadShop();
  if (!s.owned.includes(id)) return false;
  s.equipped = id;
  save(s);
  return true;
}

export function buyBuff(kind: BuffKind): boolean {
  const s = loadShop();
  const def = BUFFS[kind];
  const lvl = s[kind];
  if (lvl >= def.max) return false;
  const cost = def.costs[lvl];
  if (s.wallet < cost) return false;
  s.wallet -= cost;
  s[kind] = lvl + 1;
  save(s);
  return true;
}

export function buyCharge(): boolean {
  const s = loadShop();
  if (s.charges >= CHARGE_MAX || s.wallet < CHARGE_COST) return false;
  s.wallet -= CHARGE_COST;
  s.charges++;
  save(s);
  return true;
}

/** Spends one Second Chance. Returns the remaining count. */
export function consumeCharge(): number {
  const s = loadShop();
  if (s.charges <= 0) return 0;
  s.charges--;
  save(s);
  return s.charges;
}

export interface Loadout {
  skin: Skin;
  jumpMul: number;
  coyote: number;
  magnet: number;
  charges: number;
}

export function getLoadout(): Loadout {
  const s = loadShop();
  const skin = SKINS.find((k) => k.id === s.equipped) ?? SKINS[0];
  return {
    skin,
    jumpMul: 1 + 0.08 * s.jump,
    coyote: 0.04 * s.feather,
    magnet: MAGNET_RADIUS[s.magnet],
    charges: s.charges,
  };
}
