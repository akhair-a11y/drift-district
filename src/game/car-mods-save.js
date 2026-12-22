/*
  Online plan 35.5 (A-owncar): mods and paint saved to your registered car (PLAN.md "Cars you own": "Mods and paint
  done at the existing customization shop are saved to the car").

  Signed in, in your registered car out (owned-cars.js own.out), the work you do at Ayan Autos is kept on the server's
  row for that car (worker/vehicles.js, look = { col, mods }), so taking it out again (35.3) or calling it (35.4)
  brings it back exactly as you left it, plates and all:
  - Paid work (a respray, rims, neon, nitro, a finish, tint, spoiler or an engine / brakes / handling level): the
    purchase itself names the car (shop-buy.js garagePress -> buy(..., { id, trip, val })). The server checks that it's
    your car out and the item is real BEFORE it charges, and writes the mod to the row in the same step as the charge.
    A paid level can't reach the row any other way.
  - Free changes (what's fitted, STOCK, neon OFF, no nitro, a lower level): the car's whole look goes to
    /api/car/mods; the server keeps it only if every difference is one the shop gives for free.
  - Any other car (a street car, a car you stole) changes only that car, as before. Guests: nothing new, no call.
  Hooks: startCarMods from car-register.js stepCarRegister; garagePress in shop-buy.js calls tag / free / refused, and
  waits for idle (free saves still on their way) before a paid press, so saves and purchases reach the server in order.
  Gate: check:carmods.
*/
import { car } from "./04-vehicles.js";
import { dropOut, own, ownedCall, ownedSigned, refreshCars } from "./owned-cars.js";
import { setGarageHooks } from "./shop-buy.js";

// the garage buttons that change the car's look or tune (GarageMenu.jsx -> 17-garage-style.js garageApi)
export const MOD_FNS = ["paint", "rim", "neon", "finish", "tint", "spoiler", "engine", "brakes", "handling", "nitro"];
const COLOUR_FNS = ["paint", "rim", "neon"];
export const modsSt = { started: false, saves: 0, tags: 0, refused: 0, last: null };

// the look the server keeps for a car (worker/vehicles.js cleanLook)
export function lookOf(v) {
  const m = (v && v.mods) || {};
  return {
    col: v ? v.col : 0,
    mods: { engine: m.engine | 0, brakes: m.brakes | 0, handling: m.handling | 0, finish: m.finish | 0, tint: m.tint | 0,
      spoiler: m.spoiler | 0, nitro: !!m.nitro, rim: m.rim ?? null, neon: m.neon ?? null },
  };
}
// your registered car out, when it's the car in the shop
function outHere() {
  const o = own.out;
  return ownedSigned() && o && o.v === car ? o : null;
}
// a paid press: the purchase names the car (or null: a plain purchase for a car that isn't yours registered)
export function modTag(fn, arg) {
  if (!MOD_FNS.includes(fn)) return null;
  const o = outHere();
  if (!o) return null;
  modsSt.tags++;
  return COLOUR_FNS.includes(fn) ? { id: o.id, trip: o.trip, val: arg } : { id: o.id, trip: o.trip };
}
// a free press: send the whole look (the server keeps it only if nothing in it needs paying for)
// Saves go one at a time, in press order, each with the car's look as it is when it's sent. Two in flight at once can
// reach the server in either order (each waits on its own token check), and an older look landing last is refused
// (a tint or finish put back looks unpaid) or, worse, undoes what came after it (a lower level, nitro off).
let queue = Promise.resolve();
export const modsIdle = () => queue;
export function modFree(fn) {
  if (!MOD_FNS.includes(fn) || !outHere()) return Promise.resolve(null);
  const p = queue.then(() => {
    const o = outHere();
    if (!o) return null;
    return ownedCall("/api/car/mods", { id: o.id, trip: o.trip, look: lookOf(o.v) }).then((r) => {
      modsSt.last = r;
      if (r && r.ok) modsSt.saves++;
      else if (r && r.home && own.out === o) { dropOut(true); refreshCars(); }   // the server has it somewhere else
      return r;
    });
  });
  queue = p.catch(() => null);
  return p;
}
// a tagged purchase the server refused because that car isn't your car out any more: from now on it's a plain car
export function modRefused(r) {
  modsSt.refused++; modsSt.last = r;
  if (r && r.home && own.out && own.out.v === car) { dropOut(true); refreshCars(); }
}
export function startCarMods() {
  if (modsSt.started) return;
  modsSt.started = true;
  setGarageHooks({ tag: modTag, free: modFree, refused: modRefused, idle: modsIdle });
}
