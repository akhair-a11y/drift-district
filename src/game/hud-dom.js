// HUD look and the parts of the HUD that change with what you're doing (stage 18.3).
// 35e-step-hud.js still runs the HUD each frame; this file builds the redesigned pieces
// (wanted stars, weapon card, key-cap prompts, gear and revs, vitals rows, the minimap's N)
// and decides what shows: driving info while driving, combat info on foot, nothing you don't need.
import { ui } from "./ctx.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { overlayT } from "./14-law-loop.js";
import { maxHP, pl } from "./18-combat-core.js";
import { gb, stepGearbox } from "./gearbox.js";
import { stepGps } from "./gps.js";
import { stepPerfHud } from "./perf-hud.js";

// one palette for every HUD piece (the React side uses the same values in src/ui/hudTheme.js)
export const HC = {
  text: "#F2F2EF", dim: "rgba(242,242,239,0.58)", gold: "#E9C46A", cream: "#F2F2EF",
  good: "#7BD389", warn: "#E2A365", bad: "#EF6461", blue: "#7AA7E0", mono: "ui-monospace,SFMono-Regular,Menlo,monospace",
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------- wanted stars ---------- */
const STAR = "M12 2.6l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z";
export function starsHtml(n) {
  let h = "";
  for (let i = 0; i < 5; i++) {
    const on = i < n;
    h += `<svg width="21" height="21" viewBox="0 0 24 24" style="display:block"><path d="${STAR}" fill="${on ? HC.gold : "none"}" ` +
      `stroke="${on ? "rgba(40,30,0,0.45)" : "rgba(255,255,255,0.35)"}" stroke-width="${on ? 1 : 1.3}" stroke-linejoin="round"/></svg>`;
  }
  return h;
}

/* ---------- weapon and ammo card ---------- */
// icon: the weapon's SVG body (config.js weaponIcon). ammo: null for melee, "inf" for helicopter guns, else {mag, res, reloading}
export function weaponHtml(icon, name, ammo) {
  let right = `<div style="font-size:10px;font-weight:600;letter-spacing:1.4px;color:${HC.dim}">${esc(name)}</div>`;
  if (ammo === "inf") right += `<div style="font-family:${HC.mono};font-size:17px;font-weight:600;color:${HC.text}">∞</div>`;
  else if (ammo) {
    const low = ammo.mag === 0 ? HC.bad : ammo.lowMag ? HC.warn : HC.text;
    right += ammo.reloading
      ? `<div style="font-size:11px;font-weight:600;letter-spacing:1.4px;color:${HC.gold};margin-top:2px">RELOADING</div>`
      : `<div style="font-family:${HC.mono};font-size:17px;font-weight:600;color:${low};line-height:1.15">${ammo.mag}` +
        `<span style="font-size:12px;font-weight:700;color:${HC.dim}"> / ${ammo.res}</span></div>`;
    right += `<div style="height:3px;border-radius:2px;margin-top:3px;background:rgba(255,255,255,0.12);overflow:hidden">` +
      `<div data-k="rl" style="height:100%;width:${ammo.reloading ? 0 : Math.round(ammo.fill * 100)}%;background:${ammo.reloading ? HC.gold : low}"></div></div>`;
  }
  return `<svg width="64" height="26" viewBox="0 0 64 26" style="flex-shrink:0">${icon}</svg><div style="text-align:right;line-height:1.1;min-width:64px">${right}</div>`;
}

/* ---------- interaction prompts: "E — GET IN" becomes a key cap and a label ---------- */
export function promptHtml(txt) {
  return String(txt).split("  ·  ").map((seg) => {
    const i = seg.indexOf(" — ");
    const k = i > 0 ? seg.slice(0, i) : "";
    if (k && !k.includes(" ") && k.length <= 8)
      return `<span style="white-space:nowrap"><span class="ddcap">${esc(k)}</span>${esc(seg.slice(i + 3))}</span>`;
    return `<span style="white-space:nowrap">${esc(seg)}</span>`;
  }).join(`<span style="opacity:.35;margin:0 10px">|</span>`);
}

/* ---------- per frame ---------- */
const show = (r, on, disp) => { const el = r && r.current; if (el) { const v = on ? "1" : "0"; if (el.style.opacity !== v) el.style.opacity = v; if (disp) el.style.display = on ? disp : "none"; } };
let lastGear = null, lastPrompt = null, lastPromptCol = "";
export function stepHudDom(dt, view) {
  stepGearbox(dt);
  const drive = session.mode === "drive", foot = session.mode === "foot", air = foot && !!player.air;
  const busy = overlayT > 0;   // wasted / busted screen: keep the corners quiet
  // speed cluster: while driving, or falling and parachuting (it shows your falling speed then)
  show(ui.driveRef, (drive || air) && !busy);
  // vehicle health and nitro rows take no room when they're hidden (35e sets their opacity)
  for (const r of [ui.healthWrapRef, ui.nitroWrapRef]) { const el = r && r.current; if (el) { const d = el.style.opacity === "1" ? "block" : "none"; if (el.style.display !== d) el.style.display = d; } }
  const carLike = drive && car && !car.isHeli;
  if (ui.gearRef && ui.gearRef.current) {
    const el = ui.gearRef.current;
    const g = !drive || !car ? "" : car.isHeli ? "ALT " + Math.max(0, Math.round(car.pos.y)) : car.racing && car.rr ? "" : car.wreck ? "–" : gb.rev ? "R" : String(gb.gear);
    if (g !== lastGear) { lastGear = g; el.textContent = g; el.style.display = g ? "block" : "none"; el.style.fontSize = car && car.isHeli ? "11px" : "18px"; }
  }
  if (ui.revRef && ui.revRef.current) {
    const el = ui.revRef.current, on = carLike && !(car.racing && car.rr);
    el.parentNode.style.display = on ? "block" : "none";
    if (on) { el.style.width = Math.round(Math.min(1, gb.rpm) * 100) + "%"; el.style.opacity = gb.rpm > 0.9 ? "1" : "0.85"; }
  }
  // vitals: health number, armour row only with armour, stamina row only on foot while it's spent
  if (ui.hpTxtRef && ui.hpTxtRef.current) {
    const t = String(Math.max(0, Math.round(pl.hp)));
    if (ui.hpTxtRef.current.textContent !== t) ui.hpTxtRef.current.textContent = t;
    ui.hpTxtRef.current.style.color = pl.hp > .4 * maxHP() ? HC.text : HC.bad;
  }
  show(ui.armRowRef, pl.armor > 0.5, "flex");
  show(ui.stamRowRef, foot && pl.stam < 0.995, "flex");
  // prompt: the game writes plain text to promptRef (other code and tests read it); show it as key caps
  if (ui.promptViewRef && ui.promptViewRef.current && ui.promptRef.current) {
    const src = ui.promptRef.current, view = ui.promptViewRef.current;
    const on = src.style.opacity === "1", txt = on ? src.textContent : "";
    if (txt && (txt !== lastPrompt || src.style.color !== lastPromptCol)) {
      lastPrompt = txt; lastPromptCol = src.style.color;
      view.innerHTML = promptHtml(txt); view.style.color = src.style.color || HC.text;
      view.style.borderColor = /FIRE/.test(txt) ? "rgba(239,100,97,0.5)" : "rgba(255,255,255,0.09)";
    }
    show(ui.promptViewRef, !!txt);
  }
  // FPS and ping pill, top of the top-right stack (perf-hud.js)
  stepPerfHud();
  // GPS strip over the minimap (stage 18.4)
  if (view) stepGps(view.fpos, view.fhead);
  // minimap: an N on the rim that turns with the map
  const mm = ui.minimapRef && ui.minimapRef.current;
  if (mm && view && mm.getContext) {
    const g = mm.getContext("2d"), C = mm.width / 2, R = C - 11, a = view.fhead;
    const x = C + Math.sin(a) * R, y = C - Math.cos(a) * R;
    g.save();
    g.fillStyle = "rgba(14,15,18,0.88)"; g.strokeStyle = "rgba(255,255,255,0.28)"; g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = HC.text; g.font = "600 10px 'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("N", x, y + 0.5);
    g.restore();
  }
}
