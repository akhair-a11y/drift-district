/*
  Online plan 34.1: every home a player can own (PLAN.md "Houses and properties"). One list, read by the server
  (worker/property.js: prices, owners, buy/sell) and by the game (doors, signs, interiors in 34.2, vault room 34.5).

  kind   motel (free, everyone, private copy) | apartment (private copy, anyone) |
         house, villa, mansion (one owner each: "guarded", raidable from stage 39)
  slots  garage: car slots (35) · locker: weapon slots (36) · vault: cash cap in $ (null = no limit; 0 = none)
  where  which built plots the door goes to (areas, plot types, which one largest-first; `shared` apartments share a
         building door; `wider` = types to fall back to anywhere). resolveDoors() places them once the world is built.
         `fixed`: an island home (41.3): its door and plot are the island's own (FIXED_PLOTS), not a built plot.
  Names are original. Prices and slots are the plan's first pass (balanced in stage 40).
*/
export const KINDS = {
  motel: { label: "Motel room", private: true, guarded: false, guards: 0 },
  apartment: { label: "Apartment", private: true, guarded: false, guards: 0 },
  house: { label: "Guarded house", private: false, guarded: true, guards: 4 },
  villa: { label: "Guarded villa", private: false, guarded: true, guards: 6 },
  mansion: { label: "Landmark mansion", private: false, guarded: true, guards: 8 },
};
export const MAX_GUARDED = 2;   // a player holds at most 2 guarded homes at once

const P = (id, name, kind, price, garage, locker, vault, where) => ({ id, name, kind, price, garage, locker, vault, where });
export const PROPERTIES = [
  P("motel", "Starlite Motor Inn, room 6", "motel", 0, 1, 2, 0, { areas: ["sunset"], types: ["cottage"], pick: 0 }),
  // apartments: private copies, anyone can own each one
  P("apt-ridge-1", "Eastridge Court 1A", "apartment", 40000, 2, 4, 20000, { areas: ["eastridge"], types: ["townrow"], pick: 0, shared: true }),
  P("apt-ridge-2", "Eastridge Court 2C", "apartment", 48000, 2, 4, 20000, { areas: ["eastridge"], types: ["townrow"], pick: 0, shared: true }),
  P("apt-ridge-3", "Ridgeview Flats 4B", "apartment", 55000, 2, 4, 20000, { areas: ["eastridge"], types: ["townrow"], pick: 0, shared: true }),
  P("apt-ridge-4", "Ridgeview Flats 7A", "apartment", 64000, 2, 4, 20000, { areas: ["eastridge"], types: ["townrow"], pick: 0, shared: true }),
  P("apt-sunset-1", "Sunset Row 12", "apartment", 76000, 2, 4, 20000, { areas: ["sunset"], types: ["townrow"], pick: 0, shared: true }),
  P("apt-sunset-2", "Sunset Row 30", "apartment", 90000, 2, 4, 20000, { areas: ["sunset"], types: ["townrow"], pick: 0, shared: true }),
  // guarded houses: one owner each
  P("house-orchard", "Orchard Lane house", "house", 150000, 4, 6, 250000, { areas: ["sunset"], types: ["home", "homeL"], pick: 0 }),
  P("house-willow", "Willow Bend house", "house", 185000, 4, 6, 250000, { areas: ["sunset"], types: ["home", "homeL"], pick: 1 }),
  P("house-pine", "Pine Hollow house", "house", 220000, 4, 6, 250000, { areas: ["sunset"], types: ["home", "homeL"], pick: 2 }),
  P("house-bayview", "Bayview house", "house", 260000, 4, 6, 250000, { areas: ["sunset"], types: ["home", "homeL"], pick: 3 }),
  P("house-ridge", "Ridge Road house", "house", 300000, 4, 6, 250000, { areas: ["eastridge", "sunset"], types: ["home", "homeL", "house"], pick: 0 }),
  P("house-crest", "Crestline house", "house", 350000, 4, 6, 250000, { areas: ["sunset"], types: ["home", "homeL"], pick: 4 }),
  // villas and mansions up on Vista Ridge
  P("villa-cedar", "Cedar Terrace villa", "villa", 500000, 6, 8, 1000000, { areas: ["vista"], types: ["villa"], pick: 0, wider: ["house"] }),
  P("villa-halcyon", "Halcyon Point villa", "villa", 700000, 6, 8, 1000000, { areas: ["vista"], types: ["villa"], pick: 0, wider: ["house"] }),
  P("villa-summit", "Summit Drive villa", "villa", 900000, 6, 8, 1000000, { areas: ["vista"], types: ["villa"], pick: 0, wider: ["house"] }),
  // online plan 41.3: the villa on Coral Key, reached only by boat or helicopter (its door on the island: isles/coral-key.js)
  P("villa-coral", "Coral Key villa", "villa", 750000, 6, 8, 1000000, { areas: ["coralkey"], types: ["island"], pick: 0, fixed: "coral-key" }),
  P("mansion-vista", "Vista Ridge mansion", "mansion", 1500000, 10, 12, null, { areas: ["vista"], types: ["villa"], pick: 0, wider: ["house"] }),
  P("mansion-crown", "Crown Hill mansion", "mansion", 1500000, 10, 12, null, { areas: ["vista"], types: ["villa"], pick: 0, wider: ["house"] }),
];
export const PROPERTY = Object.fromEntries(PROPERTIES.map((p) => [p.id, p]));
export const isGuarded = (p) => !!(p && KINDS[p.kind] && KINDS[p.kind].guarded);

/* ---------------- doors (client only: needs the built world) ---------------- */
let doors = null;
// island homes' plots (41.3): Coral Key's villa compound (isles/coral-key.js: centre (40, 780), the villa's walled
// courtyard 34 x 30 m round local (-40, 12), its entry door on the east wall facing +x). Pure numbers: no import.
export const FIXED_PLOTS = {
  "coral-key": Object.freeze({ x: 0, z: 792, w: 30, d: 34, face: [1, 0], type: "island", area: "coralkey", island: "coral-key", door: Object.freeze({ x: 17.6, z: 792 }) }),
};
// Plots to put doors on, from what stage 29.2 built (dense-residential.js RES): `lots` (new plots: type home, homeL,
// cottage, townrow, villa) and `wraps` (stage 27 houses with gardens: type "house"). Each has a centre, a depth and a
// face vector toward its road. A door sits a step out from the front edge.
export function plotsFrom(RES) {
  const out = [];
  for (const L of (RES && RES.lots) || []) if (L.type !== "play" && L.face) out.push({ x: L.x, z: L.z, w: L.w, d: L.d, face: L.face, type: L.type, area: L.area, src: L });
  for (const Q of (RES && RES.wraps) || []) if (Q.p && Q.p.face) out.push({ x: Q.p.x, z: Q.p.z, w: Q.p.w, d: Q.p.d, face: Q.p.face, type: Q.type === "townrow" ? "townrow" : "house", area: Q.area || Q.p.district, src: Q });
  return out;
}
// Map id -> { x, z, h, plot }. Mansions choose first, then villas, houses, apartments and the motel. A property takes
// the `pick`-th largest free plot of its types in its areas; failing that (the map has few villas) the largest free
// plot of its `wider` types anywhere. Apartments are private copies: `shared` ones use one building's door.
export function resolveDoors(plots) {
  const taken = new Set(), out = new Map(), sharedDoor = new Map();
  const rank = { mansion: 0, villa: 1, house: 2, apartment: 3, motel: 4 };
  const order = [...PROPERTIES].sort((a, b) => rank[a.kind] - rank[b.kind] || b.price - a.price);
  const big = (a, b) => (b.w * b.d) - (a.w * a.d) || a.x - b.x || a.z - b.z;
  for (const p of order) {
    const W = p.where, key = W.areas.join() + "|" + W.types.join();
    if (W.fixed) {   // an island home: the island's own door (on the island, reached by boat or helicopter)
      const F = FIXED_PLOTS[W.fixed];
      if (F) out.set(p.id, { x: F.door.x, z: F.door.z, h: Math.atan2(F.face[0], F.face[1]), plot: F });
      continue;
    }
    let P = W.shared ? sharedDoor.get(key) : null;
    if (!P) {
      const pool = plots.filter((q) => W.areas.includes(q.area) && W.types.includes(q.type) && !taken.has(q)).sort(big);
      P = pool[Math.min(W.pick, pool.length - 1)];
      if (!P && W.wider) P = plots.filter((q) => W.wider.includes(q.type) && !taken.has(q)).sort(big)[0];
      if (!P) continue;
      taken.add(P);
      if (W.shared) sharedDoor.set(key, P);
    }
    const [fx, fz] = P.face, n = Math.hypot(fx, fz) || 1, half = (P.d || 10) / 2 + 0.8;
    out.set(p.id, { x: P.x + (fx / n) * half, z: P.z + (fz / n) * half, h: Math.atan2(fx, fz), plot: P });
  }
  doors = out;
  return out;
}
export const doorOf = (id) => (doors ? doors.get(id) || null : null);
