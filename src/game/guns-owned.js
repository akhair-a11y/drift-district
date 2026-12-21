/*
  Online plan 36.1: the guns a signed-in player owns, as the server last said (worker/prices.js armory, table
  owned_weapons). Kept tiny on purpose (it imports only account.js) so the gun shop, the save and the shop-buy code
  can all read it without pulling in each other.

  - setOwnedGuns(list) is called with the server's list: from /api/load (save.js), after a gun is bought
    (shop-buy.js buy()) and from /api/guns (fetchOwnedGuns). Listeners (gunshop.js) then put the inventory right:
    guns you don't own are taken away, owned guns you don't carry are given back.
  - ownsGun(id): the server says you own it (always false for a guest: guests don't own, they take for free).
  - ownedKnown(): the list has arrived since this sign-in.
  - 36.3 lockers (worker/lockers.js, src/game/locker.js): setStoredGuns(list) with the guns kept in one of your home
    lockers (from /api/load in save.js, and every locker answer). inLocker(id): it's in a locker; ownedFree(id): yours
    and not in a locker (the gun shop hands back, the respawn kit gives and the carry limit puts away only these; a
    carried copy of a gun that sits in your locker is a pickup, not yours).
  Signing out (or in as someone else) forgets the list.
*/
import { account, onAccount } from "./account.js";

export const ownedGuns = { known: false, ids: new Set(), user: null, stored: new Set() };
const subs = new Set();
export function onOwnedGuns(fn) { subs.add(fn); return () => subs.delete(fn); }
export const signedIn = () => account.state === "signed";
export const ownsGun = (id) => signedIn() && ownedGuns.known && ownedGuns.ids.has(id);
export const ownedKnown = () => signedIn() && ownedGuns.known;
export const inLocker = (id) => signedIn() && ownedGuns.stored.has(id);
export const ownedFree = (id) => ownsGun(id) && !inLocker(id);

export function setOwnedGuns(list) {
  if (!Array.isArray(list) || !signedIn()) return;
  ownedGuns.ids = new Set(list.filter((x) => typeof x === "string"));
  ownedGuns.known = true;
  ownedGuns.user = account.name;
  for (const fn of subs) { try { fn(ownedGuns); } catch (e) { /* one listener can't stop the rest */ } }
}
// 36.3: the guns in your lockers (call before setOwnedGuns when both come together, so its listeners see both)
export function setStoredGuns(list) {
  if (!Array.isArray(list) || !signedIn()) return;
  const next = new Set(list.filter((x) => typeof x === "string"));
  const same = next.size === ownedGuns.stored.size && [...next].every((x) => ownedGuns.stored.has(x));
  ownedGuns.stored = next;
  if (!same && ownedGuns.known) for (const fn of subs) { try { fn(ownedGuns); } catch (e) { /* ignore */ } }
}
export function forgetOwnedGuns() {
  const had = ownedGuns.known;
  ownedGuns.known = false; ownedGuns.ids = new Set(); ownedGuns.user = null; ownedGuns.stored = new Set();
  if (had) for (const fn of subs) { try { fn(ownedGuns); } catch (e) { /* ignore */ } }
}
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  onAccount((a) => { if (a.state !== "signed" || (ownedGuns.user && a.name !== ownedGuns.user)) forgetOwnedGuns(); });
}
watch();
