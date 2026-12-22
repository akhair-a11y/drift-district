/*
  Online plan 40.5: the first-time tutorial for a new signed-in account. A short phone message ("how to make money")
  and five pop-ups: how money works, the job board (O), the objective checklist, Clean Plates, homes.

  Who sees it: a signed-in account the first time it plays in this browser, if the server says it's new (fewer than
  NEW_JOBS paid jobs, from /api/stats, worker/stats.js). An account that already did jobs is just marked as seen.
  Guests never see it and it makes no API call for them (guest play is unchanged).
  Once per account: localStorage TUT_KEY holds { <lower-case name>: n } (how many cards were shown; TIPS.length = done),
  so a reload in the middle carries on where it stopped, and another account in the same browser gets its own.

  Never over the objective cards (src/game/objectives.js): while a job's title card or its pass/fail card is up the
  queue waits, and a card that comes up while a tip shows puts that tip back at the front of the queue. Nor over the
  pause menu, or before the player has started (the title screen). Each card shows for its own time and moves on by
  itself (the mouse is usually locked in play); NEXT and SKIP work when the pointer is free (menu, phone).

  The pure controller (createTutorial) is what scripts/check-pace.mjs drives; the browser part (install, at the bottom)
  draws one small card in the card lane (src/ui/notify-lane.jsx, kind "tip": the last in line, after raid alerts,
  invites and contact calls; never over the HUD corners) and ticks the controller four times a second. A tip waits,
  like it does for the objective cards, while the lane has no room for it.
*/
import { PROPERTIES } from "./property-data.js";
import { LOSS } from "../../worker/losses.js";
import { T, HC, HUD_FONT } from "../ui/hudTheme.js";

export const TUT_KEY = "dd_tutorial_v1";
export const NEW_JOBS = 3;          // an account with this many paid jobs already knows the ropes
export const FIRST_DELAY = 4;       // seconds after sign-in (and the start) before the first card
export const GAP = 1.2;             // seconds between cards

const usd = (n) => "$" + Number(n).toLocaleString("en-US");
const pct = (x) => Math.round(x * 100) + "%";
export const STARTER = PROPERTIES.filter((p) => p.kind === "apartment").sort((a, b) => a.price - b.price)[0];

// the cards, in order. kind "phone": a text message from a contact; "tip": a pop-up with a title.
export const TIPS = Object.freeze([
  Object.freeze({ id: "phone", kind: "phone", from: "Nadia Voss", role: "Fixer", sec: 13,
    text: `New in town? Here's how you make money: press O for the job board and take a job from one of us. ` +
      `Taxi, ambulance and fire runs pay too, and so do races and the street events you'll stumble on. Save up and get yourself a place.` }),
  Object.freeze({ id: "money", kind: "tip", title: "Cash and Bank", sec: 10,
    text: `You start with $1,000 Cash. Jobs and prizes pay Cash. Dying costs ${pct(LOSS.death.pct)} of the Cash you carry and an arrest ${pct(LOSS.arrest.pct)}: ` +
      `put spare money in the Bank at any ATM, where it's safe.` }),
  Object.freeze({ id: "board", kind: "tip", title: "The job board · O", sec: 9,
    text: "Press O for your contacts' jobs. Finished jobs pay and earn reputation with that contact, which opens bigger jobs. Today's challenges are on the board too." }),
  Object.freeze({ id: "checklist", kind: "tip", title: "Your objectives", sec: 9,
    text: "On a job, the checklist in the top-right corner says what to do next, and the yellow marker and route on the map show where to go." }),
  Object.freeze({ id: "plates", kind: "tip", title: "Clean Plates", sec: 9,
    text: "Drive a car you took onto a Clean Plates ring and press E to register it: it gets your plates and a garage spot. Rustbucket Salvage buys the ones you don't keep." }),
  Object.freeze({ id: "homes", kind: "tip", title: "Homes", sec: 10,
    text: `Look for the For sale signs. Apartments start at ${usd(STARTER ? STARTER.price : 0)}: a bed to spawn at, a locker for your guns and a garage. ` +
      "Guarded houses earn 1% of their price a day, but other players can raid them." }),
]);

const lc = (name) => String(name || "").toLowerCase();
function readMap(storage) {
  try { const v = storage && storage.getItem(TUT_KEY); const o = v ? JSON.parse(v) : {}; return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function writeMap(storage, o) { try { if (storage) storage.setItem(TUT_KEY, JSON.stringify(o)); } catch { /* private mode: shown again next time */ } }

// deps: storage (localStorage-like), cardsUp() (an objective title or end card is on screen), blocked() (pause menu,
// title screen), stats(name) -> Promise<{ ok, jobs }> (the account's /api/stats), onChange(state)
export function createTutorial(deps = {}) {
  const D = { storage: null, cardsUp: () => false, blocked: () => false, stats: async () => ({ ok: false }), onChange: () => {}, ...deps };
  const st = { name: null, queue: [], cur: null, left: 0, wait: 0, shown: [], deferred: 0, ver: 0, asking: false };
  const bump = () => { st.ver++; D.onChange(state()); };
  const progress = (name) => { const n = Number(readMap(D.storage)[lc(name)]); return Number.isInteger(n) && n > 0 ? Math.min(n, TIPS.length) : 0; };
  const mark = (name, n) => { const o = readMap(D.storage); o[lc(name)] = Math.max(progress(name), Math.min(n, TIPS.length)); writeMap(D.storage, o); };
  const seen = (name) => progress(name) >= TIPS.length;

  // a signed-in account is in play: queue what it hasn't seen (asks the server only if this browser never saw it)
  async function begin(name) {
    if (!name) return { ok: false };
    if (st.name && lc(st.name) === lc(name) && (st.cur || st.queue.length || st.asking)) return { ok: true, already: true };
    stop();
    st.name = name;
    if (seen(name)) return { ok: true, seen: true };
    const from = progress(name);
    if (from === 0) {
      let s = null;
      st.asking = true;   // one server ask at a time (the account can change state while it's out)
      try { s = await D.stats(name); } catch { s = null; } finally { st.asking = false; }
      if (lc(st.name) !== lc(name)) return { ok: false, switched: true };   // signed out or switched meanwhile
      if (s && s.ok && Number(s.jobs) >= NEW_JOBS) { mark(name, TIPS.length); return { ok: true, veteran: true }; }
    }
    st.queue = TIPS.slice(from);
    st.wait = FIRST_DELAY;
    bump();
    return { ok: true, queued: st.queue.length };
  }
  // signed out (or a guest): nothing shows; what wasn't shown is shown next time
  function stop() { const had = st.cur || st.queue.length; st.name = null; st.queue = []; st.cur = null; st.left = 0; if (had) bump(); }
  function show(tip) { st.cur = tip; st.left = tip.sec; st.shown.push(tip.id); mark(st.name, TIPS.indexOf(tip) + 1); bump(); }
  function next() { if (!st.cur) return; st.cur = null; st.wait = GAP; bump(); }
  function skipAll() { if (st.name) mark(st.name, TIPS.length); st.queue = []; st.cur = null; bump(); }
  function tick(dt) {
    if (!st.name) return;
    if (st.cur) {
      if (D.cardsUp() || D.blocked()) {   // a job's card (or the menu) came up: this tip goes back to the front
        st.queue.unshift(st.cur); st.cur = null; st.wait = GAP; st.deferred++; bump(); return;
      }
      st.left -= dt;
      if (st.left <= 0) next();
      return;
    }
    if (!st.queue.length) return;
    if (D.cardsUp() || D.blocked()) return;
    st.wait -= dt;
    if (st.wait <= 0) show(st.queue.shift());
  }
  function state() { return { name: st.name, cur: st.cur, left: st.left, queue: st.queue.map((t) => t.id), shown: st.shown.slice(), deferred: st.deferred, ver: st.ver }; }
  return { begin, stop, tick, next, skipAll, state, seen, progress, reset: () => { stop(); st.shown = []; st.deferred = 0; } };
}

// ---------------------------------------------------------------- the card (plain HTML, the HUD's look)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export function tipHtml(tip, left = 0) {
  if (!tip) return "";
  const n = TIPS.indexOf(tip) + 1, bar = Math.max(0, Math.min(1, left / tip.sec));
  const head = tip.kind === "phone"
    ? `<div style="display:flex;align-items:center;gap:8px;font-size:10.5px;letter-spacing:1.6px;color:${HC.gold};font-weight:700">MESSAGE` +
      `<span style="color:${T.dim};font-weight:600;letter-spacing:0.4px">${esc(tip.from)} · ${esc(tip.role)}</span></div>`
    : `<div style="font-size:10.5px;letter-spacing:1.6px;color:${HC.gold};font-weight:700">TIP ${n - 1} OF ${TIPS.length - 1}</div>` +
      `<div style="font-size:14px;font-weight:700;margin-top:2px;color:${T.text}">${esc(tip.title)}</div>`;
  const body = tip.kind === "phone"
    ? `<div style="margin-top:7px;padding:8px 10px;border-radius:12px 12px 12px 3px;background:rgba(255,255,255,0.08);color:${T.text}">${esc(tip.text)}</div>`
    : `<div style="margin-top:5px;color:${T.text}">${esc(tip.text)}</div>`;
  return head + body +
    `<div style="height:2px;margin-top:9px;background:${HC.track};border-radius:2px"><div data-tut="bar" style="height:2px;width:${Math.round(bar * 100)}%;background:${HC.gold};border-radius:2px"></div></div>` +
    `<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:7px;font-size:10.5px;letter-spacing:1px;font-weight:600">` +
    `<span data-tut="skip" style="cursor:pointer;pointer-events:auto;padding:2px 4px;color:${T.dim}">SKIP</span><span data-tut="next" style="cursor:pointer;pointer-events:auto;padding:2px 4px;color:${T.text}">NEXT ›</span></div>`;
}

// ---------------------------------------------------------------- the browser
export let tutorial = null;
async function install() {
  const [acc, obj, ctx, inp, nl] = await Promise.all([import("./account.js"), import("./objectives.js"), import("./ctx.js"), import("./06-skids-input.js"),
    import("../ui/notify-lane-core.js")]);
  const el = document.createElement("div");
  el.id = "dd-tutorial";
  el.style.cssText = `width:300px;max-width:100%;box-sizing:border-box;` +
    `display:none;padding:11px 13px;background:${T.panel};backdrop-filter:${T.blur};-webkit-backdrop-filter:${T.blur};border:1px solid ${T.line};` +
    `border-radius:${T.radius}px;box-shadow:0 8px 24px rgba(0,0,0,0.22);color:${T.text};font-family:${HUD_FONT};font-size:12.5px;line-height:1.45;pointer-events:none`;   // only NEXT / SKIP take a click or a tap (the touch stick stays free)
  const slot = nl.laneSlot("tip", "tip");
  (slot || document.body).appendChild(el);
  const draw = (s) => { nl.laneShow("tip", "tip", !!s.cur); el.style.display = s.cur ? "" : "none"; el.innerHTML = s.cur ? tipHtml(s.cur, s.left) : ""; };
  tutorial = createTutorial({
    storage: globalThis.localStorage,
    cardsUp: () => { const s = obj.objState(); return !!(s.card || s.end); },
    blocked: () => !inp.startedFlag || !!(ctx.ui.menuOpenRef && ctx.ui.menuOpenRef.current) || !nl.lane.fits("tip", "tip"),   // (no room in the card lane)
    stats: async () => {
      const token = acc.sessionToken();
      if (!token) return { ok: false };
      const r = await fetch("/api/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      return r.json();
    },
    onChange: draw,
  });
  el.addEventListener("click", (e) => { const a = e.target && e.target.getAttribute && e.target.getAttribute("data-tut"); if (a === "next") tutorial.next(); else if (a === "skip") tutorial.skipAll(); });
  const follow = (a) => { if (a.state === "signed" && a.name) tutorial.begin(a.name); else tutorial.stop(); };
  acc.onAccount(follow);
  follow(acc.account);
  let last = Date.now();
  setInterval(() => {   // the card is redrawn when it changes; in between only its time bar moves (so a click lands)
    const t = Date.now(); tutorial.tick(Math.min(1, (t - last) / 1000)); last = t;
    const s = tutorial.state(), bar = s.cur && el.querySelector("[data-tut=bar]");
    if (bar) bar.style.width = Math.round(Math.max(0, Math.min(1, s.left / s.cur.sec)) * 100) + "%";
  }, 250);
}

if (typeof window !== "undefined" && typeof document !== "undefined" && !globalThis.__DD_HEADLESS && document.body && typeof document.createElement === "function")
  install().catch((e) => console.warn("tutorial off:", e));
