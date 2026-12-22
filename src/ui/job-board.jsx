// Online plan 37.2: the job board on screen. Press O (or tap Jobs on a phone) for a full-screen board of the jobs
// your contacts offer (JobMenu.jsx in contact mode), with your reputation with each contact on top. Esc or O closes
// it. Contacts "call" (a small card in the card lane, notify-lane.jsx) when a reputation level goes up and new jobs
// unlock; a call waiting in the lane's queue keeps its 8 s until it shows.
//
// Mounted from src/main.jsx like touch-controls.js: its own React root and its own key listener (capture phase,
// added when this module loads, so it runs before the game's keys and the radio's N). While the board is open every
// key stays with the board (the game, the radio and the pause menu see none) and the held inputs are released; Esc
// and O close it. It never opens over the pause menu, the full map, a shop, the garage, the free camera, the
// carry panel or the sign-in screen, or while you type. O isn't used by anything else (docs/handoff/contacts.md).
// If a player rebinds an action to O, that action wins (the board key follows the game's remapping).
//
// The board is display only: the server (worker/missions.js) decides who may start which job, the pay and the
// reputation. Guests see the jobs they can play for fun (level 1, no money, no reputation) and make no API calls.
import React, { useEffect, useReducer, useState } from "react";
import { createRoot } from "react-dom/client";
import { X, Phone } from "lucide-react";
import { T, HUD_FONT, btnStyle } from "./hudTheme.js";
import { JobMenu } from "./JobMenu.jsx";
import { LaneCard, lane } from "./notify-lane.jsx";
import { CONTACTS, boardSections, repProgress } from "../game/missions/contacts.js";

export const BOARD_KEY = "KeyO";
export const GUEST_NOTE = "Playing as a guest: jobs are just for fun here (no money, no reputation). Sign in to get paid and build reputation with your contacts.";
const NAV = new Set(["Tab", "Enter", "NumpadEnter", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);

// What one keydown does: "open" | "close" | "swallow" (the board eats it) | "nav" (reaches the focused board button,
// then stops at the board) | "pass" (the game gets it). remap: 32-maps.js remapEv (custom keys), or none.
export function boardKeyAction(ev, { open, inBoard = false, canOpen = () => false, remap = null }) {
  let m = ev;
  if (remap) { try { m = remap(ev); } catch { m = ev; } }
  const code = m ? m.code : "";
  if (open) {
    if (ev.code === "Escape" || code === BOARD_KEY) return "close";
    if (inBoard && NAV.has(ev.code)) return "nav";
    return "swallow";
  }
  if (code === BOARD_KEY && !ev.repeat && !ev.ctrlKey && !ev.altKey && !ev.metaKey && canOpen(ev)) return "open";
  return "pass";
}

const typing = (t) => !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable));
// may the board open now? mods: the game modules (see loadMods)
export function canOpenBoard(mods, ev) {
  if (!mods || typing(ev && ev.target)) return false;
  const { ui, inp, maps, gs, gst, carry, pl, cc, acct } = mods;
  if (!inp.startedFlag) return false;                                   // still loading / title
  if (ui.menuOpenRef && ui.menuOpenRef.current) return false;           // pause menu
  if (maps.mapOpen || gs.gunOpen || gst.styleOpen || carry.carryOpen) return false;
  if (pl.session && pl.session.mode === "garage") return false;
  if (cc.freeCam && cc.freeCam.on) return false;
  const st = acct.account && acct.account.state;
  if (st === "loading" || st === "none") return false;                  // the sign-in screen
  return true;
}

// what the board shows: contacts with their reputation, the jobs you can take, the guest note
export function boardData(engine, account) {
  const guest = !account || account.state !== "signed";
  const rep = guest ? null : engine.rep();
  const contacts = CONTACTS.map((c) => ({ id: c.id, name: c.name, role: c.role, area: c.area, work: c.work, ...(rep && rep[c.id] ? rep[c.id] : repProgress(0)) }));
  const levels = Object.fromEntries(contacts.map((c) => [c.id, c.level]));
  const jobs = boardSections(engine.missionList(), levels).flatMap((s) => s.jobs);
  const offline = !guest && !engine.status();
  const daily = guest ? null : ((engine.status() || {}).daily || null);   // 38.6: today's three challenges (the server's)
  return { guest, contacts, jobs, daily, serverNow: engine.serverNow(),
    note: guest ? GUEST_NOTE : offline ? "Can't reach the server right now. Jobs and reputation show once it answers." : "" };
}

// 37.7: how a job starts from the board: with your crew invited when you're in one (mission-invites.js crewStart, set by
// loadMods); engine.start alone until then (and in the checks)
let startJob = null;
export function setJobStart(fn) { startJob = typeof fn === "function" ? fn : null; }
// the board's Jobs content (also for LaptopMenu's Jobs tab: <LaptopMenu jobBoard={<JobBoardPanel .../>} />)
export function JobBoardPanel({ engine, account, onStarted }) {
  const [, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => engine.onChange(() => bump()), [engine]);
  const d = boardData(engine, account);
  return <>{d.daily && d.daily.list && d.daily.list.length > 0 && <TodayList daily={d.daily} serverNow={d.serverNow} />}<JobMenu groupBy="contact" jobs={d.jobs} contacts={d.contacts} note={d.note} serverNow={d.serverNow}
    reserve={(id) => (startJob ? startJob(id) : engine.start(id))} refresh={() => engine.refresh()} onStarted={onStarted} /></>;
}
// 38.6: "Today", the day's three challenges (display only: the server counts and pays them, src/game/missions/daily.js)
const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
export function TodayList({ daily, serverNow }) {
  const left = Math.max(0, (daily.resetAt || 0) - (serverNow || 0)), h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000);
  return <section data-daily aria-label="Today's challenges" style={{ marginBottom: 16, padding: "10px 14px", border: `1px solid ${T.line}`, borderRadius: T.radius, fontSize: 13 }}>
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, fontWeight: 600 }}>Today<small style={{ color: T.dim, fontWeight: 400 }}>new challenges in {h} h {m} min</small></div>
    {daily.list.map((c) => <div key={c.id} data-daily-row={c.id} style={{ display: "flex", gap: 10, marginTop: 6, color: c.paid ? T.dim : T.text }}>
      <span style={{ flex: 1 }}>{c.text}</span>
      <span>{c.paid ? "Paid" : c.done ? "Done" : `${c.have}/${c.need}`}</span>
      <span style={{ minWidth: 64, textAlign: "right", fontWeight: 600 }}>{money(c.reward)}</span>
    </div>)}
  </section>;
}

const screenCss = `
.ddjb-scrim{position:fixed;inset:0;z-index:60;background:${T.scrim};display:flex;align-items:center;justify-content:center;pointer-events:auto;font-family:${HUD_FONT};color:${T.text}}
.ddjb-panel{width:min(1180px,calc(100vw - 32px));height:min(820px,calc(100vh - 32px));display:flex;flex-direction:column;background:${T.panelSolid};border:1px solid ${T.line};border-radius:${T.radius}px;box-shadow:0 8px 24px rgba(0,0,0,0.22);outline:none}
.ddjb-top{display:flex;align-items:center;gap:14px;padding:16px 22px;border-bottom:1px solid ${T.lineStrong}}
.ddjb-top h2{margin:0;font-size:18px;font-weight:600}
.ddjb-top small{color:${T.dim};font-size:12px;margin-left:auto}
.ddjb-x{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0 !important}
.ddjb-body{flex:1;overflow:auto;padding:18px 22px 24px}
@media(max-width:600px){.ddjb-panel{width:100vw;height:100vh;border-radius:0}.ddjb-top small{display:none}.ddjb-body{padding:12px}}
`;
// the full-screen board
export function JobBoardScreen({ engine, account, onClose, keyLabel = "O" }) {
  return <div className="ddjb-scrim" data-job-board onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <style>{screenCss}</style>
    <div className="ddjb-panel ddmenu" role="dialog" aria-modal="true" aria-label="Jobs" tabIndex={-1} data-job-board-panel>
      <div className="ddjb-top">
        <h2>Jobs</h2>
        <small>{keyLabel} or Esc to close</small>
        <button type="button" className="ddjb-x" style={btnStyle()} aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="ddjb-body"><JobBoardPanel engine={engine} account={account} onStarted={onClose} /></div>
    </div>
  </div>;
}

// a contact's call when your reputation goes up
export function CallCard({ call, onOpen }) {
  return <div data-call={call.contact} role="status" style={{ pointerEvents: "auto", width: 320, maxWidth: "calc(100vw - 32px)", padding: "12px 14px", boxSizing: "border-box",
    background: T.panelSolid, border: `1px solid ${T.line}`, borderRadius: T.radius, boxShadow: "0 8px 24px rgba(0,0,0,0.22)", color: T.text,
    fontFamily: HUD_FONT, fontSize: 13, lineHeight: 1.45 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
      <Phone size={15} aria-hidden="true" /> {call.name}<span style={{ color: T.dim, fontWeight: 400 }}>{call.role} · Rep {call.level}</span></div>
    <div style={{ marginTop: 6, color: T.text }}>{call.text}</div>
    {onOpen && <button type="button" style={{ ...btnStyle(), marginTop: 10, padding: "6px 12px" }} onClick={onOpen}>See jobs (O)</button>}
  </div>;
}

// ---------------------------------------------------------------- the controller (keys, open/close, calls)
// mods: the game modules; render(state): draws { open, calls }. Returns { onKey, open, close, isOpen, showCalls }.
// held(call): the call is waiting in the card lane's queue (not on screen yet): its time doesn't run.
export const CALL_MS = 8000;
export const callId = (c) => `call:${c.contact}:${c.level}:${c.at || 0}`;
export function createJobBoard({ mods, render = () => {}, inBoard = () => false, focus = () => {}, now = () => Date.now(), held = () => false }) {
  const st = { open: false, calls: [] };
  const draw = () => render({ ...st, calls: st.calls.slice() });
  function open() {
    if (st.open || !mods) return false;
    st.open = true;
    const api = mods.ui.gameApi && mods.ui.gameApi.current;
    if (api) { try { api.releaseInputs(); api.unlockMouse(); } catch { /* the game isn't up */ } }
    mods.engine.refresh().catch(() => {});
    draw(); focus();
    return true;
  }
  function close() { if (!st.open) return false; st.open = false; draw(); return true; }
  function onKey(ev) {
    const a = boardKeyAction(ev, { open: st.open, inBoard: inBoard(ev.target), canOpen: (e) => canOpenBoard(mods, e),
      remap: mods && typeof mods.maps.remapEv === "function" ? mods.maps.remapEv : null });
    if (a === "pass" || a === "nav") return a;
    ev.stopImmediatePropagation();
    if (a === "open") { ev.preventDefault(); open(); }
    else if (a === "close") { ev.preventDefault(); close(); }
    else if (ev.code === "Tab" || NAV.has(ev.code)) { ev.preventDefault(); if (ev.code === "Tab") focus(); }
    return a;
  }
  // calls waiting in the engine (a level went up): each shows for 8 s
  function showCalls(list) {
    if (!list || !list.length) return;
    const t = now();
    for (const c of list) st.calls.push({ ...c, at: t, until: t + CALL_MS });
    draw();
  }
  function tick() {
    const t = now(), n = st.calls.length;
    for (const c of st.calls) if (held(c)) c.until = Math.max(c.until, t + CALL_MS);
    st.calls = st.calls.filter((c) => c.until > t);
    if (st.calls.length !== n) draw();
  }
  function dismissCalls() { if (st.calls.length) { st.calls = []; draw(); } }
  return { onKey, open, close, tick, showCalls, dismissCalls, isOpen: () => st.open, state: () => ({ ...st, calls: st.calls.slice() }) };
}

export async function loadMods() {
  const [ctx, inp, maps, gs, gst, carry, pl, cc, acct, eng] = await Promise.all([
    import("../game/ctx.js"), import("../game/06-skids-input.js"), import("../game/32-maps.js"), import("../game/gunshop.js"),
    import("../game/17-garage-style.js"), import("../game/carry-panel.js"), import("../game/05-player.js"), import("../game/18-combat-core.js"),
    import("../game/account.js"), import("../game/missions/engine.js"),
  ]);
  import("../game/mission-invites.js").then((inv) => setJobStart((id) => inv.crewStart(id))).catch(() => {});   // 37.7
  return { ui: ctx.ui, inp, maps, gs, gst, carry, pl, cc, acct, engine: eng.missions };
}

function Layer({ state, mods, onClose, onOpen, dismiss }) {
  const [acct, setAcct] = useState(() => ({ ...mods.acct.account }));
  useEffect(() => mods.acct.onAccount((a) => setAcct({ ...a })), [mods]);
  return <>
    {!state.open && state.calls.map((c) => <LaneCard key={callId(c)} id={callId(c)} kind="call"><CallCard call={c} onOpen={() => { dismiss(); onOpen(); }} /></LaneCard>)}
    {state.open && <JobBoardScreen engine={mods.engine} account={acct} onClose={onClose} />}
  </>;
}

// the browser: one root, the key listener, calls, a refresh now and then while signed in, and a phone button
function install() {
  const root = document.createElement("div");
  root.id = "job-board";
  root.style.cssText = "position:fixed;inset:0;z-index:60;pointer-events:none";
  document.body.appendChild(root);
  // keys typed on the board's own buttons (Tab, Enter, Space, arrows) stop here, before the game's listeners
  root.addEventListener("keydown", (e) => e.stopPropagation());
  const reactRoot = createRoot(root);
  let mods = null, board = null;
  const inBoard = (t) => !!(t && root.contains && root.contains(t));
  const focus = () => setTimeout(() => { const p = root.querySelector("[data-job-board-panel]"); if (p) p.focus(); }, 0);
  // registered now (module load), so it runs before the listeners the game adds when it starts
  window.addEventListener("keydown", (e) => { if (board) board.onKey(e); }, true);
  loadMods().then((m) => {
    mods = m;
    const draw = (state) => reactRoot.render(<Layer state={state} mods={mods} onClose={() => board.close()} onOpen={() => { if (canOpenBoard(mods, null)) board.open(); }} dismiss={() => board.dismissCalls()} />);
    board = createJobBoard({ mods, render: draw, inBoard, focus, held: (c) => lane.has(callId(c)) && !lane.isShown(callId(c)) });
    mods.engine.onChange(() => board.showCalls(mods.engine.takeCalls()));
    setInterval(() => board.tick(), 1000);
    // signed in: a status now and then (reputation, calls); guests never call the API
    const signed = () => mods.acct.account.state === "signed";
    mods.acct.onAccount((a) => { if (a.state === "signed") setTimeout(() => mods.engine.refresh().catch(() => {}), 3000); });
    if (signed()) setTimeout(() => mods.engine.refresh().catch(() => {}), 3000);
    setInterval(() => { if (signed() && !document.hidden && !board.isOpen()) mods.engine.refresh().catch(() => {}); }, 5 * 60 * 1000);
    phoneButton(mods);
  }).catch((e) => console.warn("job board off:", e));

  async function phoneButton(m) {
    const tc = await import("./touch-controls.js");
    let env = null;
    try { env = { search: location.search, coarse: !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches), w: screen.width, h: screen.height }; } catch { env = null; }
    if (!env || !tc.isPhone(env)) return;
    const b = document.createElement("div");
    b.textContent = "Jobs";
    Object.assign(b.style, { position: "fixed", right: "calc(84px + env(safe-area-inset-right))", top: "calc(16px + env(safe-area-inset-top))", zIndex: "31",
      padding: "8px 12px", borderRadius: T.radiusSm + "px", background: T.panel, border: "1px solid " + T.lineStrong, color: T.text, fontSize: "12px",
      fontWeight: "600", fontFamily: HUD_FONT, touchAction: "none", userSelect: "none" });
    b.addEventListener("touchstart", (e) => { e.preventDefault(); if (canOpenBoard(m, null)) board.open(); }, { passive: false });
    document.body.appendChild(b);
    setInterval(() => { b.style.display = !board.isOpen() && canOpenBoard(m, null) ? "" : "none"; }, 250);
  }
}

if (typeof window !== "undefined" && typeof document !== "undefined" && !globalThis.__DD_HEADLESS && document.body && typeof document.createElement === "function") install();

