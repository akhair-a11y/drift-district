/*
  Online plan stage 31.4: the player's save on the server (one row per account in `saves`).

  What a save holds (everything is checked and clamped here; unknown keys are dropped):
    pos      { x, y, z, h }  last position on foot or in a vehicle (h = heading), and mode "foot" | "drive"
    out      true when outdoors (stage 32.3 uses it with `at` and `stars` to decide where you spawn)
    hp, armor          0-100
    stars              wanted level 0-5
    weapons  { id: [mag, res] }  weapons carried (36.1: on load, worker/world.js keeps only guns the player owns
                                 on the server, worker/prices.js keepOwned, plus melee)
    look, cfg          the Style Studio look and the settings/controls, as the game keeps them (small JSON)
    at                 server time of the save (set here, never from the browser)
  Saves come every 30 s and when the page closes. Two saves closer than SAVE_GAP ms are answered "wait" and dropped,
  except a closing save (final: true).
*/
export const SAVE = { maxBody: 12000, maxPart: 4000, maxWeapons: 40, gap: 5000, world: 5000 };

const num = (v, lo, hi, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const smallJson = (v) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  try { const s = JSON.stringify(v); return s.length <= SAVE.maxPart ? JSON.parse(s) : undefined; } catch { return undefined; }
};

export function cleanSave(d) {
  if (!d || typeof d !== "object") return null;
  const out = {};
  if (d.pos && typeof d.pos === "object") {
    out.pos = { x: num(d.pos.x, -SAVE.world, SAVE.world), y: num(d.pos.y, -200, 2000), z: num(d.pos.z, -SAVE.world, SAVE.world), h: num(d.pos.h, -100, 100) };
    out.mode = d.mode === "drive" ? "drive" : "foot";
  }
  out.out = d.out !== false;
  out.hp = num(d.hp, 0, 100, 100);
  out.armor = num(d.armor, 0, 100, 0);
  out.stars = Math.round(num(d.stars, 0, 5, 0));
  if (d.weapons && typeof d.weapons === "object") {
    out.weapons = {};
    for (const [id, v] of Object.entries(d.weapons).slice(0, SAVE.maxWeapons)) {
      if (!/^[a-z0-9_]{1,24}$/.test(id)) continue;
      const a = Array.isArray(v) ? v : [];
      out.weapons[id] = [Math.round(num(a[0], 0, 9999)), Math.round(num(a[1], 0, 99999))];
    }
  }
  const look = smallJson(d.look), cfg = smallJson(d.cfg);
  if (look) out.look = look;
  if (cfg) out.cfg = cfg;
  return out;
}

export class Saves {
  constructor(sql, now = () => Date.now()) { this.sql = sql; this.now = now; }
  load(userId) {
    const r = this.sql.exec("SELECT data, updated FROM saves WHERE user_id = ?", userId).toArray()[0];
    if (!r) return null;
    try { return { ...JSON.parse(r.data), at: r.updated }; } catch { return null; }
  }
  save(userId, data, final = false) {
    const clean = cleanSave(data);
    if (!clean) return { ok: false, error: "bad save" };
    const prev = this.sql.exec("SELECT updated FROM saves WHERE user_id = ?", userId).toArray()[0];
    const t = this.now();
    if (prev && !final && t - prev.updated < SAVE.gap) return { ok: false, wait: true };
    const text = JSON.stringify(clean);
    if (text.length > SAVE.maxBody) return { ok: false, error: "save too big" };
    this.sql.exec("INSERT INTO saves (user_id, data, updated) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated = excluded.updated", userId, text, t);
    return { ok: true, at: t };
  }
}
