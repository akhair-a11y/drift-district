// R15.7 carry panel (Sir: "you should be able to choose which ones to keep on your body"). L opens it on foot: the
// two thigh holsters and the two long-gun places, each showing the gun it holds. Click a place (or press 1-4) to put
// the next gun of that kind there, or leave it empty. Guns you own but don't carry stay yours (stored): put one back
// on here, pick it from the gun shop, or take it in hand. The gun in your hand keeps its place until you put it away.
import { WEAPONS, WI, mouse, pl, set_unlockQuiet } from "./18-combat-core.js";
import { SLOTS, SLOT_NAME, loadout, slotKind } from "./holsters.js";
import { keys } from "./06-skids-input.js";
import { flash } from "./14-law-loop.js";
import { player, session } from "./05-player.js";

export let carryOpen = false;
const KIND = { holR: "hol", holL: "hol", sling: "long", back: "long" };

/** the guns that could go in a place: owned, of its kind, not in the other place of that kind (null = empty) */
export function carryChoices(slot) {
  const C = loadout(pl), other = SLOTS.find((s) => s !== slot && KIND[s] === KIND[slot]);
  const out = [null];
  for (const w of WEAPONS) if (slotKind(w.id) === KIND[slot] && pl.inv[w.id] && pl.inv[w.id].owned && C[other] !== w.id) out.push(w.id);
  return out;
}
/** put a gun (or nothing) in a place. The gun in your hand can't leave its place. Returns true when it changed. */
export function setCarry(slot, id) {
  const C = loadout(pl), held = WEAPONS[pl.wi] && WEAPONS[pl.wi].id;
  if (!SLOTS.includes(slot) || C[slot] === id) return false;
  if (C[slot] && C[slot] === held) { flash("PUT THE " + WEAPONS[pl.wi].name + " AWAY FIRST", "#ffd27a", 1.1); return false; }
  if (id != null && !carryChoices(slot).includes(id)) return false;
  C[slot] = id;
  if (!C.used) C.used = {};
  return true;
}
export function cycleCarry(slot) {
  const ch = carryChoices(slot), C = loadout(pl);
  const next = ch[(ch.indexOf(C[slot] ?? null) + 1) % ch.length];
  const ok = setCarry(slot, next);
  draw();
  return ok;
}
export function storedGuns() {   // owned guns you aren't carrying
  const C = loadout(pl), on = new Set(SLOTS.map((s) => C[s]));
  return WEAPONS.filter((w) => slotKind(w.id) && pl.inv[w.id] && pl.inv[w.id].owned && !on.has(w.id)).map((w) => w.id);
}

// ------------------------------------------------------------------------------------------------ the panel
let el = null;
const name = (id) => (id ? WEAPONS[WI[id]].name : "EMPTY");
function build() {
  if (el || typeof document === "undefined") return el;
  el = document.createElement("div");
  Object.assign(el.style, {
    position: "absolute", top: "50%", left: "22px", transform: "translateY(-50%)", zIndex: 20, width: "330px", maxWidth: "92vw",
    padding: "16px 16px 14px", borderRadius: "10px", color: "#F2F2EF", font: "500 12px Inter, ui-sans-serif, system-ui, sans-serif",
    background: "rgba(15,16,19,0.92)", border: "1px solid rgba(255,255,255,0.09)", boxShadow: "0 18px 50px rgba(0,0,0,0.5)",
    backdropFilter: "blur(16px)", pointerEvents: "auto", display: "none",
  });
  el.addEventListener("click", (e) => {
    const s = e.target.closest && e.target.closest("[data-slot]");
    if (s) cycleCarry(s.dataset.slot);
    else if (e.target.closest && e.target.closest("[data-close]")) closeCarry();
  });
  (document.getElementById("root") || document.body).appendChild(el);
  return el;
}
function draw() {
  if (!el || !carryOpen) return;
  const C = loadout(pl), held = WEAPONS[pl.wi] && WEAPONS[pl.wi].id;
  const rows = SLOTS.map((s, i) => `
    <div data-slot="${s}" style="display:flex;align-items:center;gap:10px;padding:11px 4px;cursor:pointer;border-top:1px solid rgba(255,255,255,0.09)">
      <span style="min-width:20px;text-align:center;padding:2px 0;border-radius:7px;border:1px solid rgba(255,255,255,0.18);font-family:ui-monospace,monospace;color:rgba(242,242,239,.58)">${i + 1}</span>
      <span style="flex:1"><span style="display:block;font-size:10px;letter-spacing:1.6px;color:rgba(242,242,239,.58)">${SLOT_NAME[s]}</span>
      <span style="font-size:13px;font-weight:600;${C[s] ? "" : "color:rgba(242,242,239,.34)"}">${name(C[s])}</span></span>
      <span style="font-size:10px;letter-spacing:1.6px;color:rgba(242,242,239,.58)">${C[s] && C[s] === held ? "IN HAND" : "CHANGE"}</span>
    </div>`).join("");
  const st = storedGuns();
  el.innerHTML = `
    <div style="font-size:17px;font-weight:600">On your body</div>
    <div style="font-size:10px;letter-spacing:1.6px;color:rgba(242,242,239,.58);margin:3px 0 8px">CLICK A PLACE OR PRESS 1-4 · L OR ESC TO CLOSE</div>
    ${rows}
    <div style="font-size:10px;letter-spacing:1.6px;color:rgba(242,242,239,.58);padding-top:11px;border-top:1px solid rgba(255,255,255,0.09)">STORED (STILL YOURS)</div>
    <div style="margin-top:4px;font-size:12px">${st.length ? st.map(name).join(" · ") : "nothing"}</div>
    <div data-close style="margin-top:14px;padding:9px 0;text-align:center;border-radius:7px;cursor:pointer;font-weight:600;
      background:#F2F2EF;color:#121316">Done</div>`;
}
export function openCarry() {
  if (session.mode !== "foot") return false;
  build();
  carryOpen = true;
  if (typeof document !== "undefined" && document.pointerLockElement && document.exitPointerLock) { set_unlockQuiet(true); document.exitPointerLock(); }
  for (const k in keys) keys[k] = false;
  mouse.l = mouse.r = false;
  if (player.vel) player.vel.set(0, 0, 0);
  if (el) el.style.display = "block";
  draw();
  return true;
}
export function closeCarry() {
  if (!carryOpen) return;
  carryOpen = false;
  if (el) el.style.display = "none";
}
/** keys while the panel is open: 1-4 change a place, L / Esc close. Returns true when the key was used. */
export function carryKey(code) {
  if (!carryOpen) return false;
  if (code === "KeyL" || code === "Escape") { closeCarry(); return true; }
  const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }[code];
  if (n != null) { cycleCarry(SLOTS[n]); return true; }
  return true;   // nothing else gets through while it's open
}
