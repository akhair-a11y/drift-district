// Fills each ordinary city block with buildings from city-designs.js, by district:
//  Downtown: office towers, glass towers, hotels, apartment and shop podiums.
//  Midtown: shop fronts, cafes and restaurants, convenience stores, apartments, low offices, parking garages.
//  Sunset Heights: houses on their own lots (lawns, driveways, garages, fences), some modern houses.
//  The Docks: warehouses with loading docks, container yards, trailers.
// A block (34 m) is cut into 1, 2 or 4 lots inside a 3 m border, so the sidewalk loop stays clear.
import { flat, frame, kitLift, noFrame, setChunkAt, streetMode } from "./city-kit.js";
import { addTree as addTree0 } from "./01-city-layout.js";
let LIFT = 0;   // stage 27: a landmark on a raised pad (the new map's hill sites): its trees stand on the pad too
const addTree = (x, z, s = 1, y = 0) => addTree0(x, z, s, y + LIFT);
import * as D from "./city-designs.js";
import { gridOpen } from "./road-net.js";

const INSET = 3, INNER = 34 - 2 * INSET;   // 28 m of buildable block
// city random numbers: its own seed, so the city is the same for every player
let s = 20261213;
export const crnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
export function resetCityRng() { s = 20261213; }
// the new city (world-build.js) seeds each block and lot from its own number, so the build order changes nothing
export function seedCityRng(n) { s = 1 + (Math.abs(Math.floor(n)) % 2147483645); }
const rr = (a, b) => a + crnd() * (b - a);
const pick = (a) => a[Math.floor(crnd() * a.length)];
const SHOPS = ["ARCADE", "IRON GYM", "NOODLE BAR", "SLICE PIZZA", "TACO STOP", "DINER", "LAUNDRY", "PHARMACY", "24/7 MART", "CAFE NINE", "STARLIGHT CINEMA"];

// lots: [local centre x, z from the block centre, w, d, r (quarter turns: 0 faces +z, 1 +x, 2 -z, 3 -x)]
function lots(kind) {
  const h = INNER / 4 + 0.25, q = (INNER - 1) / 2;   // quad centre offset 7.25, quad size 13.5
  if (kind === 1) return [[0, 0, INNER - 4, INNER - 4, Math.floor(crnd() * 4)]];
  if (kind === 2) {
    const alongX = crnd() < 0.5;   // halves facing the +z / -z streets, or +x / -x
    return alongX ? [[0, h + 0.25, INNER, q, 0], [0, -h - 0.25, INNER, q, 2]] : [[h + 0.25, 0, INNER, q, 1], [-h - 0.25, 0, INNER, q, 3]];
  }
  const out = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const faceX = crnd() < 0.5;
    out.push([sx * (h + 0.25), sz * (h + 0.25), q, q, faceX ? (sx > 0 ? 1 : 3) : (sz > 0 ? 0 : 2)]);
  }
  return out;
}
const SHOP_ID = () => D.SIGN_ID_OF(pick(SHOPS));

// landmark blocks ("bi,bj"): a whole-block design (frame at the block centre, r = which street its front faces),
// or fixed lots; label = name on the full map
export const LANDMARKS = {
  "7,6": { label: "CENTRAL PLAZA", r: 0, build: () => D.plaza(addTree) },
  "6,7": { label: "HOTEL ALTAIR", lots: () => [[0, 7.5, INNER, 13.5, 0, (lot) => D.hotel(lot, { h: 58, roof: "terrace" })], [0, -7.5, INNER, 13.5, 2, (lot) => D.bank(lot)]] },
  "5,8": { label: "PARKING", r: 0, build: () => D.driveGarage() },   // drivable garage (stage 19.1)
  "8,6": { label: "CONSTRUCTION SITE", r: 1, build: () => D.construction() },
  "4,7": { label: "SUNDOWN MALL", r: 2, build: () => D.mall() },
  "5,4": { label: "AUTO MALL", r: 1, build: () => D.dealership() },
  "9,5": { label: "GAS", r: 0, build: () => D.gasStation() },
  "8,9": { label: "COURTS", r: 3, build: () => D.courtsPark(addTree) },
  "1,12": { label: "MANSION", r: 1, build: () => D.mansion(addTree) },
  "12,1": { label: "FREIGHT YARD", r: 0, build: () => D.freightYard(CONTAINERS) },
};

// paths, benches and lamps on an existing park block (the pond and trees come from 02-city-build.js)
export function parkBlock(cx, cz, buildings) {
  D.designCtx(crnd, "park", buildings);
  setChunkAt(cx, cz);
  frame(cx, cz, 0);
  D.parkPaths();
  curbs("park", cx, cz);
}

// street details on the four curb strips of a block (city-designs.js curbEdge)
function curbs(kind, cx, cz) {
  streetMode(true);
  [[0, 17], [17, 0], [0, -17], [-17, 0]].forEach(([ex, ez], r) => { frame(cx + ex, cz + ez, r); D.curbEdge(kind); });
  streetMode(false);
  noFrame();
}

// a stop line on the right-hand approach lane before every intersection's crossing
export function stopLines(roadPos, N, ROAD) {
  const d0 = ROAD / 2 + 3.2;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = roadPos[i], z = roadPos[j];
    setChunkAt(x, z);
    if (gridOpen(i, j, i, j - 1)) flat("paint", x - ROAD / 2 + 0.4, z - d0 - 0.45, x - 0.3, z - d0, 0.034, 0xf2f2f2);       // northbound (from -z): right is -x
    if (gridOpen(i, j, i, j + 1)) flat("paint", x + 0.3, z + d0, x + ROAD / 2 - 0.4, z + d0 + 0.45, 0.034, 0xf2f2f2);       // southbound: right is +x
    if (gridOpen(i, j, i - 1, j)) flat("paint", x - d0 - 0.45, z + 0.3, x - d0, z + ROAD / 2 - 0.4, 0.034, 0xf2f2f2);       // eastbound (from -x): right is +z
    if (gridOpen(i, j, i + 1, j)) flat("paint", x + d0, z - ROAD / 2 + 0.4, x + d0 + 0.45, z - 0.3, 0.034, 0xf2f2f2);       // westbound: right is -z
  }
}

// stage 19.2: Downtown towers whose roofs you can reach by lift (block: [lot number, kind]); the design reads
// lot.roof (glass towers do helipad and mech roofs). check:roofs fails if one of these stops being a glass tower.
const ROOFS = { "7,7": [0, "helipad"], "7,8": [0, "helipad"], "7,5": [0, "mech"] };
// opt (stage 27 new map): r turns a landmark to face its road, y lifts a landmark onto its pad
export function fillBlock(zone, cx, cz, buildings, key = "", opt = {}) {
  D.designCtx(crnd, zone, buildings);
  setChunkAt(cx, cz);
  const roofAt = ROOFS[key];   // stage 19.2: which lot of this block gets a roof you can reach
  let lotN = 0;
  const place = (L, fn) => { frame(cx + L[0], cz + L[1], L[4]); const roof = roofAt && roofAt[0] === lotN++ ? roofAt[1] : null; fn({ w: L[2], d: L[3], roof }); };
  const lm = LANDMARKS[key];
  if (lm) {
    const r0 = opt.r === undefined ? lm.r || 0 : opt.r, dr = opt.r === undefined ? 0 : opt.r - (lm.r || 0);
    LIFT = opt.y || 0; kitLift(LIFT);
    if (lm.build) { frame(cx, cz, r0); lm.build(); }
    else for (const L of lm.lots()) {   // fixed lots, turned with the block when the new map turns it
      const [lx, lz] = [[L[0], L[1]], [L[1], -L[0]], [-L[0], -L[1]], [-L[1], L[0]]][((dr % 4) + 4) % 4];
      frame(cx + lx, cz + lz, (L[4] + dr + 4) % 4); L[5]({ w: L[2], d: L[3] });
    }
    curbs(key === "8,6" ? "construction" : "landmark", cx, cz);
    LIFT = 0;
    return;
  }
  if (roofAt && opt.y !== undefined) {   // stage 27 new map: the tower with the reachable roof is always built (the old map's draw put one there)
    LIFT = opt.y || 0; kitLift(LIFT);
    place(lots(1)[0], (lot) => D.glassTower(lot, { h: roofAt[1] === "mech" ? rr(80, 100) : key === "7,7" ? 108 : 69 }));
    curbs(zone, cx, cz);
    LIFT = 0; kitLift(0);
    return;
  }
  if (zone === "downtown") {
    const u = crnd();
    if (u < 0.25) place(lots(1)[0], (lot) => (crnd() < 0.5 ? D.glassTower(lot, { h: rr(75, 118) }) : D.officeTower(lot, { h: rr(70, 115), sign: crnd() < 0.4 ? D.SIGN_ID_OF("MERIDIAN OFFICES") : null })));
    else if (u < 0.55) for (const L of lots(2)) place(L, (lot) => {
      const v = crnd();
      if (v < 0.35) D.officeTower(lot, { h: rr(30, 85) });
      else if (v < 0.6) D.glassTower(lot, { h: rr(45, 95) });
      else if (v < 0.75) D.hotel(lot, { h: rr(40, 70) });
      else if (v < 0.9) D.apartment(lot, { floors: Math.round(rr(7, 12)), shop: SHOP_ID() });
      else D.storefront(lot, { floors: 3, sign: SHOP_ID() });
    });
    else for (const L of lots(4)) place(L, (lot) => {
      const v = crnd();
      if (v < 0.06) return;
      if (v < 0.45) D.officeTower(lot, { h: crnd() < 0.5 ? rr(35, 80) : rr(18, 40) });
      else if (v < 0.62) D.glassTower(lot, { h: rr(40, 85) });
      else if (v < 0.82) D.storefront(lot, { floors: Math.round(rr(3, 5)), sign: SHOP_ID() });
      else D.apartment(lot, { floors: Math.round(rr(6, 11)), shop: crnd() < 0.5 ? SHOP_ID() : null });
    });
  } else if (zone === "midtown") {
    if (crnd() < 0.2) for (const L of lots(2)) place(L, (lot) => {
      const v = crnd();
      if (v < 0.3) D.parkingGarage(lot);
      else if (v < 0.65) D.apartment(lot, { shop: crnd() < 0.6 ? SHOP_ID() : null });
      else D.storefront(lot, { sign: SHOP_ID() });
    });
    else for (const L of lots(4)) place(L, (lot) => {
      const v = crnd();
      if (v < 0.06) return;
      if (v < 0.42) D.storefront(lot, { sign: SHOP_ID() });
      else if (v < 0.56) D.cafe(lot);
      else if (v < 0.64) D.convenience(lot);
      else if (v < 0.88) D.apartment(lot, { shop: crnd() < 0.4 ? SHOP_ID() : null });
      else D.officeTower(lot, { h: rr(16, 32) });
    });
  } else if (zone === "suburb") {
    for (const L of lots(4)) place(L, (lot) => {
      const v = crnd();
      if (v < 0.04) return;
      if (v < 0.8) D.house(lot); else D.modernHouse(lot);
    });
  } else if (zone === "industrial") {
    const L2 = lots(2);
    place(L2[0], (lot) => D.warehouse(lot, { h: rr(8, 13) }));
    place(L2[1], (lot) => (crnd() < 0.5 ? D.warehouse(lot, { h: rr(7, 11), trailers: 2 }) : containerYard(lot)));
  }
  curbs(zone, cx, cz);
}
const CONTAINERS = [0xb5442f, 0x2f6fb5, 0xd18c2c, 0x3f8a5a, 0x8a8f96, 0x6a3a7a];
function containerYard(lot) {
  const { w, d } = lot;
  for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
    if (crnd() < 0.2) continue;
    const x = -w / 2 + 3.6 + k * 6.6, z = -d / 2 + 2 + r * 3.2;
    const n = 1 + Math.floor(crnd() * 3);
    let rect;
    for (let l = 0; l < n; l++) rect = D.container(x, l * 2.6, z, true, pick(CONTAINERS));
    D.solid(rect[0], rect[1], rect[2], rect[3], rect[4], false);
  }
  D.trailer(-w / 2 + 7, d / 2 - 3, true);
}
