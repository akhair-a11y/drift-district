// The card lane: one place on screen for every pop-up card, so none of them sits over the HUD corners (the minimap,
// the objective checklist, money, wanted stars) or the key prompt. Where it is: src/ui/hud-layout.js laneBox() and its
// CSS in edgeCss() (desktop top centre under the money bar; phones: see hud-layout.js). docs/handoff/notify-lane.md.
//
// Who uses it (each keeps its own React root or DOM element and its own logic; only the placement is the lane's):
//   raid alerts, the raid's status and its end cards  RaidHud.jsx        kinds raidAlert, raidCard, raidStatus
//   crew job invites, picker, late join, gather      InviteHud.jsx      kind invite (the crew strip: crew)
//   contact calls                                    job-board.jsx      kind call
//   first-time tips                                  game/tutorial.js   kind tip
// The lane stacks cards by priority (PRIORITY: an urgent raid alert first, then invites, calls, the crew strip, tips;
// the same kind in the order they came), shows at most `max` of them (2 on a desktop, 1 on a phone) and queues the
// rest, hidden, until a card above them goes. Keys: only the top shown card that takes keys gets them (laneKey, from
// 33-input-handlers.js for ENTER / BACKSPACE); cards under it get none. A card's key hint shows only while it has
// the keys (LaneCard passes `keys` to its children).
//
// This file: the pure part (createLane, what scripts/check-notify.mjs drives) and the browser part (one #dd-notify-lane
// element with one slot per card; each slot's order and whether it shows). Plain JS, so the game's modules can import
// it (laneKey in 33-input-handlers.js). The React side (LaneCard) is src/ui/notify-lane.jsx.

export const PRIORITY = Object.freeze({ raidAlert: 0, raidCard: 1, raidStatus: 2, invite: 10, call: 20, crew: 25, tip: 30 });
export const MAX_SHOWN = Object.freeze({ desktop: 2, phone: 1 });

// max(): how many cards show at once (read on every change)
export function createLane({ max = () => MAX_SHOWN.desktop } = {}) {
  const cards = new Map();   // id -> { id, kind, pri, seq, keys }
  const subs = new Set();
  let seq = 0;
  const emit = () => { for (const f of subs) { try { f(); } catch { /* a listener failed: the others still run */ } } };
  const priOf = (kind) => (Object.prototype.hasOwnProperty.call(PRIORITY, kind) ? PRIORITY[kind] : 50);
  const before = (a, b) => a.pri - b.pri || a.seq - b.seq;
  // a card is up (again): kind sets its place; keys(code) -> true when the key was the card's (or null: no keys)
  function post(id, kind, { keys = null } = {}) {
    const c = cards.get(id);
    if (c && c.kind === kind) { c.keys = keys; return c; }
    const n = { id, kind, pri: priOf(kind), seq: c ? c.seq : ++seq, keys };
    cards.set(id, n);
    emit();
    return n;
  }
  function setKeys(id, keys) {   // only a change in who takes keys is news (the key hints follow it)
    const c = cards.get(id);
    if (!c) return;
    const had = typeof c.keys === "function";
    c.keys = keys;
    if (had !== (typeof keys === "function")) emit();
  }
  function drop(id) { if (cards.delete(id)) emit(); }
  const order = () => [...cards.values()].sort(before);
  const limit = () => Math.max(1, Math.floor(Number(max()) || 1));
  const shown = () => order().slice(0, limit());
  const isShown = (id) => shown().some((c) => c.id === id);
  const queued = () => order().slice(limit());
  // would a card of this kind show if it came up now (id: itself, when it's already up)?
  function fits(kind, id = null) {
    const me = cards.get(id) || { pri: priOf(kind), seq: Infinity };
    return [...cards.values()].filter((c) => c.id !== id && before(c, me) < 0).length < limit();
  }
  const keyCard = () => shown().find((c) => typeof c.keys === "function") || null;
  // ENTER / BACKSPACE (or any key a card takes): undefined when no shown card takes keys; else the top one's answer
  // (false when the cards that take keys are all queued: a hidden card never gets a key)
  function key(code) {
    const c = keyCard();
    if (!c) return order().some((x) => typeof x.keys === "function") ? false : undefined;
    try { return !!c.keys(code); } catch { return false; }
  }
  return {
    post, setKeys, drop, order, shown, isShown, queued, fits, keyCard, key, max: limit,
    has: (id) => cards.has(id),
    onChange: (f) => { subs.add(f); return () => subs.delete(f); },
    clear: () => { if (cards.size) { cards.clear(); emit(); } },
  };
}

// ---------------------------------------------------------------- the browser
// a real page (not the headless game's stub document, not server-side rendering)
const live = () => typeof document !== "undefined" && !globalThis.__DD_HEADLESS && !!document.body && document.body.nodeType === 1
  && typeof document.createElement === "function";
const isPhone = () => live() && typeof document.getElementById === "function" && !!document.getElementById("touch-controls");

export const lane = createLane({ max: () => (isPhone() ? MAX_SHOWN.phone : MAX_SHOWN.desktop) });

let el = null;
const slots = new Map();   // id -> slot element
function laneEl() {
  if (el || !live()) return el;
  el = document.createElement("div");
  el.id = "dd-notify-lane";
  el.setAttribute("aria-live", "polite");
  document.body.appendChild(el);
  return el;
}
export function refreshLane() {
  if (!el) return;
  const list = lane.order(), n = lane.max(), on = new Set();
  list.forEach((c, i) => {
    const s = slots.get(c.id);
    if (!s) return;
    s.style.order = String(i);
    s.style.display = i < n ? "" : "none";
    if (i < n) on.add(c.id);
  });
  for (const [id, s] of slots) if (!lane.has(id)) s.style.display = "none";
  if (on.size) el.setAttribute("data-shown", String(on.size)); else el.removeAttribute("data-shown");
}
lane.onChange(refreshLane);
if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("resize", refreshLane);

// the slot a card draws into (made once per id, hidden until the card is posted and has room)
export function laneSlot(id, kind) {
  if (!laneEl()) return null;
  let s = slots.get(id);
  if (!s) {
    s = document.createElement("div");
    s.setAttribute("data-notify-slot", id);
    s.setAttribute("data-notify-kind", kind);
    s.style.display = "none";
    el.appendChild(s);
    slots.set(id, s);
  }
  return s;
}
// a card is gone: its slot goes too (a moment later, and only if the card didn't come straight back, as a React
// remount does)
export function releaseSlot(id) {
  lane.drop(id);
  refreshLane();
  setTimeout(() => {
    const s = slots.get(id);
    if (s && !lane.has(id)) { slots.delete(id); try { s.remove(); } catch { /* already gone */ } }
  }, 0);
}
// for plain-DOM cards (tutorial.js): show / hide in the lane; true when it shows now
export function laneShow(id, kind, on, opts) {
  if (on) lane.post(id, kind, opts); else lane.drop(id);
  refreshLane();
  return on && lane.isShown(id);
}
// 33-input-handlers.js: ENTER / BACKSPACE for the pop-up cards (undefined: no card takes keys, the old order applies)
export const laneKey = (code) => lane.key(code);

