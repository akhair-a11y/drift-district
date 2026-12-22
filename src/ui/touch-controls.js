// R26 phone-only touch controls (testing build): a move stick bottom left, drag anywhere on the game to look,
// and five buttons (jump, run, car, use, menu). Only on phones: a coarse pointer and a small screen.
// Desktop never loads the game hooks below. ?touch=1 forces it on (tablets, testing), ?touch=0 forces it off.
// It drives the game the same way a keyboard does: it sends the normal key events (W/A/S/D, Space, Shift, F, E,
// Escape) to window, so 33-input-handlers.js handles them exactly like a key press. Look uses the camera setters.

// pure helpers (the headless check tests these)
export function isPhone(env) {
  const q = env.search || "";
  if (/[?&]touch=1\b/.test(q)) return true;
  if (/[?&]touch=0\b/.test(q)) return false;
  return !!env.coarse && Math.min(env.w || 0, env.h || 0) <= 540;
}
// stick offset (-1..1 each, y down is +) -> which move keys are held
export function stickKeys(x, y, dead = 0.28) {
  const k = { KeyW: false, KeyS: false, KeyA: false, KeyD: false };
  if (Math.hypot(x, y) < dead) return k;
  if (y < -0.38) k.KeyW = true;
  if (y > 0.38) k.KeyS = true;
  if (x < -0.38) k.KeyA = true;
  if (x > 0.38) k.KeyD = true;
  return k;
}

const KEYNAME = { KeyW: "w", KeyS: "s", KeyA: "a", KeyD: "d", Space: " ", ShiftLeft: "Shift", KeyF: "f", KeyE: "e", KeyN: "n", Escape: "Escape" };
const held = new Set();
function key(code, down) {
  if (down === held.has(code)) return;
  if (down) held.add(code); else held.delete(code);
  window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code, key: KEYNAME[code] || code, bubbles: true }));
}
function tap(code) { key(code, true); setTimeout(() => key(code, false), 60); }
function releaseAll() { for (const c of [...held]) key(c, false); }

// clean minimal base style (docs/design-language.md): dark glass, hairline, off-white text, Inter
const PANEL = "rgba(14,15,18,0.64)", LINE = "rgba(255,255,255,0.18)", TEXT = "#F2F2EF", ON = "#F2F2EF", ON_TEXT = "#121316";
function el(tag, css, parent) {
  const e = document.createElement(tag);
  Object.assign(e.style, css);
  if (parent) parent.appendChild(e);
  return e;
}

async function start() {
  const [{ ui }, scene, cc, maps, gs, gst, pl] = await Promise.all([
    import("../game/ctx.js"), import("../game/00-scene.js"), import("../game/18-combat-core.js"),
    import("../game/32-maps.js"), import("../game/gunshop.js"), import("../game/17-garage-style.js"), import("../game/05-player.js"),
  ]);

  document.documentElement.style.touchAction = "none";
  document.body.style.touchAction = "none";
  document.body.style.overscrollBehavior = "none";

  const root = el("div", { position: "fixed", inset: "0", zIndex: "30", pointerEvents: "none", userSelect: "none",
    WebkitUserSelect: "none", WebkitTouchCallout: "none", fontFamily: "Inter, 'Inter Variable', system-ui, sans-serif" }, document.body);
  root.id = "touch-controls";

  // move stick
  const R = 56;
  const base = el("div", { position: "absolute", left: "calc(28px + env(safe-area-inset-left))", bottom: "calc(28px + env(safe-area-inset-bottom))",
    width: R * 2 + "px", height: R * 2 + "px", borderRadius: "50%", background: PANEL, border: "1px solid " + LINE,
    pointerEvents: "auto", touchAction: "none" }, root);
  const knob = el("div", { position: "absolute", left: R - 24 + "px", top: R - 24 + "px", width: "48px", height: "48px",
    borderRadius: "50%", background: "rgba(242,242,239,0.85)", pointerEvents: "none" }, base);
  let stickId = null;
  const moveStick = (t) => {
    const r = base.getBoundingClientRect();
    let x = (t.clientX - r.left - R) / R, y = (t.clientY - r.top - R) / R;
    const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; }
    knob.style.transform = `translate(${x * R * 0.7}px, ${y * R * 0.7}px)`;
    const k = stickKeys(x, y);
    for (const c in k) key(c, k[c]);
  };
  const endStick = () => { stickId = null; knob.style.transform = ""; for (const c of ["KeyW", "KeyS", "KeyA", "KeyD"]) key(c, false); };
  base.addEventListener("touchstart", (e) => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; moveStick(t); }, { passive: false });
  base.addEventListener("touchmove", (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === stickId) moveStick(t); }, { passive: false });
  const stickUp = (e) => { for (const t of e.changedTouches) if (t.identifier === stickId) endStick(); };
  base.addEventListener("touchend", stickUp); base.addEventListener("touchcancel", stickUp);

  // buttons, bottom right
  const pad = el("div", { position: "absolute", right: "calc(20px + env(safe-area-inset-right))", bottom: "calc(24px + env(safe-area-inset-bottom))",
    display: "grid", gridTemplateColumns: "repeat(2, 64px)", gap: "10px", pointerEvents: "none" }, root);
  let running = false;
  const btn = (label, onDown, onUp) => {
    const b = el("div", { width: "64px", height: "64px", borderRadius: "10px", background: PANEL, border: "1px solid " + LINE, color: TEXT,
      display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: "600", letterSpacing: "0.02em",
      pointerEvents: "auto", touchAction: "none" }, pad);
    b.textContent = label;
    b.addEventListener("touchstart", (e) => { e.preventDefault(); onDown(b); }, { passive: false });
    if (onUp) { b.addEventListener("touchend", (e) => { e.preventDefault(); onUp(b); }); b.addEventListener("touchcancel", () => onUp(b)); }
    return b;
  };
  const runBtn = btn("Run", (b) => { running = !running; key("ShiftLeft", running); b.style.background = running ? ON : PANEL; b.style.color = running ? ON_TEXT : TEXT; });
  btn("Jump", () => key("Space", true), () => key("Space", false));
  btn("Car", () => key("KeyF", true), () => key("KeyF", false));
  btn("Use", () => tap("KeyE"));
  const menu = el("div", { position: "absolute", right: "calc(16px + env(safe-area-inset-right))", top: "calc(16px + env(safe-area-inset-top))",
    padding: "8px 12px", borderRadius: "7px", background: PANEL, border: "1px solid " + LINE, color: TEXT, fontSize: "12px",
    fontWeight: "600", pointerEvents: "auto", touchAction: "none" }, root);
  menu.textContent = "Menu";
  // 33.6: Menu opens the N menu (every screen as a tab); while a menu is open it closes it (Escape)
  menu.addEventListener("touchstart", (e) => { e.preventDefault(); tap(ui.menuOpenRef && ui.menuOpenRef.current ? "Escape" : "KeyN"); }, { passive: false });

  // look: drag on the game view (the stick and buttons sit above it)
  let lookId = null, lx = 0, ly = 0, mountEl = null;
  const look = (dx, dy) => {
    const C = (ui.cfgRef && ui.cfgRef.current) || {}, inv = C.invertY ? -1 : 1;
    const k = 0.0042 * (C.sens || 1);
    if (pl.session.mode === "foot") cc.set_camYaw(cc.camYaw - dx * k);
    else cc.set_carCamOff(cc.carCamOff - dx * k);
    cc.set_camPitch(Math.max(-1.0, Math.min(1.3, cc.camPitch + dy * k * 0.8 * inv)));
    cc.set_lastMouseLook(performance.now() / 1000);
  };
  const hookMount = () => {
    mountEl = scene.mount;
    if (!mountEl) return false;
    mountEl.style.touchAction = "none";
    // preventDefault stops the browser's fake mouse clicks (they would fire the gun and try to lock the pointer)
    mountEl.addEventListener("touchstart", (e) => {
      e.preventDefault();
      if (lookId === null) { const t = e.changedTouches[0]; lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }, { passive: false });
    mountEl.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === lookId) { look(t.clientX - lx, t.clientY - ly); lx = t.clientX; ly = t.clientY; }
    }, { passive: false });
    const up = (e) => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null; };
    mountEl.addEventListener("touchend", up); mountEl.addEventListener("touchcancel", up);
    return true;
  };

  // hide while a menu, shop, map or the garage is open (their own screens take the taps)
  let shown = true;
  const tick = () => {
    if (!mountEl) hookMount();
    const busy = !!(ui.menuOpenRef && ui.menuOpenRef.current) || gs.gunOpen || gst.styleOpen || maps.mapOpen || (pl.session && pl.session.mode === "garage");
    if (busy === shown) {
      shown = !busy;
      root.style.display = shown ? "" : "none";
      if (!shown) { endStick(); releaseAll(); running = false; runBtn.style.background = PANEL; runBtn.style.color = TEXT; }
    }
    // the menu button stays reachable so the pause menu can be closed again (the N menu has its own close button)
    if (!shown && ui.menuOpenRef && ui.menuOpenRef.current && ui.menuTabRef && ui.menuTabRef.current) { root.style.display = ""; base.style.display = pad.style.display = "none"; }
    else { if (!shown) root.style.display = "none"; base.style.display = ""; pad.style.display = "grid"; }
  };
  setInterval(tick, 150);
  window.addEventListener("blur", releaseAll);
}

if (typeof window !== "undefined" && typeof document !== "undefined" && typeof location !== "undefined") {
  let env = null;
  try { env = { search: location.search, coarse: !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches), w: screen.width, h: screen.height }; } catch (e) { env = null; }
  if (env && isPhone(env)) start().catch((e) => console.warn("touch controls off:", e));
}
