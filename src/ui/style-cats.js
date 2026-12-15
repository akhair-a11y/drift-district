// SWEENEY JEANS clothing menu: the categories and their rows, and the keyboard rules (no React here, so
// check:stylemenu can drive it headless). Layout idea from game clothing menus: categories down the side, a list of
// items with pictures, moving through the list tries each one on, ENTER keeps it, ESC puts back what you had.
import { DEFAULT_LOOK, LOOK_SWATCH } from "../config.js";
import { mhLook, MH_BY_SLOT, MH_OPTIONAL } from "../game/base-body.js";

// row kinds: choice (an item: moving onto it tries it on), swatch (colours, LEFT / RIGHT), cycle (a few options,
// LEFT / RIGHT), slider (0..1, LEFT / RIGHT by 5 %), action (ENTER runs it), text (the back print), head (a title)
const mh = (l, patch) => ({ ...l, mh: { ...mhLook(l), ...patch } });
const choice = (label, get, val, apply, extra = {}) => ({ kind: "choice", label, on: (l) => get(l) === val, apply, ...extra });
const swatch = (label, k) => ({ kind: "swatch", label, key: k, opts: LOOK_SWATCH[k], get: (l) => l[k], set: (l, v) => ({ ...l, [k]: v }) });
const cycle = (label, opts, get, set) => ({ kind: "cycle", label, opts, get, set });
const slider = (label, k) => ({ kind: "slider", label, get: (l) => mhLook(l)[k], set: (l, v) => mh(l, { [k]: v }) });
const head = (label) => ({ kind: "head", label });

export const MH_PRESETS = [["LEAN", { mus: 0.3, fat: 0.2 }], ["AVERAGE", { mus: 0.5, fat: 0.5 }], ["ATHLETIC", { mus: 0.85, fat: 0.3 }],
  ["CURVY", { mus: 0.4, fat: 0.75, chest: 0.85, hips: 0.8, butt: 0.85 }], ["HEAVY", { mus: 0.4, fat: 1 }], ["STRONGMAN", { mus: 1, fat: 0.85 }]];
export function randomLook(l, r = Math.random) {
  const pick = (slot, opt) => { const a = (MH_BY_SLOT[slot] || []).map((it) => it.id); return opt && r() < 0.6 ? "none" : a[Math.floor(r() * a.length)] || "none"; };
  const p = { mus: r(), fat: r() * 0.9, chest: 0.4 + r() * 0.6, hips: 0.3 + r() * 0.7, butt: 0.3 + r() * 0.7 };
  for (const slot of ["hair", "outfit", "shoes", "hat", "glasses", "ears", "neck", "wrist", "ankle", "bag", "brows"]) p[slot] = pick(slot, MH_OPTIONAL.has(slot));
  const sw = (k) => LOOK_SWATCH[k][Math.floor(r() * LOOK_SWATCH[k].length)];
  return { ...mh(l, p), skin: sw("skin"), hair: sw("hair"), eyes: sw("eyes") };
}
// a free item's row: its picture is public/chars/thumbs/<slot>__<id>.webp (rendered from the fitted piece)
export const thumbOf = (slot, id) => `chars/thumbs/${slot}__${id}.webp`;
const items = (slot, noneLabel) => [
  ...(noneLabel ? [choice(noneLabel, (l) => mhLook(l)[slot], "none", (l) => mh(l, { [slot]: "none" }), { slot, id: "none" })] : []),
  ...(MH_BY_SLOT[slot] || []).map((it) => choice(it.name.toUpperCase(), (l) => mhLook(l)[slot], it.id, (l) => mh(l, { [slot]: it.id }), { slot, id: it.id, thumb: thumbOf(slot, it.id) })),
];
const MODELS = [["new", "NEW"], ["classic", "CLASSIC"], ["base", "BASE"]];
const modelRow = (cfg, setCfg) => cycle("CHARACTER MODEL", MODELS, () => (cfg && cfg.charModel) || "new", (l, v) => { if (setCfg) setCfg((c) => ({ ...c, charModel: v })); return l; });
const gender = cycle("BODY", [["m", "MALE"], ["f", "FEMALE"]], (l) => l.gender || "m", (l, v) => ({ ...l, gender: v }));

// the camera goes to the part you're dressing (see previewFocus in 21-graphics.js)
export function buildCats(look, cfg, setCfg) {
  const base = !!cfg && cfg.charModel === "base";
  const g = (look.gender || "m") === "f" ? "f" : "m";
  if (base) return [
    { id: "body", label: "BODY", focus: "full", rows: [
      modelRow(cfg, setCfg), gender,
      cycle("SHAPE", [["", "CUSTOM"], ...MH_PRESETS.map(([t]) => [t, t])], (l) => { const o = mhLook(l); const p = MH_PRESETS.find(([, v]) => Object.entries(v).every(([k, x]) => Math.abs(o[k] - x) < 0.01)); return p ? p[0] : ""; },
        (l, v) => { const p = MH_PRESETS.find(([t]) => t === v); return p ? mh(l, p[1]) : l; }),
      slider("MUSCLE", "mus"), slider("FAT", "fat"), ...(g === "f" ? [slider("CHEST", "chest")] : []), slider("HIPS", "hips"), slider("BUTT", "butt"),
      swatch("SKIN TONE", "skin"), swatch("EYE COLOUR", "eyes"),
      { kind: "action", label: "RANDOMIZE EVERYTHING", run: (l) => randomLook(l) },
    ] },
    { id: "hair", label: "HAIR", focus: "head", rows: [swatch("HAIR COLOUR", "hair"), ...items("hair", "SHAVED")] },
    { id: "brows", label: "BROWS", focus: "head", rows: [swatch("COLOUR (WITH THE HAIR)", "hair"), ...items("brows")] },
    { id: "outfit", label: "OUTFITS", focus: "full", rows: items("outfit") },
    { id: "shoes", label: "SHOES", focus: "feet", rows: items("shoes") },
    { id: "hat", label: "HATS", focus: "head", rows: items("hat", "NO HAT") },
    { id: "glasses", label: "GLASSES", focus: "head", rows: items("glasses", "NO GLASSES") },
    { id: "jewel", label: "JEWELRY", focus: "head", rows: [
      head("EARRINGS & EARWEAR"), ...items("ears", "NO EARRINGS").map((r) => ({ ...r, focus: "head" })),
      head("NECKLACES"), ...items("neck", "NO NECKLACE").map((r) => ({ ...r, focus: "head" })),
      head("BRACELETS & RINGS"), ...items("wrist", "NO BRACELET").map((r) => ({ ...r, focus: "torso" })),
      head("ANKLETS"), ...items("ankle", "NO ANKLET").map((r) => ({ ...r, focus: "feet" })),
    ] },
    { id: "bag", label: "BAGS", focus: "full", rows: items("bag", "NO BAG") },
    { id: "reset", label: "RESET", focus: "full", rows: [{ kind: "action", label: "BACK TO THE DEFAULT LOOK", run: () => ({ ...DEFAULT_LOOK }) }] },
  ];
  const top = look.topType || "tee";
  const pick = (k, list) => list.map(([v, t]) => choice(t, (l) => l[k] || list[0][0], v, (l) => ({ ...l, [k]: v })));
  return [
    { id: "body", label: "BODY", focus: "full", rows: [modelRow(cfg, setCfg), gender,
      cycle("BUILD", [["skinny", "SKINNY"], ["fat", "FAT"], ["muscular", "MUSCULAR"], ["fatmus", "FAT + MUSCULAR"]], (l) => l.build || "skinny", (l, v) => ({ ...l, build: v })),
      swatch("SKIN TONE", "skin"), swatch("EYE COLOUR", "eyes")] },
    { id: "hair", label: "HAIR", focus: "head", rows: [swatch("HAIR COLOUR", "hair"),
      ...pick("style", [["short", "SHORT"], ["buzz", "BUZZ"], ["sidepart", "SIDE PART"], ["long", "LONG"], ["wavy", "LONG WAVY"], ["bob", "BOB"], ["pony", "PONYTAIL"], ["bun", "BUN"], ["braids", "BRAIDS"], ["curly", "CURLY"], ["spiky", "SPIKY"], ["mohawk", "MOHAWK"], ["afro", "AFRO"], ["bald", "SHAVED"]]),
      head("FACIAL HAIR"), ...pick("facial", [["none", "CLEAN"], ["stubble", "STUBBLE"], ["mustache", "MUSTACHE"], ["goatee", "GOATEE"], ["beard", "BEARD"], ["full", "BEARD + MUSTACHE"]])] },
    { id: "tops", label: "TOPS", focus: "torso", rows: [swatch(top === "jacket" ? "T-SHIRT UNDER THE JACKET" : top === "hoodie" ? "HOODIE COLOUR" : "SHIRT COLOUR", "top"),
      ...(top === "jacket" ? [swatch("JACKET COLOUR", "jacket")] : []),
      ...pick("topType", [["tee", "T-SHIRT"], ["polo", "POLO"], ["shirt", "BUTTON SHIRT"], ["long", "LONG SLEEVE"], ["tank", "TANK TOP"], ["hoodie", "HOODIE"], ["jacket", "JACKET OVER TEE"]])] },
    { id: "bottoms", label: "BOTTOMS", focus: "legs", rows: [swatch("COLOUR", "bot"), ...pick("botType", [["pants", "JEANS"], ["joggers", "JOGGERS"], ["shorts", "SHORTS"]])] },
    { id: "shoes", label: "SHOES", focus: "feet", rows: [swatch("COLOUR", "shoe"), ...pick("shoeType", [["sneakers", "SNEAKERS"], ["boots", "BOOTS"]])] },
    { id: "hats", label: "HATS & GLASSES", focus: "head", rows: [...((look.hat || "none") !== "none" ? [swatch("HAT COLOUR", "hatCol")] : []),
      cycle("SUNGLASSES", [[false, "OFF"], [true, "ON"]], (l) => !!l.shades, (l, v) => ({ ...l, shades: v })),
      ...pick("hat", [["none", "NO HAT"], ["cap", "CAP"], ["beanie", "BEANIE"], ["beret", "BERET"], ["headband", "HEADBAND"]])] },
    { id: "print", label: "BACK PRINT", focus: "back", rows: [{ kind: "text", label: "PRINT ON YOUR BACK (2 LINES MAX)", key: "back" }] },
    { id: "reset", label: "RESET", focus: "full", rows: [{ kind: "action", label: "BACK TO THE DEFAULT LOOK", run: () => ({ ...DEFAULT_LOOK }) }] },
  ];
}
export const canStop = (r) => r && r.kind !== "head";
export const rowFocus = (cat, r) => (r && r.focus) || cat.focus;

// keyboard: state { col: "cats" | "items", cat, row, kept } (kept = the look before you started trying things on in
// this list). Returns { st, look, handled, close }: handled false lets the game have the key (ESC on the category
// list leaves the shop as before).
export function navKey(st0, key, look, cats) {
  const st = { ...st0 };
  const cat = cats[Math.min(st.cat, cats.length - 1)];
  const rows = cat.rows;
  const step = (d) => { let i = st.row; for (let n = 0; n < rows.length; n++) { i = (i + d + rows.length) % rows.length; if (canStop(rows[i])) return i; } return st.row; };
  if (st.col === "cats") {
    if (key === "ArrowUp" || key === "KeyW") { st.cat = (st.cat - 1 + cats.length) % cats.length; return { st, look, handled: true }; }
    if (key === "ArrowDown" || key === "KeyS") { st.cat = (st.cat + 1) % cats.length; return { st, look, handled: true }; }
    if (key === "Enter" || key === "ArrowRight" || key === "KeyD" || key === "Space") {
      st.col = "items"; st.kept = look; st.row = 0; if (!canStop(rows[0])) st.row = step(1);
      const on = rows.findIndex((x) => x.kind === "choice" && x.on(look));   // land on what you're wearing, if it's in this list
      if (on >= 0) st.row = on;
      return { st, look, handled: true };
    }
    return { st, look, handled: false };
  }
  const r = rows[st.row];
  if (key === "ArrowUp" || key === "KeyW" || key === "ArrowDown" || key === "KeyS") {
    st.row = step(key === "ArrowUp" || key === "KeyW" ? -1 : 1);
    const n = rows[st.row];
    return { st, look: n && n.kind === "choice" ? n.apply(look) : look, handled: true };   // moving onto an item tries it on
  }
  const lr = key === "ArrowLeft" || key === "KeyA" ? -1 : key === "ArrowRight" || key === "KeyD" ? 1 : 0;
  if (lr && r && (r.kind === "swatch" || r.kind === "cycle")) {
    const vals = r.kind === "swatch" ? r.opts : r.opts.map((o) => o[0]);
    const i = vals.findIndex((v) => v === r.get(look));
    const nl = r.set(look, vals[(Math.max(0, i) + lr + vals.length) % vals.length]);
    st.kept = { ...st.kept, ...diffKeys(look, nl) };   // a colour or a body setting is kept straight away
    return { st, look: nl, handled: true };
  }
  if (lr && r && r.kind === "slider") {
    const nl = r.set(look, Math.min(1, Math.max(0, Math.round((r.get(look) + lr * 0.05) * 100) / 100)));
    st.kept = { ...st.kept, ...diffKeys(look, nl) };
    return { st, look: nl, handled: true };
  }
  if (key === "Enter" || key === "Space") {
    if (r && r.kind === "action") { const nl = r.run(look); st.kept = nl; return { st, look: nl, handled: true }; }
    if (r && r.kind === "choice") { const nl = r.apply(look); st.kept = nl; return { st, look: nl, handled: true }; }
    return { st, look, handled: true };
  }
  if (key === "Escape" || key === "Backspace" || (lr < 0 && r && r.kind === "choice")) {
    st.col = "cats";
    return { st, look: st.kept || look, handled: true };   // put back what you had before trying things on
  }
  return { st, look, handled: false };
}
function diffKeys(a, b) { const o = {}; for (const k of Object.keys(b)) if (a[k] !== b[k]) o[k] = b[k]; return o; }
