/*
  DRIFT DISTRICT — single-file Three.js (r128) open-world sandbox

  ROADMAP
  ✓ Arcade-weighty driving, drifting, skid marks, smoke, ramps, 3 blending cameras
  ✓ On-foot player with real door/enter/exit animations
  ✓ 656 m city: districts, signals, zebras, traffic AI, pedestrians, minimap
  ✓ Carjacking, per-class handling, day/night cycle, rain
  ✓ Realistic pacing, car damage (dents/fire/explosions), police + wanted level, respray garage
  ✓ Motorcycles, supercars, vans, buses, ambulances + fire trucks, Ayan Autos garage (paint/rims/neon/tuning/nitro/storage)
  ✓ Combat: health/armour, fists, pistol/SMG/shotgun, lock-on + mouse aim, drive-bys, pickups; NPCs + police fight back
  ✓ Combat 2: elbows + boxing stance, auto-targeted combos, block/dodge, NPC brawlers that circle and telegraph; sticky gun auto-aim;
    8 weapons (bat, revolver, rifle, sniper...), weapon wheel + loadout; tougher cars, lighter smoke, easier police escapes
  ✓ Online rooms (up to 8): invite links, friends with name tags, host-run shared clock / weather / lights / traffic, host hand-over
  ✓ Mouse-look camera + auto-aim toggle, character customisation, helicopters + parachutes, heat-based wanted level,
    calmer police, tougher cars, bigger starting kit; online: friends' police are shared and fightable, gunfire visible
  ✓ Pause menu (Esc): graphics/camera/HUD/world settings + full controls; slim context hints on screen
  ✓ ULTRA graphics: HDR + MSAA, bloom, god rays, lens flare, motion blur, SSAO, live cube reflections, ACES grade (G toggles)
  NEXT (step by step)
    - Online part 2: shared pedestrians, police chases visible to everyone, optional PvP + chat
    - Sound: engine RPM, tyres, crashes, sirens, horns, city ambience, radio (all synthesized)
    - Drift scoring: combos, near-miss bonuses, high scores
    - Player actions: sprint, jump, punch, ragdoll
    - Smarter AI: crowds react to crashes, honking, lane changes
    - Pause menu + full zoomable map with waypoints and route guidance
    - Missions & money: races, deliveries, taxi fares
  LATER — BIGGER WORLD
    - Expand the map well beyond 656 m: new districts, a raised highway loop with ramps, bridges, tunnels
    - Water: an ocean coastline and inland lakes with shorelines, beaches, piers and docks
    - Drivable boats: speedboats, jet skis, yachts — buoyancy, wave bob, wakes, spray, boarding from docks
*/
import React, { useRef, useEffect, useState } from "react";
import * as THREE from "three";

const MODES = ["Near", "Medium", "Far", "First person"];
const PAINTS = [0x17c3b2, 0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8, 0xff4fd8, 0x7cff3a];
const RIMS = [0xb9bdc6, 0x1a1a1e, 0xd4a537, 0x2ee6d0, 0xc81e1e];
const NEONS = [null, 0xff3fd2, 0x2ee6d0, 0x3a7bff, 0x7cff3a, 0xffb020];
const hexCss = (c) => "#" + c.toString(16).padStart(6, "0");

function GarageMenu({ ui, api, glass, kbd }) {
  const call = (fn, arg) => () => api.current && api.current[fn](arg);
  const section = { marginTop: 14, fontSize: 10, letterSpacing: 2.5, opacity: 0.6, fontWeight: 700 };
  const row = { display: "flex", flexWrap: "wrap", gap: 7, marginTop: 7 };
  const sw = (c, on) => ({
    width: 26, height: 26, borderRadius: 8, cursor: "pointer", background: c == null ? "transparent" : hexCss(c),
    border: on ? "2px solid #fff" : "1px solid rgba(255,255,255,0.25)",
    boxShadow: on ? "0 0 12px rgba(255,255,255,0.55)" : "none", fontSize: 9, color: "#ddd",
    display: "flex", alignItems: "center", justifyContent: "center",
  });
  const seg = (on) => ({
    flex: 1, padding: "7px 0", borderRadius: 8, cursor: "pointer", textAlign: "center", fontSize: 12, fontWeight: 700,
    background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(255,255,255,0.07)",
    border: "1px solid rgba(255,255,255,0.16)", color: "#fff",
  });
  const btn = (accent, disabled) => ({
    width: "100%", marginTop: 8, padding: "10px 0", borderRadius: 10, fontWeight: 800, fontSize: 13, letterSpacing: 1,
    cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.4 : 1, color: "#fff",
    background: accent || "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)",
  });
  const levels = ["STOCK", "L1", "L2", "L3"];
  return (
    <div style={{ ...glass, pointerEvents: "auto", position: "absolute", top: "50%", right: 22, transform: "translateY(-50%)",
      width: 320, maxHeight: "86vh", overflowY: "auto", padding: "18px 18px 16px", animation: "fadeIn 0.35s ease",
      boxShadow: "0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(255,79,216,0.15)" }}>
      <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 22, letterSpacing: 2,
        background: "linear-gradient(90deg,#ff7be6,#9fe8ff)", WebkitBackgroundClip: "text", color: "transparent" }}>AYAN AUTOS</div>
      <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>{ui.name} · body {ui.health}%</div>
      <div style={section}>PAINT</div>
      <div style={row}>{PAINTS.map((c) => <div key={c} style={sw(c, ui.paint === c)} onClick={call("paint", c)} />)}</div>
      <div style={section}>RIMS</div>
      <div style={row}>{RIMS.map((c) => <div key={c} style={sw(c, ui.rim === c)} onClick={call("rim", c)} />)}</div>
      <div style={section}>NEON UNDERGLOW</div>
      <div style={row}>{NEONS.map((c) => <div key={String(c)} style={sw(c, ui.neon === c)} onClick={call("neon", c)}>{c == null ? "OFF" : ""}</div>)}</div>
      <div style={section}>ENGINE</div>
      <div style={{ ...row, flexWrap: "nowrap" }}>{levels.map((l, i) => <div key={l} style={seg(ui.engine === i)} onClick={call("engine", i)}>{l}</div>)}</div>
      <div style={section}>BRAKES</div>
      <div style={{ ...row, flexWrap: "nowrap" }}>{levels.map((l, i) => <div key={l} style={seg(ui.brakes === i)} onClick={call("brakes", i)}>{l}</div>)}</div>
      <div style={section}>NITRO</div>
      <div style={{ ...row, flexWrap: "nowrap" }}>
        <div style={seg(!ui.nitro)} onClick={call("nitro", false)}>NONE</div>
        <div style={seg(ui.nitro)} onClick={call("nitro", true)}>FITTED · <span style={{ opacity: 0.8 }}>SHIFT</span></div>
      </div>
      <button style={btn("linear-gradient(135deg,#2e9b5a,#3fd18a)", ui.health >= 100)} disabled={ui.health >= 100} onClick={call("repair")}>REPAIR</button>
      <button style={btn(null, ui.own || ui.isStored)} disabled={ui.own || ui.isStored} onClick={call("store")}>
        {ui.own ? "YOUR CAR ALWAYS WAITS AT SPAWN" : ui.isStored ? "ALREADY IN YOUR GARAGE" : `STORE IN GARAGE · ${ui.stored}/4`}
      </button>
      <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={call("close")}>DRIVE OUT <span style={{ ...kbd, marginLeft: 8 }}>ESC</span></button>
    </div>
  );
}

/* ---------------- settings: defaults + pause menu ---------------- */
const DEFAULT_CFG = {
  quality: "ultra",            // ultra | classic
  bloom: true, motionBlur: true, sunFx: true, ao: true, refl: true, film: true,
  shadows: "normal",           // off | normal | high
  resScale: "auto",            // auto | 1 | 0.75 | 0.5
  fov: 0,                      // degrees added to every camera
  speedFx: true,               // FOV kick, speed vignette, colour fringe
  shake: true,
  units: "kmh",                // kmh | mph
  timeFlow: 1,                 // 0 frozen, 0.5 slow, 1 normal, 3 fast
  minimap: true, clock: true, camChip: true, hints: true,
  autoAim: false,              // lock onto targets when you fire / swing (off: free aim)
  mouseCam: true,              // click the game to capture the mouse and look around with it
  sens: 1,                     // mouse-look sensitivity
  aimSens: 0.72,               // while aiming (RMB) / scoped, relative to the look speed
  carSens: 1,                  // camera speed in vehicles
  steerSens: 1,                // mouse steering speed
  driveMouse: "camera",        // driving / flying: mouse moves the camera (hold LMB to steer) or steers (hold LMB for camera)
  invertY: false,
  binds: null,                 // custom keys (null = defaults)
  ver: 2,
};
const DEFAULT_LOOK = { skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, style: "short", shades: false, back: "UNIVERSITY\nOF TORONTO",
  facial: "none", eyes: 0x3b2a1a, hat: "none", hatCol: 0x1d1d22 };
const LOOK_SWATCH = {
  skin: [0xf3d2b3, 0xe8bc96, 0xd9a878, 0xc68e62, 0x8d5a3b, 0x5c3a24],
  hair: [0x0d0d0f, 0x20242c, 0x5a3a22, 0xb88a4a, 0xe3c27a, 0xb03a2e, 0x8a8f99, 0x2f6fd8],
  top: [0x002a5c, 0xffffff, 0x1d1d22, 0x8a1c2b, 0x1f6f4a, 0xe0a321, 0x6a3fb5, 0xd94f2b, 0x2f8fd8, 0xff4fd8],
  bot: [0x2b3a55, 0x1d1d22, 0x3b3f4a, 0x6b5a45, 0xc9b28a, 0x7a2a2a, 0xe8e8ea],
  shoe: [0xe8e8ea, 0x1d1d22, 0xb03a2e, 0x2f6fd8, 0xe0a321, 0x6b4a2b],
  eyes: [0x3b2a1a, 0x1a1410, 0x2f6fd8, 0x3d7a4f, 0x8a8f99, 0x6b4a2b],
  hatCol: [0x1d1d22, 0xb03a2e, 0x2f6fd8, 0xe8e8ea, 0x2c8a5a, 0xe0a321],
};
// rebindable keys: [id, what it does, default key]
const BIND_DEFS = [
  ["fwd", "Forward · throttle", "KeyW"], ["back", "Back · brake / reverse", "KeyS"], ["left", "Left", "KeyA"], ["right", "Right", "KeyD"],
  ["jump", "Dodge · handbrake · climb · parachute", "Space"], ["shift", "Sprint · nitro · descend", "ShiftLeft"],
  ["enter", "Enter / exit vehicle · jump out", "KeyE"], ["attack", "Fire / punch", "KeyF"], ["cycle", "Next weapon", "KeyQ"],
  ["wheel", "Weapon wheel (hold)", "Tab"], ["camera", "Camera view", "KeyV"], ["lookback", "Look behind (hold)", "KeyC"],
  ["freecam", "Free camera", "F2"], ["map", "Full map", "KeyM"], ["reset", "Reload (racing: back on track)", "KeyR"], ["time", "Fast-forward time (hold)", "KeyT"],
  ["rain", "Toggle rain", "KeyY"], ["graphics", "Graphics mode", "KeyG"], ["race", "Start / join a street race", "Enter"], ["quit", "Leave the race", "Backspace"],
];
// little white silhouettes for the weapon HUD (64×26)
function weaponIcon(id) {
  const f = 'fill="#fff"';
  const r = (x, y, w, h, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ${f}/>`;
  switch (id) {
    case "fists": return `<path d="M22 8h16a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H24a5 5 0 0 1-5-5v-7a3 3 0 0 1 3-3z" ${f}/>` + r(22, 4, 4, 6, 2) + r(27, 3, 4, 6, 2) + r(32, 3, 4, 6, 2) + r(37, 4, 4, 6, 2);
    case "bat": return `<path d="M4 15 L52 9 a4 4 0 0 1 0 8 L4 18 z" ${f}/>`;
    case "pistol": return r(18, 7, 28, 7, 2) + `<path d="M22 13h9l-3 10h-7z" ${f}/>`;
    case "revolver": return r(26, 8, 24, 4) + r(18, 6, 12, 9, 3) + `<path d="M14 12h8l-3 11h-6z" ${f}/>`;
    case "smg": return r(14, 7, 34, 8, 2) + r(48, 9, 8, 3) + r(22, 14, 6, 10) + r(32, 14, 5, 7) + r(6, 9, 9, 4);
    case "rifle": return r(12, 7, 38, 7, 2) + r(50, 9, 12, 3) + r(24, 13, 6, 10) + r(34, 13, 5, 6) + `<path d="M2 8h11v8H4z" ${f}/>`;
    case "shotgun": return r(18, 8, 44, 5, 2) + r(26, 13, 20, 4) + `<path d="M2 9h17v6l-12 5H2z" ${f}/>`;
    case "sniper": return r(14, 9, 48, 4, 2) + r(22, 3, 18, 5, 2) + r(24, 13, 5, 9) + `<path d="M2 9h13v7l-10 4H2z" ${f}/>`;
    case "hminigun": return r(8, 5, 40, 4, 2) + r(8, 11, 44, 4, 2) + r(8, 17, 40, 4, 2) + r(2, 3, 10, 20, 3) + r(52, 10, 6, 6, 2);
    case "hmissile": return `<path d="M6 10h40l12 3-12 3H6z" ${f}/>` + `<path d="M8 10l-6-6h8l6 6zM8 16l-6 6h8l6-6z" ${f}/>` + r(26, 7, 8, 3) + r(26, 16, 8, 3);
    case "rpg": return r(6, 9, 46, 8, 3) + `<path d="M52 7l10 6-10 6z" ${f}/>` + r(20, 16, 5, 8) + r(32, 16, 4, 6) + r(24, 4, 8, 5);
    default: return "";
  }
}
const BIND_LABEL = Object.fromEntries(BIND_DEFS.map(([id, d]) => [id, d]));
const DEFAULT_BINDS = Object.fromEntries(BIND_DEFS.map(([id, , k]) => [id, k]));
function keyLabel(code) {
  if (!code) return "—";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "NUM " + code.slice(6);
  const M = { ShiftLeft: "SHIFT", ShiftRight: "R-SHIFT", ControlLeft: "CTRL", ControlRight: "R-CTRL", AltLeft: "ALT", AltRight: "R-ALT",
    Space: "SPACE", Enter: "ENTER", Backspace: "BACKSPACE", Tab: "TAB", CapsLock: "CAPS", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
    BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backslash: "\\", Minus: "-", Equal: "=", Backquote: "`" };
  return M[code] || code.toUpperCase();
}
// pressed key -> the default key the game logic listens for ("" = that key now does nothing)
function buildRemap(binds) {
  const map = new Map(), cur = new Set(Object.values(binds));
  for (const [id, , def] of BIND_DEFS) { const k = binds[id] || def; if (k !== def) map.set(k, def); }
  for (const [id, , def] of BIND_DEFS) if (!cur.has(def) && !map.has(def)) map.set(def, "");
  if (binds.shift !== "ShiftLeft" && !cur.has("ShiftRight")) map.set("ShiftRight", "");
  return map;
}

// the Controls tabs: rows are [keys, description]; keys as an array of bind ids are clickable to change
const CONTROLS = [
  ["On foot", [
    [["fwd", "left", "back", "right"], "Walk · turn (arrow keys work too)"],
    [["enter"], "Get in a car · steal one from traffic or a parked one"],
    [["enter"], "Online: next to a friend's car or helicopter, ride with them (3 seats in a car, 2 in a heli); again to get out"],
    [["shift"], "Sprint (hold; uses stamina: the yellow bar under your health)"],
    [["jump"], "Jump"],
    ["SHIFT ×2", "Dash: double-tap sprint for a quick burst (slips punches)"],
    ["Mouse", "Orbit the camera (click the game to capture the mouse, Esc releases it)"],
  ]],
  ["Fighting", [
    ["LMB", "Fists: auto-targets the nearest opponent; keep pressing for jab → cross → hook → uppercut"],
    ["RMB (hold)", "Fists / bat: block (punches land on your guard and stagger them)"],
    [["attack"], "Fire / punch (same as LMB)"],
    ["LMB", "Guns: fire with sticky auto-aim on the nearest threat"],
    ["RMB (hold)", "Guns: aim at the person nearest your cursor"],
    [["wheel"], "Weapon wheel (time slows), release to equip"],
    [["cycle"], "Next weapon"],
    ["1 – 8 / wheel", "Pick a weapon directly / scroll through them"],
    ["Online", "Other players can be shot, punched and rammed. Auto-aim only locks onto a player after they hit you"],
  ]],
  ["Driving", [
    [["fwd", "back"], "Throttle · brake / reverse"],
    [["left", "right"], "Steer"],
    [["jump"], "Handbrake · drift"],
    [["shift"], "Nitro (fit it at Ayan Autos)"],
    [["enter"], "Get out (when slow)"],
    ["Mouse", "Orbit the camera around the car (it settles back behind you)"],
    ["LMB (hold) + mouse", "Steer with the mouse (swap in Camera & HUD → Driving / flying mouse)"],
    ["RMB + LMB", "Drive-by: aim, then fire (with a gun out)"],
    [["reset"], "Reload your gun"],
  ]],
  ["Helicopter", [
    [["enter"], "Board at a helipad (H on the map, east of where you start)"],
    [["fwd", "back"], "Fly forward / back"],
    [["left", "right"], "Turn"],
    [["jump", "shift"], "Climb / descend"],
    ["LMB / F", "Fire the helicopter weapon: MINIGUN or HOMING MISSILES (TAB, Q, wheel or 1 / 2 to switch)"],
    ["Missiles", "Hold the crosshair on a car or person: orange ring = locking, red = locked, then fire"],
    ["Mouse flying", "Settings → mouse steers the vehicle: the mouse turns and pitches the helicopter"],
    [["enter"], "In the air: jump out, then the dodge key opens your parachute (move keys steer)"],
  ]],
  ["Camera", [
    [["camera"], "Near · medium · far · first person"],
    [["lookback"], "Look behind you (hold)"],
    ["RMB (sniper)", "Scope in; mouse wheel or [ / ] zooms"],
    [["freecam"], "Free camera: move keys fly, mouse (or LMB-drag) looks, Q/E or wheel height, Z/C zoom, SHIFT fast"],
    [["map"], "Full city map (wheel zooms, drag pans)"],
  ]],
  ["Racing", [
    ["RACE HQ", "The red-lit garage across the road from Ayan Autos. Drive in and stop on the chequered pad"],
    [["race"], "On the pad: open a race (friends online get 20 s to join) · press again to start now · join a friend's race"],
    ["Raceway", "Racers are taken to the Drift District Raceway, a separate circuit with no traffic; everyone else stays in the city"],
    [["fwd", "back"], "Throttle (automatic gears) · brake"],
    [["jump"], "Handbrake drift. A hard brake into a fast corner kicks the back out too; stay on the throttle to hold the slide"],
    [["shift"], "Nitro. It refills as you drift (and slowly on its own)"],
    [["reset"], "Back onto the track if you get stuck"],
    ["RMB", "Aim: locks onto the nearest opponent's tyre (with aim assist on); the camera pans with the mouse"],
    ["RMB + LMB", "Shoot. A shot tyre goes flat: slower, less grip, pulls to one side, sparks off the rim"],
    ["Pickups", "Blue NITRO fills the tank · purple OVERDRIVE = 6 s unlimited nitro · green REPAIR fixes tyres · yellow AMMO"],
    ["Shortcuts", "Yellow signs: DIRT JUMPS (rough, kicker ramps) and RIVER JUMP (go fast or land in the water)"],
    [["quit"], "Leave the race (or LEAVE RACE in the pause menu)"],
  ]],
  ["World", [
    [["time"], "Fast-forward time (hold)"],
    [["rain"], "Toggle rain"],
    [["graphics"], "Graphics: ULTRA / CLASSIC"],
    ["ESC / P", "Pause · settings"],
    ["Teal square", "Ayan Autos (by spawn): paint, rims, neon, tuning, nitro, repair, storage"],
    ["Pink square", "Respray: drive in while wanted to lose the police"],
    ["Green / blue", "Health / armour pickups (glowing rings on sidewalks)"],
    ["Gold → purple", "Bat, pistol, revolver, SMG, rifle, shotgun, sniper pickups (one of each near spawn)"],
  ]],
];

function ControlsPanel({ cfg, setCfg, head, btn, kbd }) {
  const [sub, setSub] = useState(0);
  const [listen, setListen] = useState(null);
  const binds = cfg.binds || DEFAULT_BINDS;
  useEffect(() => {
    if (!listen) return;
    const onKey = (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === "Escape") { setListen(null); return; }
      if (e.code === "KeyP") return;   // reserved for pause
      setCfg((c) => {
        const b = { ...(c.binds || DEFAULT_BINDS) };
        const old = b[listen];
        for (const id in b) if (id !== listen && b[id] === e.code) b[id] = old;   // swap with whatever used it
        b[listen] = e.code;
        return { ...c, binds: b };
      });
      setListen(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listen, setCfg]);
  const chip = (id) => (
    <span key={id} title={BIND_LABEL[id] + " — click, then press a key"} onClick={() => setListen(listen === id ? null : id)}
      style={{ ...kbd, cursor: "pointer", marginRight: 4, display: "inline-block",
        background: listen === id ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : binds[id] !== DEFAULT_BINDS[id] ? "rgba(255,79,216,0.22)" : kbd.background,
        outline: listen === id ? "none" : "1px dashed rgba(255,255,255,0.28)", outlineOffset: 1 }}>
      {listen === id ? "PRESS A KEY…" : keyLabel(binds[id])}
    </span>
  );
  const [group, list] = CONTROLS[sub];
  const changed = BIND_DEFS.some(([id, , d]) => binds[id] !== d);
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 12 }}>
        {CONTROLS.map(([g], i) => (
          <div key={g} style={mSeg(i === sub)} onClick={() => { setSub(i); setListen(null); }}>{g.toUpperCase()}</div>
        ))}
      </div>
      <div style={{ ...head, marginTop: 2 }}>{group.toUpperCase()} · CLICK A KEY TO CHANGE IT</div>
      {list.map(([k, d], i) => (
        <div key={i} style={{ display: "flex", gap: 14, padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.06)", fontSize: 13, alignItems: "center" }}>
          <div style={{ width: 170, flexShrink: 0 }}>{Array.isArray(k) ? k.map(chip) : <span style={kbd}>{k}</span>}</div>
          <div style={{ opacity: 0.85 }}>{d}</div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14 }}>
        <button style={{ ...btn(), width: "auto", padding: "8px 14px", fontSize: 10, opacity: changed ? 1 : 0.45 }}
          onClick={() => { setListen(null); setCfg((c) => ({ ...c, binds: { ...DEFAULT_BINDS } })); }}>RESET ALL KEYS</button>
        <div style={{ fontSize: 11, opacity: 0.5 }}>Esc cancels. Picking a key that's already used swaps the two. Settings are saved in this browser.</div>
      </div>
    </div>
  );
}

const mSeg = (on) => ({
  padding: "6px 11px", borderRadius: 8, cursor: "pointer", fontSize: 11, fontWeight: 700, letterSpacing: 0.5, whiteSpace: "nowrap",
  background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(255,255,255,0.07)",
  border: "1px solid rgba(255,255,255,0.16)", color: "#fff",
});
function MRow({ title, hint, dim, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "9px 0",
      borderBottom: "1px solid rgba(255,255,255,0.07)", opacity: dim ? 0.38 : 1, pointerEvents: dim ? "none" : "auto" }}>
      <div><div style={{ fontSize: 13, opacity: 0.92 }}>{title}</div>{hint && <div style={{ fontSize: 11, opacity: 0.5, marginTop: 1 }}>{hint}</div>}</div>
      <div style={{ display: "flex", gap: 5, flexShrink: 0, alignItems: "center" }}>{children}</div>
    </div>
  );
}
function MToggle({ c, k, title, hint, dim }) {
  const on = c.cfg[k];
  return (
    <MRow title={title} hint={hint} dim={dim}>
      <div onClick={() => c.set(k, !on)} style={{ width: 40, height: 22, borderRadius: 11, cursor: "pointer", position: "relative",
        background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(255,255,255,0.14)", transition: "background 0.2s" }}>
        <div style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 16, height: 16, borderRadius: 8,
          background: "#fff", transition: "left 0.2s", boxShadow: "0 1px 4px rgba(0,0,0,0.4)" }} />
      </div>
    </MRow>
  );
}
function MSeg({ c, k, opts, title, hint, dim }) {
  return (
    <MRow title={title} hint={hint} dim={dim}>
      {opts.map(([v, t]) => <div key={String(v)} style={mSeg(c.cfg[k] === v)} onClick={() => c.set(k, v)}>{t}</div>)}
    </MRow>
  );
}

function WeaponWheel({ data, sel, onPick }) {
  const [hi, setHi] = useState(data.cur);
  const n = data.items.length, R = 150;
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(x, y) < 40) return;
    let a = Math.atan2(x, -y); if (a < 0) a += Math.PI * 2;
    const i = Math.round(a / ((Math.PI * 2) / n)) % n;
    if (data.items[i].owned) { setHi(i); sel.current = i; }
  };
  const shown = data.hi != null ? data.hi : hi;
  const it = data.items[shown] || data.items[data.cur];
  return (
    <div onMouseMove={move} onMouseDown={() => onPick(shown)} style={{ position: "absolute", inset: 0, zIndex: 15, cursor: "pointer",
      background: "radial-gradient(circle at center, rgba(10,8,24,0.35) 0%, rgba(10,8,24,0.6) 60%)", animation: "fadeIn 0.12s ease" }}>
      <div style={{ position: "absolute", left: "50%", top: "50%", width: 0, height: 0 }}>
        {data.items.map((w, i) => {
          const a = (i / n) * Math.PI * 2, x = Math.sin(a) * R, y = -Math.cos(a) * R, on = i === shown;
          return (
            <div key={w.name} style={{ position: "absolute", left: x - 56, top: y - 34, width: 112, height: 68, borderRadius: 14,
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
              background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(18,16,38,0.72)",
              border: on ? "1px solid rgba(255,255,255,0.7)" : "1px solid rgba(255,255,255,0.16)",
              boxShadow: on ? "0 0 24px rgba(255,79,216,0.55)" : "none", opacity: w.owned ? 1 : 0.28, color: "#fff",
              transform: on ? "scale(1.08)" : "none", transition: "transform 0.1s, background 0.1s" }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, textAlign: "center", lineHeight: 1.1 }}>{w.name}</div>
              <div style={{ fontSize: 10, opacity: 0.75, fontFamily: "ui-monospace, Menlo, monospace" }}>
                {!w.owned ? "—" : w.txt ? w.txt : w.melee ? "melee" : `${w.mag}/${w.res}`}
              </div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: -72, top: -72, width: 144, height: 144, borderRadius: "50%", background: "rgba(14,12,30,0.72)",
          border: "1px solid rgba(255,255,255,0.14)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }} />
        <div style={{ position: "absolute", left: -60, top: -30, width: 120, height: 60, textAlign: "center", color: "#fff" }}>
          <div style={{ fontSize: 10, letterSpacing: 2, opacity: 0.55 }}>EQUIP</div>
          <div style={{ fontSize: 14, fontWeight: 900, letterSpacing: 0.8 }}>{it ? it.name : ""}</div>
          <div style={{ fontSize: 10, opacity: 0.5, marginTop: 2 }}>release TAB</div>
        </div>
      </div>
    </div>
  );
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newRoomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
const inviteLink = (room) => { try { const u = new URL(window.location.href); u.search = ""; u.hash = ""; u.searchParams.set("room", room); return u.toString(); } catch (e) { return ""; } };
const cleanName = (v) => v.replace(/[^\w .\-]/g, "");
const inputStyle = {
  background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 9, color: "#fff",
  padding: "8px 11px", fontSize: 13, outline: "none", fontFamily: "inherit",
};

function OnlinePanel({ net, api, name, setName, head, btn }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const on = net.state === "on";
  const join = (c) => { const r = (c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (r && api.current) api.current.netJoin(r, name); };
  const copy = () => {
    const link = inviteLink(net.room);
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, done); else done();
  };
  return (
    <>
      <div style={{ ...head, marginTop: 4 }}>YOUR NAME</div>
      <input value={name} maxLength={16} onChange={(e) => setName(cleanName(e.target.value))} disabled={on}
        style={{ ...inputStyle, width: 220, marginTop: 8, opacity: on ? 0.6 : 1 }} />
      {!on && (
        <>
          <div style={head}>PLAY WITH FRIENDS</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={() => join(newRoomCode())}>CREATE A ROOM</button>
            <span style={{ opacity: 0.5, fontSize: 12 }}>or join one:</span>
            <input value={code} placeholder="CODE" maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") join(code); }} style={{ ...inputStyle, width: 90, letterSpacing: 2, textTransform: "uppercase" }} />
            <button style={btn()} onClick={() => join(code)}>JOIN</button>
          </div>
          {net.state === "connecting" && <div style={{ marginTop: 12, fontSize: 13, opacity: 0.8 }}>Connecting to room {net.room}…</div>}
          {net.state === "error" && net.err && <div style={{ marginTop: 12, fontSize: 13, color: "#ff9a8a" }}>{net.err}</div>}
          <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 14, lineHeight: 1.5 }}>
            Create a room, then send your friends the invite link. They just open it in a browser and press Join; no accounts needed. Up to 8 players.
          </div>
        </>
      )}
      {on && (
        <>
          <div style={head}>ROOM</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
            <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: 5, fontFamily: "ui-monospace, Menlo, monospace" }}>{net.room}</div>
            <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={copy}>{copied ? "LINK COPIED ✓" : "COPY INVITE LINK"}</button>
          </div>
          <div style={{ fontSize: 11, opacity: 0.5, marginTop: 6, wordBreak: "break-all" }}>{inviteLink(net.room)}</div>
          <div style={head}>PLAYERS · {net.peers.length + 1}/8</div>
          {[{ id: net.id, name: net.name + " (you)" }, ...net.peers].map((p) => (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.07)", fontSize: 13 }}>
              <span>{p.name}</span>
              {p.id === net.host && <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, color: "#ffd38a" }}>HOST · RUNS THE CITY</span>}
            </div>
          ))}
          <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 12, lineHeight: 1.5 }}>
            Time of day, weather, traffic lights and traffic are shared: the host's game runs them for everyone.
            If the host leaves, someone else takes over automatically. Online, the menu doesn't pause the city.
          </div>
          <button style={{ ...btn(), marginTop: 14 }} onClick={() => api.current && api.current.netLeave()}>LEAVE ROOM</button>
        </>
      )}
    </>
  );
}

function CharacterPanel({ look, setLook, head, btn }) {
  const set = (k, v) => setLook((l) => ({ ...l, [k]: v }));
  const sw = (hex, on) => ({
    width: 28, height: 28, borderRadius: 8, cursor: "pointer", background: hexCss(hex),
    border: on ? "2px solid #fff" : "1px solid rgba(255,255,255,0.25)", boxShadow: on ? "0 0 10px rgba(255,255,255,0.5)" : "none",
  });
  const row = (k, label) => (
    <>
      <div style={head}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 8 }}>
        {LOOK_SWATCH[k].map((h) => <div key={h} style={sw(h, look[k] === h)} onClick={() => set(k, h)} />)}
      </div>
    </>
  );
  return (
    <>
      {row("skin", "SKIN TONE")}
      {row("hair", "HAIR COLOUR")}
      <div style={head}>HAIR STYLE</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["short", "SHORT"], ["buzz", "BUZZ"], ["long", "LONG"], ["pony", "PONYTAIL"], ["bun", "BUN"], ["spiky", "SPIKY"], ["mohawk", "MOHAWK"], ["afro", "AFRO"], ["bald", "SHAVED"]].map(([v, t]) => <div key={v} style={mSeg((look.style || "short") === v)} onClick={() => set("style", v)}>{t}</div>)}
      </div>
      <div style={head}>FACIAL HAIR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["none", "CLEAN"], ["stubble", "STUBBLE"], ["mustache", "MUSTACHE"], ["goatee", "GOATEE"], ["beard", "BEARD"], ["full", "BEARD + MUSTACHE"]].map(([v, t]) => <div key={v} style={mSeg((look.facial || "none") === v)} onClick={() => set("facial", v)}>{t}</div>)}
      </div>
      {row("eyes", "EYE COLOUR")}
      <div style={head}>HEADWEAR & EYEWEAR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["none", "NO HAT"], ["cap", "CAP"], ["beanie", "BEANIE"]].map(([v, t]) => <div key={v} style={mSeg((look.hat || "none") === v)} onClick={() => set("hat", v)}>{t}</div>)}
        <div style={{ ...mSeg(look.shades), marginLeft: 10 }} onClick={() => set("shades", !look.shades)}>SUNGLASSES</div>
      </div>
      {(look.hat || "none") !== "none" && row("hatCol", "HAT COLOUR")}
      {row("top", "SHIRT")}
      {row("bot", "PANTS")}
      {row("shoe", "SHOES")}
      <div style={head}>PRINT ON YOUR BACK (2 LINES MAX)</div>
      <textarea value={look.back} rows={2} maxLength={29} onChange={(e) => set("back", e.target.value.toUpperCase().split("\n").slice(0, 2).join("\n"))}
        style={{ ...inputStyle, width: 240, marginTop: 8, resize: "none", letterSpacing: 1, lineHeight: 1.4 }} />
      <div>
        <button style={{ ...btn(), marginTop: 14 }} onClick={() => setLook({ ...DEFAULT_LOOK })}>RESET LOOK</button>
      </div>
      <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 10 }}>Friends online see your look too.</div>
    </>
  );
}

function SettingsMenu({ cfg, setCfg, tab, setTab, api, info, setInfo, onClose, glass, kbd, net, name, setName, look, setLook }) {
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));
  const ultra = cfg.quality === "ultra";
  const tabs = [["online", "Online"], ["loadout", "Loadout"], ["graphics", "Graphics"], ["display", "Camera & HUD"], ["world", "World"], ["controls", "Controls"]];
  const c = { cfg, set };
  const seg = mSeg;
  const head = { fontSize: 10, letterSpacing: 2.5, opacity: 0.55, fontWeight: 700, marginTop: 16, marginBottom: 2 };
  const hh = Math.floor(info.tod), mm = Math.floor((info.tod % 1) * 60);
  const btn = (accent) => ({ padding: "10px 16px", borderRadius: 10, fontWeight: 800, fontSize: 12, letterSpacing: 1.2, cursor: "pointer",
    color: "#fff", background: accent || "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)" });

  return (
    <div onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{ position: "absolute", inset: 0,
        background: tab === "character" ? "linear-gradient(90deg, rgba(8,6,20,0.55) 0%, rgba(8,6,20,0.15) 55%, rgba(8,6,20,0) 100%)" : "rgba(8,6,20,0.45)",
        backdropFilter: tab === "character" ? "none" : "blur(3px)", WebkitBackdropFilter: tab === "character" ? "none" : "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: tab === "character" ? "flex-start" : "center", paddingLeft: tab === "character" ? "3vw" : 0,
        animation: "fadeIn 0.25s ease", zIndex: 20 }}>
      <div style={{ ...glass, pointerEvents: "auto", background: "rgba(18,16,38,0.78)", width: tab === "character" ? "min(600px, 94vw)" : "min(760px, 94vw)", height: "min(560px, 88vh)",
        display: "flex", overflow: "hidden", boxShadow: "0 24px 70px rgba(0,0,0,0.55), 0 0 40px rgba(122,92,255,0.15)" }}>
        {/* tab rail */}
        <div style={{ width: 178, flexShrink: 0, padding: "20px 12px", borderRight: "1px solid rgba(255,255,255,0.08)",
          display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 18, letterSpacing: 2, marginBottom: 2,
            background: "linear-gradient(90deg,#ff7be6,#9fe8ff)", WebkitBackgroundClip: "text", color: "transparent" }}>{net.state === "on" ? "MENU" : "PAUSED"}</div>
          <div style={{ fontSize: 10, letterSpacing: 2, opacity: 0.45, marginBottom: 14 }}>DRIFT DISTRICT</div>
          {tabs.map(([id, t]) => (
            <div key={id} onClick={() => setTab(id)} style={{ padding: "9px 12px", borderRadius: 9, cursor: "pointer", fontSize: 13, fontWeight: 650,
              background: tab === id ? "rgba(255,255,255,0.12)" : "transparent",
              borderLeft: tab === id ? "3px solid #ff4fd8" : "3px solid transparent" }}>{t}</div>
          ))}
          <div style={{ flex: 1 }} />
          <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={onClose}>RESUME</button>
          {info.inRace ? (
            <button style={{ ...btn("linear-gradient(135deg,#ff4f4f,#c0262c)"), marginTop: 6 }} onClick={() => { api.current && api.current.leaveRace(); onClose(); }}>LEAVE RACE</button>
          ) : (
            <button style={{ ...btn(), marginTop: 6 }} onClick={() => { api.current && api.current.respawn(); onClose(); }}>RESPAWN</button>
          )}
          <button style={{ ...btn(), marginTop: 6, fontSize: 10, opacity: 0.75 }} onClick={() => setCfg({ ...DEFAULT_CFG })}>RESTORE DEFAULTS</button>
        </div>

        {/* content */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 22px 20px" }}>
          {tab === "online" && <OnlinePanel net={net} api={api} name={name} setName={setName} head={head} btn={btn} />}
          {tab === "character" && <CharacterPanel look={look} setLook={setLook} head={head} btn={btn} />}
          {tab === "loadout" && <>
            <div style={{ ...head, marginTop: 4 }}>WEAPONS · CLICK TO EQUIP</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8, marginTop: 8 }}>
              {(info.items || []).map((w, i) => (
                <div key={w.name} onClick={() => { if (!w.owned || !api.current) return; api.current.selectWeapon(i); setInfo(api.current.state()); }}
                  style={{ padding: "10px 12px", borderRadius: 10, cursor: w.owned ? "pointer" : "default", opacity: w.owned ? 1 : 0.35,
                    background: info.cur === i ? "linear-gradient(135deg,rgba(255,79,216,0.35),rgba(122,92,255,0.35))" : "rgba(255,255,255,0.06)",
                    border: info.cur === i ? "1px solid rgba(255,140,230,0.8)" : "1px solid rgba(255,255,255,0.12)" }}>
                  <div style={{ fontSize: 10, opacity: 0.5, fontWeight: 700 }}>{i + 1}</div>
                  <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 0.8 }}>{w.name}</div>
                  <div style={{ fontSize: 11, opacity: 0.65, marginTop: 2, fontFamily: "ui-monospace, Menlo, monospace" }}>
                    {!w.owned ? "not found yet" : w.melee ? "melee" : `${w.mag} / ${w.res}`}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, opacity: 0.5, marginTop: 12 }}>Find more weapons at the glowing rings around the city. In game: hold TAB for the weapon wheel, or press 1–8.</div>
            <div style={{ marginTop: 10 }}>
              <MToggle c={c} k="autoAim" title="Aim assist" hint="On: firing or holding RMB locks onto the nearest threat, fists home in. Off: bullets go exactly where the crosshair is, RMB just aims" />
            </div>
          </>}
          {tab === "graphics" && <>
            <MSeg c={c} k="quality" title="Quality" hint={info.ultraOk ? "ULTRA = post-processing (press G to switch) · CLASSIC = fastest" : "ULTRA needs WebGL2 (not available in this browser)"}
              opts={info.ultraOk ? [["ultra", "ULTRA"], ["classic", "CLASSIC"]] : [["classic", "CLASSIC"]]} />
            <MSeg c={c} k="resScale" title="Render resolution" hint="Auto lowers it when frames run slow" dim={!ultra}
              opts={[["auto", "AUTO"], [1, "100%"], [0.75, "75%"], [0.5, "50%"]]} />
            <MSeg c={c} k="shadows" title="Shadows" opts={[["off", "OFF"], ["normal", "NORMAL"], ["high", "HIGH"]]} />
            <div style={head}>ULTRA EFFECTS</div>
            <MToggle c={c} k="bloom" title="Bloom" hint="Glow on neon, lamps, tail lights, fire" dim={!ultra} />
            <MToggle c={c} k="motionBlur" title="Motion blur" hint="At speed; your own car stays sharp" dim={!ultra} />
            <MToggle c={c} k="sunFx" title="Sun rays & lens flare" dim={!ultra} />
            <MToggle c={c} k="ao" title="Ambient occlusion" hint="Contact shading at walls, curbs, under cars" dim={!ultra} />
            <MToggle c={c} k="refl" title="Live reflections" hint="Paint, glass and wet roads reflect the city" dim={!ultra} />
            <MToggle c={c} k="film" title="Film grain & vignette" dim={!ultra} />
          </>}

          {tab === "display" && <>
            <div style={{ ...head, marginTop: 4 }}>AIM & MOUSE</div>
            <MToggle c={c} k="autoAim" title="Aim assist" hint="On: firing or holding RMB locks onto the nearest threat, fists home in. Off: bullets go exactly where the crosshair is, RMB just aims" />
            <MToggle c={c} k="mouseCam" title="Mouse look" hint="Click the game to capture the mouse, move it to look around. Esc releases it" />
            <MSeg c={c} k="driveMouse" title="Driving / flying mouse" dim={!cfg.mouseCam}
              hint={cfg.driveMouse === "camera" ? "Mouse moves the camera; hold LMB to steer with it" : "Mouse steers; hold LMB to look around"}
              opts={[["camera", "CAMERA"], ["vehicle", "VEHICLE"]]} />
            <MToggle c={c} k="invertY" title="Invert mouse Y" dim={!cfg.mouseCam} />
            <MRow title="Mouse sensitivity" hint={"Looking around · " + cfg.sens.toFixed(1) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={3} step={0.05} value={cfg.sens} onChange={(e) => set("sens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Aim sensitivity" hint={"While aiming (RMB) or scoped · " + (cfg.aimSens ?? 0.72).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.15} max={1.6} step={0.05} value={cfg.aimSens ?? 0.72} onChange={(e) => set("aimSens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Vehicle camera sensitivity" hint={(cfg.carSens ?? 1).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={2.5} step={0.05} value={cfg.carSens ?? 1} onChange={(e) => set("carSens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Mouse steering sensitivity" hint={"Hold LMB + mouse to steer · " + (cfg.steerSens ?? 1).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={2.5} step={0.05} value={cfg.steerSens ?? 1} onChange={(e) => set("steerSens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <div style={head}>CAMERA</div>
            <MRow title="Field of view" hint={(cfg.fov > 0 ? "+" : "") + cfg.fov + "° from default"}>
              <input type="range" min={-10} max={20} step={1} value={cfg.fov} onChange={(e) => set("fov", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MToggle c={c} k="speedFx" title="Speed effects" hint="FOV kick, edge vignette and colour fringe at speed" />
            <MToggle c={c} k="shake" title="Camera shake" hint="Crashes and explosions" />
            <MSeg c={c} k="units" title="Speed units" opts={[["kmh", "KM/H"], ["mph", "MPH"]]} />
            <div style={head}>HUD</div>
            <MToggle c={c} k="hints" title="Control hints" hint="The small key line in the top-left corner" />
            <MToggle c={c} k="minimap" title="Minimap, health & weapon" />
            <MToggle c={c} k="clock" title="Clock" />
            <MToggle c={c} k="camChip" title="Camera mode label" />
          </>}

          {tab === "world" && <>
            <MRow title="Time of day" hint={String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0")}>
              <input type="range" min={0} max={23.98} step={0.05} value={info.tod}
                onChange={(e) => { const h = +e.target.value; setInfo((i) => ({ ...i, tod: h })); api.current && api.current.setTod(h); }}
                style={{ width: 200, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Quick pick">
              {[["Dawn", 6.2], ["Noon", 12.5], ["Sunset", 18.3], ["Night", 22.5]].map(([t, h]) => (
                <div key={t} style={seg(Math.abs(info.tod - h) < 0.05)} onClick={() => { setInfo((i) => ({ ...i, tod: h })); api.current && api.current.setTod(h); }}>{t.toUpperCase()}</div>
              ))}
            </MRow>
            <MSeg c={c} k="timeFlow" title="Time flow" hint="Normal: one game hour every 40 s"
              opts={[[0, "FROZEN"], [0.5, "SLOW"], [1, "NORMAL"], [3, "FAST"]]} />
            <MRow title="Weather" hint="Rain also wets the roads and fogs the distance">
              {[[false, "CLEAR"], [true, "RAIN"]].map(([v, t]) => (
                <div key={t} style={seg(info.rain === v)} onClick={() => { setInfo((i) => ({ ...i, rain: v })); api.current && api.current.setRain(v); }}>{t}</div>
              ))}
            </MRow>
          </>}

          {tab === "controls" && <ControlsPanel cfg={cfg} setCfg={setCfg} head={head} btn={btn} kbd={kbd} />}
        </div>
      </div>
    </div>
  );
}

export default function DriftDistrict() {
  const mountRef = useRef(null);
  const speedRef = useRef(null);
  const driftRef = useRef(null);
  const airRef = useRef(null);
  const vignetteRef = useRef(null);
  const promptRef = useRef(null);
  const minimapRef = useRef(null);
  const zoneRef = useRef(null);
  const clockRef = useRef(null);
  const starsRef = useRef(null);
  const healthRef = useRef(null);
  const healthWrapRef = useRef(null);
  const msgRef = useRef(null);
  const bigRef = useRef(null);
  const fadeRef = useRef(null);
  const [mode, setMode] = useState(1);
  const [freeCamOn, setFreeCamOn] = useState(false);
  const [started, setStarted] = useState(false);
  const [garageUI, setGarageUI] = useState(null);
  const garageApi = useRef(null);
  const nitroRef = useRef(null);
  const crossRef = useRef(null);
  const hitRef = useRef(null);
  const weapRef = useRef(null);
  const hpRef = useRef(null), godRef = useRef(null);
  const [styleUI, setStyleUI] = useState(false);
  const styleApi = useRef(null);
  const armRef = useRef(null);
  const hurtRef = useRef(null);
  const nitroWrapRef = useRef(null);
  const hintRef = useRef(null);
  const stamRef = useRef(null);
  const scopeRef = useRef(null);
  const raceHudRef = useRef(null), raceBigRef = useRef(null), raceResRef = useRef(null), mapRef = useRef(null), raceDashRef = useRef(null);
  const raceCtlRef = useRef(null), raceLockRef = useRef(null), wIconRef = useRef(null);
  const [mapOn, setMapOn] = useState(false);
  const [wheel, setWheel] = useState(null);   // weapon wheel contents while TAB is held
  const [netInfo, setNetInfo] = useState({ state: "off", room: "", id: null, host: null, err: "", name: "", peers: [] });
  const [playerName, setPlayerName] = useState(() => "Player" + Math.floor(10 + Math.random() * 90));
  const [invite] = useState(() => { try { return (new URL(window.location.href).searchParams.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); } catch (e) { return ""; } });
  const [inviteOpen, setInviteOpen] = useState(true);
  const wheelSel = useRef(0);
  // settings live in React state; the game loop reads them through cfgRef every frame
  const [cfg, setCfg] = useState(() => {
    try {
      const sv = JSON.parse(window.localStorage.getItem("dd_cfg") || "null");
      if (sv && typeof sv === "object") {
        if (!sv.ver || sv.ver < 2) { sv.autoAim = false; sv.ver = 2; }   // new default: free aim
        delete sv.timeFlow;                                              // the clock always starts running
        return { ...DEFAULT_CFG, ...sv };
      }
    } catch (e) { /* no storage */ }
    return DEFAULT_CFG;
  });
  useEffect(() => { try { window.localStorage.setItem("dd_cfg", JSON.stringify(cfg)); } catch (e) { /* no storage */ } }, [cfg]);
  const [look, setLook] = useState(() => {
    try { const sv = JSON.parse(window.localStorage.getItem("dd_look") || "null"); if (sv && typeof sv === "object") return { ...DEFAULT_LOOK, ...sv }; } catch (e) { /* no storage */ }
    return DEFAULT_LOOK;
  });
  useEffect(() => { try { window.localStorage.setItem("dd_look", JSON.stringify(look)); } catch (e) { /* no storage */ } }, [look]);
  const lookRef = useRef(look);
  lookRef.current = look;
  const menuTabRef = useRef(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const [menu, setMenu] = useState(null);          // null = playing, else the open tab
  const menuOpenRef = useRef(false);
  menuOpenRef.current = !!menu;
  menuTabRef.current = menu;
  const lastTab = useRef("loadout");
  const [info, setInfo] = useState({ tod: 18, rain: false, ultraOk: true, items: [], cur: 0 });
  const gameApi = useRef(null);
  const openMenu = () => {
    if (gameApi.current) { gameApi.current.releaseInputs(); gameApi.current.unlockMouse(); setInfo(gameApi.current.state()); }
    setMenu(lastTab.current);
  };
  const closeMenu = () => setMenu(null);
  const menuCtl = useRef(null);
  menuCtl.current = { open: openMenu, close: closeMenu, isOpen: !!menu };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    /* ---------------- deterministic PRNG ---------------- */
    let seed = 987654321;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const rr = (a, b) => a + rnd() * (b - a);

    /* ---------------- renderer / scene ---------------- */
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);
    const gfxFlags = { hdr: false };   // set by the graphics pipeline (ULTRA renders true HDR)
    // online state (the networking itself is further down; see ONLINE)
    const net = { ws: null, state: "off", id: null, host: null, room: "", name: "", err: "", peers: new Map(), sendT: 0, worldT: 0, ignore: new Map() };
    let netClockOff = 0, guestFast = false;   // guests follow the host's clock and fast-forward
    const hostFastReq = new Map();
    const online = () => net.state === "on";
    const isGuest = () => online() && net.host !== net.id;
    const fastNow = () => (isGuest() ? guestFast : timeFast || [...hostFastReq.values()].some(Boolean));
    const remoteTargets = [];   // friends' police officers you can fight (proxies, rebuilt every frame)
    const remoteVehs = [];      // friends' cars + police cars (bullets stop on them)
    const netShots = [];        // tracers fired here since the last update, for friends to draw
    let netCopId = 0;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x8a5f78, 130, 540);

    const camera = new THREE.PerspectiveCamera(
      64, mount.clientWidth / mount.clientHeight, 0.1, 1800
    );

    /* ---------------- sky dome (time-of-day gradient, sun, moon, stars) ---------------- */
    const SUN_DIR = new THREE.Vector3(-0.62, 0.30, -0.72).normalize(); // live, driven by the clock
    const skyGeo = new THREE.SphereGeometry(700, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x1c2450) },
        horizon: { value: new THREE.Color(0xff9a5c) },
        below: { value: new THREE.Color(0x2a1e33) },
        sunDir: { value: SUN_DIR.clone() },
        sunCol: { value: new THREE.Color(0xffd9a8) },
        moonDir: { value: new THREE.Vector3(0.6, 0.4, 0.7).normalize() },
        sunVis: { value: 1 }, moonVis: { value: 0 }, starAmt: { value: 0 },
        linOut: { value: 0 },   // 1 = write linear light (HDR pipeline), 0 = display colour
      },
      vertexShader: `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
        }`,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 zenith, horizon, below, sunDir, sunCol, moonDir;
        uniform float sunVis, moonVis, starAmt, linOut;
        float hash(vec3 p){
          p = fract(p * 0.3183099 + 0.1); p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 sky = mix(horizon, zenith, pow(h, 0.5));
          if (d.y < 0.0) sky = mix(horizon, below, clamp(-d.y * 4.0, 0.0, 1.0));
          float s = max(dot(d, sunDir), 0.0);
          sky += sunCol * (pow(s, 20.0) * 0.5 + pow(s, 900.0) * 2.2) * sunVis;   // glow + disc
          float m = max(dot(d, moonDir), 0.0);
          sky += vec3(0.85, 0.9, 1.0) * (pow(m, 2600.0) * 1.8 + pow(m, 60.0) * 0.07) * moonVis;
          float st = hash(floor(d * 380.0));
          float star = step(0.9972, st) * smoothstep(0.02, 0.3, d.y) * (0.45 + 0.55 * fract(st * 937.0));
          sky += vec3(star) * starAmt;
          if (linOut > 0.5) {   // display colour -> linear light; whatever was past white stays as HDR headroom for bloom
            vec3 c = min(sky, vec3(1.0));
            sky = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045))) + max(sky - 1.0, 0.0) * 1.6;
          }
          gl_FragColor = vec4(sky, 1.0);
        }`,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);
    // a second dome in its own scene feeds the reflection env-map; re-baked as the sky changes
    const skyScene = new THREE.Scene();
    skyScene.add(new THREE.Mesh(skyGeo, skyMat));
    const pmrem = new THREE.PMREMGenerator(renderer);
    let envRT = pmrem.fromScene(skyScene);
    scene.environment = envRT.texture;
    function rebakeEnv() {
      const old = envRT;
      const lo = skyMat.uniforms.linOut.value;
      skyMat.uniforms.linOut.value = 0;   // ambient lighting keeps its classic calibration
      envRT = pmrem.fromScene(skyScene);
      skyMat.uniforms.linOut.value = lo;
      scene.environment = envRT.texture;
      old.dispose();
    }

    /* ---------------- lights ---------------- */
    const hemi = new THREE.HemisphereLight(0x6f7cc9, 0x46323f, 0.55);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffb37a, 1.25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 20;
    sun.shadow.camera.far = 420;
    sun.shadow.camera.left = -80;
    sun.shadow.camera.right = 80;
    sun.shadow.camera.top = 80;
    sun.shadow.camera.bottom = -80;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.05;   // no acne stripes on flat ground at low sun
    scene.add(sun);
    scene.add(sun.target);

    /* ---------------- city layout constants ---------------- */
    const BLOCK = 34, ROAD = 12, N = 14;
    const CELL = BLOCK + ROAD;               // 46 m block pitch
    const HALF = (N * CELL + ROAD) / 2;      // 328 -> ~656 m square city
    const WALL = HALF - 3;
    const bx0 = (b) => -HALF + ROAD + b * CELL;   // block min edge (x or z)
    const bcen = (b) => bx0(b) + BLOCK / 2;
    const roadPos = [];
    for (let j = 0; j <= N; j++) roadPos.push(-HALF + ROAD / 2 + j * CELL);
    const MID = (N - 1) / 2;

    /* ---------------- districts ---------------- */
    const special = {
      "4,9": "donut", "9,4": "slalom", "3,3": "stunt", "6,6": "spire", "9,7": "respray", "8,8": "police", "6,4": "garage", "6,3": "style", "7,4": "racehq", "1,2": "heli", "12,7": "heli", "8,12": "heli", "2,9": "heli", "5,1": "heli", "13,10": "heli", "10,13": "heli", "0,5": "heli",
      "6,9": "park", "7,9": "park", "6,10": "park", "7,10": "park",
      "11,11": "park", "2,11": "park", "10,7": "park", "1,6": "park",
    };
    function zoneOf(bi, bj) {
      const sp = special[bi + "," + bj];
      if (sp) return sp;
      if (bi >= 11 && bj <= 2) return "industrial";
      const dc = Math.max(Math.abs(bi - MID), Math.abs(bj - MID));
      if (dc <= 2) return "downtown";
      if (dc <= 3.5) return "midtown";
      return "suburb";
    }
    const ZONE_NAMES = {
      downtown: "DOWNTOWN", spire: "DOWNTOWN", midtown: "MIDTOWN",
      suburb: "SUNSET HEIGHTS", industrial: "THE DOCKS", park: "PARKSIDE",
      donut: "DONUT PLAZA", slalom: "SLALOM YARD", stunt: "STUNT PARK", respray: "RESPRAY", police: "POLICE HQ", garage: "AYAN AUTOS", style: "STYLE STUDIO", racehq: "RACE HQ", heli: "HELIPORT",
    };
    const blockIdx = (v) =>
      THREE.MathUtils.clamp(Math.floor((v - roadPos[0]) / CELL), 0, N - 1);
    const zoneAt = (x, z) => zoneOf(blockIdx(x), blockIdx(z));

    /* ---------------- colliders + spatial hash ---------------- */
    const colliders = [];
    const GRID = 12, gridMap = new Map();
    const gkey = (gx, gz) => (gx + 300) * 1000 + (gz + 300);
    let lastCollider = null;
    function addCollider(x0, x1, z0, z1, h = 60) {
      const c = { x0, x1, z0, z1, h, _s: 0 };
      colliders.push(c);
      lastCollider = c;
      for (let gx = Math.floor(x0 / GRID); gx <= Math.floor(x1 / GRID); gx++)
        for (let gz = Math.floor(z0 / GRID); gz <= Math.floor(z1 / GRID); gz++) {
          const k = gkey(gx, gz);
          let arr = gridMap.get(k);
          if (!arr) gridMap.set(k, (arr = []));
          arr.push(c);
        }
    }
    const _near = [];
    let _stamp = 0;
    function nearColliders(x, z, r) {   // returns a shared array: don't nest calls
      _near.length = 0;
      _stamp++;
      for (let gx = Math.floor((x - r) / GRID); gx <= Math.floor((x + r) / GRID); gx++)
        for (let gz = Math.floor((z - r) / GRID); gz <= Math.floor((z + r) / GRID); gz++) {
          const arr = gridMap.get(gkey(gx, gz));
          if (!arr) continue;
          for (const c of arr) if (c._s !== _stamp && !c.off) { c._s = _stamp; _near.push(c); }
        }
      return _near;
    }
    // circle-vs-AABB pushout; returns closing speed into the wall (0 if none)
    let _cnx = 0, _cnz = 0;   // last contact normal from circlePush
    function circlePush(pos, vel, c, R, rest) {
      const cx = THREE.MathUtils.clamp(pos.x, c.x0, c.x1);
      const cz = THREE.MathUtils.clamp(pos.z, c.z0, c.z1);
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= R * R) return 0;
      let nx, nz;
      if (d2 > 1e-6) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; }
      else {
        const pl = pos.x - c.x0, pr = c.x1 - pos.x, pt = pos.z - c.z0, pb = c.z1 - pos.z;
        const mn = Math.min(pl, pr, pt, pb);
        nx = mn === pl ? -1 : mn === pr ? 1 : 0;
        nz = mn === pt ? -1 : mn === pb ? 1 : 0;
      }
      pos.x = cx + nx * R;
      pos.z = cz + nz * R;
      _cnx = nx; _cnz = nz;
      if (!vel) return 0;
      const vn = vel.x * nx + vel.z * nz;
      if (vn < 0) {
        vel.x -= (1 + rest) * vn * nx;
        vel.z -= (1 + rest) * vn * nz;
        return -vn;
      }
      return 0;
    }

    /* ---------------- ground: dusty outskirts + asphalt city ---------------- */
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x6a5853, roughness: 1 })
    );
    ground.receiveShadow = true;
    scene.add(ground);
    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x3b3e50, roughness: 1 })
    );
    asphalt.position.y = 0.005;
    asphalt.receiveShadow = true;
    scene.add(asphalt);

    // distant mountain silhouettes (follow the camera so they read as horizon)
    const mountains = new THREE.Group();
    {
      const mMat = new THREE.MeshBasicMaterial({ color: 0x3b2c48, fog: false });
      const mMat2 = new THREE.MeshBasicMaterial({ color: 0x4d3655, fog: false });
      for (let k = 0; k < 34; k++) {
        const a = (k / 34) * Math.PI * 2 + rr(-0.05, 0.05);
        const h = rr(50, 150), r = rr(70, 150);
        const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5), k % 3 ? mMat : mMat2);
        const R = rr(580, 640);
        m.position.set(Math.cos(a) * R, h / 2 - 12, Math.sin(a) * R);
        m.rotation.y = rnd() * 3;
        m.userData.base = m.material.color.clone();
        mountains.add(m);
      }
    }
    scene.add(mountains);

    /* ---------------- sidewalk / block slabs (instanced, colored by zone) ---------------- */
    const SLAB_COL = {
      park: 0x4a6b3c, donut: 0x77685c, slalom: 0x77685c, stunt: 0x7a6a5a,
      industrial: 0x55575c, suburb: 0x6a6d74, spire: 0x6d6f7c, respray: 0x5d5a66, garage: 0x55525e,
    };
    const sideGeo = new THREE.PlaneGeometry(BLOCK, BLOCK).rotateX(-Math.PI / 2);
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const sideMesh = new THREE.InstancedMesh(sideGeo, sideMat, N * N);
    sideMesh.receiveShadow = true;
    sideMesh.frustumCulled = false;
    {
      const m = new THREE.Matrix4();
      const c = new THREE.Color();
      let i = 0;
      for (let bi = 0; bi < N; bi++)
        for (let bj = 0; bj < N; bj++) {
          m.makeTranslation(bcen(bi), 0.02, bcen(bj));
          sideMesh.setMatrixAt(i, m);
          sideMesh.setColorAt(i, c.setHex(SLAB_COL[zoneOf(bi, bj)] || 0x5c6072));
          i++;
        }
      sideMesh.instanceMatrix.needsUpdate = true;
      if (sideMesh.instanceColor) sideMesh.instanceColor.needsUpdate = true;
    }
    scene.add(sideMesh);

    /* ---------------- road paint: lane dashes + zebra crossings ---------------- */
    const nearCross = (v, pad) => roadPos.some((r) => Math.abs(v - r) < ROAD / 2 + pad);
    const paintMat = new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.75 });
    const dashGeo = new THREE.PlaneGeometry(0.35, 2.6).rotateX(-Math.PI / 2);
    const dashMesh = new THREE.InstancedMesh(dashGeo, paintMat, 4800);
    dashMesh.frustumCulled = false;
    const zebraGeo = new THREE.PlaneGeometry(0.55, 2.6).rotateX(-Math.PI / 2);
    const zebraMesh = new THREE.InstancedMesh(zebraGeo, paintMat, 8400);
    zebraMesh.frustumCulled = false;
    {
      const m = new THREE.Matrix4();
      const qz = new THREE.Quaternion();
      const qx = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
      const s = new THREE.Vector3(1, 1, 1);
      const p = new THREE.Vector3();
      let i = 0;
      for (const r of roadPos)
        for (let t = -HALF + 4; t < HALF - 4; t += 6.5) {
          if (nearCross(t, 4)) continue;
          p.set(r, 0.03, t); m.compose(p, qz, s); dashMesh.setMatrixAt(i++, m);
          p.set(t, 0.03, r); m.compose(p, qx, s); dashMesh.setMatrixAt(i++, m);
        }
      dashMesh.count = i;
      dashMesh.instanceMatrix.needsUpdate = true;
      // zebras on every approach of every intersection
      let k = 0;
      for (let ii = 0; ii <= N; ii++)
        for (let jj = 0; jj <= N; jj++) {
          const cx = roadPos[ii], cz = roadPos[jj];
          for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const ni = ii + dx, nj = jj + dz;
            if (ni < 0 || ni > N || nj < 0 || nj > N) continue;
            for (let o = -4.8; o <= 4.81; o += 1.2) {
              if (dx === 0) { p.set(cx + o, 0.031, cz + dz * (ROAD / 2 + 1.7)); m.compose(p, qz, s); }
              else { p.set(cx + dx * (ROAD / 2 + 1.7), 0.031, cz + o); m.compose(p, qx, s); }
              zebraMesh.setMatrixAt(k++, m);
            }
          }
        }
      zebraMesh.count = k;
      zebraMesh.instanceMatrix.needsUpdate = true;
    }
    scene.add(dashMesh, zebraMesh);

    /* ---------------- shared instanced pools ---------------- */
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const bMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.9, metalness: 0.05, envMapIntensity: 0.3,
    });
    const MAXB = 1500;
    const bMesh = new THREE.InstancedMesh(unitBox, bMat, MAXB);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    bMesh.frustumCulled = false;
    const roofGeo = new THREE.ConeGeometry(0.76, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0);
    const roofMesh = new THREE.InstancedMesh(roofGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 500);
    roofMesh.castShadow = true;
    roofMesh.frustumCulled = false;
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6).translate(0, 1.1, 0);
    const trunkMesh = new THREE.InstancedMesh(trunkGeo,
      new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.9 }), 1100);
    const canopyGeo = new THREE.IcosahedronGeometry(1.7, 0);
    const canopyMesh = new THREE.InstancedMesh(canopyGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), 1100);
    trunkMesh.castShadow = canopyMesh.castShadow = true;
    trunkMesh.frustumCulled = canopyMesh.frustumCulled = false;
    let nB = 0, nRoof = 0, nTree = 0;
    const buildings = [];
    const _wm = new THREE.Matrix4();
    const _wc = new THREE.Color();
    function addBox(x, y0, z, w, h, d, col, collide = true) {
      if (nB >= MAXB) return;
      _wm.makeScale(w, h, d);
      _wm.setPosition(x, y0 + h / 2, z);
      bMesh.setMatrixAt(nB, _wm);
      bMesh.setColorAt(nB, _wc.setHex(col).multiplyScalar(rr(0.82, 1.08)));
      nB++;
      if (collide) addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0 + h);
    }
    function addBuilding(x, z, w, d, h, col, zone) {
      addBox(x, 0, z, w, h, d, col);
      buildings.push({ x, z, w, d, h, zone });
      // rooftop clutter on taller stuff
      if (h > 14 && rnd() < 0.7)
        addBox(x + rr(-w / 4, w / 4), h, z + rr(-d / 4, d / 4),
          rr(1.5, 3.5), rr(1, 2.6), rr(1.5, 3.5), 0x6c6f78, false);
    }
    function addTree(x, z, s = 1) {
      if (nTree >= 1100) return;
      _wm.makeScale(s, s * rr(0.9, 1.25), s);
      _wm.setPosition(x, 0, z);
      trunkMesh.setMatrixAt(nTree, _wm);
      _wm.makeScale(s * rr(0.9, 1.15), s * rr(0.85, 1.2), s * rr(0.9, 1.15));
      _wm.setPosition(x, 2.9 * s, z);
      canopyMesh.setMatrixAt(nTree, _wm);
      canopyMesh.setColorAt(nTree, _wc.setHSL(rr(0.22, 0.32), rr(0.35, 0.55), rr(0.22, 0.34)));
      nTree++;
      addCollider(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 3.5);
    }

    /* ---------------- ramps (wedges + analytic ground height) ---------------- */
    // ramp: entry edge at (x,z), rises toward local +z (rotated by yaw)
    const ramps = [];
    function wedgeGeo(w, h, l) {
      const hw = w / 2;
      const A = [-hw, 0, 0], B = [hw, 0, 0], C = [-hw, 0, l], D = [hw, 0, l];
      const E = [-hw, h, l], F = [hw, h, l];
      const tris = [A, B, F, A, F, E, D, C, E, D, E, F, A, E, C, B, D, F];
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(tris.flat()), 3));
      g.computeVertexNormals();
      return g;
    }
    const rampMat = new THREE.MeshStandardMaterial({
      color: 0x8d8274, roughness: 0.85, side: THREE.DoubleSide,
    });
    function addRamp(x, z, yaw, w, h, l) {
      const mesh = new THREE.Mesh(wedgeGeo(w, h, l), rampMat);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = yaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      ramps.push({ x, z, yaw, w, h, l, cos: Math.cos(yaw), sin: Math.sin(yaw) });
    }
    function groundHeightAt(x, z) {
      let g = 0;
      for (const r of ramps) {
        const dx = x - r.x, dz = z - r.z;
        if (dx * dx + dz * dz > 400) continue;
        const lx = dx * r.cos - dz * r.sin;
        const lz = dx * r.sin + dz * r.cos;
        if (Math.abs(lx) <= r.w / 2 && lz >= 0 && lz <= r.l) g = Math.max(g, (lz / r.l) * r.h);
      }
      return g;
    }

    // highest roof (or ramp) under a point that isn't above you: rooftops are walkable and landable
    function landHeightAt(x, z, y) {
      let g = groundHeightAt(x, z);
      for (const c of nearColliders(x, z, 0.4))
        if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 && c.h <= y + 0.6 && c.h > g) g = c.h;
      return g;
    }

    /* ---------------- populate every block by zone ---------------- */
    const PAL = {
      downtown: [0x4f6a8a, 0x5d7e94, 0x3e5170, 0x7a8ea6, 0x56606f, 0x8aa2b8, 0x6a7380],
      midtown: [0x5e6a86, 0x8a5a52, 0xa68d6f, 0x4b6b6e, 0x6d5a74, 0x71624f],
      suburb: [0xc9a98a, 0xb88a6a, 0xd9c7a7, 0x9fb0a0, 0xc79b8e, 0xe0d2bc],
      industrial: [0x6b6560, 0x7a6352, 0x5b6268, 0x857a6a],
    };
    const ROOFS = [0x7a3b2e, 0x4a4d55, 0x5e3a2a, 0x3b4048, 0x8a4a35];
    const CONTAINERS = [0xb5442f, 0x2f6fb5, 0xd18c2c, 0x3f8a5a, 0x8a8f96, 0x6a3a7a];
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const props = [];          // parked cars + barriers (two-tone instanced)
    let beacon = null;
    const plazaRing = (cx, cz) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(6.2, 6.8, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xe0b264, transparent: true, opacity: 0.5 })
      );
      ring.position.set(cx, 0.04, cz);
      scene.add(ring);
    };
    for (let bi = 0; bi < N; bi++)
      for (let bj = 0; bj < N; bj++) {
        const zone = zoneOf(bi, bj);
        const x0 = bx0(bi), z0 = bx0(bj), cx = bcen(bi), cz = bcen(bj);
        const quads = (fn) => {
          for (let qx = 0; qx < 2; qx++)
            for (let qz = 0; qz < 2; qz++)
              fn(x0 + qx * 17 + 8.5 + rr(-0.5, 0.5), z0 + qz * 17 + 8.5 + rr(-0.5, 0.5));
        };
        if (zone === "downtown") {
          if (rnd() < 0.28) {
            addBuilding(cx, cz, rr(20, 26), rr(20, 26), rr(60, 115), pick(PAL.downtown), zone);
          } else quads((x, z) => {
            if (rnd() < 0.08) return;
            addBuilding(x, z, rr(8, 10.5), rr(8, 10.5),
              rnd() < 0.5 ? rr(35, 80) : rr(18, 40), pick(PAL.downtown), zone);
          });
        } else if (zone === "spire") {
          // landmark tower with antenna + blinking beacon
          addBuilding(cx, cz, 18, 18, 150, 0x3e5170, zone);
          addBox(cx, 150, cz, 11, 14, 11, 0x56606f, false);
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.5, 34, 6),
            new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.4 }));
          ant.position.set(cx, 164 + 17, cz);
          scene.add(ant);
          beacon = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8),
            new THREE.MeshBasicMaterial({ color: 0xff2a2a, fog: false }));
          beacon.position.set(cx, 199, cz);
          scene.add(beacon);
        } else if (zone === "midtown") {
          quads((x, z) => {
            if (rnd() < 0.15) return;
            addBuilding(x, z, rr(7, 10.5), rr(7, 10.5),
              rnd() < 0.12 ? rr(26, 45) : rr(8, 22), pick(PAL.midtown), zone);
          });
        } else if (zone === "suburb") {
          quads((x, z) => {
            if (rnd() < 0.1) return;
            const w = rr(7, 9.5), d = rr(7, 9.5), h = rr(3.6, 6.2);
            addBuilding(x, z, w, d, h, pick(PAL.suburb), zone);
            if (nRoof < 500) {
              _wm.makeScale(w, rr(2, 3.2), d);
              _wm.setPosition(x, h, z);
              roofMesh.setMatrixAt(nRoof, _wm);
              roofMesh.setColorAt(nRoof, _wc.setHex(pick(ROOFS)));
              nRoof++;
            }
          });
          // street trees on the mid-edges
          addTree(x0 + 17, z0 + 3); addTree(x0 + 17, z0 + BLOCK - 3);
          addTree(x0 + 3, z0 + 17); addTree(x0 + BLOCK - 3, z0 + 17);
        } else if (zone === "industrial") {
          const w = rr(22, 28), d = rr(16, 20), h = rr(8, 13);
          addBuilding(cx + rr(-1, 1), z0 + 3 + d / 2, w, d, h, pick(PAL.industrial), zone);
          for (let c = 0; c < 4; c++) {
            const x = x0 + 7 + c * 6.6, z = z0 + 28;
            if (rnd() < 0.2) continue;
            addBox(x, 0, z, 6, 2.6, 2.4, pick(CONTAINERS));
            if (rnd() < 0.5) addBox(x, 2.6, z, 6, 2.6, 2.4, pick(CONTAINERS), false);
          }
        } else if (zone === "park") {
          const pond = new THREE.Mesh(
            new THREE.CircleGeometry(rr(4.5, 6.5), 28).rotateX(-Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: 0x3d6f8f, roughness: 0.1, metalness: 0.4 }));
          pond.position.set(cx + rr(-3, 3), 0.035, cz + rr(-3, 3));
          scene.add(pond);
          for (let t = 0; t < 16; t++) {
            const x = rr(x0 + 4.5, x0 + BLOCK - 4.5), z = rr(z0 + 4.5, z0 + BLOCK - 4.5);
            if (Math.hypot(x - pond.position.x, z - pond.position.z) < 8) continue;
            addTree(x, z, rr(0.9, 1.4));
          }
        } else if (zone === "donut") {
          plazaRing(cx, cz);
          addRamp(cx, cz - 16, 0, 7, 3, 11);
          addRamp(cx, cz + 16, Math.PI, 7, 3, 11);
        } else if (zone === "slalom") {
          plazaRing(cx, cz);
          for (let k = 0; k < 4; k++)
            props.push({ x: cx, z: cz - 12 + k * 8, sx: 0.8, sy: 1, sz: 2.6, col: 0x8f8b80, bar: true });
        } else if (zone === "stunt") {
          // gap jump + kickers
          addRamp(cx + 8, cz - 15, 0, 7, 3.4, 12);
          addRamp(cx + 8, cz + 15.5, Math.PI, 7, 3.4, 12);
          addRamp(cx - 8, cz - 13, 0, 6, 1.8, 8);
          addRamp(cx - 8, cz + 13, Math.PI, 6, 1.8, 8);
          addRamp(cx - 14, cz, Math.PI / 2, 5, 1.3, 6);
        }
      }

    /* ---------------- parked cars along the curbs ---------------- */
    const carCols = [0x7c8896, 0x54606e, 0x8c6a5a, 0x5a6e5f, 0x6e5a72, 0x9aa0a8, 0xd8d8d4, 0x1c1d22];
    for (let k = 0; k < 380; k++) {
      const vertical = rnd() < 0.5;
      const r = roadPos[1 + Math.floor(rnd() * (roadPos.length - 2))];
      const t = rr(-HALF + 16, HALF - 16);
      if (nearCross(t, 6)) continue;
      const side = rnd() < 0.5 ? 4.9 : -4.9;
      const x = vertical ? r + side : t;
      const z = vertical ? t : r + side;
      if (Math.abs(x) < 8 && z > -150 && z < -95) continue;   // keep the spawn curb free
      if (props.some((o) => Math.abs(o.x - x) < 5 && Math.abs(o.z - z) < 5)) continue;
      props.push({ x, z, sx: vertical ? 1.9 : 4.3, sy: 0.75, sz: vertical ? 4.3 : 1.9,
        col: pick(carCols), vertical });
    }
    const pMesh = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.45, metalness: 0.5, envMapIntensity: 0.6,
    }), props.length);
    const pCab = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
      color: 0x10151f, roughness: 0.15, metalness: 0.85,
    }), props.length);
    pMesh.castShadow = pCab.castShadow = true;
    pMesh.receiveShadow = true;
    pMesh.frustumCulled = pCab.frustumCulled = false;
    {
      let nc = 0;
      props.forEach((o, i) => {
        _wm.makeScale(o.sx, o.sy, o.sz);
        _wm.setPosition(o.x, o.bar ? o.sy / 2 : 0.2 + o.sy / 2, o.z);
        pMesh.setMatrixAt(i, _wm);
        pMesh.setColorAt(i, _wc.setHex(o.col));
        if (!o.bar) {
          _wm.makeScale(o.vertical ? 1.6 : 2.0, 0.55, o.vertical ? 2.0 : 1.6);
          _wm.setPosition(o.x, 1.2, o.z);
          o.ci = nc; o.i = i;
          pCab.setMatrixAt(nc++, _wm);
        }
        addCollider(o.x - o.sx / 2, o.x + o.sx / 2, o.z - o.sz / 2, o.z + o.sz / 2, o.bar ? 1.1 : 1.5);
        o.c = lastCollider;
      });
      pCab.count = nc;
      pMesh.instanceMatrix.needsUpdate = pCab.instanceMatrix.needsUpdate = true;
      if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
    }
    scene.add(pMesh, pCab);

    // finalize building/tree/roof pools
    bMesh.count = nB; roofMesh.count = nRoof;
    trunkMesh.count = canopyMesh.count = nTree;
    for (const im of [bMesh, roofMesh, trunkMesh, canopyMesh]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    scene.add(bMesh, roofMesh, trunkMesh, canopyMesh);

    /* ---------------- lit windows (downtown gets priority) ---------------- */
    const wGeo = new THREE.PlaneGeometry(0.95, 1.15);
    const wMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const MAXWIN = 12000;
    const wMesh = new THREE.InstancedMesh(wGeo, wMat, MAXWIN);
    wMesh.frustumCulled = false;
    {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const s = new THREE.Vector3(1, 1, 1);
      const p = new THREE.Vector3();
      const c = new THREE.Color();
      let i = 0;
      buildings.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
      outer: for (const b of buildings) {
        if (b.zone === "industrial") continue;
        const prob = b.zone === "suburb" ? 0.3 : b.zone === "midtown" ? 0.13 : 0.15;
        const faces = [
          { rot: 0, nx: 0, nz: 1, span: b.w, off: b.d / 2 },
          { rot: Math.PI, nx: 0, nz: -1, span: b.w, off: b.d / 2 },
          { rot: Math.PI / 2, nx: 1, nz: 0, span: b.d, off: b.w / 2 },
          { rot: -Math.PI / 2, nx: -1, nz: 0, span: b.d, off: b.w / 2 },
        ];
        for (const f of faces) {
          const cols = Math.floor(f.span / 1.8);
          for (let row = 2.1; row < b.h - 1.4; row += 2.6) {
            for (let col = 0; col < cols; col++) {
              if (rnd() > prob) continue;
              const along = -f.span / 2 + 1.2 + col * 1.8;
              p.set(b.x + f.nx * (f.off + 0.06) + (f.nz !== 0 ? along : 0), row,
                b.z + f.nz * (f.off + 0.06) + (f.nx !== 0 ? along : 0));
              q.setFromEuler(e.set(0, f.rot, 0));
              m.compose(p, q, s);
              wMesh.setMatrixAt(i, m);
              const cool = b.zone === "downtown" ? 0.45 : 0.25;
              c.setHex(rnd() < cool ? 0xbcd8ff : 0xffd9a0).multiplyScalar(rr(0.7, 1.15));
              wMesh.setColorAt(i, c);
              if (++i >= MAXWIN) break outer;
            }
          }
        }
      }
      wMesh.count = i;
      wMesh.instanceMatrix.needsUpdate = true;
      if (wMesh.instanceColor) wMesh.instanceColor.needsUpdate = true;
    }
    scene.add(wMesh);

    /* ---------------- streetlights ---------------- */
    const lampPts = [];
    for (const rx of roadPos)
      for (const rz of roadPos)
        for (const [ox, oz] of [[6.6, 6.6], [-6.6, -6.6]]) {
          const x = rx + ox, z = rz + oz;
          if (Math.abs(x) < HALF - 4 && Math.abs(z) < HALF - 4) lampPts.push([x, z]);
        }
    const poleMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.13, 5.4, 6),
      new THREE.MeshStandardMaterial({ color: 0x2c2f3a, roughness: 0.7 }), lampPts.length);
    const headMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.3, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffcf8a }), lampPts.length);
    poleMesh.castShadow = true;
    poleMesh.frustumCulled = headMesh.frustumCulled = false;
    lampPts.forEach(([x, z], i) => {
      _wm.makeTranslation(x, 2.7, z); poleMesh.setMatrixAt(i, _wm);
      _wm.makeTranslation(x, 5.45, z); headMesh.setMatrixAt(i, _wm);
    });
    poleMesh.instanceMatrix.needsUpdate = headMesh.instanceMatrix.needsUpdate = true;
    scene.add(poleMesh, headMesh);

    /* ---------------- traffic signals (one head per approach) ---------------- */
    const CYCLE = 22;
    // 0 green, 1 yellow, 2 red. axis 0 = traffic moving along z, 1 = along x
    function lightState(i, j, axis, now) {
      const t = (((now + (i + j) * 1.7 + ((i * 3) % 5)) % CYCLE) + CYCLE) % CYCLE;
      if (axis === 0) return t < 9 ? 0 : t < 11 ? 1 : 2;
      return t < 11 ? 2 : t < 20 ? 0 : 1;
    }
    const signals = [];
    for (let ii = 0; ii <= N; ii++)
      for (let jj = 0; jj <= N; jj++)
        for (let d = 0; d < 4; d++) {
          const dx = [0, 1, 0, -1][d], dz = [1, 0, -1, 0][d];
          const fi = ii - dx, fj = jj - dz;               // approach comes from here
          if (fi < 0 || fi > N || fj < 0 || fj > N) continue;
          const h = [0, Math.PI / 2, Math.PI, -Math.PI / 2][d];
          const rvx = -Math.cos(h), rvz = Math.sin(h);   // driver's right
          signals.push({
            i: ii, j: jj, axis: d % 2, h,
            x: roadPos[ii] - dx * 6.8 + rvx * 6.6,
            z: roadPos[jj] - dz * 6.8 + rvz * 6.6,
          });
        }
    const sigPole = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.07, 0.09, 3.3, 6).translate(0, 1.65, 0),
      new THREE.MeshStandardMaterial({ color: 0x24262e, roughness: 0.6 }), signals.length);
    const sigHead = new THREE.InstancedMesh(unitBox,
      new THREE.MeshStandardMaterial({ color: 0x15161b, roughness: 0.5 }), signals.length);
    const sigLamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), signals.length);
    sigPole.frustumCulled = sigHead.frustumCulled = sigLamp.frustumCulled = false;
    sigPole.castShadow = true;
    {
      const q = new THREE.Quaternion(), e = new THREE.Euler();
      const p = new THREE.Vector3(), s = new THREE.Vector3();
      signals.forEach((g, k) => {
        q.setFromEuler(e.set(0, g.h, 0));
        p.set(g.x, 0, g.z); s.set(1, 1, 1);
        _wm.compose(p, q, s); sigPole.setMatrixAt(k, _wm);
        p.set(g.x, 3.55, g.z); s.set(0.36, 0.95, 0.3);
        _wm.compose(p, q, s); sigHead.setMatrixAt(k, _wm);
        g.q = q.clone();
        // lamp faces back toward the approaching car (local -z)
        g.fx = -Math.sin(g.h) * 0.17; g.fz = -Math.cos(g.h) * 0.17;
        sigLamp.setColorAt(k, _wc.setHex(0x222222));
      });
      sigPole.instanceMatrix.needsUpdate = sigHead.instanceMatrix.needsUpdate = true;
    }
    scene.add(sigPole, sigHead, sigLamp);
    const LAMP_COL = [new THREE.Color(0.4, 3.0, 1.0), new THREE.Color(3.0, 2.0, 0.3), new THREE.Color(3.2, 0.3, 0.25)];
    const LAMP_Y = [3.25, 3.55, 3.85];
    const _sp = new THREE.Vector3(), _ss = new THREE.Vector3(1, 1, 1), _sq = new THREE.Quaternion();
    function updateSignals(now) {
      signals.forEach((g, k) => {
        const st = lightState(g.i, g.j, g.axis, now);
        _sp.set(g.x + g.fx, LAMP_Y[st], g.z + g.fz);
        _wm.compose(_sp, _sq, _ss);
        sigLamp.setMatrixAt(k, _wm);
        sigLamp.setColorAt(k, LAMP_COL[st]);
      });
      sigLamp.instanceMatrix.needsUpdate = true;
      if (sigLamp.instanceColor) sigLamp.instanceColor.needsUpdate = true;
    }

    /* ---------------- boundary barrier ---------------- */
    {
      const segs = [];
      for (let t = -HALF; t < HALF; t += 4)
        for (const s of [-1, 1]) {
          segs.push([t + 2, s * (HALF - 0.6), false]);
          segs.push([s * (HALF - 0.6), t + 2, true]);
        }
      const bar = new THREE.InstancedMesh(unitBox,
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), segs.length);
      bar.frustumCulled = false;
      bar.receiveShadow = true;
      segs.forEach(([x, z, alongZ], k) => {
        _wm.makeScale(alongZ ? 0.7 : 3.9, 1.1, alongZ ? 3.9 : 0.7);
        _wm.setPosition(x, 0.55, z);
        bar.setMatrixAt(k, _wm);
        bar.setColorAt(k, _wc.setHex(k % 4 < 2 ? 0x9a9690 : 0xb8453a));
      });
      bar.instanceMatrix.needsUpdate = true;
      if (bar.instanceColor) bar.instanceColor.needsUpdate = true;
      scene.add(bar);
    }

    /* =====================================================================
       TIME OF DAY + WEATHER — one clock drives the sun/moon path, sky,
       fog, every light in the city and the reflections. Rain wets the
       roads (reflective, less grip) and fills the air with streaks.
       ===================================================================== */
    let tod = 18.3, todErr = 0;                    // hours 0..24 (starts at golden hour)
    let timeFast = false;
    let rainOn = false, wet = 0, lightsOn = 0, nightF = 0;
    const SET = new THREE.Vector3(-0.62, 0, -0.72).normalize();   // where the sun sets
    const TILT = new THREE.Vector3(-SET.z, 0, SET.x);              // arc leans off the zenith
    const moonDir = new THREE.Vector3();
    const lightDir = SUN_DIR.clone();
    // day 05:30 → 19:30 maps to half a circle, night to the other half (continuous at midnight)
    function sunDirAt(h, out) {
      const hh = (((h - 5.5) % 24) + 24) % 24;
      const a = hh < 14 ? (hh / 14) * Math.PI : Math.PI + ((hh - 14) / 10) * Math.PI;
      const sa = Math.sin(a);
      return out.copy(SET).multiplyScalar(-Math.cos(a)).addScaledVector(TILT, 0.28 * sa)
        .setY(0.95 * sa).normalize();
    }
    const Cc = (h) => new THREE.Color(h);
    const SKY = {
      zN: Cc(0x03060f), zD: Cc(0x3d7fd0), zT: Cc(0x1c2450), rZ: Cc(0x4a5160),
      hN: Cc(0x0c1226), hD: Cc(0xb5d6ee), hT: Cc(0xff9a5c), rH: Cc(0x6c7382),
      fN: Cc(0x070914), fD: Cc(0x8fb0cc), fT: Cc(0x8a5f78), rF: Cc(0x5c6371),
    };
    const SUN_LOW = Cc(0xff9d5c), SUN_HIGH = Cc(0xfff3e2), MOON_COL = Cc(0x8ea6ff);
    const _ec = new THREE.Color();
    const smooth = (a, b, x) => {
      const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    function skyMix(out, n, d, t, dayF, twi, r, wetK) {
      out.copy(n).lerp(d, dayF).lerp(t, twi);
      if (wetK > 0) out.lerp(_ec.copy(r).multiplyScalar(0.22 + 0.78 * dayF), wetK);
      return out;
    }

    // warm pools of light under every streetlamp (additive decals, faded in at dusk)
    const poolTex = (() => {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 128;
      const g = cv.getContext("2d");
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(255,214,160,1)");
      gr.addColorStop(0.4, "rgba(255,190,125,0.45)");
      gr.addColorStop(1, "rgba(255,170,100,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(cv);
    })();
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const poolMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), poolMat, lampPts.length);
    lampPts.forEach(([x, z], i) => { _wm.makeTranslation(x, 0.045, z); poolMesh.setMatrixAt(i, _wm); });
    poolMesh.instanceMatrix.needsUpdate = true;
    poolMesh.frustumCulled = false;
    scene.add(poolMesh);

    // rain: streaks in a box that wraps around the camera (world-space, so driving through it reads)
    const RAIN_N = 3200, RBOX = 32;
    const rainPos = new Float32Array(RAIN_N * 6);
    const drops = new Float32Array(RAIN_N * 3);
    for (let i = 0; i < RAIN_N; i++) {
      drops[i * 3] = rr(-RBOX, RBOX); drops[i * 3 + 1] = rr(0, 30); drops[i * 3 + 2] = rr(-RBOX, RBOX);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xaabbd6, transparent: true, opacity: 0, depthWrite: false });
    const rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.frustumCulled = false;
    rainLines.visible = false;
    scene.add(rainLines);
    const wrap = (v, c) => c + ((((v - c + RBOX) % (2 * RBOX)) + 2 * RBOX) % (2 * RBOX)) - RBOX;
    function updateRain(dt) {
      const cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < RAIN_N; i++) {
        let x = drops[i * 3] + 2.4 * dt, y = drops[i * 3 + 1] - 27 * dt, z = drops[i * 3 + 2];
        if (y < 0) {
          y += 30;
          if (Math.random() < 0.03)   // the odd splash near you
            spawnP(x, 0.05, z, 0, 0.8, 0, 0.12, 0.25, 0xc9d4e6);
        }
        x = wrap(x, cx); z = wrap(z, cz);
        drops[i * 3] = x; drops[i * 3 + 1] = y; drops[i * 3 + 2] = z;
        const k = i * 6;
        rainPos[k] = x; rainPos[k + 1] = y; rainPos[k + 2] = z;
        rainPos[k + 3] = x - 0.1; rainPos[k + 4] = y + 1.05; rainPos[k + 5] = z;
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    let envBakeT = 0, lastBakeTod = -99, lastBakeWet = -1, clockT = 0;
    const _lq = new THREE.Vector3(), _lqLast = new THREE.Vector3(0, 1, 0);
    function clampLight(d) {
      // shadows from a grazing sun are long and shimmer: keep the shadow light at least ~17° up
      const minY = 0.3;
      if (d.y < minY) { const hz = Math.hypot(d.x, d.z) || 1, k = Math.sqrt(1 - minY * minY) / hz; d.set(d.x * k, minY, d.z * k); }
      // and only move it in small steps (about a quarter of a degree), or switch when the moon takes over
      if (d.dot(_lqLast) < 0.99999 || d.dot(_lqLast) < 0) _lqLast.copy(d);
      d.copy(_lqLast);
    }
    function updateEnvironment(dt) {
      const flow = isGuest() && performance.now() / 1000 - (net.worldRx || 0) < 3 ? (net.hostFlow ?? 1) : cfgRef.current.timeFlow;
      const nightK = 1 + 0.43 * (1 - smooth(-0.12, 0.02, SUN_DIR.y));   // night lasts half as long as the day
      let adv = dt * (fastNow() ? 0.75 : (flow / 40) * nightK);   // 1 game hour = 40 s at normal flow (by day)
      if (todErr) {   // online guest: ease toward the host's clock without ever stepping back (no shadow jitter)
        const c = THREE.MathUtils.clamp(todErr * Math.min(1, dt * 0.8), -adv * 0.8, adv * 2 + dt * 0.0004);
        adv += c; todErr -= c;
      }
      tod = (tod + adv + 24) % 24;
      wet += ((rainOn ? 1 : 0) - wet) * Math.min(1, dt * 0.35);
      sunDirAt(tod, SUN_DIR);
      moonDir.copy(SUN_DIR).negate();
      const el = SUN_DIR.y;
      const dayF = smooth(-0.10, 0.30, el);
      const twi = Math.exp(-Math.pow((el - 0.03) / 0.13, 2)) * 0.85;
      nightF = 1 - smooth(-0.2, -0.02, el);
      lightsOn = Math.max(1 - smooth(-0.04, 0.14, el), wet * 0.7);

      const u = skyMat.uniforms;
      skyMix(u.zenith.value, SKY.zN, SKY.zD, SKY.zT, dayF, twi, SKY.rZ, wet * 0.85);
      skyMix(u.horizon.value, SKY.hN, SKY.hD, SKY.hT, dayF, twi, SKY.rH, wet * 0.85);
      u.below.value.copy(u.horizon.value).multiplyScalar(0.3);
      u.sunDir.value.copy(SUN_DIR);
      u.moonDir.value.copy(moonDir);
      u.sunCol.value.copy(SUN_LOW).lerp(SUN_HIGH, smooth(0.0, 0.45, el));
      u.sunVis.value = smooth(-0.08, 0.02, el) * (1 - 0.9 * wet);
      u.moonVis.value = nightF * (1 - 0.85 * wet);
      u.starAmt.value = nightF * (1 - wet);

      skyMix(scene.fog.color, SKY.fN, SKY.fD, SKY.fT, dayF, twi, SKY.rF, wet * 0.9);
      scene.fog.near = THREE.MathUtils.lerp(130, 50, wet);
      scene.fog.far = THREE.MathUtils.lerp(540, 240, wet);

      // key light: the sun by day, the moon by night (both ~0 at the hand-over)
      if (el > -0.04) {
        lightDir.copy(SUN_DIR);
        clampLight(lightDir);
        sun.color.copy(u.sunCol.value);
        sun.intensity = smooth(-0.04, 0.12, el) * 1.2 * (1 - 0.65 * wet);
      } else {
        lightDir.copy(moonDir);
        clampLight(lightDir);
        sun.color.copy(MOON_COL);
        sun.intensity = (1 - smooth(-0.12, -0.04, el)) * 0.3 * (1 - 0.6 * wet);
      }
      hemi.intensity = THREE.MathUtils.lerp(0.17, 0.48, dayF) + twi * 0.1;
      hemi.color.setHex(0x34407a).lerp(_ec.setHex(0x9ec2ff), dayF);
      hemi.groundColor.setHex(0x18141f).lerp(_ec.setHex(0x5a4a3a), dayF);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(1.3, 0.88, dayF) + twi * 0.22;
      // distant mountains are unlit silhouettes: shade them with the sky
      const mK = (0.18 + 0.82 * dayF) * (1 - 0.35 * wet) + twi * 0.12;
      for (const m of mountains.children) m.material.color.copy(m.userData.base).multiplyScalar(mK);

      // city lights
      wMat.color.setScalar(THREE.MathUtils.lerp(0.35, gfxFlags.hdr ? 2.1 : 1.75, Math.max(nightF, lightsOn * 0.6)));
      headMesh.material.color.setHex(0xffcf8a).multiplyScalar(THREE.MathUtils.lerp(0.5, 2.6, lightsOn) * (gfxFlags.hdr ? 1 + 0.5 * lightsOn : 1));
      headLampMat.color.setHex(0xfff1c9).multiplyScalar(gfxFlags.hdr ? 1 + 3 * lightsOn : 1);   // headlights bloom at night
      if (beacon) beacon.material.color.setHex(0xff2a2a).multiplyScalar(gfxFlags.hdr ? 4 : 1);
      poolMat.opacity = 0.42 * lightsOn * (1 + 0.5 * wet);   // wet tarmac glows more
      coneMat.opacity = THREE.MathUtils.lerp(0.035, 0.14, lightsOn);
      const lamps = session.mode === "foot" ? 0 : 1;
      for (const h of headRig) {
        const ok = car.lamps.some((m) => m.visible && Math.sign(m.position.x) === Math.sign(h.sx)) ? 1 : 0;
        h.spot.intensity = THREE.MathUtils.lerp(1.0, 2.6, lightsOn) * lamps * ok;
        h.cone.visible = lamps * ok > 0;
      }

      // wet roads go glossy and pick up the sky
      asphalt.material.roughness = THREE.MathUtils.lerp(1, 0.3, wet);
      asphalt.material.metalness = THREE.MathUtils.lerp(0, 0.35, wet);
      sideMat.roughness = THREE.MathUtils.lerp(0.95, 0.5, wet);
      rainLines.visible = wet > 0.02;
      rainMat.opacity = 0.38 * wet;
      if (rainLines.visible) updateRain(dt);

      // re-bake reflections once the sky has drifted enough
      envBakeT -= dt;
      if (envBakeT <= 0 && (Math.abs(tod - lastBakeTod) > 0.12 || Math.abs(wet - lastBakeWet) > 0.05)) {
        envBakeT = 1.5; lastBakeTod = tod; lastBakeWet = wet;
        rebakeEnv();
      }
      clockT -= dt;
      if (clockT <= 0 && clockRef.current) {
        clockT = 0.25;
        const hh = Math.floor(tod), mm = Math.floor((tod % 1) * 60);
        clockRef.current.textContent =
          (lightsOn > 0.5 && wet < 0.5 ? "☾ " : wet >= 0.5 ? "☂ " : "☀ ") +
          String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0") +
          (timeFast ? "  ▶▶" : "");
      }
    }

    /* =====================================================================
       DRIVABLE VEHICLES — your own car + any car you steal. Each one has
       its own model, hinged doors, handling and physics state; `car`
       points at whichever one you're using.
       ===================================================================== */
    const darkTrim = new THREE.MeshStandardMaterial({ color: 0x14161e, metalness: 0.4, roughness: 0.5 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0e1420, metalness: 0.9, roughness: 0.12, envMapIntensity: 1.2, transparent: true, opacity: 0.42, depthWrite: false,
    });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, metalness: 0.3, roughness: 0.4 });
    const reflectList = [];   // per-vehicle materials that pick up the live reflection cube
    const signMat = new THREE.MeshBasicMaterial({ color: 0xffe9a0 });
    const headLampMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
    const tyreMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xb9bdc6, metalness: 0.8, roughness: 0.35 });
    const vWheelGeo = new THREE.CylinderGeometry(1, 1, 0.3, 14).rotateZ(Math.PI / 2);   // (replaced by the lathed tyre below)
    const vHubGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 8).rotateZ(Math.PI / 2);
    /* ---- car bodies: a curved side profile (wheel arches, bonnet, boot) extruded across the car with
       rounded edges, a raked glasshouse, a painted roof and dark trim (bumpers, grille, mirrors, skirts).
       Shared by traffic (instanced) and every drivable car, so a stolen car looks identical. ---- */
    function mergeGeos(list) {   // tiny merge for non-indexed geometries (position + normal)
      const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
      let n = 0; for (const g of parts) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      let o = 0;
      for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
      const m = new THREE.BufferGeometry();
      m.setAttribute("position", new THREE.BufferAttribute(pos, 3)); m.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      return m;
    }
    // corners rounded with quadratic curves (points flagged true stay sharp — e.g. the dense wheel-arch arcs)
    function roundShape(pts, r) {
      const sh = new THREE.Shape(), n = pts.length;
      const P = (i) => pts[(i + n) % n];
      const cut = (i, j) => { const [ax, ay] = P(i), [bx, by] = P(j), L = Math.hypot(bx - ax, by - ay) || 1, k = Math.min(r, L * 0.45) / L; return [ax + (bx - ax) * k, ay + (by - ay) * k]; };
      for (let i = 0; i < n; i++) {
        const v = P(i);
        if (v[2]) { if (i === 0) sh.moveTo(v[0], v[1]); else sh.lineTo(v[0], v[1]); continue; }
        const a2 = cut(i, i - 1), b2 = cut(i, i + 1);
        if (i === 0) sh.moveTo(a2[0], a2[1]); else sh.lineTo(a2[0], a2[1]);
        sh.quadraticCurveTo(v[0], v[1], b2[0], b2[1]);
      }
      sh.closePath();
      return sh;
    }
    function extrudeSide(pts, width, bevel, round = 0) {   // pts are [z, y]; centred across x
      const sh = round > 0 ? roundShape(pts, round) : (() => { const q = new THREE.Shape(); pts.forEach(([z, y], k) => (k ? q.lineTo(z, y) : q.moveTo(z, y))); q.closePath(); return q; })();
      const depth = Math.max(0.05, width - 2 * bevel);
      const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 6 });
      g.rotateY(-Math.PI / 2); g.translate(depth / 2, 0, 0);
      g.computeVertexNormals();
      return g;
    }
    // d = { body:[w,h,l,y], up:[w,h,l,y,z], wr, wz, oneBox, rake, rear }
    function carShape(key, d) {
      const C = carShape.cache || (carShape.cache = {});
      if (C[key]) return C[key];
      const b = d.body, u = d.up, bev = 0.085;
      const L = b[2] / 2 - bev, W = b[0];
      const yS = b[3] - b[1] / 2 + 0.03 + bev, yb = b[3] + b[1] / 2 - bev;
      const zf = u[4] + u[2] / 2, zr = u[4] - u[2] / 2, yr = u[3] + u[1] / 2;
      const wz = d.wz, wr = d.wr, ar = wr + 0.085;
      const arch = (cz) => {   // a lipped cut over the wheel, rear edge to front edge (kept sharp)
        const out = [], dy = Math.max(-ar * 0.9, Math.min(ar * 0.9, yS - wr)), a0 = Math.asin(dy / ar);
        for (let k = 0; k <= 16; k++) { const a = Math.PI - a0 - (k / 16) * (Math.PI - 2 * a0); out.push([cz + Math.cos(a) * ar, wr + Math.sin(a) * ar, true]); }
        return out;
      };
      const rake = (yr - yb) * (d.rake ?? 1.2), rear = (yr - yb) * (d.rear ?? 0.8);
      let pts;
      if (d.oneBox) {   // van: short bonnet, windscreen straight up into a long roof
        pts = [[-L + 0.06, yS, true], ...arch(-wz), ...arch(wz), [L - 0.05, yS], [L, yS + 0.14], [L + 0.01, yb - 0.18], [L - 0.12, yb - 0.01], [zf + 0.1, yb + 0.06],
          [zf - rake, yr - 0.08], [zf - rake - 0.35, yr], [-L + 0.2, yr], [-L, yr - 0.16], [-L - 0.01, yS + 0.14]];
      } else {
        pts = [[-L + 0.06, yS, true], ...arch(-wz), ...arch(wz), [L - 0.06, yS], [L + 0.01, yS + 0.12], [L + 0.02, yb - 0.14], [L - 0.14, yb - 0.02], [L - 0.62, yb + 0.04],
          [zf + 0.1, yb + 0.08], [zr - 0.05, yb + 0.08], [-L + 0.36, yb + 0.05], [-L + 0.04, yb - 0.04], [-L - 0.01, yb - 0.14], [-L + 0.01, yS + 0.1]];
      }
      const body = extrudeSide(pts, W, bev, 0.16);
      let glass = null, roof = null;
      if (!d.oneBox) {
        const gw = u[0];
        glass = extrudeSide([[zf + 0.16, yb + 0.07], [zf - rake, yr - 0.05], [zr + rear, yr - 0.05], [zr - 0.1, yb + 0.07]], gw, 0.06, 0.12);
        roof = extrudeSide([[zf - rake + 0.06, yr - 0.05], [zr + rear - 0.04, yr - 0.05], [zr + rear + 0.04, yr - 0.002], [zf - rake + 0.02, yr - 0.002]], gw + 0.03, 0.035, 0.05);
      } else {
        glass = extrudeSide([[zf + 0.06, yb + 0.12], [zf - rake + 0.04, yr - 0.14], [zf - rake - 0.02, yr - 0.14], [zf + 0.0, yb + 0.12]], W - 0.2, 0.03);
      }
      const bx = (w, h, dd, x, y, z) => new THREE.BoxGeometry(w, h, dd).translate(x, y, z);
      const Lo = L + bev;
      const trimParts = [
        bx(W * 0.98, 0.11, 0.12, 0, yS + 0.02, Lo - 0.03),              // front splitter / bumper lip
        bx(W * 0.46, 0.12, 0.04, 0, (yS + yb) / 2 - 0.02, Lo + 0.012),  // grille
        bx(W * 0.98, 0.11, 0.12, 0, yS + 0.02, -Lo + 0.03),             // rear bumper / diffuser
      ];
      for (const sx of [-1, 1]) {
        trimParts.push(bx(0.05, 0.09, Math.max(0.2, 2 * (wz - ar) - 0.1), sx * (W / 2 + 0.008), yS - bev + 0.04, 0));   // side skirts
        if (!d.noMirror) trimParts.push(bx(0.2, 0.11, 0.12, sx * (W / 2 + 0.09), yb + 0.14, zf - 0.04), bx(0.1, 0.04, 0.05, sx * (W / 2 + 0.02), yb + 0.12, zf - 0.04));   // mirrors on stalks
      }
      if (d.rails) for (const sx of [-1, 1]) trimParts.push(bx(0.05, 0.05, Math.abs(zf - rake - (zr + rear)) * 0.9, sx * (u[0] / 2 - 0.12), yr + 0.04, (zf - rake + zr + rear) / 2));
      const trim = mergeGeos(trimParts);
      // brightwork: belt-line strips, grille surround, exhaust tips
      const chromeParts = [bx(W * 0.48, 0.02, 0.05, 0, (yS + yb) / 2 + 0.05, Lo + 0.014), bx(W * 0.48, 0.02, 0.05, 0, (yS + yb) / 2 - 0.09, Lo + 0.014)];
      if (!d.oneBox) for (const sx of [-1, 1]) chromeParts.push(bx(0.02, 0.025, Math.abs(zf - zr) + 0.2, sx * (u[0] / 2 + 0.005), yb + 0.08, (zf + zr) / 2));
      for (const sx of d.twinPipe ? [-0.35, 0.35] : [-0.45]) chromeParts.push(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 12).rotateX(Math.PI / 2).translate(sx, yS + 0.0, -Lo - 0.02));
      const chrome = mergeGeos(chromeParts);
      // number plates (front and back)
      const plate = mergeGeos([new THREE.PlaneGeometry(0.52, 0.12).translate(0, yS + 0.17, Lo + 0.016), new THREE.PlaneGeometry(0.52, 0.12).rotateY(Math.PI).translate(0, yS + 0.24, -Lo - 0.016)]);
      { const uv = []; for (let q = 0; q < 2; q++) uv.push(0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1); plate.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); }
      // soft contact shadow under the car
      const blob = new THREE.PlaneGeometry(W + 0.7, b[2] + 0.8).rotateX(-Math.PI / 2).translate(0, 0.045, 0);
      return (C[key] = { body, glass, roof, trim, chrome, plate, blob, yS, yb, zf, zr, wz, ar, W, L: Lo, lampY: (yS + 0.12 + yb - 0.14) / 2 });
    }
    const plateTex = (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 64; const g = c.getContext("2d");
      g.fillStyle = "#f4f2ea"; g.fillRect(0, 0, 256, 64); g.strokeStyle = "#1c2a5a"; g.lineWidth = 6; g.strokeRect(3, 3, 250, 58);
      g.fillStyle = "#1c2a5a"; g.font = "900 40px 'Segoe UI', Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("DRFT·D1", 128, 35);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; })();
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
    const chromeMat2 = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: 0.12, envMapIntensity: 1.3 });
    const blobTex = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 128; const g = c.getContext("2d");
      for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const dx = (x - 31.5) / 32, dy = (y - 63.5) / 64, r = Math.max(Math.abs(dx) ** 3 + Math.abs(dy) ** 3, 0); const a = Math.max(0, 1 - r) ** 1.6; g.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1); }
      return new THREE.CanvasTexture(c); })();
    const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    // a real tyre: rounded sidewalls (lathed), unit radius 1 / width 0.3 like the old cylinder
    const tyreLathe = (R, Wd) => { const pr = [[0.6, -0.5], [0.86, -0.52], [0.95, -0.46], [1, -0.3], [1, 0.3], [0.95, 0.46], [0.86, 0.52], [0.6, 0.5]].map(([r, y]) => new THREE.Vector2(r * R, y * Wd)); return new THREE.LatheGeometry(pr, 28).rotateZ(Math.PI / 2); };
    // rims with spokes (unit radius 0.5 like the tyre geometry it sits in)
    const rimGeo = mergeGeos([
      new THREE.CylinderGeometry(0.34, 0.34, 0.5, 24, 1, true).rotateZ(Math.PI / 2).translate(0.25, 0, 0),   // barrel
      new THREE.CylinderGeometry(0.34, 0.34, 0.5, 24, 1, true).rotateZ(Math.PI / 2).translate(-0.25, 0, 0),
      ...[0, 1, 2, 3, 4, 5, 6].map((k) => new THREE.BoxGeometry(1.06, 0.045, 0.6).rotateX((k / 7) * Math.PI)),     // seven spokes
      new THREE.CylinderGeometry(0.11, 0.11, 1.12, 12).rotateZ(Math.PI / 2),                                        // hub cap
      new THREE.CylinderGeometry(0.27, 0.27, 0.12, 20).rotateZ(Math.PI / 2),                                        // brake disc
    ]);
    const handleGeo = new THREE.BoxGeometry(0.03, 0.05, 0.2);
    const headGeoV = new THREE.BoxGeometry(0.34, 0.14, 0.06);
    const tailGeoV = new THREE.BoxGeometry(0.4, 0.12, 0.06);
    const TRUCK_CAB = [2.0, 1.25, 1.6, 1.605, 1.75];   // w, h, l, y, z

    // "Ayan" door decals (canvas texture — no external assets)
    const decCan = document.createElement("canvas");
    decCan.width = 512; decCan.height = 128;
    const dctx = decCan.getContext("2d");
    dctx.font = "italic 900 92px 'Segoe UI', Arial, sans-serif";
    dctx.textAlign = "center"; dctx.textBaseline = "middle";
    dctx.lineWidth = 12; dctx.strokeStyle = "rgba(4,38,36,0.95)";
    dctx.strokeText("Ayan", 256, 68);
    dctx.fillStyle = "#fff7e6";
    dctx.fillText("Ayan", 256, 68);
    const decTex = new THREE.CanvasTexture(decCan);
    decTex.encoding = THREE.sRGBEncoding;
    decTex.anisotropy = 8;
    const decMat = new THREE.MeshBasicMaterial({ map: decTex, transparent: true });
    const decGeo = new THREE.PlaneGeometry(0.78, 0.24);

    // per-class handling. wb = wheelbase (turn radius), seatY = seat height in the body
    // per-class handling, tuned to real-world pace (engine = launch accel in m/s², brake in m/s²).
    // maxSpd is the power asymptote; drag caps true top speed below it.
    //   sports ≈ 0-100 km/h in 4.5 s, top ~155 · sedan ≈ 8 s, top ~120 · suv ≈ 10 s, top ~110 · truck top ~85
    const HANDLING = {
      sports: { maxSpd: 70, engine: 9.5, brake: 11, grip: 9.0, hbGrip: 2.1, steer: 0.6, wb: 2.7, mass: 1.0, camD: 7.8, camH: 3.0, seatY: 0.02 },
      sedan: { maxSpd: 55, engine: 6.0, brake: 9.5, grip: 8.4, hbGrip: 2.3, steer: 0.58, wb: 2.7, mass: 1.0, camD: 7.8, camH: 3.0, seatY: 0.05 },
      suv: { maxSpd: 50, engine: 5.4, brake: 9.0, grip: 7.6, hbGrip: 2.5, steer: 0.54, wb: 3.0, mass: 1.35, camD: 8.6, camH: 3.4, seatY: 0.25 },
      truck: { maxSpd: 40, engine: 3.4, brake: 7.5, grip: 7.0, hbGrip: 2.9, steer: 0.5, wb: 3.8, mass: 2.3, camD: 10.5, camH: 4.4, seatY: 0.62 },
      super: { maxSpd: 90, engine: 12.5, brake: 12, grip: 9.8, hbGrip: 2.0, steer: 0.62, wb: 2.6, mass: 0.95, camD: 7.6, camH: 2.8, seatY: -0.05 },
      van: { maxSpd: 46, engine: 4.6, brake: 8.5, grip: 7.4, hbGrip: 2.6, steer: 0.52, wb: 3.2, mass: 1.6, camD: 9.4, camH: 3.8, seatY: 0.32 },
      bus: { maxSpd: 34, engine: 2.4, brake: 6.5, grip: 6.6, hbGrip: 3.2, steer: 0.68, wb: 6.4, mass: 4.5, camD: 17, camH: 6.5, seatY: 0.75 },
      bike: { maxSpd: 75, engine: 11, brake: 10, grip: 10.5, hbGrip: 2.6, steer: 0.34, wb: 1.5, mass: 0.35, camD: 5.2, camH: 2.1, seatY: 0.42 },
      ambulance: { maxSpd: 52, engine: 5.6, brake: 9, grip: 7.6, hbGrip: 2.6, steer: 0.54, wb: 3.3, mass: 1.8, camD: 9.6, camH: 3.9, seatY: 0.32 },
      firetruck: { maxSpd: 40, engine: 3.6, brake: 7, grip: 7.0, hbGrip: 3.0, steer: 0.66, wb: 5.2, mass: 3.6, camD: 14, camH: 5.6, seatY: 0.75 },
      heli: { maxSpd: 46, engine: 0, brake: 0, grip: 0, hbGrip: 0, steer: 0, wb: 3, mass: 2.2, camD: 13, camH: 4.6, seatY: 0.6 },
      police: { maxSpd: 60, engine: 7.6, brake: 11, grip: 9.2, hbGrip: 2.3, steer: 0.6, wb: 2.7, mass: 1.15, camD: 7.8, camH: 3.0, seatY: 0.05 },
    };
    const vehicles = [];
    let trafficReady = false;
    function newVehicle(kind, spec, col) {
      const v = {
        kind, spec, type: null, col,
        group: new THREE.Group(), body: new THREE.Group(), doors: [], wheels: [], geoms: [],
        paint: new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.15 }),
        tailMat: new THREE.MeshStandardMaterial({ color: 0x30060a, emissive: 0xff2233, emissiveIntensity: 0.8 }),
        pos: new THREE.Vector3(), heading: 0, vel: new THREE.Vector3(), vy: 0, steer: 0,
        airborne: false, lastGH: 0, roll: 0, pitch: 0, wheelSpin: 0, wr: 0.38,
        skidAcc: 0, smokeAcc: 0, exhaustAcc: 0, lastUsed: 0, victim: null,
        halfW: 0.95, halfL: 2.1, bodyY: 0.55, headZ: 2.1, half: 1.25,
        health: 100, wreck: false, burnT: 0, fxT: 0, dents: [], lamps: [], ai: null,
        baseCol: new THREE.Color(col), rad: 0.98, baseSpec: spec, nitroFuel: 1,
        mods: { engine: 0, brakes: 0, nitro: false, rim: null, neon: null },
      };
      v.group.add(v.body);
      scene.add(v.group);
      reflectList.push(v.paint);
      vehicles.push(v);
      return v;
    }
    function vBox(v, w, h, d, mat, x, y, z, dent) {
      // dentable panels get extra segments so a crash can crumple them locally
      const g = dent
        ? new THREE.BoxGeometry(w, h, d, Math.max(2, Math.round(w * 2)), 2, Math.max(2, Math.round(d * 2)))
        : new THREE.BoxGeometry(w, h, d);
      v.geoms.push(g);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      v.body.add(m);
      if (dent) v.dents.push({ mesh: m, geo: g, orig: g.attributes.position.array.slice() });
      return m;
    }
    function addDoor(v, side, hingeZ, len, h, y, decal) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (v.halfW + 0.01), y, hingeZ);
      const g = new THREE.BoxGeometry(0.05, h, len);
      v.geoms.push(g);
      const panel = new THREE.Mesh(g, v.paint);
      panel.position.set(0, 0, -len / 2);
      panel.castShadow = true;
      pivot.add(panel);
      const handle = new THREE.Mesh(handleGeo, darkTrim);
      handle.position.set(side * 0.045, h * 0.28, -len * 0.84);
      pivot.add(handle);
      if (decal) {
        const d = new THREE.Mesh(decGeo, decMat);
        d.position.set(side * 0.032, 0, -len / 2);
        d.rotation.y = (side * Math.PI) / 2;
        pivot.add(d);
      }
      v.body.add(pivot);
      v.doors.push({ pivot, side, hingeZ, open: 0, target: 0 });
    }
    let tyreGeoV = null;
    function addWheels(v, wx, wz, r, onBody, width = 1) {
      v.hubMat = hubMat.clone();                 // per-vehicle so rims can be repainted
      reflectList.push(v.hubMat);
      const pts = onBody ? [[0, wz, true], [0, -wz, false]] : [[-wx, wz, true], [wx, wz, true], [-wx, -wz, false], [wx, -wz, false]];
      for (const [sx, sz, front] of pts) {
        const g = new THREE.Group();
        g.position.set(sx, r, sz);
        const t = new THREE.Mesh(tyreGeoV || (tyreGeoV = tyreLathe(1, 0.3)), tyreMat);
        t.scale.set(width, r, r);
        t.castShadow = true;
        const h = new THREE.Mesh(rimGeo, v.hubMat);
        h.scale.set(width * 0.3, r * 2, r * 2);
        g.add(t, h);
        (onBody ? v.body : v.group).add(g);
        v.wheels.push({ g, t, h, front });
      }
      v.wr = r;
    }
    function addLamps(v, y, zf, zr, sx = 0.62, slim = false) {
      for (const x of sx === 0 ? [0] : [-sx, sx]) {
        const hl = new THREE.Mesh(slim ? slimHeadGeo : headGeoV, headLampMat);
        hl.position.set(x, y, zf);
        v.body.add(hl);
        v.lamps.push(hl);
        const tl = new THREE.Mesh(slim ? slimTailGeo : tailGeoV, v.tailMat);
        tl.position.set(x, y + 0.02, zr);
        v.body.add(tl);
      }
    }
    // doors are listed driver-first: side +1 is the car's left (local +x)
    function buildOwnCar() {
      const v = newVehicle("own", HANDLING.sports, 0x17c3b2);
      v.name = "Ayan GT";
      v.paint.metalness = 0.75; v.paint.roughness = 0.24;
      const shp = carShape("gt", { body: [1.9, 0.5, 4.2, 0.55], up: [1.52, 0.44, 1.85, 0.99, -0.3], wr: 0.38, wz: 1.35, rake: 1.7, rear: 1.4, twinPipe: true });
      shapedBody(v, shp);
      vBox(v, 1.7, 0.05, 0.38, darkTrim, 0, 0.98, -1.95);                           // ducktail spoiler
      for (const sx of [-0.62, 0.62]) vBox(v, 0.05, 0.16, 0.2, darkTrim, sx, 0.9, -1.95);
      const span = 2 * (shp.wz - shp.ar) - 0.08, dl = span / 2 - 0.02, top = shp.yb + 0.04, bot = shp.yS + 0.02;
      for (const side of [1, -1]) {
        addDoor(v, side, span / 2, dl, top - bot, (top + bot) / 2, true);
        addDoor(v, side, -0.02, dl, top - bot, (top + bot) / 2, false);
      }
      addLamps(v, shp.lampY, shp.L + 0.01, -shp.L - 0.01, 0.6, true);
      addWheels(v, 0.88, 1.35, 0.38);
      v.owned = true;
      return v;
    }
    // ---- helicopter: same vehicle object as a car (door, seat, damage), its own flight model
    function buildHeli(col) {
      const v = newVehicle("heli", HANDLING.heli, col);
      v.name = "Helicopter"; v.isHeli = true;
      v.halfW = 1.05; v.halfL = 2.4; v.bodyY = 1.0; v.headZ = 2.4; v.half = 1.7; v.rad = 1.2;
      v.paint.metalness = 0.55; v.paint.roughness = 0.3;
      vBox(v, 2.0, 0.7, 3.3, v.paint, 0, 0.905, 0.15, true);          // lower cabin tub
      vBox(v, 2.0, 0.76, 1.3, v.paint, 0, 1.63, -0.85, true);         // rear upper cabin
      vBox(v, 1.98, 0.76, 2.0, glassMat, 0, 1.63, 0.8);              // glazed front: you can see who's flying
      vBox(v, 2.02, 0.08, 3.3, v.paint, 0, 2.05, 0.15);              // roof
      vBox(v, 1.85, 1.05, 1.1, glassMat, 0, 1.42, 2.1);              // nose glass
      vBox(v, 1.7, 0.5, 0.6, v.paint, 0, 0.82, 2.1, true);           // chin
      vBox(v, 1.4, 0.45, 1.6, v.paint, 0, 2.15, -0.2, true);         // engine cowl
      vBox(v, 0.36, 0.36, 4.6, v.paint, 0, 1.6, -3.7);               // tail boom
      vBox(v, 0.1, 1.15, 0.75, v.paint, 0, 2.15, -5.85);             // tail fin
      vBox(v, 1.6, 0.08, 0.5, v.paint, 0, 1.6, -5.0);                // stabiliser
      for (const sx of [-1, 1]) {
        vBox(v, 0.12, 0.1, 3.7, darkTrim, sx * 0.98, 0.08, 0.25);    // skids
        for (const sz of [-0.8, 1.2]) vBox(v, 0.08, 0.6, 0.08, darkTrim, sx * 0.92, 0.4, sz);
      }
      vBox(v, 0.16, 0.45, 0.16, darkTrim, 0, 2.55, 0.1);             // mast
      const bladeMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.4, roughness: 0.5 });
      v.extraMats = [bladeMat];
      v.rotor = new THREE.Group(); v.rotor.position.set(0, 2.8, 0.1);
      for (const a of [0, Math.PI / 2]) {
        const g = new THREE.BoxGeometry(9.6, 0.05, 0.32); v.geoms.push(g);
        const b = new THREE.Mesh(g, bladeMat); b.rotation.y = a; b.castShadow = true; v.rotor.add(b);
      }
      v.body.add(v.rotor);
      v.tailRotor = new THREE.Group(); v.tailRotor.position.set(0.12, 2.2, -5.9);
      for (const a of [0, Math.PI / 2]) {
        const g = new THREE.BoxGeometry(0.05, 1.3, 0.14); v.geoms.push(g);
        const b = new THREE.Mesh(g, bladeMat); b.rotation.x = a; v.tailRotor.add(b);
      }
      v.body.add(v.tailRotor);
      addDoor(v, 1, 1.35, 1.25, 1.15, 1.3, false);
      v.seatX = 0.42;
      v.spool = 0; v.pitch = 0; v.roll = 0;
      return v;
    }
    const TYPE_NAMES = { sedan: "Sedan", suv: "SUV", truck: "Box Truck", taxi: "Taxi", super: "Supercar", van: "Van", bus: "City Bus", bike: "Motorcycle" };
    // a drivable twin of a traffic vehicle (same dims + paint, so the swap is invisible)
    function buildFromTraffic(type, col) {
      const v = newVehicle("jacked", HANDLING[type.taxi ? "sedan" : type.name], col);
      v.type = type;
      v.name = TYPE_NAMES[type.name] || "Car";
      const b = type.body, u = type.up;
      v.halfW = b[0] / 2; v.halfL = b[2] / 2; v.bodyY = b[3]; v.headZ = b[2] / 2; v.half = type.half;
      v.rad = b[0] / 2 + 0.03;
      if (type.bike) { buildBike(v); return v; }
      const shp = SHAPED[type.name] ? (type.shape || (TTYPES.find((t) => t.name === SHAPED[type.name]) || {}).shape || null) : null;
      if (shp) shapedBody(v, shp);
      else {
        vBox(v, b[0], b[1], b[2], v.paint, 0, b[3], 0, true);
        vBox(v, u[0], u[1], u[2], type.upPaint ? v.paint : type.box ? boxMat : glassMat, 0, u[3], u[4], !!type.upPaint);
      }
      if (type.glass) for (const g of type.glass) vBox(v, g[0], g[1], g[2], glassMat, 0, g[3], g[4]);
      if (type.box) vBox(v, TRUCK_CAB[0], TRUCK_CAB[1], TRUCK_CAB[2], v.paint, 0, TRUCK_CAB[3], TRUCK_CAB[4], true);
      if (type.taxi) vBox(v, 0.6, 0.22, 0.3, signMat, 0, u[3] + u[1] / 2 + 0.12, u[4]).castShadow = false;
      if (type.name === "bus") {
        for (const side of [1, -1]) addDoor(v, side, b[2] / 2 - 0.35, 1.0, 1.9, 1.35, false);
      } else if (type.name === "van") {
        for (const side of [1, -1]) addDoor(v, side, u[4] + u[2] / 2 + 0.05, 0.92, 1.4, b[3] + 0.38, false);
      } else if (shp) {   // doors fit between the wheel arches
        const span = 2 * (shp.wz - shp.ar) - 0.08, dl = span / 2 - 0.02, top = shp.yb + 0.04, bot = shp.yS + 0.02;
        for (const side of [1, -1]) {
          addDoor(v, side, span / 2, dl, top - bot, (top + bot) / 2, false);
          addDoor(v, side, -0.02, dl, top - bot, (top + bot) / 2, false);
        }
      } else {
        const dh = type.box ? 1.0 : b[1] * 0.9, dy = type.box ? b[3] + 0.32 : b[3];
        const zf = type.box ? TRUCK_CAB[4] + TRUCK_CAB[2] / 2 - 0.02 : u[4] + u[2] / 2 + 0.1;
        for (const side of [1, -1]) {
          addDoor(v, side, zf, 0.92, dh, dy, false);
          if (!type.box) addDoor(v, side, zf - 0.95, 0.9, dh, dy, false);
        }
      }
      if (shp) addLamps(v, shp.lampY, shp.L + 0.01, -shp.L - 0.01, type.lampX ?? 0.6, true);
      else addLamps(v, b[3] + 0.06, b[2] / 2 + 0.02, -b[2] / 2 - 0.02, type.lampX ?? 0.62);
      addWheels(v, type.wx ?? b[0] / 2 - 0.06, type.wz ?? b[2] / 2 - 0.85, type.wr);
      return v;
    }
    const shapeGlassMat = new THREE.MeshStandardMaterial({ color: 0x0a111d, metalness: 0.9, roughness: 0.05, envMapIntensity: 1.4, transparent: true, opacity: 0.86, depthWrite: false });
    const slimHeadGeo = new THREE.BoxGeometry(0.42, 0.08, 0.04), slimTailGeo = new THREE.BoxGeometry(0.46, 0.08, 0.04);
    const SHAPED = { sedan: "sedan", taxi: "sedan", suv: "suv", super: "super", van: "van" };
    function shapedBody(v, shp) {
      const geo = shp.body.clone();                 // its own copy so crashes can dent it
      v.geoms.push(geo);
      const m = new THREE.Mesh(geo, v.paint); m.castShadow = true; m.receiveShadow = true;
      v.body.add(m);
      v.dents.push({ mesh: m, geo, orig: geo.attributes.position.array.slice() });
      if (shp.glass) { const gm = new THREE.Mesh(shp.glass, shapeGlassMat); gm.castShadow = true; gm.renderOrder = 2; v.body.add(gm); }
      if (shp.roof) { const rf = new THREE.Mesh(shp.roof, v.paint); rf.castShadow = true; v.body.add(rf); }
      const tm = new THREE.Mesh(shp.trim, darkTrim); tm.castShadow = true; v.body.add(tm);
      v.body.add(new THREE.Mesh(shp.chrome, chromeMat2), new THREE.Mesh(shp.plate, plateMat));
      const bl = new THREE.Mesh(shp.blob, blobMat); bl.renderOrder = 1; v.group.add(bl); v.blob = bl;
      v.shaped = true;
    }
    // motorcycle: frame, tank, seat, forks, bars — wheels ride on the leaning body
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dce4, metalness: 1, roughness: 0.18 });
    function buildBike(v) {
      v.isBike = true; v.seatX = 0;
      v.halfW = 0.3; v.rad = 0.32;
      v.pose = { leg: 1.05, arm: 1.2, hipY: 0.48, lean: 0.35 };
      vBox(v, 0.26, 0.34, 1.2, darkTrim, 0, 0.55, -0.02);          // engine + frame
      vBox(v, 0.4, 0.26, 0.62, v.paint, 0, 0.88, 0.26, true);       // tank
      vBox(v, 0.3, 0.1, 0.62, darkTrim, 0, 0.86, -0.34);           // seat
      vBox(v, 0.34, 0.16, 0.58, v.paint, 0, 0.82, -0.82, true);     // tail cowl
      vBox(v, 0.44, 0.34, 0.3, v.paint, 0, 0.98, 0.78);             // headlight nacelle
      vBox(v, 0.72, 0.05, 0.05, darkTrim, 0, 1.12, 0.58);           // handlebars
      for (const s of [-1, 1]) {                                    // forks
        const g = new THREE.BoxGeometry(0.05, 0.75, 0.05);
        v.geoms.push(g);
        const f = new THREE.Mesh(g, chromeMat);
        f.position.set(s * 0.09, 0.66, 0.74);
        f.rotation.x = 0.38;
        v.body.add(f);
      }
      const ex = new THREE.CylinderGeometry(0.05, 0.06, 0.8, 8).rotateX(Math.PI / 2);
      v.geoms.push(ex);
      const pipe = new THREE.Mesh(ex, chromeMat);
      pipe.position.set(-0.18, 0.42, -0.55);
      v.body.add(pipe);
      v.bodyY = 0.78; v.headZ = 0.94;
      addLamps(v, 0.98, 0.94, -1.12, 0);
      addWheels(v, 0, 0.68, 0.34, true, 0.5);
      // no doors on a bike: a virtual one keeps the enter/exit sequence happy
      v.doors.push({ pivot: new THREE.Object3D(), side: 1, hingeZ: 0.45, open: 0, target: 0, dummy: true });
    }
    // emergency vehicles: ambulance + fire truck (crewed by AI, stealable once the crew is out)
    function buildEmergency(role) {
      const amb = role === "ems";
      const v = newVehicle(role, HANDLING[amb ? "ambulance" : "firetruck"], amb ? 0xf4f4f2 : 0xc8161c);
      v.name = amb ? "Ambulance" : "Fire Truck";
      const b = amb ? [2.0, 0.85, 5.3, 0.74] : [2.45, 1.0, 8.2, 0.85];
      v.halfW = b[0] / 2; v.halfL = b[2] / 2; v.bodyY = b[3]; v.headZ = b[2] / 2;
      v.half = amb ? 1.6 : 3.2; v.rad = b[0] / 2 + 0.03;
      vBox(v, b[0], b[1], b[2], v.paint, 0, b[3], 0, true);
      const redMat = new THREE.MeshStandardMaterial({ color: 0xd11f2a, metalness: 0.3, roughness: 0.45 });
      v.extraMats = [redMat];
      let zf, dy, dh;
      if (amb) {
        vBox(v, 2.0, 1.3, 3.6, v.paint, 0, 1.82, -0.85, true);      // patient box
        vBox(v, 2.03, 0.22, 3.62, redMat, 0, 1.45, -0.85);          // red stripe
        vBox(v, 1.8, 0.55, 0.05, glassMat, 0, 1.55, 1.0);            // windshield
        vBox(v, 1.84, 0.45, 0.9, glassMat, 0, 1.52, 1.45);           // cab glass
        zf = 1.98; dy = 1.15; dh = 1.2;
      } else {
        vBox(v, 2.45, 1.55, 2.3, v.paint, 0, 2.12, 2.85, true);     // crew cab
        vBox(v, 2.2, 0.62, 0.05, glassMat, 0, 2.35, 4.01);           // windshield
        vBox(v, 2.48, 0.55, 1.6, glassMat, 0, 2.38, 2.9);            // cab side glass
        vBox(v, 2.45, 1.15, 5.3, v.paint, 0, 1.93, -1.35, true);    // equipment body
        vBox(v, 2.48, 0.12, 5.3, chromeMat, 0, 1.45, -1.35);         // chrome rub strip
        for (const s of [-1, 1]) vBox(v, 0.08, 0.14, 6.2, chromeMat, s * 0.42, 2.66, -0.9);   // ladder rails
        for (let k = 0; k < 9; k++) vBox(v, 0.84, 0.05, 0.06, chromeMat, 0, 2.66, -3.8 + k * 0.72);
        zf = 3.98; dy = 1.55; dh = 1.4;
      }
      for (const side of [1, -1]) addDoor(v, side, zf, 0.95, dh, dy, false);
      // light bar
      const lbY = amb ? 2.55 : 2.98, lbZ = amb ? 0.9 : 3.3;
      vBox(v, 1.3, 0.1, 0.32, darkTrim, 0, lbY - 0.04, lbZ);
      v.lbR = new THREE.MeshBasicMaterial({ color: 0xff2030 });
      v.lbB = new THREE.MeshBasicMaterial({ color: amb ? 0xffffff : 0xff2030 });
      v.lbCols = [0xff2030, amb ? 0xffffff : 0xff6a20];
      for (const [mat, x] of [[v.lbR, -0.36], [v.lbB, 0.36]]) {
        const g = new THREE.BoxGeometry(0.52, 0.13, 0.3);
        v.geoms.push(g);
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, lbY + 0.06, lbZ);
        v.body.add(m);
      }
      addLamps(v, b[3] + 0.08, b[2] / 2 + 0.02, -b[2] / 2 - 0.02, amb ? 0.7 : 0.9);
      addWheels(v, b[0] / 2 - 0.06, amb ? 1.75 : 2.9, amb ? 0.42 : 0.52);
      return v;
    }
    // garage mods → handling
    function applyMods(v) {
      const m = v.mods, b = v.baseSpec;
      v.spec = Object.assign({}, b, {
        engine: b.engine * (1 + 0.16 * m.engine),
        maxSpd: b.maxSpd * (1 + 0.07 * m.engine),
        brake: b.brake * (1 + 0.14 * m.brakes),
      });
    }
    function setNeon(v, col) {
      v.mods.neon = col;
      if (col == null) { if (v.neon) v.neon.visible = false; return; }
      if (!v.neon) {
        const g = new THREE.PlaneGeometry(v.halfW * 2 + 1.0, v.halfL * 2 + 1.0).rotateX(-Math.PI / 2);
        v.geoms.push(g);
        v.neonMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 });
        v.neon = new THREE.Mesh(g, v.neonMat);
        v.neon.position.y = 0.05;
        v.group.add(v.neon);
      }
      v.neon.visible = true;
      v.neonMat.color.setHex(col);
    }
    function disposeVehicle(v) {
      scene.remove(v.group);
      v.geoms.forEach((g) => g.dispose());
      for (const m of [v.paint, v.hubMat]) { const k = reflectList.indexOf(m); if (k >= 0) reflectList.splice(k, 1); }
      v.paint.dispose();
      v.tailMat.dispose();
      for (const m of [v.hubMat, v.neonMat, v.lbR, v.lbB, ...(v.extraMats || [])]) if (m) m.dispose();
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);
    }

    // one pair of real headlights that rides on whichever car you're driving
    const coneGeo = new THREE.ConeGeometry(1.7, 13, 20, 1, true);
    coneGeo.rotateX(-Math.PI / 2);
    coneGeo.translate(0, 0, 6.5);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, opacity: 0.06,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const headRig = [-0.62, 0.62].map((sx) => {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.rotation.x = 0.055;
      const spot = new THREE.SpotLight(0xffe2b0, 1.5, 55, 0.42, 0.55, 1.2);
      const tgt = new THREE.Object3D();
      spot.target = tgt;
      return { sx, cone, spot, tgt };
    });
    function attachHeadlights(v) {
      for (const h of headRig) {
        v.group.add(h.cone, h.spot, h.tgt);
        const sx = v.isBike ? h.sx * 0.12 : h.sx;
        h.cone.position.set(sx, v.bodyY + 0.05, v.headZ);
        h.spot.position.set(sx, v.bodyY + 0.2, v.headZ - 0.1);
        h.tgt.position.set(h.sx * 1.5, 0.2, 26);
      }
    }
    const ownCar = buildOwnCar();
    let car = ownCar;
    // helipads in the slalom yard, a short walk east of where you start
    const HELIPADS = [{ x: 104, z: -122, h: 0, col: 0x1b2a4a }, { x: 104, z: -108, h: 0, col: 0xc8161c }];
    {   // heliports: a concrete apron with a pad and a little control tower
      const HCOLS = [0x2c8a5a, 0xf2c12e, 0x2a7bd4, 0x6a2a8a, 0xd8641e, 0xe6e6e3, 0x16171b, 0xb81d24];
      const apron = new THREE.MeshStandardMaterial({ color: 0x6f6d68, roughness: 0.9 }), towerM = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.7 });
      const towerG = new THREE.MeshStandardMaterial({ color: 0x15202c, metalness: 0.6, roughness: 0.15 });
      let k = 0;
      for (const key of ["1,2", "12,7", "8,12", "2,9", "5,1", "13,10", "10,13", "0,5"]) {
        const [bi, bj] = key.split(",").map(Number), cx = bcen(bi), cz = bcen(bj);
        const a = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK - 2, BLOCK - 2).rotateX(-Math.PI / 2), apron);
        a.position.set(cx, 0.02, cz); a.receiveShadow = true; scene.add(a);
        const tw = new THREE.Mesh(new THREE.BoxGeometry(4, 9, 4), towerM); tw.position.set(cx + 12, 4.5, cz + 12); tw.castShadow = true; scene.add(tw);
        const tg = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.6, 4.6), towerG); tg.position.set(cx + 12, 9.6, cz + 12); scene.add(tg);
        addCollider(cx + 10, cx + 14, cz + 10, cz + 14, 10.4);
        HELIPADS.push({ x: cx - 3, z: cz - 3, h: (k * Math.PI) / 2, col: HCOLS[k++] });
      }
    }
    {
      const c = document.createElement("canvas"); c.width = c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = "rgba(20,22,30,0.85)"; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#ffd38a"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 108, 0, Math.PI * 2); g.stroke();
      g.fillStyle = "#ffffff"; g.font = "bold 150px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("H", 128, 136);
      const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding;
      const padMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      for (const pad of HELIPADS) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), padMat);
        m.position.set(pad.x, 0.03, pad.z); m.receiveShadow = true; scene.add(m);
        pad.v = buildHeli(pad.col);
        pad.v.pos.set(pad.x, 0, pad.z); pad.v.heading = pad.h;
        pad.v.group.position.copy(pad.v.pos); pad.v.group.rotation.y = pad.h;
      }
    }
    attachHeadlights(car);

    /* ---------------- people: player ---------------- */
    function makeBackLabel(lines, w, h, fontPx, color) {
      const cv = document.createElement("canvas");
      cv.width = 256; cv.height = 128;
      const c2 = cv.getContext("2d");
      c2.textAlign = "center"; c2.textBaseline = "middle";
      c2.font = `900 ${fontPx}px Arial, sans-serif`;
      c2.fillStyle = color;
      const lh = fontPx * 1.15;
      lines.forEach((ln, i) =>
        c2.fillText(ln, 128, 64 + (i - (lines.length - 1) / 2) * lh));
      const tx = new THREE.CanvasTexture(cv);
      tx.encoding = THREE.sRGBEncoding;
      tx.anisotropy = 4;
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ map: tx, transparent: true }));
    }
    function makeHuman(cfg) {
      const mSkin = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.75 });
      const mHair = new THREE.MeshStandardMaterial({ color: cfg.hair, roughness: 0.5 });
      const mTop = new THREE.MeshStandardMaterial({ color: cfg.top, roughness: 0.6 });
      const mBot = new THREE.MeshStandardMaterial({ color: cfg.bottom, roughness: 0.7 });
      const mShoe = new THREE.MeshStandardMaterial({ color: cfg.shoe, roughness: 0.4, metalness: 0.25 });
      const g = new THREE.Group();
      const hips = new THREE.Group();
      hips.position.y = 0.94;
      g.add(hips);
      const tw = 0.46;
      const torso = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.52, 0.21), mTop);
      torso.position.y = 0.3;
      hips.add(torso);
      let label = null;
      if (cfg.backLabel) {   // printed on the back of the shirt / dress
        label = makeBackLabel(cfg.backLabel, tw * 0.94, 0.24,
          cfg.backFont || 40, cfg.labelColor || "#ffffff");
        label.position.set(0, 0.3, -0.108);
        label.rotation.y = Math.PI;
        hips.add(label);
      }
      const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.22), mBot);
      pelvis.position.y = -0.05;
      hips.add(pelvis);
      const headG = new THREE.Group();
      headG.position.y = 0.7;
      hips.add(headG);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 9), mSkin);
      headG.add(head);
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, 1.6), mHair);
      cap.position.y = 0.02;
      headG.add(cap);
      const hairLen = cfg.hairLen || 0.34;   // long hair down the back (hidden unless chosen)
      const mane = new THREE.Mesh(new THREE.BoxGeometry(0.21, hairLen, 0.1), mHair);
      mane.position.set(0, 0.08 - hairLen / 2, -0.13);
      mane.visible = !!cfg.hairLen;
      headG.add(mane);
      // face: eyes, brows, nose, mouth; facial hair; extra hair styles; hats
      const mEye = new THREE.MeshStandardMaterial({ color: 0x3b2a1a, roughness: 0.3 }), mWhite = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.4 });
      const mLip = new THREE.MeshStandardMaterial({ color: 0x8a3a34, roughness: 0.6 });
      const mStub = new THREE.MeshStandardMaterial({ color: cfg.hair, roughness: 0.9, transparent: true, opacity: 0.35 });
      const fb = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); headG.add(o); return o; };
      for (const sx of [-0.048, 0.048]) { fb(0.04, 0.024, 0.012, mWhite, sx, 0.02, 0.128); fb(0.019, 0.019, 0.01, mEye, sx, 0.02, 0.135); fb(0.052, 0.012, 0.014, mHair, sx, 0.056, 0.129); }
      fb(0.032, 0.05, 0.035, mSkin, 0, -0.006, 0.137);
      fb(0.056, 0.012, 0.01, mLip, 0, -0.062, 0.125);
      const face = {
        mustache: fb(0.074, 0.02, 0.022, mHair, 0, -0.042, 0.133),
        goatee: fb(0.052, 0.05, 0.04, mHair, 0, -0.1, 0.112),
        beard: fb(0.235, 0.105, 0.17, mHair, 0, -0.072, 0.045),
        stubble: fb(0.232, 0.1, 0.168, mStub, 0, -0.072, 0.046),
      };
      const hb = (geo, x, y, z) => { const o = new THREE.Mesh(geo, mHair); o.position.set(x, y, z); headG.add(o); return o; };
      const styles = {
        mohawk: hb(new THREE.BoxGeometry(0.05, 0.13, 0.27), 0, 0.17, -0.01),
        afro: hb(new THREE.SphereGeometry(0.2, 12, 10), 0, 0.07, -0.025),
        pony: hb(new THREE.BoxGeometry(0.06, 0.18, 0.06), 0, -0.04, -0.175),
        bun: hb(new THREE.SphereGeometry(0.065, 10, 8), 0, 0.12, -0.12),
        spiky: hb(new THREE.ConeGeometry(0.16, 0.14, 7), 0, 0.15, 0),
      };
      const mHat = new THREE.MeshStandardMaterial({ color: 0x1d1d22, roughness: 0.7 });
      const hats = { cap: new THREE.Group(), beanie: new THREE.Group() };
      { const d = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, 1.5), mHat); d.position.y = 0.025; const br = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.12), mHat); br.position.set(0, 0.035, 0.16); hats.cap.add(d, br); }
      { const d = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8, 0, Math.PI * 2, 0, 1.7), mHat); d.position.y = 0.02; d.scale.y = 1.15; hats.beanie.add(d); }
      for (const h of Object.values(hats)) { h.visible = false; headG.add(h); }
      for (const o of [...Object.values(face), ...Object.values(styles)]) o.visible = false;
      const shades = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.05, 0.05), darkTrim);
      shades.position.set(0, 0.03, 0.12);
      shades.visible = !!cfg.shades;
      headG.add(shades);
      const rig = { g, hips, headG, tw, label, mane, shades, cap, face, styles, hats, mats: { skin: mSkin, hair: mHair, top: mTop, bot: mBot, shoe: mShoe, eye: mEye, stub: mStub, hat: mHat } };
      for (const s of [-1, 1]) {
        // two-segment arm: shoulder -> elbow -> hand, so guards and punches can bend and extend
        const arm = new THREE.Group();
        arm.position.set(s * (tw / 2 + 0.06), 0.5, 0);
        const ab = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.1), mTop);
        ab.position.y = -0.13;
        arm.add(ab);
        const fore = new THREE.Group();
        fore.position.y = -0.27;
        arm.add(fore);
        const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), mTop);
        fore.add(elbow);
        const fb = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.22, 0.092), mTop);
        fb.position.y = -0.11;
        fore.add(fb);
        const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), mSkin);
        hand.position.y = -0.255;
        fore.add(hand);
        hips.add(arm);
        rig[s < 0 ? "armL" : "armR"] = arm;
        rig[s < 0 ? "foreL" : "foreR"] = fore;
        const leg = new THREE.Group();
        leg.position.set(s * 0.13, -0.05, 0);
        const lb = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.8, 0.15), mBot);
        lb.position.y = -0.43;
        leg.add(lb);
        const shoe = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.08, 0.24), mShoe);
        shoe.position.set(0, -0.85, 0.05);
        leg.add(shoe);
        hips.add(leg);
        rig[s < 0 ? "legL" : "legR"] = leg;
      }
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(g);
      return rig;
    }
    function makeChar(cfg) {
      return {
        rig: makeHuman(cfg), pos: new THREE.Vector3(), heading: 0,
        vel: new THREE.Vector3(), walkT: Math.random() * 7,
        animSpeed: 0, seat: 0, lean: 0, reach: 0, attached: false,
        seq: { phase: "idle", t: 0 }, door: -1, path: null,
        down: 0, dvel: new THREE.Vector3(), tilt: 0,
      };
    }
    const player = makeChar({
      skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea,
      backLabel: ["UNIVERSITY", "OF TORONTO"], backFont: 33,   // varsity merch
    });
    const chars = [player];
    // character customisation (from the menu): colours, hair, shades, the print on your back
    function applyLook(rig, L) {
      if (!L) return;
      rig.mats.skin.color.setHex(L.skin); rig.mats.hair.color.setHex(L.hair);
      rig.mats.top.color.setHex(L.top); rig.mats.bot.color.setHex(L.bot); rig.mats.shoe.color.setHex(L.shoe);
      const st = L.style || "short";
      rig.cap.visible = !["bald", "mohawk", "afro"].includes(st);
      rig.mane.visible = st === "long";
      rig.cap.scale.setScalar(st === "buzz" ? 0.97 : 1);
      if (rig.styles) for (const k in rig.styles) rig.styles[k].visible = st === k;
      if (rig.face) for (const k in rig.face) rig.face[k].visible = L.facial === k || (L.facial === "full" && (k === "beard" || k === "mustache"));
      if (rig.hats) { for (const k in rig.hats) rig.hats[k].visible = L.hat === k; if (L.hat && L.hat !== "none") { rig.cap.visible = rig.cap.visible && L.hat !== "beanie"; if (rig.styles) { rig.styles.mohawk.visible = rig.styles.spiky.visible = false; } } }
      if (rig.mats.eye) rig.mats.eye.color.setHex(L.eyes ?? 0x3b2a1a);
      if (rig.mats.stub) rig.mats.stub.color.setHex(L.hair);
      if (rig.mats.hat) rig.mats.hat.color.setHex(L.hatCol ?? 0x1d1d22);
      rig.shades.visible = !!L.shades;
      const text = String(L.back || "").toUpperCase().slice(0, 30);
      if (text !== rig.backText) {
        rig.backText = text;
        if (rig.label) { rig.hips.remove(rig.label); rig.label.geometry.dispose(); if (rig.label.material.map) rig.label.material.map.dispose(); rig.label.material.dispose(); rig.label = null; }
        const lines = text.split("\n").map((t) => t.trim().slice(0, 14)).filter(Boolean).slice(0, 2);
        if (lines.length) {
          rig.label = makeBackLabel(lines, rig.tw * 0.94, 0.24, lines.length > 1 ? 33 : 40, "#ffffff");
          rig.label.position.set(0, 0.3, -0.108);
          rig.label.rotation.y = Math.PI;
          rig.hips.add(rig.label);
        }
      }
    }
    player.rig.backText = "UNIVERSITY\nOF TORONTO";
    let appliedLook = null;
    const session = { mode: "foot" }; // foot | enter | drive | exit

    const cV = new THREE.Vector3(), cV2 = new THREE.Vector3();
    const seatQ = new THREE.Quaternion();
    function vLocalToWorld(v, lx, lz, out) {
      const c = Math.cos(v.heading), s = Math.sin(v.heading);
      return out.set(c * lx + s * lz + v.pos.x, v.pos.y, -s * lx + c * lz + v.pos.z);
    }
    // distance from a point to an oriented box (0 = touching / inside)
    function boxDist(px, pz, x, z, h, hw, hl) {
      const c = Math.cos(h), s = Math.sin(h);
      const dx = px - x, dz = pz - z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      return Math.hypot(Math.max(Math.abs(lx) - hw, 0), Math.max(Math.abs(lz) - hl, 0));
    }
    function pushWorld(ch, r) {
      ch.pos.x = THREE.MathUtils.clamp(ch.pos.x, -WALL, WALL);
      ch.pos.z = THREE.MathUtils.clamp(ch.pos.z, -WALL, WALL);
      for (const c of nearColliders(ch.pos.x, ch.pos.z, 2)) if (c.h > ch.pos.y + 0.4) circlePush(ch.pos, null, c, r, 0);   // skip what you're standing on
    }
    const _vb = new THREE.Box3();
    function vehTop(v) {   // roof height above the vehicle's base
      if (v.topH == null) {
        if (v.type && v.type.up) v.topH = Math.max(v.type.body[3] + v.type.body[1] / 2, v.type.up[3] + v.type.up[1] / 2) + (v.bodyY || 0) * 0;
        else { v.group.updateMatrixWorld(true); _vb.setFromObject(v.body || v.group); v.topH = THREE.MathUtils.clamp(_vb.max.y - v.group.position.y, 0.8, 3.5); }
      }
      return v.topH;
    }
    let standOn = null;
    // the highest car roof / bonnet under (x, z) you could be standing on (traffic too); remembers which one
    function vehicleTopAt(x, z, y) {
      let g = -1e9; standOn = null;
      for (const v of vehicles) {
        if (v.isHeli || v.isBike || !v.group.visible || (v === car && session.mode !== "foot")) continue;
        const dx = x - v.pos.x, dz = z - v.pos.z;
        if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
        const c = Math.cos(v.heading), s = Math.sin(v.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) > v.halfW || Math.abs(lz) > v.halfL) continue;
        let h = v.pos.y + vehTop(v);
        if (v.type && v.type.up) {   // bonnet and boot sit lower than the roof
          const b = v.type.body, u = v.type.up;
          h = v.pos.y + ((Math.abs(lz - u[4]) < u[2] / 2 && Math.abs(lx) < u[0] / 2) ? u[3] + u[1] / 2 : b[3] + b[1] / 2);
        }
        if (h <= y + 0.6 && h > g) { g = h; standOn = v; }
      }
      for (const t of traffic) {
        if (t.mode === "off" || t.type.bike) continue;
        const dx = x - t.pos.x, dz = z - t.pos.z;
        if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
        const c = Math.cos(t.heading), s = Math.sin(t.heading), lx = dx * c - dz * s, lz = dx * s + dz * c;
        const b = t.type.body, u = t.type.up;
        if (Math.abs(lx) > b[0] / 2 || Math.abs(lz) > b[2] / 2) continue;
        const h = (Math.abs(lz - u[4]) < u[2] / 2 && Math.abs(lx) < u[0] / 2) ? u[3] + u[1] / 2 : b[3] + b[1] / 2;
        if (h <= y + 0.6 && h > g) { g = h; standOn = t; }
      }
      return g;
    }
    const tTop = (t) => Math.max(t.type.body[3] + t.type.body[1] / 2, t.type.up[3] + t.type.up[1] / 2);
    function pushFromVehicles(ch) {
      for (const v of vehicles) {
        const dx = ch.pos.x - v.pos.x, dz = ch.pos.z - v.pos.z;
        if (Math.abs(dx) > 7 || Math.abs(dz) > 7 || Math.abs(v.pos.y - ch.pos.y) > 1.6) continue;
        if (ch === player && !v.isHeli && !v.isBike && ch.pos.y > v.pos.y + vehTop(v) - 0.45) continue;   // up on top of it
        const c = Math.cos(v.heading), s = Math.sin(v.heading);
        let lx = dx * c - dz * s, lz = dx * s + dz * c;
        const HX = v.halfW + 0.37, HZ = v.halfL + 0.4;
        if (Math.abs(lx) < HX && Math.abs(lz) < HZ) {
          if (HX - Math.abs(lx) < HZ - Math.abs(lz)) lx = Math.sign(lx || 1) * HX;
          else lz = Math.sign(lz || 1) * HZ;
          ch.pos.x = v.pos.x + lx * c + lz * s;
          ch.pos.z = v.pos.z - lx * s + lz * c;
        }
      }
    }
    // waypoints in the car's local frame (so they follow a car that's still rolling)
    function buildDoorPath(ch, v, di) {
      const d = v.doors[di];
      const c = Math.cos(v.heading), s = Math.sin(v.heading);
      const dx = ch.pos.x - v.pos.x, dz = ch.pos.z - v.pos.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const ex = v.halfW + 1.05, ez = v.halfL + 1.0;
      const doorZ = d.hingeZ - 0.45;
      const pts = [];
      const mySide = lx >= 0 ? 1 : -1;
      if (mySide !== d.side) {
        // wrong side: walk around whichever bumper is the shorter trip
        const viaFront = Math.abs(ez - lz) + (ez - doorZ);
        const viaRear = Math.abs(-ez - lz) + (doorZ + ez);
        const endZ = viaFront <= viaRear ? ez : -ez;
        pts.push([mySide * ex, endZ], [d.side * ex, endZ]);
      }
      pts.push([d.side * (v.halfW + 1.0), doorZ]);
      return pts;
    }
    function nearestVehicle(maxD) {
      let best = null, bd = maxD;
      for (const v of vehicles) {
        if (v.wreck || (v.kind === "police" && v.ai && v.ai.active && !v.ai.deployed)) continue;
        if (Math.abs(v.pos.y - player.pos.y) > 1.6) continue;   // a helicopter hovering overhead isn't in reach
        if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active && v.ai.phase !== "work") continue;
        const d = boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL);
        if (d < bd) { bd = d; best = v; }
      }
      return best;
    }
    function startEnter(v) {
      session.mode = "enter";
      car = v;                       // camera + headlights follow the car you're getting into
      attachHeadlights(v);
      v.lastUsed = performance.now();
      if (v.kind === "police") { if (v.ai) v.ai.active = false; crime("copcar"); }
      if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active) { v.ai.active = false; crime("jack"); }
      v.fallen = false;   // pick the bike back up
      for (const ch of chars) {
        ch.veh = v; ch.door = 0;     // driver's door
        ch.path = buildDoorPath(ch, v, 0);
        ch.lean = 0; ch.reach = 0;
        ch.seq = { phase: "walk", t: 0 };
      }
    }
    function startExit() {
      session.mode = "exit";
      for (const ch of chars) {
        ch.veh = car; ch.door = 0;
        ch.lean = 0; ch.reach = 0;
        ch.seq = { phase: "open2", t: 0 };
        car.doors[0].target = 1;
      }
    }
    function beginSit(ch, v) {
      v.body.attach(ch.rig.g);        // keep world pose, join the car
      ch.attached = true;
      ch.seq.p0 = ch.rig.g.position.clone();
      ch.seq.q0 = ch.rig.g.quaternion.clone();
      ch.seq.phase = "sit"; ch.seq.t = 0;
    }
    function updateSeq(ch, dt) {
      const sq = ch.seq, v = ch.veh;
      const d = v.doors[ch.door];
      if (sq.phase === "walk") {          // follow waypoints around the car
        sq.t += dt;
        const last = ch.path.length === 1;
        vLocalToWorld(v, ch.path[0][0], ch.path[0][1], cV);
        cV2.subVectors(cV, ch.pos); cV2.y = 0;
        const dist = cV2.length();
        if (dist < 0.3 || sq.t > 10) {
          if (!last && sq.t <= 10) ch.path.shift();
          else if (v.vel.length() > 1.0) {
            // car still braking to a stop: jog alongside the door
            ch.pos.x = cV.x; ch.pos.z = cV.z;
            ch.heading = v.heading; ch.animSpeed = Math.min(6, v.vel.length());
          } else {
            ch.pos.x = cV.x; ch.pos.z = cV.z;
            ch.animSpeed = 0;
            // square up to the door before reaching for the handle
            vLocalToWorld(v, d.side * v.halfW, d.hingeZ - 0.25, cV2);
            ch.heading = Math.atan2(cV2.x - ch.pos.x, cV2.z - ch.pos.z);
            d.target = 1;
            sq.phase = "open"; sq.t = 0;
          }
        } else {
          cV2.normalize();
          const sp = Math.min(6, 2 + dist * 2);
          ch.pos.addScaledVector(cV2, Math.min(sp * dt, dist));
          ch.heading = Math.atan2(cV2.x, cV2.z);
          ch.animSpeed = sp;
        }
        pushFromVehicles(ch);             // hard guarantee: no clipping
        ch.pos.y = landHeightAt(ch.pos.x, ch.pos.z, ch.pos.y);
      } else if (sq.phase === "open") {   // arm out, pull the handle
        ch.animSpeed = 0;
        ch.reach = Math.min(1, ch.reach + dt * 5);
        if (d.open > 0.82) {
          if (v.victim && v.victim.state === "seated") {
            v.victim.state = "pulled"; v.victim.timer = 0;
            sq.phase = "pull"; sq.t = 0;
          } else beginSit(ch, v);
        }
      } else if (sq.phase === "pull") {   // grab the driver and haul them out
        sq.t += dt;
        ch.reach = 1;
        ch.lean = -0.2 * Math.sin(Math.min(1, sq.t / 0.6) * Math.PI);
        if (!v.victim || v.victim.state !== "pulled" || sq.t > 2) {
          v.victim = null; ch.lean = 0;
          beginSit(ch, v);
        }
      } else if (sq.phase === "sit") {    // duck under the roof, fold in
        sq.t = Math.min(1, sq.t + dt / 0.7);
        const e = sq.t * sq.t * (3 - 2 * sq.t);
        const arc = Math.sin(Math.PI * e);
        ch.reach = Math.max(0, ch.reach - dt * 4);
        ch.lean = arc * 0.55;              // bend forward through the frame
        cV.set(v.seatX ?? d.side * 0.42, v.spec.seatY, d.hingeZ - 0.52);
        ch.rig.g.position.lerpVectors(sq.p0, cV, e);
        ch.rig.g.position.y -= arc * 0.16; // crouch dip mid-entry
        ch.rig.g.quaternion.copy(sq.q0).slerp(seatQ, e);
        ch.seat = e;
        if (sq.t >= 1) { ch.lean = 0; d.target = 0; sq.phase = "seated"; }
      } else if (sq.phase === "open2") {  // exiting: push the door open
        ch.reach = Math.min(1, ch.reach + dt * 5);
        if (d.open > 0.82) {
          sq.p0 = ch.rig.g.position.clone();
          sq.phase = "out"; sq.t = 0;
        }
      } else if (sq.phase === "out") {    // swing out, duck, stand up
        sq.t = Math.min(1, sq.t + dt / 0.6);
        const e = sq.t * sq.t * (3 - 2 * sq.t);
        const arc = Math.sin(Math.PI * e);
        ch.reach = Math.max(0, 1 - e * 2);
        ch.lean = arc * 0.55;
        cV.set(d.side * (v.halfW + 0.65), 0, d.hingeZ - 0.45);
        ch.rig.g.position.lerpVectors(sq.p0, cV, e);
        ch.rig.g.position.y -= arc * 0.16;
        ch.seat = 1 - e;
        if (sq.t >= 1) {
          scene.attach(ch.rig.g);
          ch.attached = false;
          ch.lean = 0; ch.reach = 0;
          ch.pos.copy(ch.rig.g.position);
          pushFromVehicles(ch);
          ch.pos.y = landHeightAt(ch.pos.x, ch.pos.z, v.pos.y + 0.5);
          ch.heading = v.heading;
          ch.vel.set(0, 0, 0);
          d.target = 0;
          sq.phase = "idle";
        }
      }
    }


    const PCOUNT = 320;
    const pGeoP = new THREE.SphereGeometry(1, 6, 5);
    const pMatP = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, depthWrite: false,
    });
    const pAlpha = new Float32Array(PCOUNT);
    const pAlphaAttr = new THREE.InstancedBufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage);
    pGeoP.setAttribute("aAlpha", pAlphaAttr);
    pMatP.onBeforeCompile = (sh) => {   // per-particle opacity
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vAlpha;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlpha = aAlpha;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vAlpha;")
        .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity * vAlpha );");
    };
    // how opaque each kind of particle starts (smoke is thin, sparks / blood / fire are solid)
    const P_ALPHA = { 0x9a9ca4: 0.26, 0x2a2a2e: 0.34, 0xd8d9de: 0.22, 0x777c88: 0.2, 0x9aa0aa: 0.3, 0xb9a184: 0.35, 0xb8b2a8: 0.45 };
    const pMesh2 = new THREE.InstancedMesh(pGeoP, pMatP, PCOUNT);
    pMesh2.frustumCulled = false;
    pMesh2.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(pMesh2);
    const parts = [];
    for (let i = 0; i < PCOUNT; i++)
      parts.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 1, alive: false, alpha: 0.6 });
    let pHead = 0;
    const _q = new THREE.Quaternion();
    const _m = new THREE.Matrix4();
    const _s = new THREE.Vector3();
    const _c = new THREE.Color();
    const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PCOUNT; i++) pMesh2.setMatrixAt(i, zeroM);
    pMesh2.instanceMatrix.needsUpdate = true;

    // fire, sparks and nitro are emitters: in HDR they get pushed past white so they bloom
    const GLOW_HEX = { 0xff7a1a: 2.6, 0xffc23a: 3.2, 0xffd04a: 3.6, 0xffb347: 2.8, 0xffc06a: 3, 0xffd07a: 3.4, 0x4aa8ff: 3.2, 0xc8ecff: 3.6 };
    function spawnP(x, y, z, vx, vy, vz, size, life, hex, alphaK = 1) {
      const i = pHead;
      pHead = (pHead + 1) % PCOUNT;
      const pt = parts[i];
      pt.p.set(x, y, z);
      pt.v.set(vx, vy, vz);
      pt.life = pt.max = life;
      pt.size = size;
      pt.alive = true;
      pt.alpha = (P_ALPHA[hex] !== undefined ? P_ALPHA[hex] : 0.62) * alphaK;
      pMesh2.setColorAt(i, _c.setHex(hex).multiplyScalar((0.85 + Math.random() * 0.3) * (gfxFlags.hdr ? GLOW_HEX[hex] || 1 : 1)));
      if (pMesh2.instanceColor) pMesh2.instanceColor.needsUpdate = true;
    }
    function updateParts(dt) {
      for (let i = 0; i < PCOUNT; i++) {
        const pt = parts[i];
        if (!pt.alive) continue;
        pt.life -= dt;
        if (pt.life <= 0) {
          pt.alive = false;
          pMesh2.setMatrixAt(i, zeroM);
          pAlpha[i] = 0;
          continue;
        }
        pt.v.y += 1.4 * dt;
        pt.v.multiplyScalar(1 - 1.6 * dt);
        pt.p.addScaledVector(pt.v, dt);
        const t = 1 - pt.life / pt.max;
        let sc = pt.size * (0.4 + 1.8 * t);
        if (t > 0.7) sc *= 1 - (t - 0.7) / 0.3;
        _s.setScalar(Math.max(sc, 0.001));
        _m.compose(pt.p, _q, _s);
        pMesh2.setMatrixAt(i, _m);
        // fade in, fade out, and thin out anything drifting right in front of the lens
        const camD = pt.p.distanceTo(camera.position) - sc;
        pAlpha[i] = pt.alpha * Math.min(1, t / 0.12) * (t > 0.45 ? 1 - (t - 0.45) / 0.55 : 1) * THREE.MathUtils.clamp((camD - 0.8) / 4, 0, 1);
      }
      pMesh2.instanceMatrix.needsUpdate = true;
      pAlphaAttr.needsUpdate = true;
    }

    /* ---------------- tire marks (instanced ring buffer) ---------------- */
    const SKID = 800;
    const skGeo = new THREE.PlaneGeometry(0.34, 1.05).rotateX(-Math.PI / 2);
    const skMat = new THREE.MeshBasicMaterial({
      color: 0x101218, transparent: true, opacity: 0.5, depthWrite: false,
    });
    const skMesh = new THREE.InstancedMesh(skGeo, skMat, SKID);
    skMesh.frustumCulled = false;
    skMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < SKID; i++) skMesh.setMatrixAt(i, zeroM);
    skMesh.instanceMatrix.needsUpdate = true;
    scene.add(skMesh);
    let skHead = 0;
    const _e = new THREE.Euler();
    const _skP = new THREE.Vector3();
    function dropSkid(x, y, z, yaw) {
      _e.set(0, yaw, 0);
      _q.setFromEuler(_e);
      _skP.set(x, y + 0.03, z);
      _s.set(1, 1, 1);
      _m.compose(_skP, _q, _s);
      skMesh.setMatrixAt(skHead, _m);
      skHead = (skHead + 1) % SKID;
      skMesh.instanceMatrix.needsUpdate = true;
    }

    /* ---------------- input ---------------- */
    const keys = { f: false, b: false, l: false, r: false, hb: false, nitro: false, atk: false };
    let modeIdx = 0;
    let blendStart = -10;
    let startedFlag = false;
    const camState = { pos: new THREE.Vector3(0, 4, -132), look: new THREE.Vector3(0, 1, -120), fov: 64 };
    let orbitAng = 0;

    const SPAWN = { x: -4.6, z: -120, h: 0 };
    function resetCar() {
      session.mode = "foot";
      if (car !== ownCar) { car = ownCar; attachHeadlights(car); }
      for (const v of vehicles.slice()) {
        if (v === ownCar || v.stored) continue;
        if (v.isHeli) { heliToPad(v); continue; }   // helicopters go home to their pads
        if (v.victim) { v.victim.state = "init"; v.victim = null; }
        if (trafficReady && v.kind === "jacked" && !v.wreck) returnToTraffic(v); else disposeVehicle(v);
      }
      if (car !== ownCar) { car = ownCar; attachHeadlights(car); }
      for (const sv of vehicles) if (sv.stored && sv.slot != null) {   // stored cars back in their bays
        const [sx, sz] = GARAGE.slots[sv.slot];
        sv.pos.set(sx, 0, sz); sv.heading = 0; sv.vel.set(0, 0, 0);
      }
      const v = ownCar;
      if (trafficReady) repairVehicle(v);
      v.pos.set(SPAWN.x, 0, SPAWN.z);
      v.heading = SPAWN.h;
      v.vel.set(0, 0, 0);
      v.vy = 0; v.steer = 0; v.airborne = false;
      v.group.position.copy(v.pos);
      v.group.rotation.y = v.heading;
      session.mode = "foot";
      for (const d of v.doors) { d.target = 0; d.open = 0; }
      chars.forEach((ch) => {
        if (ch.attached) { scene.attach(ch.rig.g); ch.attached = false; }
        ch.seat = 0; ch.animSpeed = 0; ch.lean = 0; ch.reach = 0;
        ch.seq = { phase: "idle", t: 0 };
        ch.veh = ownCar;
        ch.vel.set(0, 0, 0);
        ch.heading = 0; ch.down = 0; ch.tilt = 0;
        ch.pos.set(SPAWN.x - 3.2, 0, SPAWN.z - 1);
      });
    }
    resetCar();

    /* =====================================================================
       TRAFFIC — instanced cars on the road grid, lanes + bezier turns,
       obeying signals, braking for obstacles, crashing into free physics.
       Population is recycled around the player (GTA-style ambient spawn).
       ===================================================================== */
    const DIRV = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const DIRH = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    const LANE = 2.6, STOPD = ROAD / 2 + 3.4;
    const inGrid = (i) => i >= 0 && i <= N;
    const laneX = (d) => -Math.cos(DIRH[d]) * LANE;   // driver's right side
    const laneZ = (d) => Math.sin(DIRH[d]) * LANE;
    const TCOLS = [0xe6e6e3, 0xe6e6e3, 0x16171b, 0x16171b, 0xa7abb2, 0x5a5f68,
      0x9e1c22, 0x1f3d7a, 0x234c3a, 0xbfae92, 0x6a2a4a, 0x2c6f8a];
    // body [w,h,l,y], up [w,h,l,y,z]; glass = extra dark-glass boxes; wx/wz override axle placement
    const TTYPES = [
      { name: "sedan", body: [1.84, 0.55, 4.2, 0.56], up: [1.58, 0.5, 2.0, 1.07, -0.2], wr: 0.36, half: 1.2, mass: 1.0, weight: 0.35 },
      { name: "suv", body: [1.96, 0.78, 4.6, 0.68], up: [1.82, 0.66, 2.7, 1.38, -0.45], wr: 0.42, half: 1.35, mass: 1.35, weight: 0.16 },
      { name: "truck", body: [2.1, 0.72, 5.6, 0.62], up: [2.14, 1.9, 3.6, 1.95, -0.95], wr: 0.44, half: 1.8, mass: 2.3, weight: 0.07, box: true,
        glass: [[2.04, 0.5, 0.9, 1.9, 1.85], [1.8, 0.55, 0.05, 1.9, 2.56]] },
      { name: "taxi", body: [1.84, 0.55, 4.2, 0.56], up: [1.58, 0.5, 2.0, 1.07, -0.2], wr: 0.36, half: 1.2, mass: 1.0, weight: 0.09, taxi: true },
      { name: "super", body: [1.98, 0.42, 4.45, 0.5], up: [1.5, 0.36, 1.75, 0.89, -0.4], wr: 0.36, half: 1.25, mass: 0.95, weight: 0.05,
        cols: [0xd81b1b, 0xffc400, 0xff6a00, 0x7cff3a, 0xf4f4f4, 0x1a1a1a, 0x00b4ff, 0xff3fd2] },
      { name: "van", body: [1.96, 0.85, 4.9, 0.72], up: [1.92, 0.95, 3.7, 1.62, -0.55], upPaint: true, wr: 0.4, half: 1.45, mass: 1.6, weight: 0.1,
        glass: [[1.97, 0.42, 2.85, 1.74, -0.72]] },
      { name: "bus", body: [2.5, 0.95, 11, 0.78], up: [2.5, 1.75, 11, 2.13, 0], upPaint: true, wr: 0.5, half: 4.6, mass: 4.5, weight: 0.05,
        glass: [[2.53, 0.75, 9.4, 2.25, -0.4], [2.3, 0.95, 0.05, 2.1, 5.51]], cols: [0xf2b531, 0xd9452b, 0x2a7bd4, 0xeaeaea], lampX: 0.95, wz: 3.6 },
      { name: "bike", body: [0.34, 0.42, 1.95, 0.62], up: [0.44, 0.62, 0.32, 1.3, -0.12], wr: 0.34, half: 0.7, mass: 0.35, weight: 0.13,
        bike: true, wx: 0, wz: 0.68, lampX: 0, glass: [[0.42, 0.42, 0.62, 0.92, -0.02]] },
    ];
    for (const ty of TTYPES) ty.rad = ty.body[0] / 2 + 0.03;
    const JACKETS = [0x1a1a1f, 0x3a2a20, 0x2a3550, 0x5a1a1a, 0x2a2a2a];
    const HELMETS = [0xe8e8e8, 0xd81b1b, 0x1a1a1a, 0xffc400, 0x2a7bd4, 0x7cff3a];
    function pickType() {
      let r = Math.random();
      for (const t of TTYPES) { if ((r -= t.weight) <= 0) return t; }
      return TTYPES[0];
    }
    const TRAFFIC = 24;
    const traffic = [];
    const tWinMatS = new THREE.MeshStandardMaterial({ color: 0x0a111d, metalness: 0.85, roughness: 0.05, transparent: true, opacity: 0.84, depthWrite: false, envMapIntensity: 1.3 });
    const tGlassMatV = new THREE.MeshStandardMaterial({ color: 0x10151f, metalness: 0.85, roughness: 0.12, envMapIntensity: 1.1 });
    const tBody = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
      color: 0xffffff, metalness: 0.6, roughness: 0.3, envMapIntensity: 0.9,
    }), TRAFFIC);
    const tUp = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
      color: 0xffffff, metalness: 0.5, roughness: 0.22, envMapIntensity: 1.0,
    }), TRAFFIC);
    const tWheelGeo = tyreLathe(0.5, 1);
    const tWheel = new THREE.InstancedMesh(tWheelGeo,
      new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.85 }), TRAFFIC * 4);
    const tHead = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.36, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xfff1c9 }), TRAFFIC * 2);
    const tTail = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.13),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), TRAFFIC * 2);
    const tSign = new THREE.InstancedMesh(unitBox,
      new THREE.MeshBasicMaterial({ color: 0xffe9a0 }), TRAFFIC);   // taxi roof sign
    const tCab = new THREE.InstancedMesh(unitBox, tBody.material, TRAFFIC);   // truck cabs
    const tBeam = new THREE.InstancedMesh(coneGeo, new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide,
    }), TRAFFIC);                                                            // night headlight beams
    const SEE_THRU = { sedan: 1, suv: 1, taxi: 1, super: 1 };
    // shaped bodies for the common types (one instanced set per shape; index = traffic slot)
    const tPaintMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 });
    const tTrimMat = new THREE.MeshStandardMaterial({ color: 0x15171d, metalness: 0.4, roughness: 0.5 });
    const TSHAPE = {};
    for (const key of ["sedan", "suv", "super", "van"]) {
      const ty = TTYPES.find((t) => t.name === key);
      const shp = carShape(key, { ...ty, wz: ty.wz ?? ty.body[2] / 2 - 0.85, oneBox: key === "van", rails: key === "suv", twinPipe: key === "super", rake: key === "super" ? 2.0 : key === "suv" ? 0.9 : key === "van" ? 0.5 : 1.25, rear: key === "suv" ? 0.25 : key === "super" ? 1.3 : 0.8 });
      ty.shape = shp;
      const mk = (geo, mat, colored) => { if (!geo) return null; const m = new THREE.InstancedMesh(geo, mat, TRAFFIC); m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (colored) m.setColorAt(0, _wc.setHex(0xffffff)); scene.add(m); return m; };
      TSHAPE[key] = { body: mk(shp.body, tPaintMat, true), roof: mk(shp.roof, tPaintMat, true), glass: mk(shp.glass, key === "van" ? tGlassMatV : tWinMatS, false), trim: mk(shp.trim, tTrimMat, false),
        chrome: mk(shp.chrome, chromeMat2, false), plate: mk(shp.plate, plateMat, false), blob: mk(shp.blob, blobMat, false) };
      TSHAPE[key].blob.castShadow = false; TSHAPE[key].plate.castShadow = false; TSHAPE[key].blob.renderOrder = 1;
    }
    const TPARTS = ["body", "roof", "glass", "trim", "chrome", "plate", "blob"];
    const shapeKey = (ty) => (ty.taxi ? "sedan" : TSHAPE[ty.name] ? ty.name : null);
    const tRim = new THREE.InstancedMesh(rimGeo, new THREE.MeshStandardMaterial({ color: 0xc4c8d0, metalness: 0.9, roughness: 0.28 }), TRAFFIC * 4);
    tRim.frustumCulled = false; tRim.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(tRim);
    const tWin = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
      color: 0x0d1a26, metalness: 0.6, roughness: 0.06, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 1.2,
    }), TRAFFIC);
    const tRoof = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.3 }), TRAFFIC);
    const tDrv = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), TRAFFIC);
    const tDHd = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), TRAFFIC);
    tRoof.castShadow = true;
    for (const m of [tWin, tRoof, tDrv, tDHd]) { m.frustumCulled = false; scene.add(m); }
    tWin.renderOrder = 2;
    const tGlass = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({
      color: 0x10151f, metalness: 0.85, roughness: 0.15, envMapIntensity: 1.1,
    }), TRAFFIC * 3);                                                         // windows / bike rider legs
    const tHelm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 12, 9),
      new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.25 }), TRAFFIC);   // bike helmets
    tBody.castShadow = tUp.castShadow = tCab.castShadow = tHelm.castShadow = true;
    for (const im of [tBody, tUp, tWheel, tHead, tTail, tSign, tCab, tBeam, tGlass, tHelm]) {
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(im);
    }

    function startRoad(t, pi, pj, d) {
      t.pi = pi; t.pj = pj; t.d = d;
      t.i = pi + DIRV[d][0]; t.j = pj + DIRV[d][1];
      t.p0.set(roadPos[pi] + DIRV[d][0] * STOPD + laneX(d), 0, roadPos[pj] + DIRV[d][1] * STOPD + laneZ(d));
      t.p2.set(roadPos[t.i] - DIRV[d][0] * STOPD + laneX(d), 0, roadPos[t.j] - DIRV[d][1] * STOPD + laneZ(d));
      t.seg = 0; t.s = 0; t.len = t.p0.distanceTo(t.p2);
      const opts = [];
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) continue;
        if (inGrid(t.i + DIRV[nd][0]) && inGrid(t.j + DIRV[nd][1])) opts.push(nd);
      }
      t.nd = opts.includes(d) && Math.random() < 0.55 ? d : opts[Math.floor(Math.random() * opts.length)];
    }
    function startTurn(t) {
      const d = t.d, nd = t.nd;
      t.seg = 1; t.s = 0;
      t.p0.copy(t.p2);
      t.p2.set(roadPos[t.i] + DIRV[nd][0] * STOPD + laneX(nd), 0, roadPos[t.j] + DIRV[nd][1] * STOPD + laneZ(nd));
      if (nd === d) t.p1.lerpVectors(t.p0, t.p2, 0.5);
      else if (DIRV[d][0] === 0) t.p1.set(t.p0.x, 0, t.p2.z);
      else t.p1.set(t.p2.x, 0, t.p0.z);
      const chord = t.p0.distanceTo(t.p2);
      const poly = t.p0.distanceTo(t.p1) + t.p1.distanceTo(t.p2);
      t.len = (2 * chord + poly) / 3;
    }
    function evalT(t) {
      const u = Math.min(t.s / t.len, 1);
      if (t.seg === 0) {
        t.pos.lerpVectors(t.p0, t.p2, u);
        t.heading = DIRH[t.d];
      } else {
        const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
        t.pos.set(a * t.p0.x + b * t.p1.x + c * t.p2.x, 0, a * t.p0.z + b * t.p1.z + c * t.p2.z);
        const dx = 2 * (1 - u) * (t.p1.x - t.p0.x) + 2 * u * (t.p2.x - t.p1.x);
        const dz = 2 * (1 - u) * (t.p1.z - t.p0.z) + 2 * u * (t.p2.z - t.p1.z);
        if (dx * dx + dz * dz > 1e-6) t.heading = Math.atan2(dx, dz);
      }
    }
    const focusPos = new THREE.Vector3();
    const spawnAnchors = [focusPos];   // the host spawns traffic around every player in the room
    function minAnchorDist(x, z) {
      let m = Infinity;
      for (const a of spawnAnchors) m = Math.min(m, Math.hypot(x - a.x, z - a.z));
      return m;
    }
    const camFwd = new THREE.Vector3();
    function inView(x, z, maxD) {
      const dx = x - camState.pos.x, dz = z - camState.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxD) return false;
      return (dx * camFwd.x + dz * camFwd.z) / Math.max(d, 1e-3) > 0.35;
    }
    function spawnTraffic(t, minR, maxR, hideFromCam) {
      const A = spawnAnchors[Math.floor(Math.random() * spawnAnchors.length)];
      for (let tries = 0; tries < 50; tries++) {
        const pi = Math.floor(Math.random() * (N + 1)), pj = Math.floor(Math.random() * (N + 1));
        const dist = Math.hypot(roadPos[pi] - A.x, roadPos[pj] - A.z);
        if (dist < minR || dist > maxR) continue;
        if (spawnAnchors.length > 1 && minAnchorDist(roadPos[pi], roadPos[pj]) < minR) continue;
        const opts = [0, 1, 2, 3].filter((d) => inGrid(pi + DIRV[d][0]) && inGrid(pj + DIRV[d][1]));
        startRoad(t, pi, pj, opts[Math.floor(Math.random() * opts.length)]);
        t.s = Math.random() * t.len * 0.85;
        evalT(t);
        if (hideFromCam && A === focusPos && tries < 40 && inView(t.pos.x, t.pos.z, 230)) continue;
        if (Math.hypot(t.pos.x - car.pos.x, t.pos.z - car.pos.z) < 12) continue;
        if (traffic.some((o) => o !== t && o.pos.distanceToSquared(t.pos) < 100)) continue;
        t.type = pickType();
        const pk = (a) => a[Math.floor(Math.random() * a.length)];
        t.col = t.type.taxi ? 0xf2c12e : pk(t.type.cols || TCOLS);
        t.col2 = pk(JACKETS); t.col3 = pk(HELMETS);
        t.cruise = rr2(11, 15.5) * (t.type.box ? 0.82 : t.type.name === "bus" ? 0.72 : t.type.bike ? 1.12 : 1);
        t.speed = t.cruise * 0.6;
        t.mode = "ai"; t.waitT = 0; t.freeT = 0; t.ang = 0; t.tilt = 0; t.pass = 0; t.off = 0;
        t.dmg = 0; t.wreck = false; t.burnT = 0; t.yieldT = 0; t.driverDead = false; t.riderGone = false; t.stunT = 0;
        t.vel.set(0, 0, 0);
        paintTraffic(t);
        return true;
      }
      t.mode = "off";
      return false;
    }
    const rr2 = (a, b) => a + Math.random() * (b - a);
    for (let k = 0; k < TRAFFIC; k++)
      traffic.push({
        idx: k, pos: new THREE.Vector3(0, -50, 0), heading: 0, speed: 0, cruise: 13, mode: "off",
        p0: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3(),
        vel: new THREE.Vector3(), seg: 0, s: 0, len: 1, d: 0, nd: 0, i: 0, j: 0, pi: 0, pj: 0,
        wheel: 0, brake: false, waitT: 0, freeT: 0, ang: 0, type: TTYPES[0], col: 0xffffff,
      });

    // two-circle car shapes: returns deepest overlap normal (from B to A)
    const _hit = { nx: 0, nz: 0, pen: 0, cx: 0, cz: 0 };
    // chains of circles along each body (enough to cover an 11 m bus): deepest overlap, normal from B to A
    function pairHit(ax, az, ah, aHalf, bx, bz, bh, bHalf, aR = 0.98, bR = 0.98) {
      const afx = Math.sin(ah), afz = Math.cos(ah), bfx = Math.sin(bh), bfz = Math.cos(bh);
      const na = Math.max(2, Math.ceil((aHalf * 2) / 1.6) + 1), nb = Math.max(2, Math.ceil((bHalf * 2) / 1.6) + 1);
      let best = 0;
      for (let i = 0; i < na; i++) {
        const sa = -1 + (2 * i) / (na - 1);
        const px = ax + afx * aHalf * sa, pz = az + afz * aHalf * sa;
        for (let j = 0; j < nb; j++) {
          const sb = -1 + (2 * j) / (nb - 1);
          const qx = bx + bfx * bHalf * sb, qz = bz + bfz * bHalf * sb;
          const dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
          const pen = aR + bR - d;
          if (pen > best && d > 1e-4) {
            best = pen;
            _hit.nx = dx / d; _hit.nz = dz / d; _hit.pen = pen;
            _hit.cx = (px + qx) / 2; _hit.cz = (pz + qz) / 2;
          }
        }
      }
      return best > 0 ? _hit : null;
    }
    function toFree(t) {
      if (t.mode !== "ai") return;
      t.mode = "free"; t.freeT = 0;
      t.vel.set(Math.sin(t.heading) * t.speed, 0, Math.cos(t.heading) * t.speed);
    }
    // impulse between body A (vel aV, mass mA) and traffic car t, normal from t to A
    function impulse(aV, mA, t, h, crashFx) {
      const vn = (aV.x - t.vel.x) * h.nx + (aV.z - t.vel.z) * h.nz;
      if (vn >= 0) return 0;
      const J = (-(1.3) * vn) / (1 / mA + 1 / t.type.mass);
      aV.x += (J / mA) * h.nx; aV.z += (J / mA) * h.nz;
      t.vel.x -= (J / t.type.mass) * h.nx; t.vel.z -= (J / t.type.mass) * h.nz;
      const rx = h.cx - t.pos.x, rz = h.cz - t.pos.z;
      t.ang += ((rz * h.nx - rx * h.nz) * J * 0.18) / t.type.mass;
      if (crashFx && -vn > 5)
        for (let i = 0; i < Math.min(14, -vn); i++)
          spawnP(h.cx, 0.7, h.cz, rr2(-4, 4), rr2(1.5, 4.5), rr2(-4, 4),
            rr2(0.15, 0.4), 0.45, i % 3 ? 0x9aa0aa : 0xffb347);
      return -vn;
    }
    function updateTrafficAI(t, dt, now) {
      let desired = t.cruise * (1 - 0.18 * wet);   // drivers ease off in the rain
      if (t.stunT > 0) { t.stunT -= dt; desired = 0; }   // they hit someone: they stop
      const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
      if (t.seg === 0) {
        const rem = t.len - t.s;
        if (t.nd !== t.d && rem < 18) desired = Math.min(desired, 6.5 + rem * 0.45);
        const ls = lightState(t.i, t.j, t.d % 2, now);
        if (ls === 2 || (ls === 1 && rem > 7)) {
          desired = Math.min(desired, Math.sqrt(Math.max(0, 12 * (rem - 0.3))));
          if (rem < 0.35) desired = 0;
        }
      } else if (t.nd !== t.d) desired = Math.min(desired, 7);
      // obstacles ahead: cars, the player, pedestrians
      const look = 7 + t.speed * 1.3;
      let blocked = false, blockStatic = false;
      const obs = (ox, oz, latLim, gap, ohx, ohz, isStatic) => {
        const dx = ox - t.pos.x, dz = oz - t.pos.z;
        if (Math.abs(dx) > look + 3 || Math.abs(dz) > look + 3) return;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0.5 || ahead > look) return;
        if (Math.abs(dx * fz - dz * fx) > latLim) return;
        if (ohx !== undefined && t.waitT > 3 && Math.abs(ohx * fx + ohz * fz) < 0.5) return;
        desired = Math.min(desired, Math.max(0, (ahead - gap) * 1.4));
        blocked = true;
        if (isStatic) blockStatic = true;
      };
      for (const o of traffic)
        if (o !== t && o.mode !== "off") obs(o.pos.x, o.pos.z, 1.8, 3 + o.type.half + t.type.half, Math.sin(o.heading), Math.cos(o.heading), o.mode !== "ai");
      for (const v of vehicles) obs(v.pos.x, v.pos.z, v.halfW + 0.95, 4 + t.type.half, Math.sin(v.heading), Math.cos(v.heading), v.vel.length() < 0.5);
      if (session.mode === "foot") obs(player.pos.x, player.pos.z, 1.5, 2.2 + t.type.half);
      for (const p of peds) if (p.seat === 0) obs(p.pos.x, p.pos.z, 1.5, 2.2 + t.type.half, undefined, undefined, p.state === "down");

      // pull over for a police car coming up behind with lights on
      t.yieldT = Math.max(0, (t.yieldT || 0) - dt);
      for (const v of vehicles) {
          if (!v.ai || !v.ai.active || !(v.siren || (v.kind === "police" && law.stars > 0))) continue;
          const dx = v.pos.x - t.pos.x, dz = v.pos.z - t.pos.z;
          const behind = -(dx * fx + dz * fz);
          if (behind > 0 && behind < 28 && Math.abs(dx * fz - dz * fx) < 4) { t.yieldT = 1.5; break; }
        }
      if (t.yieldT > 0) desired = Math.min(desired, 3);
      // real drivers: ~2.6 m/s² pulling away, ~5 m/s² braking, up to 9 in an emergency
      const hard = desired < t.speed - 4;
      if (desired > t.speed) t.speed = Math.min(desired, t.speed + 2.6 * dt);
      else t.speed = Math.max(desired, t.speed - (hard ? 9 : 5) * dt);
      t.brake = desired < t.speed + 0.15 && (desired < t.cruise - 0.5 || t.speed < 0.5);
      t.waitT = t.speed < 0.3 && blocked ? t.waitT + dt : 0;
      if (blockStatic && t.waitT > 2.5 && t.seg === 0) t.pass = 5;
      t.pass = Math.max(0, (t.pass || 0) - dt);
      const offT = t.pass > 0 && t.seg === 0 ? 3.2 : t.yieldT > 0 && t.seg === 0 ? -1.0 : 0;   // overtake / pull over
      t.off = (t.off || 0) + THREE.MathUtils.clamp(offT - (t.off || 0), -1.6 * dt, 1.6 * dt);
      if (t.pass > 0) desired = Math.max(desired, blocked ? 0 : 4);
      t.s += t.speed * dt;
      if (t.s >= t.len) {
        if (t.seg === 0) {
          if (lightState(t.i, t.j, t.d % 2, now) === 2) { t.s = t.len; t.speed = 0; t.brake = true; }
          else { const over = t.s - t.len; startTurn(t); t.s = over; }
        } else {
          const over = t.s - t.len;
          startRoad(t, t.i, t.j, t.nd);
          t.s = over;
        }
      }
      evalT(t);
      if (t.off) {   // lateral lane offset toward the driver's left
        t.pos.x += Math.cos(t.heading) * t.off;
        t.pos.z -= Math.sin(t.heading) * t.off;
      }
      t.vel.set(Math.sin(t.heading) * t.speed, 0, Math.cos(t.heading) * t.speed);
    }
    function updateTrafficFree(t, dt) {
      t.freeT += dt;
      const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
      let vF = t.vel.x * fx + t.vel.z * fz;
      let vR = t.vel.x * fz - t.vel.z * fx;
      vF *= Math.exp(-0.9 * dt);
      vR *= Math.exp(-4.5 * dt);
      t.heading += t.ang * dt;
      t.ang *= Math.exp(-2.2 * dt);
      const nfx = Math.sin(t.heading), nfz = Math.cos(t.heading);
      t.vel.set(nfx * vF + nfz * vR, 0, nfz * vF - nfx * vR);
      t.pos.addScaledVector(t.vel, dt);
      for (const c of nearColliders(t.pos.x, t.pos.z, 4))
        if (circlePush(t.pos, t.vel, c, 1.25, 0.3) > 0) t.ang *= -0.6;
      t.pos.x = THREE.MathUtils.clamp(t.pos.x, -WALL, WALL);
      t.pos.z = THREE.MathUtils.clamp(t.pos.z, -WALL, WALL);
      t.speed = t.vel.length();
      t.brake = true;
      // shed sideways tire smoke while sliding
      if (Math.abs(vR) > 4 && Math.random() < 0.5)
        spawnP(t.pos.x, 0.3, t.pos.z, rr2(-1, 1), rr2(0.6, 1.5), rr2(-1, 1),
          rr2(0.5, 0.9), 0.8, 0xd8d9de);
    }
    function updateTraffic(dt, now) {
      focusPos.copy(session.mode === "foot" ? player.pos : car.pos);
      if (onTrackPos(focusPos.x, focusPos.z)) focusPos.set(RACE.ring.x - 20, 0, RACE.ring.z);
      camFwd.set(camState.look.x - camState.pos.x, 0, camState.look.z - camState.pos.z).normalize();
      if (isGuest()) { guestTraffic(dt); return; }   // the host runs the traffic; we just draw it
      netAnchors(spawnAnchors);
      for (const t of traffic) {
        if (t.mode === "off") { spawnTraffic(t, 90, 190, true); continue; }
        const far = minAnchorDist(t.pos.x, t.pos.z);
        const stale = t.mode === "free" && t.freeT > 30 && far > 70 && !inView(t.pos.x, t.pos.z, 200);
        if (far > 215 || stale) { spawnTraffic(t, 90, 190, true); continue; }
        trafficFx(t, dt);
        if (t.mode === "ai") updateTrafficAI(t, dt, now);
        else updateTrafficFree(t, dt);
      }
      // your vehicles (driven or parked) vs traffic
      for (const v of vehicles)
        for (const t of traffic) {
          if (t.mode === "off" || v.pos.y > 2.5) continue;
          if (Math.abs(t.pos.x - v.pos.x) > 8 || Math.abs(t.pos.z - v.pos.z) > 8) continue;
          const h = pairHit(v.pos.x, v.pos.z, v.heading, v.half, t.pos.x, t.pos.z, t.heading, t.type.half, v.rad, t.type.rad);
          if (!h) continue;
          const relN = (v.vel.x - t.vel.x) * h.nx + (v.vel.z - t.vel.z) * h.nz;
          if (t.mode === "ai" && (relN < -2.2 || v.vel.length() > 5)) toFree(t);
          if (t.mode === "ai") {
            v.pos.x += h.nx * h.pen; v.pos.z += h.nz * h.pen;
            if (relN < 0) { v.vel.x -= relN * h.nx * 1.2; v.vel.z -= relN * h.nz * 1.2; }
            continue;
          }
          v.pos.x += h.nx * h.pen * 0.5; v.pos.z += h.nz * h.pen * 0.5;
          t.pos.x -= h.nx * h.pen * 0.5; t.pos.z -= h.nz * h.pen * 0.5;
          const hs = impulse(v.vel, v.spec.mass, t, h, true);
          if (v.isBike && hs > 6) v.bail = true;
          damageVehicle(v, crashDmg(hs, massRatio(t.type.mass, v.spec.mass)), h.cx, h.cz);
          damageTraffic(t, crashDmg(hs, massRatio(v.spec.mass, t.type.mass)));
          if (hs > 6 && v === car && session.mode === "drive") crime("crash");
        }
      // pile-ups: a sliding car knocks others loose
      for (let a = 0; a < traffic.length; a++) {
        const A = traffic[a];
        if (A.mode === "off") continue;
        for (let b = a + 1; b < traffic.length; b++) {
          const B = traffic[b];
          if (B.mode === "off" || (A.mode === "ai" && B.mode === "ai")) continue;
          if (Math.abs(A.pos.x - B.pos.x) > 7 || Math.abs(A.pos.z - B.pos.z) > 7) continue;
          const h = pairHit(A.pos.x, A.pos.z, A.heading, A.type.half, B.pos.x, B.pos.z, B.heading, B.type.half, A.type.rad, B.type.rad);
          if (!h) continue;
          const relN = (A.vel.x - B.vel.x) * h.nx + (A.vel.z - B.vel.z) * h.nz;
          if (relN < -1.5) { toFree(A); toFree(B); }
          const ma = A.mode === "free" ? 0.5 : 0, mb = B.mode === "free" ? 0.5 : 0;
          A.pos.x += h.nx * h.pen * ma; A.pos.z += h.nz * h.pen * ma;
          B.pos.x -= h.nx * h.pen * mb; B.pos.z -= h.nz * h.pen * mb;
          if (A.mode === "free" && B.mode === "free") {
            const hs = impulse(A.vel, A.type.mass, B, h, true);
            damageTraffic(A, crashDmg(hs, massRatio(B.type.mass, A.type.mass)));
            damageTraffic(B, crashDmg(hs, massRatio(A.type.mass, B.type.mass)));
          }
        }
      }
    }
    const _tm = new THREE.Matrix4(), _tl = new THREE.Matrix4();
    const _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion();
    const _te = new THREE.Euler(), _tp = new THREE.Vector3(), _ts = new THREE.Vector3();
    const ONE = new THREE.Vector3(1, 1, 1);
    const TAIL_ON = new THREE.Color(3.4, 0.18, 0.15), TAIL_OFF = new THREE.Color(0.85, 0.05, 0.07);
    function tPart(mesh, idx, x, y, z, rx, ry, sx, sy, sz) {
      _tq2.setFromEuler(_te.set(rx, ry, 0));
      _tp.set(x, y, z); _ts.set(sx, sy, sz);
      _tl.compose(_tp, _tq2, _ts);
      mesh.setMatrixAt(idx, _tl.premultiply(_tm));
    }
    function renderTraffic(dt) {
      for (const t of traffic) {
        const k = t.idx;
        if (t.mode === "off") {
          _tm.makeScale(0, 0, 0);
          for (const [m, n] of [[tBody, 1], [tUp, 1], [tSign, 1], [tCab, 1], [tBeam, 1], [tHelm, 1], [tGlass, 3], [tWheel, 4], [tRim, 4], [tHead, 2], [tTail, 2], [tWin, 1], [tRoof, 1], [tDrv, 1], [tDHd, 1]])
            for (let q = 0; q < n; q++) m.setMatrixAt(k * n + q, _tm);
          for (const key in TSHAPE) for (const part of TPARTS) if (TSHAPE[key][part]) TSHAPE[key][part].setMatrixAt(k, _tm);
          continue;
        }
        const ty = t.type, b = ty.body, u = ty.up;
        // body lean into turns (bikes really lean) / braking dive for weight
        const turning = t.mode === "ai" && t.seg === 1 && t.nd !== t.d;
        const dirSign = ((t.nd - t.d + 4) % 4) === 1 ? 1 : -1;
        const lean = ty.bike && t.riderGone ? 1.4 : turning ? dirSign * (ty.bike ? -0.32 : 0.04) : 0;   // a riderless bike lies on its side
        t.tilt += (lean - t.tilt) * Math.min(1, 6 * dt);
        _tp.set(t.pos.x, 0, t.pos.z);
        _tq.setFromEuler(_te.set(t.brake && t.speed > 1 ? 0.025 : 0, t.heading, t.tilt, "YXZ"));
        _tm.compose(_tp, _tq, ONE);
        const sk = shapeKey(ty);
        for (const key in TSHAPE) for (const part of TPARTS) {
          const m = TSHAPE[key][part];
          if (m) tPart(m, k, 0, key === sk ? 0 : -9, 0, 0, 0, key === sk ? 1 : 0, key === sk ? 1 : 0, key === sk ? 1 : 0);
        }
        if (sk) tPart(tBody, k, 0, -9, 0, 0, 0, 0, 0, 0);
        else tPart(tBody, k, 0, b[3], 0, 0, 0, b[0], b[1], b[2]);
        const see = SEE_THRU[ty.name];
        if (see) {   // see-through cabin, painted roof, someone at the wheel (left seat)
          tPart(tUp, k, 0, -9, 0, 0, 0, 0, 0, 0);
          tPart(tWin, k, 0, -9, 0, 0, 0, 0, 0, 0);     // the shaped glasshouse + roof take over
          tPart(tRoof, k, 0, -9, 0, 0, 0, 0, 0, 0);
          const sy = b[3] + b[1] / 2, dx = u[0] * 0.24, dz = u[4] + u[2] * 0.08, dead = t.driverDead;
          const hy = Math.min(sy + 0.56, u[3] + u[1] / 2 - (ty.name === "super" ? 0.27 : 0.19));   // head clear of the roof
          tPart(tDrv, k, dx, hy - 0.36, dz - (dead ? 0.05 : 0), dead ? 0.55 : 0, 0, 0.4, 0.46, 0.28);
          tPart(tDHd, k, dx + (dead ? 0.05 : 0), dead ? hy - 0.16 : hy, dz + (dead ? 0.2 : -0.02), 0, 0, 0.21, 0.25, 0.23);
        } else {
          if ((ty.bike && t.riderGone) || sk) tPart(tUp, k, 0, -9, 0, 0, 0, 0, 0, 0);
          else tPart(tUp, k, 0, u[3], u[4], 0, 0, u[0], u[1], u[2]);
          for (const m of [tWin, tRoof, tDrv, tDHd]) tPart(m, k, 0, -9, 0, 0, 0, 0, 0, 0);
        }
        if (ty.taxi) tPart(tSign, k, 0, u[3] + u[1] / 2 + 0.12, u[4], 0, 0, 0.6, 0.22, 0.3);
        else tPart(tSign, k, 0, -9, 0, 0, 0, 0, 0, 0);
        if (ty.box) tPart(tCab, k, 0, TRUCK_CAB[3], TRUCK_CAB[4], 0, 0, TRUCK_CAB[0], TRUCK_CAB[1], TRUCK_CAB[2]);
        else tPart(tCab, k, 0, -9, 0, 0, 0, 0, 0, 0);
        if (ty.bike && !t.riderGone) tPart(tHelm, k, 0, 1.78, -0.1, 0, 0, 0.34, 0.36, 0.38);
        else tPart(tHelm, k, 0, -9, 0, 0, 0, 0, 0, 0);
        for (let q = 0; q < 3; q++) {
          const g = ty.glass && ty.glass[q];
          if (g) tPart(tGlass, k * 3 + q, 0, g[3], g[4], 0, 0, g[0], g[1], g[2]);
          else tPart(tGlass, k * 3 + q, 0, -9, 0, 0, 0, 0, 0, 0);
        }
        tPart(tBeam, k, 0, b[3] + 0.05, b[2] / 2, 0.055, 0, ty.bike ? 0.7 : 1.3, 1, 1);
        t.wheel += (t.speed / ty.wr) * dt;
        const wx = ty.wx ?? b[0] / 2 - 0.06, wz = ty.wz ?? b[2] / 2 - 0.85;
        const ww = ty.bike ? 0.14 : 0.26;
        let w = 0;
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            if (ty.bike && sx > 0) { tPart(tRim, k * 4 + w, 0, -9, 0, 0, 0, 0, 0, 0); tPart(tWheel, k * 4 + w++, 0, -9, 0, 0, 0, 0, 0, 0); }
            else { tPart(tRim, k * 4 + w, sx * wx, ty.wr, sz * wz, t.wheel, 0, ww * 1.04, ty.wr * 2, ty.wr * 2); tPart(tWheel, k * 4 + w++, sx * wx, ty.wr, sz * wz, t.wheel, 0, ww, ty.wr * 2, ty.wr * 2); }
          }
        const lx = ty.lampX ?? 0.6;
        for (let q = 0; q < 2; q++) {
          const sx = q ? lx : -lx;
          if (ty.bike && q) {
            tPart(tHead, k * 2 + q, 0, -9, 0, 0, 0, 0, 0, 0);
            tPart(tTail, k * 2 + q, 0, -9, 0, 0, 0, 0, 0, 0);
            continue;
          }
          const sh = ty.taxi ? TTYPES[0].shape : ty.shape;
          if (sh) {   // slim lamps set into the shaped nose and tail
            tPart(tHead, k * 2 + q, sx, sh.lampY, sh.L + 0.012, 0, 0, 1.15, 0.6, 1);
            tPart(tTail, k * 2 + q, sx, sh.lampY, -sh.L - 0.012, 0, Math.PI, 1.15, 0.65, 1);
          } else {
            tPart(tHead, k * 2 + q, sx, b[3] + (ty.bike ? 0.3 : 0.06), b[2] / 2 + 0.012, 0, 0, 1, 1, 1);
            tPart(tTail, k * 2 + q, sx, b[3] + (ty.bike ? 0.2 : 0.08), -b[2] / 2 - 0.012, 0, Math.PI, 1, 1, 1);
          }
          tTail.setColorAt(k * 2 + q, t.brake ? TAIL_ON : TAIL_OFF);
        }
      }
      for (const im of [tBody, tUp, tWheel, tRim, tHead, tTail, tSign, tCab, tBeam, tGlass, tHelm, tWin, tRoof, tDrv, tDHd]) im.instanceMatrix.needsUpdate = true;
      for (const key in TSHAPE) for (const part of TPARTS) if (TSHAPE[key][part]) TSHAPE[key][part].instanceMatrix.needsUpdate = true;
      if (tTail.instanceColor) tTail.instanceColor.needsUpdate = true;
      tHead.material.color.setScalar(1 + 2.2 * lightsOn);   // headlights flare at night
      tBeam.material.opacity = 0.09 * lightsOn;
      tBeam.visible = lightsOn > 0.02;
    }

    /* =====================================================================
       PEDESTRIANS — instanced articulated people walking block loops,
       waiting for signals to cross, dodging cars, getting knocked down.
       ===================================================================== */
    const PEDS = 44, INS = 1.5;
    const SKINS = [0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a1e, 0xf6d5b8, 0xd7a17a];
    const HAIRS = [0x1a1a1f, 0x3b2416, 0x6b4a2b, 0xc9a35a, 0x8a8a8a, 0x2a1a12, 0x7a3a1d];
    const TOPS = [0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8, 0xe07a5f, 0x5fa8a0, 0xf2f2f2, 0x8a6a4a];
    const BOTS = [0x2b3a55, 0x1d1f26, 0x5a4a3a, 0x8a8f96, 0x3f3f46, 0x6b5a45, 0x4a5a3a];
    const pedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
    const mkPedMesh = (geo, n) => {
      const m = new THREE.InstancedMesh(geo, pedMat, n);
      m.castShadow = true;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      return m;
    };
    const pdTorso = mkPedMesh(unitBox, PEDS);
    const pdPelvis = mkPedMesh(unitBox, PEDS);
    const pdHead = mkPedMesh(new THREE.SphereGeometry(0.5, 10, 8), PEDS);
    const pdHair = mkPedMesh(new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, 1.7), PEDS);
    const pdArm = mkPedMesh(unitBox, PEDS * 2);    // upper arms (shirt colour)
    const pdFore = mkPedMesh(unitBox, PEDS * 2);   // forearms + hands (skin)
    const pdLeg = mkPedMesh(unitBox, PEDS * 2);
    const pdGun = mkPedMesh(unitBox, PEDS);
    for (let i = 0; i < PEDS; i++) pdGun.setColorAt(i, new THREE.Color(0x15161a));
    const peds = [];
    function cornerPos(bi, bj, k, out) {
      const x0 = bx0(bi), z0 = bx0(bj);
      return out.set(
        k === 0 || k === 3 ? x0 + INS : x0 + BLOCK - INS, 0,
        k === 0 || k === 1 ? z0 + INS : z0 + BLOCK - INS);
    }
    // per corner: [dbi, dbj, corner on the neighbor block]
    const NEIGH = [[[-1, 0, 1], [0, -1, 3]], [[1, 0, 0], [0, -1, 2]], [[1, 0, 3], [0, 1, 1]], [[-1, 0, 2], [0, 1, 0]]];
    const CORNER_IX = [[0, 0], [1, 0], [1, 1], [0, 1]];   // intersection offset per corner
    function setPedLook(p) {
      const c = (m, i, hex) => m.setColorAt(i, _wc.setHex(hex));
      const top = TOPS[Math.floor(Math.random() * TOPS.length)];
      const bot = BOTS[Math.floor(Math.random() * BOTS.length)];
      c(pdTorso, p.idx, top); c(pdPelvis, p.idx, bot);
      const skin = SKINS[Math.floor(Math.random() * SKINS.length)];
      c(pdHead, p.idx, skin);
      c(pdFore, p.idx * 2, skin); c(pdFore, p.idx * 2 + 1, skin);
      c(pdHair, p.idx, HAIRS[Math.floor(Math.random() * HAIRS.length)]);
      c(pdArm, p.idx * 2, top); c(pdArm, p.idx * 2 + 1, top);
      c(pdLeg, p.idx * 2, bot); c(pdLeg, p.idx * 2 + 1, bot);
      for (const m of [pdTorso, pdPelvis, pdHead, pdHair, pdArm, pdFore, pdLeg])
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      p.scale = rr2(0.9, 1.08);
      p.tw = rr2(0.38, 0.5);
      p.walkSpd = rr2(1.1, 1.6);
    }
    function respawnPed(p, minR, maxR, hide) {
      for (let tries = 0; tries < 40; tries++) {
        const bi = Math.floor(Math.random() * N), bj = Math.floor(Math.random() * N);
        const d = Math.hypot(bcen(bi) - focusPos.x, bcen(bj) - focusPos.z);
        if (d < minR || d > maxR) continue;
        const k = Math.floor(Math.random() * 4);
        cornerPos(bi, bj, k, p.pos);
        if (hide && tries < 30 && inView(p.pos.x, p.pos.z, 160)) continue;
        p.bi = bi; p.bj = bj; p.k = k;
        p.cw = Math.random() < 0.5 ? 1 : -1;
        p.state = "walk"; p.timer = 0; p.tilt = 0; p.lean = 0; p.lift = 0;
        p.seat = 0; p.veh = null; p.cop = false; p.bustT = 0;
        p.ko = false; p.worker = null; p.emsBy = null; p.revived = false;
        const tr = Math.random();
        p.hp = 100; p.armed = tr < 0.09; p.fighter = tr < 0.27; p.mad = 0;
        p.shootT = 0; p.punchT = 0; p.flinch = 0; p.cool = 0;
        p.fs = "approach"; p.fsT = 0; p.fsDur = 1; p.react = 0; p.kbx = 0; p.kbz = 0;
        p.vel.set(0, 0, 0);
        nextCorner(p);
        // start partway along the edge
        p.pos.lerp(p.target, Math.random() * 0.8);
        setPedLook(p);
        return;
      }
    }
    function nextCorner(p) {
      p.k = (p.k + p.cw + 4) % 4;
      cornerPos(p.bi, p.bj, p.k, p.target);
    }
    for (let k = 0; k < PEDS; k++) {
      const p = {
        idx: k, pos: new THREE.Vector3(), target: new THREE.Vector3(), vel: new THREE.Vector3(),
        heading: 0, state: "walk", timer: 0, walkT: Math.random() * 6, animSpeed: 0,
        bi: 0, bj: 0, k: 0, cw: 1, tilt: 0, lean: 0, lift: 0, scale: 1, tw: 0.44, walkSpd: 1.3,
        cross: null, flee: new THREE.Vector3(), wait: 0, seat: 0, veh: null,
      };
      peds.push(p);
    }
    // walk back onto the sidewalk loop of whatever block they're beside
    function rejoinWalk(p) {
      p.bi = blockIdx(p.pos.x); p.bj = blockIdx(p.pos.z);
      let best = 0, bd = 1e9;
      for (let k = 0; k < 4; k++) {
        cornerPos(p.bi, p.bj, k, p.target);
        const dd = p.target.distanceToSquared(p.pos);
        if (dd < bd) { bd = dd; best = k; }
      }
      p.k = best; cornerPos(p.bi, p.bj, best, p.target);
      p.state = "walk";
    }
    function turnToward(p, tx, tz, rate, dt) {
      const th = Math.atan2(tx, tz);
      let dh = th - p.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      p.heading += dh * Math.min(1, rate * dt);
    }
    function knockPed(p, vx, vz, spd) {
      if (p.state === "down") return;
      p.state = "down";
      p.timer = rr2(3, 4.5);
      p.vel.set(vx * 0.65, 2 + spd * 0.13, vz * 0.65);
      p.heading = Math.atan2(-vx, -vz);       // facing the car, falls backward
      if (spd > 13) { p.ko = true; p.koT = 0; } // a hard hit knocks them out cold
      for (let i = 0; i < 4; i++)
        spawnP(p.pos.x + rr2(-0.4, 0.4), 0.15, p.pos.z + rr2(-0.4, 0.4), rr2(-1.2, 1.2), rr2(0.2, 0.8), rr2(-1.2, 1.2), rr2(0.12, 0.24), 0.5, 0xb9a184);
    }
    function scarePed(p, ax, az, dur) {
      if (p.state === "down" || p.state === "getup" || p.state === "cop" || p.state === "work" || p.state === "fight") return;
      p.state = "flee";
      p.timer = dur;
      p.flee.set(ax, 0, az).normalize();
    }
    // vehicle box vs peds: knock if fast, shove if slow
    function vehicleVsPeds(px, pz, heading, halfW, halfL, vel, src) {
      const c = Math.cos(heading), s = Math.sin(heading);
      const spd = Math.hypot(vel.x, vel.z);
      for (const p of peds) {
        if (p.seat > 0) continue;
        const dx = p.pos.x - px, dz = p.pos.z - pz;
        if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) > halfW + 0.3 || Math.abs(lz) > halfL + 0.3) continue;
        if (spd > 3) {
          const wasUp = p.state !== "down";
          knockPed(p, vel.x, vel.z, spd);
          if (wasUp && src && src === car && session.mode === "drive") crime(p.cop ? "ramcop" : "hitped");
        }
        else if (p.state !== "down") {
          const pushX = Math.abs(lx) / (halfW + 0.3), pushZ = Math.abs(lz) / (halfL + 0.3);
          let nlx = lx, nlz = lz;
          if (pushX > pushZ) nlx = Math.sign(lx || 1) * (halfW + 0.31);
          else nlz = Math.sign(lz || 1) * (halfL + 0.31);
          p.pos.x = px + nlx * c + nlz * s;
          p.pos.z = pz - nlx * s + nlz * c;
        }
      }
    }
    function updatePeds(dt, now) {
      const driving = session.mode === "drive";
      const cfx = Math.sin(car.heading), cfz = Math.cos(car.heading);
      const cspd = car.vel.length();
      for (const p of peds) {
        // a carjack victim rides in (or is dragged out of) a stolen car
        if (p.state === "seated" || p.state === "pulled") {
          const v = p.veh;
          if (!v || vehicles.indexOf(v) < 0) { p.state = "init"; p.seat = 0; p.veh = null; continue; }
          const d = v.doors[0];
          let lx = v.seatX ?? d.side * 0.42, lz = d.hingeZ - 0.52, y = v.pos.y + v.spec.seatY;
          if (p.state === "pulled") {
            p.timer = Math.min(1, p.timer + dt / 0.55);
            const e = p.timer * p.timer * (3 - 2 * p.timer);
            lx = THREE.MathUtils.lerp(lx, d.side * (v.halfW + 0.85), e);
            lz = THREE.MathUtils.lerp(lz, d.hingeZ - 0.4, e);
            y = THREE.MathUtils.lerp(y, v.pos.y, e);
            p.seat = 1 - e;
            p.tilt = -0.3 * e;                       // stumbling backward
            if (p.timer >= 1) {
              vLocalToWorld(v, lx, lz, p.pos);
              p.pos.y = v.pos.y;
              const ox = Math.cos(v.heading) * d.side, oz = -Math.sin(v.heading) * d.side;
              p.state = "walk"; p.seat = 0; p.veh = null;
              knockPed(p, ox * 4.5, oz * 4.5, 4);     // thrown to the tarmac
              continue;
            }
          } else p.seat = 1;
          vLocalToWorld(v, lx, lz, p.pos);
          p.pos.y = y;
          p.heading = v.heading;
          p.animSpeed = 0;
          continue;
        }
        const far = Math.hypot(p.pos.x - focusPos.x, p.pos.z - focusPos.z);
        const busy = (p.cop && law.stars > 0) || p.worker || p.emsBy;
        if ((far > 150 && !(busy && far < 220)) || p.state === "init") { respawnPed(p, 55, 135, true); continue; }
        // sense a speeding player car coming at them
        if (driving && cspd > 8 && p.state !== "down" && p.state !== "getup" && p.state !== "flee") {
          const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z;
          const ahead = dx * cfx + dz * cfz, lat = dx * cfz - dz * cfx;
          if (ahead > 0 && ahead < 6 + cspd * 0.6 && Math.abs(lat) < 3.2) {
            const side = lat >= 0 ? 1 : -1;
            scarePed(p, cfz * side, -cfx * side, rr2(1.6, 2.6));
          }
        }
        let spd = 0;
        if (p.state === "walk") {
          const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.25) {
            // at a corner: maybe cross the street to a neighboring block
            const opts = NEIGH[p.k].filter(([a, b]) => p.bi + a >= 0 && p.bi + a < N && p.bj + b >= 0 && p.bj + b < N);
            if (opts.length && Math.random() < 0.4) {
              const [a, b, tk] = opts[Math.floor(Math.random() * opts.length)];
              const [oi, oj] = CORNER_IX[p.k];
              p.cross = { bi: p.bi + a, bj: p.bj + b, k: tk, ii: p.bi + oi, jj: p.bj + oj, axis: a !== 0 ? 0 : 1 };
              cornerPos(p.cross.bi, p.cross.bj, tk, p.target);
              p.state = "wait"; p.wait = 0;
            } else nextCorner(p);
          } else {
            spd = p.walkSpd;
            p.pos.x += (dx / d) * spd * dt; p.pos.z += (dz / d) * spd * dt;
            turnToward(p, dx, dz, 8, dt);
          }
        } else if (p.state === "wait") {
          const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z;
          turnToward(p, dx, dz, 6, dt);
          p.wait += dt;
          // cross only when the traffic they're crossing has a red
          if (lightState(p.cross.ii, p.cross.jj, p.cross.axis, now) === 2) p.state = "cross";
          else if (p.wait > 20) { p.state = "walk"; nextCorner(p); }
        } else if (p.state === "cross") {
          const dx = p.target.x - p.pos.x, dz = p.target.z - p.pos.z, d = Math.hypot(dx, dz);
          // hurry if the light is about to change
          const st = lightState(p.cross.ii, p.cross.jj, p.cross.axis, now);
          spd = st === 2 ? p.walkSpd * 1.15 : 3.4;
          if (d < 0.25) {
            p.bi = p.cross.bi; p.bj = p.cross.bj; p.k = p.cross.k;
            p.state = "walk"; nextCorner(p);
          } else {
            p.pos.x += (dx / d) * Math.min(spd * dt, d); p.pos.z += (dz / d) * Math.min(spd * dt, d);
            turnToward(p, dx, dz, 8, dt);
          }
        } else if (p.state === "flee") {
          p.timer -= dt;
          spd = 4.6;
          p.pos.addScaledVector(p.flee, spd * dt);
          turnToward(p, p.flee.x, p.flee.z, 12, dt);
          if (p.timer <= 0) {
            if (p.cop && law.stars > 0) p.state = "cop";
            else rejoinWalk(p);
          }
        } else if (p.state === "cop") {
          spd = updateCop(p, dt);
        } else if (p.state === "work") {
          spd = updateWorker(p, dt);
        } else if (p.state === "fight") {
          spd = updateFighter(p, dt);
        } else if (p.state === "down") {
          p.timer -= dt;
          p.vel.y -= 22 * dt;
          p.pos.addScaledVector(p.vel, dt);
          if (p.pos.y <= 0) {
            p.pos.y = 0;
            p.vel.y = Math.abs(p.vel.y) > 3 ? -p.vel.y * 0.25 : 0;
            p.vel.x *= Math.exp(-5 * dt); p.vel.z *= Math.exp(-5 * dt);
          }
          p.tilt += (-Math.PI / 2 - p.tilt) * Math.min(1, 9 * dt);
          p.lift = 0.13;
          if (p.ko) { p.koT += dt; if (p.koT > 70) p.ko = false; }
          else if (p.timer <= 0 && p.pos.y <= 0.01) { p.state = "getup"; p.timer = 0.9; }
        } else if (p.state === "getup") {
          p.timer -= dt;
          p.tilt += (0 - p.tilt) * Math.min(1, 5 * dt);
          p.lift *= Math.exp(-6 * dt);
          if (p.timer <= 0) {
            p.tilt = 0; p.lift = 0;
            p.state = "walk";   // must leave "getup" before scarePed accepts them
            if (p.cop && law.stars > 0) p.state = "cop";
            else if (p.revived) { p.revived = false; rejoinWalk(p); }
            else if (p.fighter && p.mad > 0) { p.state = "fight"; p.fightT = 0; }   // gets up swinging
            else scarePed(p, p.pos.x - car.pos.x, p.pos.z - car.pos.z, rr2(4, 6));
          }
        }
        if (p.state !== "down" && (p.kbx || p.kbz)) {   // shoved back by a punch
          p.pos.x += p.kbx * dt; p.pos.z += p.kbz * dt;
          const kd = Math.exp(-7 * dt); p.kbx *= kd; p.kbz *= kd;
          if (Math.abs(p.kbx) + Math.abs(p.kbz) < 0.05) p.kbx = p.kbz = 0;
        }
        p.react = Math.max(0, (p.react || 0) - dt);
        if (p.state !== "down") {
          p.pos.y = 0;
          for (const c of nearColliders(p.pos.x, p.pos.z, 1.5)) circlePush(p.pos, null, c, 0.3, 0);
          p.pos.x = THREE.MathUtils.clamp(p.pos.x, -WALL, WALL);
          p.pos.z = THREE.MathUtils.clamp(p.pos.z, -WALL, WALL);
        }
        p.animSpeed += (spd - p.animSpeed) * Math.min(1, 8 * dt);
        p.shootT = Math.max(0, (p.shootT || 0) - dt);
        p.punchT = Math.max(0, (p.punchT || 0) - dt);
        p.flinch = Math.max(0, (p.flinch || 0) - dt);
        p.lean = p.state === "flee" ? 0.22 : p.flinch > 0 ? -0.35 * (p.flinch / 0.25) : 0;
      }
      // personal space: peds + player on foot
      for (let a = 0; a < peds.length; a++) {
        const A = peds[a];
        if (A.state === "down" || (A.seat > 0 && A.state !== "work")) continue;
        for (let b = a + 1; b < peds.length; b++) {
          const B = peds[b];
          const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
          if (Math.abs(dx) > 0.7 || Math.abs(dz) > 0.7 || B.state === "down" || B.seat > 0) continue;
          const d = Math.hypot(dx, dz);
          if (d < 0.6 && d > 1e-4) {
            const push = (0.6 - d) * 0.5;
            A.pos.x -= (dx / d) * push; A.pos.z -= (dz / d) * push;
            B.pos.x += (dx / d) * push; B.pos.z += (dz / d) * push;
          }
        }
        if (session.mode === "foot") {
          const dx = A.pos.x - player.pos.x, dz = A.pos.z - player.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.65 && d > 1e-4) { A.pos.x = player.pos.x + (dx / d) * 0.65; A.pos.z = player.pos.z + (dz / d) * 0.65; }
        }
      }
      // vehicles vs peds
      for (const v of vehicles) if (v.pos.y < 1.5) vehicleVsPeds(v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL, v.vel, v);
      for (const t of traffic)
        if (t.mode !== "off" && t.speed > 0.5)
          vehicleVsPeds(t.pos.x, t.pos.z, t.heading, t.type.body[0] / 2, t.type.body[2] / 2, t.vel);
    }
    const _pHips = new THREE.Matrix4();
    const _pr = new THREE.Matrix4(), _ph = new THREE.Matrix4(), _pl = new THREE.Matrix4();
    const _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _pv = new THREE.Vector3(), _pS = new THREE.Vector3();
    function pedPart(mesh, i, base, ox, oy, oz, rx, py, sx, sy, sz, ry = 0, rz = 0) {
      // base * T(o) * R(rx,ry,rz) * T(0,py,0) * S(s)
      _pq.setFromEuler(_pe.set(rx, ry, rz));
      _pv.set(ox, oy, oz); _pS.set(1, 1, 1);
      _pl.compose(_pv, _pq, _pS);
      _pl.premultiply(base);
      _ph.makeScale(sx, sy, sz).setPosition(0, py, 0);
      mesh.setMatrixAt(i, _pl.multiply(_ph));
    }
    /* ---- fighting poses, shared by the player rig and pedestrians.
       Arm pose = [shoulder x, shoulder y, shoulder z, elbow]; tw = hip twist at wind-up / impact.
       Left arm leads (jab, hook), right arm is the power hand (cross, uppercut). */
    const GUARD_L = [-0.5, 0, 0.3, -2.0], GUARD_R = [-0.5, 0, -0.3, -2.0];
    const BLOCK_L = [-0.78, 0, 0.48, -2.35], BLOCK_R = [-0.78, 0, -0.48, -2.35];
    const ATK = {
      jab: { side: 0, wind: [-0.35, 0, 0.3, -2.3], hit: [-1.52, 0, 0.1, -0.08], tw: [-0.1, 0.24], dur: 0.34, at: 0.12, dmg: 12, reach: 1.3, kb: 1.6, knock: 0, react: "head" },
      cross: { side: 1, wind: [-0.25, 0, -0.2, -2.3], hit: [-1.52, 0, -0.12, -0.08], tw: [0.35, -0.42], dur: 0.4, at: 0.15, dmg: 16, reach: 1.35, kb: 2.3, knock: 0.04, react: "head" },
      hook: { side: 0, wind: [0, 1.5, 0.9, -1.4], hit: [0, -1.5, 0.9, -1.4], tw: [-0.35, 0.45], dur: 0.46, at: 0.2, dmg: 20, reach: 1.2, kb: 3.0, knock: 0.18, react: "hook" },
      upper: { side: 1, wind: [-0.15, 0, -0.05, -2.3], hit: [-1.45, 0, -0.05, -1.35], tw: [0.3, -0.35], dur: 0.56, at: 0.24, dmg: 28, reach: 1.15, kb: 4.2, knock: 0.6, react: "upper" },
      body: { side: 1, wind: [-0.2, 0, -0.2, -2.2], hit: [-1.15, 0, -0.18, -0.25], tw: [0.3, -0.4], dur: 0.42, at: 0.17, dmg: 14, reach: 1.25, kb: 1.4, knock: 0, react: "body" },
      bat: { side: 0, wind: [0, -1.35, -1.0, -0.3], hit: [0, -1.35, 1.45, -0.3], tw: [-0.55, 0.6], dur: 0.62, at: 0.27, dmg: 36, reach: 2.0, kb: 5.0, knock: 0.45, react: "hook", wide: true },
    };
    const COMBO = ["jab", "cross", "hook", "upper"];
    const lerp4 = (o, a, b, t) => { for (let k = 0; k < 4; k++) o[k] = a[k] + (b[k] - a[k]) * t; return o; };
    const ease = (t) => t * t * (3 - 2 * t);
    const easeIO = ease;   // same curve under a name nothing inside step() shadows
    // arm pose for an attack at time t (wind-up -> impact -> recover back to guard)
    function attackPose(out, a, t, guard) {
      const w1 = a.at * 0.5;
      if (t < w1) return lerp4(out, guard, a.wind, ease(t / w1));
      if (t < a.at) return lerp4(out, a.wind, a.hit, ease((t - w1) / (a.at - w1)));
      const r = Math.min(1, (t - a.at) / (a.dur - a.at));
      return lerp4(out, a.hit, guard, ease(Math.max(0, (r - 0.15) / 0.85)));
    }
    function attackTwist(a, t) {
      const w1 = a.at * 0.5;
      if (t < w1) return a.tw[0] * ease(t / w1);
      if (t < a.at) return a.tw[0] + (a.tw[1] - a.tw[0]) * ease((t - w1) / (a.at - w1));
      return a.tw[1] * (1 - ease(Math.min(1, (t - a.at) / (a.dur - a.at))));
    }

    const _pU = new THREE.Matrix4(), _pE = new THREE.Matrix4(), _pG = new THREE.Matrix4();
    // two-segment ped arm: upper arm (shirt) + forearm with hand (skin); returns the forearm frame
    function pedArm(i, s, hips, side, tw, a) {
      _pq.setFromEuler(_pe.set(a[0], a[1], a[2]));
      _pv.set(side * (tw / 2 + 0.06), 0.5, 0); _pS.set(1, 1, 1);
      _pU.compose(_pv, _pq, _pS).premultiply(hips);
      _ph.makeScale(0.1, 0.29, 0.1).setPosition(0, -0.135, 0);
      pdArm.setMatrixAt(i * 2 + s, _pl.copy(_pU).multiply(_ph));
      _pq.setFromEuler(_pe.set(a[3], 0, 0)); _pv.set(0, -0.27, 0);
      _pE.compose(_pv, _pq, _pS).premultiply(_pU);
      _ph.makeScale(0.088, 0.3, 0.088).setPosition(0, -0.13, 0);
      pdFore.setMatrixAt(i * 2 + s, _pl.copy(_pE).multiply(_ph));
      return _pE;
    }
    const _aL = [0, 0, 0, 0], _aR = [0, 0, 0, 0];
    function renderPeds(dt) {
      for (const p of peds) {
        p.walkT += p.animSpeed * (p.animSpeed > 3 ? 2.4 : 3.3) * dt;
        const amp = Math.min(p.animSpeed / 3.4, 1) * (p.animSpeed > 3 ? 0.95 : 0.6);
        const sw = Math.sin(p.walkT);
        const down = p.state === "down" || p.state === "getup";
        const sprawl = down ? -p.tilt / (Math.PI / 2) : 0;
        const tw = p.tw, i = p.idx;
        const brawl = p.state === "fight" && !p.armed && !down && p.seat === 0;
        const aiming = !down && (p.shootT > 0 || (p.armed && p.state === "fight") || (p.cop && p.state === "cop" && law.stars >= 2));
        let lean = p.lean, twist = 0, headX = 0, headY = 0;
        let hipY = THREE.MathUtils.lerp(0.94, 0.42, p.seat) + Math.abs(Math.cos(p.walkT)) * 0.05 * amp;
        // arms: walk swing with a natural elbow bend (more when running)
        const eb = -0.22 - (p.animSpeed > 3 ? 0.9 : 0) - p.seat * 0.5;
        _aL[0] = -sw * amp * 0.8 - sprawl * 2.6 - p.seat * 0.7; _aL[1] = 0; _aL[2] = 0.06 + sprawl * 0.4; _aL[3] = eb;
        _aR[0] = sw * amp * 0.8 - sprawl * 2.6 - p.seat * 0.7; _aR[1] = 0; _aR[2] = -0.06 - sprawl * 0.4; _aR[3] = eb;
        if (down && p.pos.y > 0.04) {   // mid-fall: arms thrown up, flailing
          const f = Math.sin(simNow * 17 + i) * 0.5;
          _aL[0] = -2.5 + f; _aL[2] = -0.5; _aR[0] = -2.5 - f; _aR[2] = 0.5; _aL[3] = _aR[3] = -0.5;
        } else if (aiming) {
          _aL[0] = -1.52; _aL[1] = 0; _aL[2] = 0.25; _aL[3] = 0;
          _aR[0] = -1.15; _aR[1] = 0; _aR[2] = -0.55; _aR[3] = -0.7;
        } else if (brawl) {
          // boxing stance: hands up, knees soft, a little bounce
          hipY -= 0.07 - Math.abs(Math.sin(simNow * 6.5 + i)) * 0.025;
          lean += 0.1;
          const blocking = p.fs === "block";
          lerp4(_aL, _aL, blocking ? BLOCK_L : GUARD_L, 1); lerp4(_aR, _aR, blocking ? BLOCK_R : GUARD_R, 1);
          const a = ATK[p.atkKind || "jab"];
          if (p.fs === "windup") {            // telegraph: the arm draws back, the shoulders turn
            const k = ease(Math.min(1, 1 - p.fsT / p.fsDur));
            lerp4(a.side ? _aR : _aL, a.side ? GUARD_R : GUARD_L, a.wind, k);
            twist = a.tw[0] * k;
          } else if (p.fs === "strike") {     // snap out, then back to guard
            const k = 1 - p.fsT / p.fsDur;
            const e = k < 0.35 ? ease(k / 0.35) : 1 - ease((k - 0.35) / 0.65);
            lerp4(a.side ? _aR : _aL, a.side ? GUARD_R : GUARD_L, a.hit, e);
            twist = a.tw[1] * e;
          } else if (p.fs === "stagger") {
            const k = p.fsT / (p.fsDur || 0.4);
            _aL[0] += 0.4 * k; _aR[0] += 0.4 * k; _aL[3] += 0.8 * k; _aR[3] += 0.8 * k;
          }
        }
        // hit reactions: the head snaps with the punch, the body rocks
        if (p.react > 0 && !down) {
          const r = p.react / 0.42, rs = Math.sin(r * Math.PI * 0.5);
          if (p.reactKind === "hook") { headY = p.reactSide * 0.75 * rs; twist += p.reactSide * 0.35 * rs; lean -= 0.12 * rs; }
          else if (p.reactKind === "upper") { headX = -0.9 * rs; lean -= 0.45 * rs; hipY += 0.04 * rs; }
          else if (p.reactKind === "body") { lean += 0.5 * rs; headX = 0.25 * rs; hipY -= 0.05 * rs; }
          else { headX = -0.55 * rs; lean -= 0.28 * rs; }
        }
        _pv.set(p.pos.x, p.pos.y + p.lift, p.pos.z);
        _pq.setFromEuler(_pe.set(p.tilt, p.heading, 0, "YXZ"));
        _pS.set(p.scale, p.scale, p.scale);
        _pr.compose(_pv, _pq, _pS);
        _pq.setFromEuler(_pe.set(lean, twist, 0));
        _pv.set(0, hipY, 0);
        _pS.set(1, 1, 1);
        const hips = _pHips.compose(_pv, _pq, _pS).premultiply(_pr);
        pedPart(pdTorso, i, hips, 0, 0.3, 0, 0, 0, tw, 0.52, 0.21);
        pedPart(pdPelvis, i, hips, 0, -0.05, 0, -twist, 0, tw * 0.95, 0.2, 0.22);
        pedPart(pdHead, i, hips, 0, 0.7, 0, headX, 0, 0.27, 0.3, 0.28, headY);
        pedPart(pdHair, i, hips, 0, 0.72, -0.01, headX, 0, 0.29, 0.3, 0.3, headY);
        const fL = pedArm(i, 0, hips, -1, tw, _aL);
        if (aiming) {
          _ph.makeScale(0.06, 0.3, 0.1).setPosition(0, -0.4, 0.04);
          pdGun.setMatrixAt(i, _pG.copy(fL).multiply(_ph));
        } else pdGun.setMatrixAt(i, zeroM);
        pedArm(i, 1, hips, 1, tw, _aR);
        for (let s2 = 0; s2 < 2; s2++) {
          let leg = (s2 ? -sw : sw) * amp - sprawl * 0.15 - p.seat * 1.5;
          if (brawl && p.animSpeed < 1.5) leg += s2 ? -0.22 : 0.28;   // lead foot forward
          pedPart(pdLeg, i * 2 + s2, hips, (s2 ? 1 : -1) * 0.12, -0.05, 0, leg - (brawl ? 0.06 : 0), -0.44, 0.15, 0.88, 0.15);
        }
      }
      for (const m of [pdTorso, pdPelvis, pdHead, pdHair, pdArm, pdFore, pdLeg, pdGun]) m.instanceMatrix.needsUpdate = true;
    }

    // initial population around the spawn
    focusPos.set(SPAWN.x, 0, SPAWN.z);
    camFwd.set(0, 0, 1);
    for (const t of traffic) spawnTraffic(t, 15, 175, false);
    for (const p of peds) respawnPed(p, 8, 130, false);



    /* =====================================================================
       CARJACKING — the traffic car is swapped for an identical drivable
       twin, its driver (a real pedestrian from the crowd) is seated
       inside, brakes, and gets hauled out when you open the door.
       ===================================================================== */
    function shapeColor(t, c) {
      for (const key in TSHAPE) for (const part of ["body", "roof"]) {
        const m = TSHAPE[key][part];
        if (!m) continue;
        m.setColorAt(t.idx, c);
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
    function paintTraffic(t) {
      tBody.setColorAt(t.idx, _wc.setHex(t.col));
      tCab.setColorAt(t.idx, _wc.setHex(t.col));
      tUp.setColorAt(t.idx, _wc.setHex(t.type.upPaint ? t.col : t.type.bike ? (t.col2 || 0x1a1a1f) : t.type.box ? 0xe8e6e0 : 0x121722));
      tHelm.setColorAt(t.idx, _wc.setHex(t.col3 || 0xe8e8e8));
      tRoof.setColorAt(t.idx, _wc.setHex(t.col));
      shapeColor(t, _wc.setHex(t.col));
      tDrv.setColorAt(t.idx, _wc.setHex([0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8][t.idx % 7]));
      tDHd.setColorAt(t.idx, _wc.setHex([0xf1c8a4, 0xe0ac7e, 0xc68642, 0x8d5524, 0x5c3a1e][t.idx % 5]));
      for (const m of [tBody, tCab, tUp, tHelm, tRoof, tDrv, tDHd]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    function nearestTraffic(maxD) {
      let best = null, bd = maxD;
      for (const t of traffic) {
        if (t.mode === "off" || t.speed > 10) continue;   // can't catch a car doing 36+ km/h
        const d = boxDist(player.pos.x, player.pos.z, t.pos.x, t.pos.z, t.heading,
          t.type.body[0] / 2, t.type.body[2] / 2);
        if (d < bd) { bd = d; best = t; }
      }
      return best;
    }
    function grabVictimPed() {
      let best = null, bd = -1;
      for (const p of peds) {
        if (p.state === "down" || p.state === "getup" || p.state === "seated" || p.state === "pulled") continue;
        const d = p.pos.distanceToSquared(focusPos);
        if (d > bd) { bd = d; best = p; }
      }
      if (best) {
        setPedLook(best);
        best.vel.set(0, 0, 0);
        best.tilt = 0; best.lift = 0; best.lean = 0;
      }
      return best;
    }
    function returnToTraffic(v) {
      if (v === ownCar || v.kind !== "jacked") return;
      if (v === car) {
        if (session.mode !== "foot") return;   // never yank the car you're in
        car = ownCar; attachHeadlights(ownCar);
      }
      if (v.victim) { v.victim.state = "init"; v.victim = null; }
      if (isGuest()) {   // the host puts it back into the shared traffic as a parked car
        netEvent("park", { ty: TTYPES.indexOf(v.type), c: v.col, x: Math.round(v.pos.x * 10) / 10, z: Math.round(v.pos.z * 10) / 10, h: Math.round(v.heading * 100) / 100 });
        disposeVehicle(v);
        return;
      }
      let slot = traffic.find((t) => t.mode === "off");
      if (!slot) {
        let bd = -1;
        for (const t of traffic) {
          const d = t.pos.distanceToSquared(focusPos);
          if (d > bd && !inView(t.pos.x, t.pos.z, 250)) { bd = d; slot = t; }
        }
      }
      if (slot) {   // hand the car back to the traffic pool as a parked wreck — no pop
        slot.type = v.type; slot.col = v.col; slot.col2 = v.col2 || 0x1a1a1f; slot.col3 = v.col3 || 0xe8e8e8;
        slot.pos.set(v.pos.x, 0, v.pos.z); slot.heading = v.heading;
        slot.vel.copy(v.vel); slot.speed = v.vel.length();
        slot.mode = "free"; slot.freeT = 0; slot.ang = 0; slot.tilt = 0; slot.brake = true;
        slot.dmg = 0; slot.wreck = false; slot.burnT = 0;
        paintTraffic(slot);
        if (v.wreck) {
          slot.wreck = true; slot.dmg = 100; slot.burnT = 30;
          tintTraffic(slot);
        } else damageTraffic(slot, 100 - v.health);
      }
      disposeVehicle(v);
    }
    function startJack(t) {
      const v = buildFromTraffic(t.type, t.col);
      v.col2 = t.col2; v.col3 = t.col3;
      v.pos.set(t.pos.x, 0, t.pos.z);
      v.heading = t.heading;
      v.vel.copy(t.vel);
      v.group.position.copy(v.pos);
      v.group.rotation.y = v.heading;
      t.mode = "off";                  // the instanced twin disappears the same frame
      if (isGuest()) { netEvent("tj", { i: t.idx }); net.ignore.set(t.idx, performance.now() / 1000 + 3); }
      if (t.riderGone || t.driverDead) {   // nobody at the wheel any more: just get on / in
        if (t.driverDead && !t.type.bike) dumpBody(t);
      } else {
        const p = grabVictimPed();
        if (p) { p.state = "seated"; p.veh = v; p.seat = 1; p.timer = 0; v.victim = p; }
      }
      // keep at most a few stolen cars lying around
      const stolen = vehicles.filter((o) => o.kind === "jacked" && o !== v && !o.stored)
        .sort((a, b) => a.lastUsed - b.lastUsed);
      while (stolen.length > 3) returnToTraffic(stolen.shift());
      startEnter(v);
      crime("jack");
    }
    trafficReady = true;


    /* =====================================================================
       DAMAGE — body panels crumple where they're hit, lamps smash, doors
       work loose, the engine loses power, then smokes, burns and blows.
       ===================================================================== */
    const WRECK_COL = new THREE.Color(0x161616);
    let camShake = 0, simNow = 0;
    const crashDmg = (s, ratio = 1) => Math.pow(Math.max(0, s - 5), 1.2) * 0.42 * ratio;   // ~17% for a 110 km/h wall hit
    const massRatio = (mOther, mSelf) => 0.4 + 0.6 * THREE.MathUtils.clamp(mOther / mSelf, 0.3, 3);
    function dentVehicle(v, lx, lz, amount) {
      const depth = Math.min(0.3, amount * 0.0055);
      if (depth < 0.01) return;
      for (const dm of v.dents) {
        const pos = dm.geo.attributes.position, o = dm.orig;
        const cx = lx - dm.mesh.position.x, cz = lz - dm.mesh.position.z;
        const cl = Math.hypot(cx, cz) || 1;
        const ix = -cx / cl, iz = -cz / cl;          // crumple inward, away from the hit
        let touched = false;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const d = Math.hypot(x - cx, z - cz);
          if (d > 1.25) continue;
          const w = 1 - d / 1.25, push = depth * w * w;
          let nx = x + ix * push, ny = y - (y > 0 ? push * 0.35 : 0), nz = z + iz * push;
          const ox = o[i * 3], oy = o[i * 3 + 1], oz = o[i * 3 + 2];
          const dx = nx - ox, dy = ny - oy, dz = nz - oz, dl = Math.hypot(dx, dy, dz);
          if (dl > 0.45) { const k = 0.45 / dl; nx = ox + dx * k; ny = oy + dy * k; nz = oz + dz * k; }
          pos.setXYZ(i, nx, ny, nz);
          touched = true;
        }
        if (touched) { pos.needsUpdate = true; dm.geo.computeVertexNormals(); }
      }
    }
    function damageVehicle(v, amount, wx, wz, byPlayer) {
      if (v.racing) return;
      if (byPlayer) v.blameT = simNow;
      if (v.remote) {
        if (v.netId && v.peerId && amount > 0.3) netDirect(v.peerId, { k: "copcar", n: v.netId, d: Math.round(amount * 10) / 10 });
        else if (v.peerCar && amount > 0.3) netDirect(v.peerId, { k: "carhit", d: Math.round(amount * 10) / 10 });   // a friend's own car
        if (amount >= 300 && v.netId && v.peerId) netDirect(v.peerId, { k: "copcar", n: v.netId, d: 400 });
        return;
      }
      if (amount <= 0.5 || v.wreck) return;
      const c = Math.cos(v.heading), s = Math.sin(v.heading);
      const dx = wx - v.pos.x, dz = wz - v.pos.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      v.health = Math.max(0, v.health - amount);
      dentVehicle(v, lx, lz, amount);
      if (lz > v.halfL * 0.45 && amount > 9) {    // front hit smashes a headlamp
        const lamp = v.lamps.find((m) => m.visible && Math.sign(m.position.x) === Math.sign(lx || 1)) ||
          v.lamps.find((m) => m.visible);
        if (lamp) lamp.visible = false;
      }
      if (v.health < 35 && v.doors.length > 1) v.doors[v.doors.length - 1].loose = true;
      v.paint.color.copy(v.baseCol).multiplyScalar(0.45 + (0.55 * v.health) / 100);
      if (v === car && session.mode === "drive") camShake = Math.max(camShake, Math.min(0.6, amount / 60));
    }
    function repairVehicle(v, newCol) {
      for (const dm of v.dents) {
        dm.geo.attributes.position.array.set(dm.orig);
        dm.geo.attributes.position.needsUpdate = true;
        dm.geo.computeVertexNormals();
      }
      v.lamps.forEach((m) => { m.visible = true; });
      v.doors.forEach((d) => { d.loose = false; d.target = 0; });
      if (newCol !== undefined) { v.col = newCol; v.baseCol.setHex(newCol); }
      v.paint.color.copy(v.baseCol);
      v.health = 100; v.wreck = false; v.burnT = 0;
      v.tailMat.emissiveIntensity = 0.8;
    }
    // smoke from the bonnet, then flames, then a burnt-out shell that smoulders
    function vehicleFx(v, dt) {
      if (v.wreck) v.burnT += dt;
      else if (v.health <= 0) {
        v.burnT += dt;
        if (v.burnT > 15) { explodeVehicle(v); return; }   // 15 s to bail out once it's burning
      }
      if (v.health > 40 && !v.wreck) return;
      if (v.wreck && v.burnT > 60) return;
      v.fxT -= dt;
      if (v.fxT > 0) return;
      const fire = (!v.wreck && v.health <= 0) || (v.wreck && v.burnT < 45);
      v.fxT = fire ? 0.06 : v.health < 20 ? 0.11 : 0.2;
      const mine = v === car && session.mode === "drive";   // keep your own windscreen clear
      const s = Math.sin(v.heading), c = Math.cos(v.heading);
      const hz = v.wreck ? 0 : v.halfL - 0.6, hy = v.pos.y + v.bodyY + 0.35;
      const x = v.pos.x + s * hz, z = v.pos.z + c * hz;
      if (fire)
        spawnP(x + rr2(-0.4, 0.4), hy, z + rr2(-0.4, 0.4), rr2(-0.4, 0.4), rr2(1.5, 3), rr2(-0.4, 0.4),
          rr2(0.25, 0.5), 0.45, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a);
      spawnP(x, hy + 0.2, z, v.vel.x * 0.3 + rr2(-0.3, 0.3), rr2(1.2, 2.2), v.vel.z * 0.3 + rr2(-0.3, 0.3),
        rr2(0.28, 0.5) * (mine ? 0.75 : 1), rr2(0.9, 1.4), v.health < 20 || v.wreck ? 0x2a2a2e : 0x9a9ca4, mine ? 0.5 : 1);
    }
    // sun shadow box: centred a little ahead of the camera and snapped to whole shadow-map
    // texels, so shadow edges stay still instead of shimmering as you move
    const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
    function placeSun(focusP) {
      const R = sun.shadow.camera.right;
      _sc.set(camState.look.x - camState.pos.x, 0, camState.look.z - camState.pos.z);
      if (_sc.lengthSq() > 1e-4) _sc.normalize().multiplyScalar(R * 0.45);
      _sc.add(focusP); _sc.y = focusP.y;
      _sx.crossVectors(_up, lightDir); if (_sx.lengthSq() < 1e-6) _sx.set(1, 0, 0); _sx.normalize();
      _sy.crossVectors(lightDir, _sx).normalize();
      const texel = (2 * R) / sun.shadow.mapSize.x;
      const u = Math.round(_sc.dot(_sx) / texel) * texel, v = Math.round(_sc.dot(_sy) / texel) * texel, w = _sc.dot(lightDir);
      _sc.copy(_sx).multiplyScalar(u).addScaledVector(_sy, v).addScaledVector(lightDir, w);
      sun.target.position.copy(_sc);
      sun.position.copy(_sc).addScaledVector(lightDir, 200);
    }
    // a bullet through the windscreen kills the driver (the car rolls to a stop); one into a bike rider knocks them off
    function trafficOccupantHit(t, pt, dir, byPlayer) {
      const ty = t.type, b = ty.body, u = ty.up;
      if (ty.box) return;
      const c = Math.cos(t.heading), sn = Math.sin(t.heading), dx = pt.x - t.pos.x, dz = pt.z - t.pos.z;
      const lz = dx * sn + dz * c;
      if (ty.bike) {
        if (t.riderGone || pt.y < b[3] + 0.3) return;
        if (isGuest()) { netEvent("tk", { i: t.idx }); t.riderGone = true; return; }
        killRider(t, dir);
      } else {
        if (t.driverDead || pt.y < b[3] + b[1] / 2 + 0.02 || Math.abs(lz - u[4]) > u[2] / 2 + 0.15) return;
        if (isGuest()) { netEvent("tk", { i: t.idx }); t.driverDead = true; return; }
        t.driverDead = true; toFree(t);
      }
      for (let i = 0; i < 8; i++) spawnP(pt.x, pt.y, pt.z, dir.x * 2 + rr2(-1, 1), rr2(0.3, 1.5), dir.z * 2 + rr2(-1, 1), rr2(0.07, 0.14), 0.45, 0x8a1010);
      if (byPlayer) crime("hitped");
    }
    // the rider comes off: a pedestrian body thrown from the bike, which falls over
    function dumpBody(t) {   // the dead driver ends up on the road by the door
      let p = null, far = 0;
      for (const q of peds) { if (q.seat || q.cop || q.worker || q.state === "fight") continue; const d = q.pos.distanceTo(focusPos); if (d > far) { far = d; p = q; } }
      if (!p) return;
      const c = Math.cos(t.heading), sn = Math.sin(t.heading), sx = (t.type.body[0] / 2 + 0.7);
      p.pos.set(t.pos.x + c * sx, 0.4, t.pos.z - sn * sx); p.heading = t.heading;
      knockPed(p, c * 1.5, -sn * 1.5, 2);
      p.hp = 0; p.ko = true; p.koT = 0;
    }
    function killRider(t, dir) {
      t.riderGone = true; toFree(t);
      t.vel.x *= 0.8; t.vel.z *= 0.8;
      let p = null, far = 0;
      for (const q of peds) { if (q.seat || q.cop || q.worker || q.state === "fight") continue; const d = q.pos.distanceTo(focusPos); if (d > far) { far = d; p = q; } }
      if (!p) return;
      p.pos.set(t.pos.x, 1.1, t.pos.z); p.heading = t.heading;
      const sp = Math.max(4, t.speed * 0.8);
      knockPed(p, Math.sin(t.heading) * sp + dir.x * 3, Math.cos(t.heading) * sp + dir.z * 3, sp + 4);
      p.hp = 0; p.ko = true; p.koT = 0;
    }
    function tintTraffic(t) {   // damage darkens the paint; a wreck is burnt black all over
      const w = t.wreck, k = Math.max(0.4, 1 - (t.dmg || 0) / 230);
      const c = w ? WRECK_COL : _wc.setHex(t.col).multiplyScalar(k);
      shapeColor(t, c);
      tBody.setColorAt(t.idx, c); tCab.setColorAt(t.idx, c);
      if (SEE_THRU[t.type.name]) tRoof.setColorAt(t.idx, c);
      if (t.type.upPaint) tUp.setColorAt(t.idx, c);
      for (const m of [tBody, tCab, tRoof, tUp]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    function damageTraffic(t, amt) {
      if (t.wreck || amt <= 0.5) return;
      if (isGuest()) {   // the host owns traffic; a rocket still blackens it here straight away
        netEvent("td", { i: t.idx, a: Math.round(amt * 10) / 10 });
        if (amt >= 250) { t.wreck = true; t.predT = performance.now() / 1000; t.dmg = 400; tintTraffic(t); }
        return;
      }
      t.dmg = (t.dmg || 0) + amt;
      if (amt >= 250) { t.wreck = true; t.burnT = 0.001; tintTraffic(t); toFree(t); return; }   // a rocket: burnt out on the spot
      tintTraffic(t);
      if (t.dmg >= 150 && !t.burnT) t.burnT = amt >= 250 ? 8.01 : 0.001;   // a rocket: it goes up straight away
    }
    function trafficFx(t, dt) {
      if (!t.dmg || t.dmg < 95) return;
      if (t.burnT > 0 && !t.wreck) {
        t.burnT += dt;
        if (t.burnT > 8) {
          t.wreck = true; t.burnT = 0.001;
          tintTraffic(t);
          toFree(t);
          explodeAt(t.pos.x, t.pos.z, 1, null);
          return;
        }
      } else if (t.wreck) t.burnT += dt;
      if (t.wreck && t.burnT > 60) return;
      t.fxT = (t.fxT || 0) - dt;
      if (t.fxT > 0) return;
      const fire = (t.burnT > 0 && !t.wreck) || (t.wreck && t.burnT < 45);
      t.fxT = fire ? 0.07 : 0.2;
      const s = Math.sin(t.heading), c = Math.cos(t.heading), hz = t.wreck ? 0 : t.type.body[2] / 2 - 0.6;
      const x = t.pos.x + s * hz, z = t.pos.z + c * hz, y = t.type.body[3] + 0.4;
      if (fire) spawnP(x, y, z, rr2(-0.4, 0.4), rr2(1.5, 3), rr2(-0.4, 0.4), rr2(0.25, 0.5), 0.45,
        Math.random() < 0.5 ? 0xff7a1a : 0xffc23a);
      spawnP(x, y + 0.2, z, rr2(-0.3, 0.3), rr2(1.2, 2.2), rr2(-0.3, 0.3), rr2(0.28, 0.5), rr2(0.9, 1.4),
        t.dmg > 125 || t.wreck ? 0x2a2a2e : 0x9a9ca4);
    }
    const rockets = [];
    const rocketG = new THREE.CylinderGeometry(0.11, 0.11, 1.0, 10).rotateX(Math.PI / 2), rocketM = new THREE.MeshStandardMaterial({ color: 0x6b6f3a, metalness: 0.4, roughness: 0.5 });
    const rocketTip = new THREE.ConeGeometry(0.11, 0.3, 10).rotateX(Math.PI / 2);
    const rocketFire = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(4) });
    const rocketFlameG = new THREE.SphereGeometry(0.2, 10, 8);
    // lights live in the scene from the start (at zero): adding one mid-game recompiles every shader = a hitch
    const rocketLights = [0, 1, 2].map(() => { const L = new THREE.PointLight(0xff9a40, 0, 14, 2); scene.add(L); return L; });
    const boomLight = new THREE.PointLight(0xffa050, 0, 40, 2); scene.add(boomLight);
    let boomT = 0;
    // a hidden copy rides inside the player so its materials are ready before the first shot
    const rocketWarm = new THREE.Group();
    rocketWarm.add(new THREE.Mesh(rocketG, rocketM), new THREE.Mesh(rocketFlameG, rocketFire));
    rocketWarm.scale.setScalar(0.001);
    player.rig.hips.add(rocketWarm);
    rocketWarm.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: null, transparent: true, opacity: 0.01, blending: THREE.AdditiveBlending, depthWrite: false })));
    let warmFrames = 5;   // every gun model drawn once at load, so pulling one out never stutters
    function fireRocket(o, d, skip, tgt, speed, turn) {
      const m = new THREE.Group();
      m.add(new THREE.Mesh(rocketG, rocketM));
      const tipM = new THREE.Mesh(rocketTip, rocketM); tipM.position.z = 0.65; m.add(tipM);
      const f = new THREE.Mesh(rocketFlameG, rocketFire); f.position.z = -0.6; f.scale.set(1, 1, 2.2); m.add(f);
      m.position.copy(o); m.lookAt(o.x + d.x, o.y + d.y, o.z + d.z);
      scene.add(m);
      const light = rocketLights.find((L) => !L.userData.busy) || null;
      if (light) { light.userData.busy = true; light.intensity = 2.5; light.position.copy(o); }
      rockets.push({ m, pos: o.clone(), vel: d.clone().multiplyScalar(speed || 62), life: 5, skip, tgt, turn: turn || 4, light });
    }
    // anything solid within a metre or so of the rocket sets it off (moving cars included)
    function rocketNear(r) {
      const P = r.pos;
      for (const t of traffic) {
        if (t.mode === "off") continue;
        const dx = P.x - t.pos.x, dz = P.z - t.pos.z;
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
        const c = Math.cos(t.heading), sn = Math.sin(t.heading), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
        const b = t.type.body, top = Math.max(b[3] + b[1] / 2, t.type.up[3] + t.type.up[1] / 2);
        if (Math.abs(lx) < b[0] / 2 + 0.7 && Math.abs(lz) < b[2] / 2 + 0.7 && P.y < top + 0.7) { _rh.kind = "traffic"; _rh.obj = t; return true; }
      }
      for (const v of remoteVehs.length ? vehicles.concat(remoteVehs) : vehicles) {
        if (v === r.skip || v.wreck || !v.group.visible) continue;
        const dx = P.x - v.pos.x, dz = P.z - v.pos.z;
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
        const c = Math.cos(v.heading), sn = Math.sin(v.heading), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
        if (Math.abs(lx) < v.halfW + 0.7 && Math.abs(lz) < v.halfL + 0.7 && P.y > v.pos.y - 0.5 && P.y < v.pos.y + v.bodyY + (v.isHeli ? 2.3 : 1.7)) { _rh.kind = "veh"; _rh.obj = v; return true; }
      }
      return false;
    }
    const _rkD = new THREE.Vector3(), _rkT = new THREE.Vector3();
    let aimObj = null;
    function updateRockets(dt) {
      boomT = Math.max(0, boomT - dt); boomLight.intensity = boomT * 22;
      updateBoomFx(dt);
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.life -= dt;
        if (r.tgt) {   // homing: turn toward the target, go off right next to it
          const tp = r.tgt();
          if (!tp) r.tgt = null;
          else {
            const sp = r.vel.length();
            _rkD.subVectors(tp, r.pos);
            const dd = _rkD.length();
            if (dd < 2.2) { r.life = 0; r.pos.copy(tp); }
            else { _rkD.multiplyScalar(sp / dd); r.vel.lerp(_rkD, Math.min(1, dt * r.turn * (dd < 25 ? 2.2 : 1))).setLength(sp); }
          }
        }
        const step = r.vel.length() * dt;
        _rkD.copy(r.vel).normalize();
        let h = rayHit(r.pos, _rkD, step + 0.3, "player", r.skip);
        let boom = r.life <= 0 || r.pos.y < 0.15;
        if (h.kind) { r.pos.copy(h.point); boom = true; }
        else { r.pos.addScaledVector(r.vel, dt); if (rocketNear(r)) { h = _rh; boom = true; } }
        if (r.light) r.light.position.copy(r.pos);
        if (!r.tgt) r.vel.y -= 1.2 * dt;
        r.m.position.copy(r.pos); r.m.lookAt(r.pos.x + r.vel.x, r.pos.y + r.vel.y, r.pos.z + r.vel.z);
        for (let q = 0; q < 2; q++)
          spawnP(r.pos.x - _rkD.x * (0.7 + q * step * 0.5), r.pos.y - _rkD.y * (0.7 + q * step * 0.5), r.pos.z - _rkD.z * (0.7 + q * step * 0.5), rr2(-0.5, 0.5), rr2(0.3, 1), rr2(-0.5, 0.5), rr2(0.35, 0.7), 1.4, q === 0 && Math.random() < 0.5 ? 0xffb060 : 0xc8c8cc, 1);
        if (boom) {
          scene.remove(r.m); rockets.splice(i, 1);
          if (r.light) { r.light.intensity = 0; r.light.userData.busy = false; }

          if (h.kind === "veh" && h.obj) blowUp(h.obj);
          if (h.kind === "traffic" && h.obj) damageTraffic(h.obj, 400);
          if (h.kind === "ped" && h.obj) hitPed(h.obj, 300, _rkD.x, _rkD.z, true);
          explodeAt(r.pos.x, r.pos.z, 1.1, null, true, r.pos.y);
        }
      }
    }
    // a rocket (or a blast right next to it) destroys a car on the spot
    function blowUp(v) {
      if (v.racing || v.wreck) return;
      if (v.remote) { damageVehicle(v, 400, v.pos.x, v.pos.z, true); return; }   // a friend's car: their game blows it up
      v.blameT = simNow; v.health = 0;
      explodeVehicle(v);
    }
    /* ---- fireballs + rolling black smoke (pooled sprites, built at load so the first blast never stutters) ---- */
    const fxTex = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const g = c.getContext("2d");
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,0.85)"); gr.addColorStop(0.65, "rgba(255,255,255,0.3)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      // lumpy edges so it reads as flame / smoke, not a disc
      for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28, r = 26 + Math.random() * 22, rad = 10 + Math.random() * 16;
        const gg = g.createRadialGradient(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rad);
        gg.addColorStop(0, "rgba(255,255,255,0.35)"); gg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gg; g.fillRect(0, 0, 128, 128); }
      return new THREE.CanvasTexture(c);
    })();
    const FIRE_N = 48, SMOKE_N = 40, fires = [], smokes = [];
    for (let i = 0; i < FIRE_N; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.visible = false; sp.renderOrder = 4; scene.add(sp); fires.push({ sp, t: 0, life: 0, vel: new THREE.Vector3(), s0: 1, s1: 3, delay: 0 });
    }
    for (let i = 0; i < SMOKE_N; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex, color: 0x2a2624, transparent: true, opacity: 0, depthWrite: false }));
      sp.visible = false; sp.renderOrder = 3; scene.add(sp); smokes.push({ sp, t: 0, life: 0, vel: new THREE.Vector3(), s0: 1, s1: 5, delay: 0, rot: 0 });
    }
    let fireHead = 0, smokeHead = 0;
    const FIRE_A = new THREE.Color(2.0, 1.05, 0.3), FIRE_B = new THREE.Color(1.5, 0.38, 0.06), FIRE_C = new THREE.Color(0.45, 0.08, 0.02);
    function boomFx(x, y, z, power) {
      const nF = Math.round(16 * power), nS = Math.round(12 * power);
      for (let k = 0; k < nF; k++) {
        const f = fires[fireHead++ % FIRE_N], a = Math.random() * 6.28, r = Math.random() * 1.6 * power;
        f.sp.position.set(x + Math.cos(a) * r, y + Math.random() * 1.2, z + Math.sin(a) * r);
        f.vel.set(Math.cos(a) * rr2(1, 5) * power, rr2(2, 7) * power, Math.sin(a) * rr2(1, 5) * power);
        f.t = 0; f.life = rr2(0.55, 1.05); f.s0 = rr2(1, 2) * power; f.s1 = rr2(3.5, 6.5) * power; f.delay = k < 5 ? 0 : Math.random() * 0.18;
        f.sp.visible = true; f.sp.material.opacity = 0; f.sp.scale.setScalar(0.01);
      }
      for (let k = 0; k < nS; k++) {
        const m = smokes[smokeHead++ % SMOKE_N], a = Math.random() * 6.28, r = Math.random() * 2 * power;
        m.sp.position.set(x + Math.cos(a) * r, y + 0.5 + Math.random(), z + Math.sin(a) * r);
        m.vel.set(Math.cos(a) * rr2(0.5, 2), rr2(2, 4.5), Math.sin(a) * rr2(0.5, 2));
        m.t = 0; m.life = rr2(2.4, 3.8); m.s0 = rr2(2, 3) * power; m.s1 = rr2(7, 11) * power; m.delay = 0.12 + Math.random() * 0.35;
        m.sp.material.rotation = Math.random() * 6.28; m.rot = rr2(-0.4, 0.4);
        m.sp.visible = true; m.sp.material.opacity = 0; m.sp.scale.setScalar(0.01);
      }
      boomLight.position.set(x, y + 2, z); boomT = 0.6;
    }
    function updateBoomFx(dt) {
      for (const f of fires) {
        if (!f.sp.visible) continue;
        if (f.delay > 0) { f.delay -= dt; continue; }
        f.t += dt;
        const u = f.t / f.life;
        if (u >= 1) { f.sp.visible = false; continue; }
        f.sp.position.addScaledVector(f.vel, dt); f.vel.multiplyScalar(Math.exp(-3 * dt)); f.vel.y += 2.5 * dt;
        f.sp.scale.setScalar(f.s0 + (f.s1 - f.s0) * (1 - (1 - u) * (1 - u)));
        const c = f.sp.material.color;
        if (u < 0.3) c.copy(FIRE_A).lerp(FIRE_B, u / 0.3); else c.copy(FIRE_B).lerp(FIRE_C, (u - 0.3) / 0.7);
        f.sp.material.opacity = Math.min(1, u * 12) * Math.pow(1 - u, 1.3);
      }
      for (const m of smokes) {
        if (!m.sp.visible) continue;
        if (m.delay > 0) { m.delay -= dt; continue; }
        m.t += dt;
        const u = m.t / m.life;
        if (u >= 1) { m.sp.visible = false; continue; }
        m.sp.position.addScaledVector(m.vel, dt); m.vel.multiplyScalar(Math.exp(-0.9 * dt)); m.vel.y += 0.4 * dt;
        m.sp.scale.setScalar(m.s0 + (m.s1 - m.s0) * Math.sqrt(u));
        m.sp.material.rotation += m.rot * dt;
        m.sp.material.color.setHex(0x221e1c).lerp(_wc.setHex(0x6e6862), u);
        m.sp.material.opacity = Math.min(1, u * 6) * 0.78 * (1 - u);
      }
    }
    function explodeAt(x, z, power, src, byPlayer, y = 0.8) {
      boomFx(x, Math.max(0.3, y), z, power);
      for (let i = 0; i < 46; i++) {
        const a = Math.random() * Math.PI * 2, sp = rr2(3, 11) * power;
        spawnP(x, 0.8, z, Math.cos(a) * sp, rr2(3, 10) * power, Math.sin(a) * sp, rr2(0.5, 1.4), rr2(0.5, 1.1),
          i % 3 === 0 ? 0x2a2a2e : i % 3 === 1 ? 0xff7a1a : 0xffd04a);
      }
      const R = 11;
      const cd = Math.hypot(camera.position.x - x, camera.position.z - z);
      camShake = Math.max(camShake, 1.2 * (1 - Math.min(1, cd / 60)));
      for (const p of peds) {
        if (p.seat > 0) continue;
        const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
        if (d < R) { const k = (12 * (1 - d / R)) / (d || 1); knockPed(p, dx * k, dz * k, 14); if (byPlayer && d < R * 0.55) { p.hp = 0; p.ko = true; p.koT = 0; if (p.cop) crime("copkill"); } }
      }
      for (const t of traffic) {
        if (t.mode === "off") continue;
        const dx = t.pos.x - x, dz = t.pos.z - z, d = Math.hypot(dx, dz);
        if (d < R && d > 0.1) {
          toFree(t);
          const k = (14 * (1 - d / R)) / t.type.mass / d;
          t.vel.x += dx * k; t.vel.z += dz * k; t.ang += rr2(-2, 2);
          damageTraffic(t, byPlayer && d < 5.5 ? 400 : 60 * (1 - d / R));
        }
      }
      for (const o of vehicles) {
        if (o === src) continue;
        const dx = o.pos.x - x, dz = o.pos.z - z, d = Math.hypot(dx, dz);
        if (d < R && d > 0.1) {
          const k = (12 * (1 - d / R)) / o.spec.mass / d;
          o.vel.x += dx * k; o.vel.z += dz * k;
          if (byPlayer && d < 5.5 && !o.wreck && o !== car) blowUp(o);
          else damageVehicle(o, 55 * (1 - d / R), x, z, byPlayer || (src && simNow - (src.blameT ?? -99) < 15));
        }
      }
      if (session.mode === "foot") {
        const dx = player.pos.x - x, dz = player.pos.z - z, d = Math.hypot(dx, dz);
        if (d < 10) { playerHurt(130 * (1 - d / 10), x, z); knockPlayer((dx / (d || 1)) * 12, (dz / (d || 1)) * 12, 12); }
      }
    }
    function explodeVehicle(v) {
      v.wreck = true; v.health = 0; v.burnT = 0;
      v.paint.color.copy(WRECK_COL);
      v.lamps.forEach((m) => { m.visible = false; });
      v.tailMat.emissiveIntensity = 0;
      v.vy = 7; v.airborne = true; v.pos.y += 0.05;
      v.vel.x += rr2(-2, 2); v.vel.z += rr2(-2, 2);
      if (v.ai) v.ai.active = false;
      explodeAt(v.pos.x, v.pos.z, 1, v);
      if (v.kind === "police" && simNow - (v.blameT ?? -99) < 15) crime("copkill");   // only if you did it
      if (v === car && session.mode !== "foot") wasted();
    }

    /* =====================================================================
       WANTED LEVEL — crimes seen by cops (or reported by witnesses) earn
       stars. Break line of sight long enough and the heat dies down.
       ===================================================================== */
    const law = { stars: 0, lastSeen: -99, seen: false, cd: {}, reports: [], spawnT: 0, sprayCD: 0, heat: 0 };
    // crimes build HEAT; stars only come once enough of it piles up (it cools off when you behave)
    const HEAT = { jack: 24, hitped: 28, crash: 6, shots: 22, ramcop: 40, copkill: 90, copcar: 65 };
    const STAR_HEAT = [0, 30, 90, 180, 300, 450];
    function heatStars(h) { let s = 0; for (let k = 1; k < STAR_HEAT.length; k++) if (h >= STAR_HEAT[k]) s = k; return s; }
    function addHeat(h) {
      law.heat += h;
      const want = heatStars(law.heat);
      if (want > law.stars) addStars(want - law.stars);
    }
    const STAR_COPS = [0, 1, 2, 2, 3, 4];
    function copsWatching(r) {
      for (const v of vehicles)
        if (v.kind === "police" && v.ai && v.ai.active && !v.wreck &&
          v.pos.distanceTo(focusPos) < r && hasLOS(v.pos, focusPos)) return true;
      for (const p of peds) if (p.cop && p.state === "cop" && p.pos.distanceTo(focusPos) < r * 0.6) return true;
      return false;
    }
    function addStars(k, why) {
      const before = law.stars;
      law.stars = Math.min(5, law.stars + k);
      law.heat = Math.max(law.heat, STAR_HEAT[law.stars]);
      law.lastSeen = simNow;
      if (law.stars > before) flash("WANTED", "#ff6b5c", 1.6);
      if (before === 0 && law.stars > 0) law.spawnT = 0;   // the first unit rolls out straight away
    }
    function crime(kind, seenByCop) {
      if (overlayT > 0) return;
      if (race && (race.phase === "count" || race.phase === "run")) return;   // street race: the police look the other way
      if (law.cd[kind] && simNow - law.cd[kind] < 3) return;   // one incident, one charge
      law.cd[kind] = simNow;
      const watched = seenByCop || copsWatching(110);
      let h = HEAT[kind] || 20;
      if (kind === "shots" && watched) h *= 2.5;                 // firing in front of the police
      if (kind === "ramcop" && watched) h *= 1.5;
      if (watched || law.stars > 0) addHeat(h);
      else if (kind !== "crash") law.reports.push({ t: simNow + rr2(2, 4), h: h * 0.9 });   // a witness calls it in (if anyone saw)
    }
    // line of sight: does the segment cross any building-sized collider?
    function hasLOS(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      const n = Math.ceil(L / 4);
      for (let k = 1; k < n; k++) {
        const x = a.x + (dx * k) / n, z = a.z + (dz * k) / n;
        for (const c of nearColliders(x, z, 0.5))
          if (c.x1 - c.x0 > 2.5 && c.z1 - c.z0 > 2.5 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return false;
      }
      return true;
    }

    /* =====================================================================
       POLICE — black-and-whites using the same car physics as you, driving
       the road grid until they have eyes on you, then pursuing and ramming.
       Officers bail out to chase on foot and bust you.
       ===================================================================== */
    const whiteDoorMat = new THREE.MeshStandardMaterial({ color: 0xeceff2, metalness: 0.5, roughness: 0.3 });
    function buildPolice() {
      const type = TTYPES[0];
      const v = buildFromTraffic(type, 0x15171c);
      v.kind = "police";
      v.spec = v.baseSpec = HANDLING.police;
      v.name = "Police Cruiser";
      for (const d of v.doors) d.pivot.children[0].material = whiteDoorMat;
      const u = type.up, y = u[3] + u[1] / 2 + 0.07;
      vBox(v, 1.25, 0.1, 0.32, darkTrim, 0, y - 0.02, u[4]);
      v.lbR = new THREE.MeshBasicMaterial({ color: 0xff2030 });
      v.lbB = new THREE.MeshBasicMaterial({ color: 0x2060ff });
      for (const [mat, x] of [[v.lbR, -0.34], [v.lbB, 0.34]]) {
        const g = new THREE.BoxGeometry(0.5, 0.12, 0.28);
        v.geoms.push(g);
        const m = new THREE.Mesh(g, mat);
        m.position.set(x, y + 0.06, u[4]);
        v.body.add(m);
      }
      v.ai = { active: true, wp: null, prev: null, stuckT: 0, revT: 0, revSteer: 1, los: false, losT: 0, deployed: false, phase: Math.random() * 6 };
      return v;
    }
    function spawnPolice() {   // every unit rolls out of a bay at police HQ
      const ex = PD.exits.slice().sort(() => Math.random() - 0.5);
      for (const e of ex) {
        if (vehicles.some((o) => Math.hypot(o.pos.x - e.x, o.pos.z - e.z) < 6)) continue;
        if (session.mode === "foot" && Math.hypot(player.pos.x - e.x, player.pos.z - e.z) < 4) continue;
        const v = buildPolice();
        v.pos.set(e.x, 0, e.z);
        v.heading = Math.PI;   // out of the bay toward the street
        v.vel.set(0, 0, -8);
        v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
        return v;
      }
      return null;
    }
    const clampI = (i) => THREE.MathUtils.clamp(i, 0, N);
    function planNext(v, tgt) {
      const ai = v.ai;
      const fi = (v.pos.x - roadPos[0]) / CELL, fj = (v.pos.z - roadPos[0]) / CELL;
      const ri = clampI(Math.round(fi)), rj = clampI(Math.round(fj));
      const onX = Math.abs(v.pos.z - roadPos[rj]) < ROAD / 2 + 1.5;   // on a road running along x
      const onZ = Math.abs(v.pos.x - roadPos[ri]) < ROAD / 2 + 1.5;   // on a road running along z
      let cands;
      if (onX && onZ) cands = [[ri + 1, rj], [ri - 1, rj], [ri, rj + 1], [ri, rj - 1]];
      else if (onZ) cands = [[ri, Math.floor(fj)], [ri, Math.ceil(fj)]];
      else if (onX) cands = [[Math.floor(fi), rj], [Math.ceil(fi), rj]];
      else cands = [[ri, rj]];
      const ti = clampI(Math.round((tgt.x - roadPos[0]) / CELL)), tj = clampI(Math.round((tgt.z - roadPos[0]) / CELL));
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      let best = null, bs = 1e9;
      for (const [ci, cj] of cands) {
        if (ci < 0 || ci > N || cj < 0 || cj > N) continue;
        const cx = roadPos[ci], cz = roadPos[cj];
        let sc = (Math.abs(ci - ti) + Math.abs(cj - tj)) * CELL;
        if ((cx - v.pos.x) * fx + (cz - v.pos.z) * fz < 0) sc += 30;   // prefer not to U-turn
        if (ai.prev && ai.prev[0] === ci && ai.prev[1] === cj) sc += 60;
        sc += Math.random() * 6;
        if (sc < bs) { bs = sc; best = [ci, cj]; }
      }
      if (!best) best = [ri, rj];
      ai.prev = ai.cur || null;
      ai.cur = best;
      ai.wp = { x: roadPos[best[0]], z: roadPos[best[1]] };
    }
    const _pin = { f: false, b: false, hb: false, steer: 0 };
    function policeInput(v, dt) {
      const ai = v.ai;
      const onFoot = session.mode === "foot";
      const tgt = onFoot ? player.pos : car.pos;
      const tv = onFoot ? player.vel : car.vel;
      const dx = tgt.x - v.pos.x, dz = tgt.z - v.pos.z, dist = Math.hypot(dx, dz);
      ai.losT -= dt;
      if (ai.losT <= 0) { ai.losT = 0.25; ai.los = dist < 80 && hasLOS(v.pos, tgt); }
      _pin.f = false; _pin.b = false; _pin.hb = false; _pin.steer = 0;
      if (ai.deployed) { _pin.b = true; return _pin; }          // officers are out: parked
      if (ai.revT > 0) {                                          // backing out of a jam
        ai.revT -= dt;
        _pin.b = true; _pin.steer = -ai.revSteer;
        return _pin;
      }
      let tx, tz;
      const direct = dist < 45 && ai.los;
      if (direct) {
        const lead = Math.min(1.2, dist / 18);
        tx = tgt.x + tv.x * lead; tz = tgt.z + tv.z * lead;
      } else {
        if (!ai.wp || Math.hypot(ai.wp.x - v.pos.x, ai.wp.z - v.pos.z) < 9) planNext(v, tgt);
        tx = ai.wp.x; tz = ai.wp.z;
      }
      let e = Math.atan2(tx - v.pos.x, tz - v.pos.z) - v.heading;
      while (e > Math.PI) e -= Math.PI * 2;
      while (e < -Math.PI) e += Math.PI * 2;
      const vF = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
      const spd = Math.abs(vF);
      // stuck (nose in a wall, wedged on a car): reverse out with opposite lock
      if (spd < 1.0) ai.stuckT += dt; else ai.stuckT = Math.max(0, ai.stuckT - dt * 2);
      if (ai.stuckT > 1.6) { ai.revT = 1.2; ai.revSteer = Math.sign(e) || 1; ai.stuckT = 0; ai.wp = null; }
      _pin.steer = THREE.MathUtils.clamp(e * 2.4, -1, 1);
      let tgtSpd = direct ? (dist < 14 ? Math.max(tv.length() + 3, 7) : 33) : dist > 120 ? 34 : 27;   // flat out across town
      tgtSpd *= 1 - Math.min(0.75, Math.abs(e) / 1.6);
      const stopD = law.stars >= 2 ? 14 : 6;
      if (onFoot && dist < stopD + 10) tgtSpd = Math.min(tgtSpd, Math.max(0, dist - stopD) * 0.9);   // pull up near you
      if (law.stars === 0) tgtSpd = Math.min(tgtSpd, 12);
      _pin.f = vF < tgtSpd;
      _pin.b = vF > tgtSpd + 3;
      _pin.hb = Math.abs(e) > 0.9 && spd > 13;
      return _pin;
    }
    const COP_LOOK = { top: 0x1c2a4a, bot: 0x1a2236 };
    function deployOfficers(v) {
      v.ai.deployed = true;
      for (const di of [0, Math.min(2, v.doors.length - 1)]) {
        let best = null, bd = -1;
        for (const p of peds) {
          if (p.seat > 0 || p.cop || p.state === "down" || p.state === "getup") continue;
          const d = p.pos.distanceToSquared(focusPos);
          if (d > bd) { bd = d; best = p; }
        }
        if (!best) return;
        const d = v.doors[di];
        d.target = 1;
        setTimeout(() => { d.target = 0; }, 1600);
        vLocalToWorld(v, d.side * (v.halfW + 0.9), d.hingeZ - 0.45, best.pos);
        best.pos.y = 0;
        best.cop = true; best.state = "cop"; best.bustT = 0; best.tilt = 0; best.lift = 0;
        best.hp = 110; best.armed = true; best.ko = false; best.cool = rr2(1.2, 2.2); best.copT = 0; best.angry = false;
        best.heading = v.heading;
        best.walkSpd = 1.4;
        const col = (m, i, hex) => m.setColorAt(i, _wc.setHex(hex));
        col(pdTorso, best.idx, COP_LOOK.top); col(pdPelvis, best.idx, COP_LOOK.bot);
        col(pdArm, best.idx * 2, COP_LOOK.top); col(pdArm, best.idx * 2 + 1, COP_LOOK.top);
        col(pdLeg, best.idx * 2, COP_LOOK.bot); col(pdLeg, best.idx * 2 + 1, COP_LOOK.bot);
        col(pdHair, best.idx, 0x111522);
        for (const m of [pdTorso, pdPelvis, pdArm, pdLeg, pdHair]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
    // an officer on foot: run at you (or your driver's door) and cuff you
    function updateCop(p, dt) {
      if (law.stars === 0) { p.cop = false; rejoinWalk(p); return 0; }
      const onFoot = session.mode === "foot";
      if (onFoot) cV.copy(player.pos);
      else vLocalToWorld(car, car.doors[0].side * (car.halfW + 0.7), car.doors[0].hingeZ - 0.45, cV);
      const dx = cV.x - p.pos.x, dz = cV.z - p.pos.z, d = Math.hypot(dx, dz);
      // two stars and up: close to firing range and open fire (cuff you if you're on the floor)
      p.copT = (p.copT || 0) + dt;
      // they shout and close in first; guns come out at 3 stars, or once you've attacked an officer
      const shooting = (law.stars >= 3 || p.angry) && p.copT > 3.5 && !(onFoot && player.down > 0 && d < 4);
      let spd;
      if (shooting) {
        if (!p.standoff) p.standoff = rr2(15, 22);   // they hold back and shoot from cover distance; walk up to them and they hold their ground
        spd = d > p.standoff ? 4.6 : 0;
        copShoot(p, d, dt);
      } else spd = d < 1.2 ? 0 : 5.1;
      if (d > 0.01) {
        if (spd > 0) {
          p.pos.x += (dx / d) * Math.min(spd * dt, d);
          p.pos.z += (dz / d) * Math.min(spd * dt, d);
        }
        turnToward(p, dx, dz, 12, dt);
      }
      const canCuff = onFoot ? player.vel.length() < 4.5 && !player.air : car.vel.length() < 1.2 && session.mode === "drive" && !(car.isHeli && car.airborne);
      if (!shooting && d < 1.4 && canCuff) {
        p.bustT += dt;
        if (p.bustT > 1.1) busted();
      } else p.bustT = Math.max(0, p.bustT - dt);
      return spd;
    }

    /* ---------------- police helicopter (4+ stars) ---------------- */
    const heli = { on: false, leaving: false, pos: new THREE.Vector3(0, 60, -400), vel: new THREE.Vector3(), yaw: 0, t: 0 };
    {
      const g = new THREE.Group();
      const navy = new THREE.MeshStandardMaterial({ color: 0x1b2a4a, metalness: 0.5, roughness: 0.4 });
      const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
      add(new THREE.BoxGeometry(1.8, 1.6, 3.8), navy, 0, 0, 0);
      add(new THREE.BoxGeometry(1.6, 1.0, 1.2), glassMat, 0, 0.15, 1.9);
      add(new THREE.BoxGeometry(1.84, 0.25, 3.0), whiteDoorMat, 0, -0.35, 0);
      add(new THREE.BoxGeometry(0.35, 0.35, 4.2), navy, 0, 0.3, -3.8);
      add(new THREE.BoxGeometry(0.1, 1.1, 0.7), navy, 0, 0.8, -5.7);
      for (const x of [-0.8, 0.8]) add(new THREE.BoxGeometry(0.1, 0.1, 3.4), darkTrim, x, -1.1, 0);
      heli.rotor = new THREE.Group();
      heli.rotor.position.y = 1.0;
      for (const r of [0, Math.PI / 2]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(10, 0.05, 0.32), darkTrim);
        b.rotation.y = r;
        heli.rotor.add(b);
      }
      g.add(heli.rotor);
      heli.tail = add(new THREE.BoxGeometry(0.06, 1.6, 0.2), darkTrim, 0.2, 0.3, -5.7);
      heli.blink = add(new THREE.SphereGeometry(0.12, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff2a2a }), 0, -0.85, 0);
      heli.group = g;
      g.visible = false;
      scene.add(g);
      heli.spot = new THREE.SpotLight(0xe8f0ff, 0, 160, 0.16, 0.5, 1);
      heli.spotTgt = new THREE.Object3D();
      heli.spot.target = heli.spotTgt;
      scene.add(heli.spot, heli.spotTgt);
      const coneG = new THREE.ConeGeometry(4.2, 1, 18, 1, true).translate(0, -0.5, 0);
      heli.beam = new THREE.Mesh(coneG, new THREE.MeshBasicMaterial({
        color: 0xdfe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      }));
      heli.beam.visible = false;
      scene.add(heli.beam);
    }
    const _down = new THREE.Vector3(0, -1, 0), _hq = new THREE.Quaternion();
    function updateHeli(dt) {
      const want = law.stars >= 5;
      if (want && !heli.on) {
        heli.on = true; heli.leaving = false;
        heli.pos.set(PD.x, PD.roofY + 1.5, PD.padZ);   // lifts off the HQ roof
        heli.group.visible = true;
      }
      if (!want && heli.on) heli.leaving = true;
      if (!heli.on) { heli.spot.intensity = 0; heli.beam.visible = false; return; }
      heli.t += dt;
      let tx, ty, tz;
      if (heli.leaving) {
        tx = heli.pos.x + Math.sin(heli.yaw) * 100; ty = 80; tz = heli.pos.z + Math.cos(heli.yaw) * 100;
        if (heli.pos.distanceTo(focusPos) > 280) { heli.on = false; heli.group.visible = false; }
      } else {
        tx = focusPos.x + Math.cos(heli.t * 0.3) * 24; ty = 38; tz = focusPos.z + Math.sin(heli.t * 0.3) * 24;
      }
      cV.set(tx - heli.pos.x, ty - heli.pos.y, tz - heli.pos.z);
      const dd = cV.length();
      cV.multiplyScalar(Math.min(30, dd * 0.9) / (dd || 1));
      heli.vel.lerp(cV, 1 - Math.exp(-1.2 * dt));
      heli.pos.addScaledVector(heli.vel, dt);
      const hs = Math.hypot(heli.vel.x, heli.vel.z);
      if (hs > 1) {
        let dh = Math.atan2(heli.vel.x, heli.vel.z) - heli.yaw;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        heli.yaw += dh * Math.min(1, 1.5 * dt);
      }
      heli.group.position.copy(heli.pos);
      heli.group.rotation.set(Math.min(0.3, hs * 0.012), heli.yaw, 0, "YXZ");
      heli.rotor.rotation.y += dt * 38;
      heli.tail.rotation.x += dt * 40;
      heli.blink.visible = Math.sin(heli.t * 6) > 0.4;
      // searchlight locked onto you
      heli.spotTgt.position.copy(focusPos);
      heli.spot.position.copy(heli.pos).y -= 1;
      heli.spot.intensity = heli.leaving ? 0 : 0.6 + 5 * lightsOn;
      heli.beam.visible = !heli.leaving && lightsOn > 0.15;
      if (heli.beam.visible) {
        cV.subVectors(focusPos, heli.pos);
        const L = cV.length();
        heli.beam.position.copy(heli.pos);
        heli.beam.quaternion.copy(_hq.setFromUnitVectors(_down, cV.normalize()));
        heli.beam.scale.set(1, L, 1);
        heli.beam.material.opacity = 0.07 * lightsOn;
      }
    }

    /* ---------------- respray garage: lose the heat, fix the car ---------------- */
    const RESPRAY = { x: bcen(9), z: bcen(7) };
    {
      const post = new THREE.BoxGeometry(0.4, 5, 0.4);
      const pm = new THREE.MeshStandardMaterial({ color: 0x3a3d48, roughness: 0.6 });
      for (const [ox, oz] of [[-6, -7], [6, -7], [-6, 7], [6, 7]]) {
        const m = new THREE.Mesh(post, pm);
        m.position.set(RESPRAY.x + ox, 2.5, RESPRAY.z + oz);
        m.castShadow = true;
        scene.add(m);
        addCollider(RESPRAY.x + ox - 0.2, RESPRAY.x + ox + 0.2, RESPRAY.z + oz - 0.2, RESPRAY.z + oz + 0.2, 5);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.4, 15.5), new THREE.MeshStandardMaterial({ color: 0x2b2e38, roughness: 0.7 }));
      roof.position.set(RESPRAY.x, 5.2, RESPRAY.z);
      roof.castShadow = true;
      scene.add(roof);
      const cv = document.createElement("canvas");
      cv.width = 512; cv.height = 128;
      const g = cv.getContext("2d");
      g.fillStyle = "#14121e"; g.fillRect(0, 0, 512, 128);
      g.font = "italic 900 78px Arial, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#ff4fd8"; g.fillText("RESPRAY", 256, 66);
      const tx = new THREE.CanvasTexture(cv);
      tx.encoding = THREE.sRGBEncoding;
      for (const s of [-1, 1]) {
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: tx }));
        sign.position.set(RESPRAY.x, 6.5, RESPRAY.z + s * 7.8);
        sign.rotation.y = s > 0 ? 0 : Math.PI;
        scene.add(sign);
      }
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.2, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xff4fd8, transparent: true, opacity: 0.75 }));
      ring.position.set(RESPRAY.x, 0.05, RESPRAY.z);
      scene.add(ring);
      RESPRAY.ring = ring;
    }
    /* ---------------- police headquarters: every unit rolls out of here ---------------- */
    const PD = { x: bcen(8), z: bcen(8) };
    PD.front = PD.z - BLOCK / 2;                  // faces the road on the -z side
    PD.roofY = 10.5;
    {
      const X = PD.x, Z = PD.z;
      const std = (c, r = 0.6, m = 0.1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
      const put = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
      const BZ = Z + 8.5, BD = 15, BW = 30;     // main block at the back of the lot
      const wall = std(0xe4e7ee, 0.55), blue = std(0x1d3f8f, 0.4, 0.2), dark = std(0x1a1d26, 0.3, 0.4), glass = std(0x2a3d5c, 0.08, 0.85);
      put(new THREE.BoxGeometry(BW, PD.roofY, BD), wall, X, PD.roofY / 2, BZ);
      addCollider(X - BW / 2, X + BW / 2, BZ - BD / 2, BZ + BD / 2, PD.roofY);
      put(new THREE.BoxGeometry(BW + 0.3, 1.1, BD + 0.3), blue, X, 7.4, BZ, false);                // blue band
      put(new THREE.BoxGeometry(BW + 0.6, 0.5, BD + 0.6), std(0xcfd3db), X, PD.roofY + 0.25, BZ);   // parapet cap
      for (let i = 0; i < 6; i++) put(new THREE.BoxGeometry(3.2, 2.2, 0.12), glass, X - 12 + i * 4.8, 4.6, BZ - BD / 2 - 0.05, false);   // upstairs windows
      // entrance: glass doors under a canopy, two columns
      put(new THREE.BoxGeometry(6, 3.2, 0.12), glass, X, 1.6, BZ - BD / 2 - 0.05, false);
      put(new THREE.BoxGeometry(9, 0.35, 3.4), blue, X, 3.6, BZ - BD / 2 - 1.7);
      for (const sx of [-4.2, 4.2]) { put(new THREE.CylinderGeometry(0.25, 0.25, 3.6, 10), wall, X + sx, 1.8, BZ - BD / 2 - 3.2); addCollider(X + sx - 0.3, X + sx + 0.3, BZ - BD / 2 - 3.5, BZ - BD / 2 - 2.9, 3.6); }
      // garage bays the cars come out of
      for (const sx of [-10.5, 10.5]) {
        put(new THREE.BoxGeometry(5.6, 3.6, 0.12), dark, X + sx, 1.8, BZ - BD / 2 - 0.06, false);
        for (let k = 0; k < 6; k++) put(new THREE.BoxGeometry(5.4, 0.06, 0.16), std(0x2c313c), X + sx, 0.4 + k * 0.55, BZ - BD / 2 - 0.12, false);
      }
      // POLICE lettering
      const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 160;
      const g = cv.getContext("2d");
      g.fillStyle = "#1d3f8f"; g.fillRect(0, 0, 1024, 160);
      g.font = "900 118px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#ffffff"; g.fillText("POLICE", 512, 84);
      const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.56), new THREE.MeshBasicMaterial({ map: tx }));
      sign.position.set(X, 7.4, BZ - BD / 2 - 0.2); sign.rotation.y = Math.PI; scene.add(sign);
      // light bars over the bays, red / blue
      PD.lamps = [];
      for (const [sx, c] of [[-12.4, 0xff2030], [-8.6, 0x2060ff], [8.6, 0xff2030], [12.4, 0x2060ff]]) {
        const m = new THREE.MeshBasicMaterial({ color: c });
        put(new THREE.BoxGeometry(1.2, 0.3, 0.3), m, X + sx, 4.0, BZ - BD / 2 - 0.25, false);
        PD.lamps.push({ m, c });
      }
      // lot: dark asphalt, parking lines, a flag
      const lot = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK, 18).rotateX(-Math.PI / 2), std(0x2a2c33, 0.9));
      lot.position.set(X, 0.025, PD.front + 9); lot.receiveShadow = true; scene.add(lot);
      const lineM = new THREE.MeshBasicMaterial({ color: 0xdfe2e8 });
      for (let i = 0; i < 9; i++) for (const zz of [PD.front + 13]) put(new THREE.PlaneGeometry(0.12, 4.6).rotateX(-Math.PI / 2), lineM, X - 16 + i * 4, 0.035, zz, false);
      put(new THREE.CylinderGeometry(0.08, 0.1, 12, 8), std(0xcfd3db, 0.3, 0.8), X + 15.5, 6, PD.front + 2);
      addCollider(X + 15.3, X + 15.7, PD.front + 1.8, PD.front + 2.2, 12);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), new THREE.MeshStandardMaterial({ color: 0x1d3f8f, side: THREE.DoubleSide, roughness: 0.8 }));
      flag.position.set(X + 14.15, 11, PD.front + 2); scene.add(flag); PD.flag = flag;
      // rooftop pad for the police helicopter
      const pad = new THREE.Mesh(new THREE.CircleGeometry(5, 32).rotateX(-Math.PI / 2), std(0x2b2e38, 0.8));
      pad.position.set(X, PD.roofY + 0.52, BZ); scene.add(pad);
      const hc = document.createElement("canvas"); hc.width = hc.height = 128;
      const hg = hc.getContext("2d"); hg.fillStyle = "#ffd34d"; hg.font = "900 100px Arial"; hg.textAlign = "center"; hg.textBaseline = "middle"; hg.fillText("H", 64, 70);
      const ht = new THREE.CanvasTexture(hc); ht.encoding = THREE.sRGBEncoding;
      const hm = new THREE.Mesh(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ht, transparent: true }));
      hm.position.set(X, PD.roofY + 0.54, BZ); scene.add(hm);
      PD.padZ = BZ;
      // where units roll out: in front of each bay, nose to the street
      PD.exits = [{ x: X - 10.5, z: PD.front + 7 }, { x: X + 10.5, z: PD.front + 7 }];
    }
    function updatePD(dt) {
      const on = law.stars > 0, ph = Math.sin(simNow * 9) > 0;
      PD.lamps.forEach((L, i) => L.m.color.setHex(L.c).multiplyScalar(on ? ((i % 2 === 0) === ph ? 2.6 : 0.25) : 0.4));
      PD.flag.rotation.y = Math.sin(simNow * 1.7) * 0.25;
    }
    const SPRAY_COLS = [0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8];

    /* ---------------- BUSTED / WASTED ---------------- */
    let overlayT = 0, msgHideAt = 0;
    function flash(text, color, dur) {
      const el = msgRef.current;
      if (!el) return;
      el.textContent = text;
      el.style.color = color;
      el.style.opacity = "1";
      msgHideAt = simNow + dur;
    }
    function bigText(text, color) {
      const el = bigRef.current;
      if (el) { el.textContent = text; el.style.color = color; el.style.opacity = "1"; }
      if (mountRef.current) mountRef.current.style.filter = "grayscale(0.85) brightness(0.8)";
    }
    function wasted() { if (overlayT > 0) return; overlayT = 3.4; lastFate = "wasted"; bigText("wasted", "#d6413b"); }
    let lastFate = "";
    function busted() { if (overlayT > 0) return; overlayT = 3.4; lastFate = "busted"; bigText("busted", "#6aa8ff"); }
    function clearPolice() {
      for (const v of vehicles.slice()) if (v.kind === "police" && v !== car) disposeVehicle(v);
      for (const p of peds) if (p.cop) { p.cop = false; p.state = "init"; }
      heli.on = false; heli.group.visible = false; heli.spot.intensity = 0; heli.beam.visible = false;
    }
    function reloadGun() {
      const w = curW();
      if (w.melee || pl.reloadT > 0 || godOn()) return;
      const inv = pl.inv[w.id];
      if (inv.mag < w.mag && inv.res > 0) { pl.reloadT = w.reload; pl.cool = Math.max(pl.cool, 0.1); }
    }
    function respawnPlayer() {
      law.stars = 0; law.heat = 0; law.reports.length = 0;
      clearPolice();
      repairVehicle(ownCar);
      pl.hp = 100; pl.armor = 0; pl.flash = 0; pl.lock = null; pl.reloadT = 0;
      // you always walk out with at least the starting kit
      for (const w of WEAPONS) if (START_AMMO[w.id] !== undefined || w.id === "bat") {
        const inv = pl.inv[w.id];
        inv.owned = true;
        if (START_AMMO[w.id] && inv.mag + inv.res < START_AMMO[w.id] / 2) { inv.mag = w.mag; inv.res = Math.round(START_AMMO[w.id] / 2); }
      }
      if (!pl.inv[curW().id].owned) pl.wi = WI.pistol;
      pl.atk = null; pl.block = false; pl.react = 0; pl.kbx = pl.kbz = 0; pl.dodgeT = 0;
      for (const p of peds) if (p.state === "fight") rejoinWalk(p);
      resetCar();
      if (bigRef.current) bigRef.current.style.opacity = "0";
      if (mountRef.current) mountRef.current.style.filter = "none";
    }

    /* ---------------- per-frame law + order ---------------- */
    function updateLaw(dt) {
      // witness reports arrive a few seconds after the crime
      for (let i = law.reports.length - 1; i >= 0; i--)
        if (simNow >= law.reports[i].t) { const r = law.reports.splice(i, 1)[0]; if (Math.random() < 0.9) addHeat(r.h); }
      if (godOn() && law.stars > 0) {   // with the code on, stars bleed away (one every 12 s; gone the moment you're out of sight)
        law.godT = (law.godT || 0) + dt;
        if (law.godT > 12) { law.godT = 0; law.stars--; law.heat = STAR_HEAT[law.stars]; }
        if (!law.seen && simNow - law.lastSeen > 2) { law.stars = 0; law.heat = 0; }
      } else law.godT = 0;
      // heat cools off; while wanted it can't drop below your current stars (lose the cops to clear them)
      law.heat = Math.max(STAR_HEAT[law.stars], law.heat - dt * (law.stars ? 2 : 2.5));
      // keep the right number of units on you
      const units = vehicles.filter((v) => v.kind === "police" && v.ai && v.ai.active && !v.ai.deployed && !v.wreck);
      law.spawnT -= dt;
      const allUnits = vehicles.filter((v) => v.kind === "police" && !v.wreck && v !== car).length;
      if (law.stars > 0 && units.length < STAR_COPS[law.stars] && allUnits < STAR_COPS[law.stars] + 1 && law.spawnT <= 0) { law.spawnT = Math.max(2.5, 5 - law.stars * 0.5); spawnPolice(); }
      for (const v of vehicles.slice()) {
        if (v.kind !== "police" || v === car) continue;
        const d = Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z);
        const gone = (d > 280 && (law.stars === 0 || v.wreck || v.ai.deployed)) || d > 700 || ((law.stars === 0 || v.wreck || v.ai.deployed) && d > 70 && !inView(v.pos.x, v.pos.z, 200));
        if (gone) { disposeVehicle(v); continue; }
        // light bar
        const on = law.stars > 0 && v.ai.active;
        const ph = Math.sin(simNow * 13 + v.ai.phase) > 0;
        v.lbR.color.setHex(0xff2030).multiplyScalar(on && ph ? 3.2 : 0.35);
        v.lbB.color.setHex(0x2060ff).multiplyScalar(on && !ph ? 3.2 : 0.35);
        // close enough and you're on foot or stopped: officers get out
        if (on && !v.ai.deployed && !v.wreck && v.vel.length() < 2.5 &&
          ((d < 13 && (session.mode === "foot" || car.vel.length() < 2)) || (law.stars >= 2 && d < 26))) deployOfficers(v);
      }
      // is anyone watching you?
      law.seen = false;
      if (law.stars > 0) {
        for (const v of units) if (v.ai.los && v.pos.distanceTo(focusPos) < 72) { law.seen = true; break; }
        if (!law.seen) for (const p of peds) if (p.cop && p.state === "cop" && p.pos.distanceTo(focusPos) < 30) { law.seen = true; break; }
        if (heli.on && !heli.leaving && heli.pos.distanceTo(focusPos) < 110) law.seen = true;
        if (law.seen) { law.lastSeen = simNow; law.hideMsg = false; }
        else if (!law.hideMsg && simNow - law.lastSeen > 1.5) { law.hideMsg = true; flash("OUT OF SIGHT — STAY HIDDEN", "#ffd38a", 1.6); }
        if (!law.seen && simNow - law.lastSeen > 5 + law.stars * 2.5) {
          law.stars = 0; law.heat = 0;
          flash("EVADED", "#9fe870", 2);
        }
      }
      updateHeli(dt);
      updatePD(dt);
      // respray garage
      law.sprayCD -= dt;
      RESPRAY.ring.material.opacity = 0.45 + 0.35 * Math.sin(simNow * 3);
      if (session.mode === "drive" && !car.wreck && law.sprayCD <= 0 &&
        Math.hypot(car.pos.x - RESPRAY.x, car.pos.z - RESPRAY.z) < 4.3 && car.vel.length() < 7) {
        law.sprayCD = 3;
        if (law.stars > 0 && law.seen) flash("COPS ARE WATCHING", "#ff6b5c", 1.6);
        else {
          let col = SPRAY_COLS[Math.floor(Math.random() * SPRAY_COLS.length)];
          if (col === car.col) col = SPRAY_COLS[(SPRAY_COLS.indexOf(col) + 1) % SPRAY_COLS.length];
          repairVehicle(car, car === ownCar ? car.col : col);   // your own car keeps its teal
          law.stars = 0; law.reports.length = 0;
          law.sprayCD = 10;
          if (fadeRef.current) {
            fadeRef.current.style.transition = "none"; fadeRef.current.style.opacity = "1";
            requestAnimationFrame(() => { if (fadeRef.current) { fadeRef.current.style.transition = "opacity 0.9s"; fadeRef.current.style.opacity = "0"; } });
          }
          flash("RESPRAYED · REPAIRED · HEAT GONE", "#ff8be6", 2.4);
        }
      }
      if (msgRef.current && simNow > msgHideAt) msgRef.current.style.opacity = "0";
    }


    /* =====================================================================
       EMERGENCY SERVICES — knocked-out people get an ambulance + paramedic,
       burning wrecks get a fire truck + firefighter with a hose.
       ===================================================================== */
    const svc = { t: 0 };
    function spawnService(role, targetPos) {
      for (let tries = 0; tries < 30; tries++) {
        const i = Math.floor(Math.random() * (N + 1)), j = Math.floor(Math.random() * (N + 1));
        const x = roadPos[i], z = roadPos[j];
        const d = Math.hypot(x - focusPos.x, z - focusPos.z);
        if (d < 90 || d > 175 || (tries < 22 && inView(x, z, 220))) continue;
        if (vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 12)) continue;
        const v = buildEmergency(role);
        v.pos.set(x, 0, z);
        v.heading = Math.atan2(targetPos.x - x, targetPos.z - z);
        v.group.position.copy(v.pos);
        v.group.rotation.y = v.heading;
        v.ai = { active: true, role, phase: "go", target: targetPos.clone(), wp: null, prev: null, cur: null,
          stuckT: 0, revT: 0, revSteer: 1, workT: 0, worker: null, subject: null, phase0: Math.random() * 6 };
        return v;
      }
      return null;
    }
    const _sin = { f: false, b: false, hb: false, steer: 0 };
    // drive the road grid to a point, then go direct for the last stretch and stop
    function serviceInput(v, dt) {
      const ai = v.ai;
      _sin.f = false; _sin.b = false; _sin.hb = false; _sin.steer = 0;
      if (ai.phase === "work") { _sin.b = true; return _sin; }
      if (ai.revT > 0) { ai.revT -= dt; _sin.b = true; _sin.steer = -ai.revSteer; return _sin; }
      const tgt = ai.target;
      const dist = Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z);
      let tx, tz;
      if (dist < 32 || (ai.phase === "go" && dist < 60 && hasLOS(v.pos, tgt))) { tx = tgt.x; tz = tgt.z; }
      else {
        if (!ai.wp || Math.hypot(ai.wp.x - v.pos.x, ai.wp.z - v.pos.z) < 8 + v.halfL * 0.8) planNext(v, tgt);
        tx = ai.wp.x; tz = ai.wp.z;
      }
      let e = Math.atan2(tx - v.pos.x, tz - v.pos.z) - v.heading;
      while (e > Math.PI) e -= Math.PI * 2;
      while (e < -Math.PI) e += Math.PI * 2;
      const vF = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
      if (Math.abs(vF) < 0.8 && dist > 12) ai.stuckT += dt; else ai.stuckT = Math.max(0, ai.stuckT - dt * 2);
      if (ai.stuckT > 1.8) { ai.revT = 1.3; ai.revSteer = Math.sign(e) || 1; ai.stuckT = 0; ai.wp = null; }
      _sin.steer = THREE.MathUtils.clamp(e * 2.2, -1, 1);
      let tgtSpd = ai.phase === "go" ? 21 : 13;
      tgtSpd *= 1 - Math.min(0.8, Math.abs(e) / (v.halfL > 3 ? 1.1 : 1.6));
      const stopAt = ai.role === "fire" ? 13 : 9;
      if (ai.phase === "go") tgtSpd = Math.min(tgtSpd, Math.max(0, dist - stopAt) * 0.9);
      _sin.f = vF < tgtSpd;
      _sin.b = vF > tgtSpd + 2.5;
      return _sin;
    }
    function crewPed(v, look) {
      let best = null, bd = -1;
      for (const p of peds) {
        if (p.seat > 0 || p.cop || p.worker || p.state === "down" || p.state === "getup") continue;
        const d = p.pos.distanceToSquared(focusPos);
        if (d > bd) { bd = d; best = p; }
      }
      if (!best) return null;
      const d = v.doors[0];
      vLocalToWorld(v, d.side * (v.halfW + 0.9), d.hingeZ - 0.45, best.pos);
      best.pos.y = 0;
      best.state = "work"; best.worker = v; best.tilt = 0; best.lift = 0; best.workT = 0;
      d.target = 1;
      setTimeout(() => { d.target = 0; }, 1500);
      const col = (m, i, hex) => m.setColorAt(i, _wc.setHex(hex));
      col(pdTorso, best.idx, look[0]); col(pdPelvis, best.idx, look[1]);
      col(pdArm, best.idx * 2, look[0]); col(pdArm, best.idx * 2 + 1, look[0]);
      col(pdLeg, best.idx * 2, look[1]); col(pdLeg, best.idx * 2 + 1, look[1]);
      for (const m of [pdTorso, pdPelvis, pdArm, pdLeg]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
      return best;
    }
    // where's the fire? (live position of a burning vehicle / traffic wreck)
    function firePos(s, out) {
      if (!s) return null;
      if (s.traffic) {
        const t = s.ref;
        if (t.mode === "off" || !(t.burnT > 0 && (!t.wreck || t.burnT < 45))) return null;
        return out.set(t.pos.x, 0, t.pos.z);
      }
      const v = s.ref;
      if (vehicles.indexOf(v) < 0 || !((v.health <= 0 && !v.wreck) || (v.wreck && v.burnT < 45))) return null;
      return out.set(v.pos.x, 0, v.pos.z);
    }
    function extinguish(s) {
      if (s.traffic) {
        const t = s.ref;
        if (t.wreck) t.burnT = 60; else { t.burnT = 0; t.dmg = 70; }
      } else {
        const v = s.ref;
        if (v.wreck) v.burnT = 60; else { v.health = 8; v.burnT = 0; }
      }
    }
    // a crew member at work: paramedic kneels by the patient, firefighter hoses the fire
    const _fp = new THREE.Vector3();
    function updateWorker(p, dt) {
      const v = p.worker;
      if (!v || vehicles.indexOf(v) < 0) { p.worker = null; rejoinWalk(p); return 0; }
      const ai = v.ai;
      let tgt = null, reach = 0.9;
      if (ai.role === "ems") {
        const s = ai.subject;
        if (s && s.ko && s.state === "down") tgt = s.pos;
      } else { tgt = firePos(ai.subject, _fp); reach = 5.5; }
      if (!tgt) { finishJob(v, p); return 0; }
      const dx = tgt.x - p.pos.x, dz = tgt.z - p.pos.z, d = Math.hypot(dx, dz);
      turnToward(p, dx, dz, 8, dt);
      if (d > reach) {
        p.pos.x += (dx / d) * Math.min(3.2 * dt, d - reach + 0.01);
        p.pos.z += (dz / d) * Math.min(3.2 * dt, d - reach + 0.01);
        p.seat = 0;
        return 3.2;
      }
      p.workT += dt;
      if (ai.role === "ems") {
        p.seat = Math.min(0.55, p.seat + dt * 2);     // kneel
        if (p.workT > 3.5) {
          const s = ai.subject;
          s.ko = false; s.revived = true; s.timer = 0;
          finishJob(v, p);
        }
      } else {
        // hose: a stream of spray arcing onto the flames
        const k = Math.random();
        spawnP(p.pos.x + (dx / d) * 0.6, 1.2, p.pos.z + (dz / d) * 0.6,
          (dx / d) * 8 + rr2(-0.6, 0.6), 2 + rr2(-0.5, 0.5), (dz / d) * 8 + rr2(-0.6, 0.6),
          rr2(0.12, 0.25), 0.7, k < 0.5 ? 0xd8ecff : 0xffffff);
        if (p.workT > 4) { extinguish(ai.subject); flash("FIRE OUT", "#9fd8ff", 1.4); finishJob(v, p); }
      }
      return 0;
    }
    function finishJob(v, p) {
      if (p) { p.worker = null; p.seat = 0; rejoinWalk(p); }
      if (!v.ai) return;
      v.ai.worker = null;
      v.ai.phase = "leave";
      v.ai.wp = null;
      if (v.ai.subject && !v.ai.subject.traffic && v.ai.role === "ems") v.ai.subject.emsBy = null;
      // head for a far corner of the map
      v.ai.target.set(roadPos[Math.random() < 0.5 ? 0 : N], 0, roadPos[Math.floor(Math.random() * (N + 1))]);
    }
    function updateServices(dt) {
      svc.t -= dt;
      const svcVeh = vehicles.filter((v) => (v.kind === "ems" || v.kind === "fire") && v.ai);
      if (svc.t <= 0) {
        svc.t = 2;
        // ambulance for anyone knocked out nearby
        if (!svcVeh.some((v) => v.ai.role === "ems" && v.ai.phase === "go")) {
          const p = peds.find((q) => q.ko && q.state === "down" && !q.emsBy && q.pos.distanceTo(focusPos) < 160);
          if (p) { const v = spawnService("ems", p.pos); if (v) { v.ai.subject = p; p.emsBy = v; } }
        }
        // fire truck for anything burning
        if (!svcVeh.some((v) => v.ai.role === "fire" && v.ai.phase !== "leave")) {
          let s = null;
          for (const v of vehicles)
            if (((v.health <= 0 && !v.wreck) || (v.wreck && v.burnT < 30)) && v.pos.distanceTo(focusPos) < 160) { s = { ref: v }; break; }
          if (!s) for (const t of traffic)
            if (t.mode !== "off" && t.burnT > 0 && (!t.wreck || t.burnT < 30) && t.pos.distanceTo(focusPos) < 160) { s = { ref: t, traffic: true }; break; }
          if (s) { const v = spawnService("fire", firePos(s, _fp) || focusPos); if (v) v.ai.subject = s; }
        }
      }
      for (const v of svcVeh) {
        const ai = v.ai;
        const d = Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z);
        if (v !== car && (d > 280 || (ai.phase === "leave" || v.wreck || !ai.active) && d > 80 && !inView(v.pos.x, v.pos.z, 220))) {
          if (ai.worker) { ai.worker.worker = null; rejoinWalk(ai.worker); }
          disposeVehicle(v);
          continue;
        }
        if (!ai.active) continue;
        // follow a moving subject
        if (ai.phase === "go") {
          if (ai.role === "ems") {
            const s = ai.subject;
            if (!s || !s.ko || s.state !== "down") { finishJob(v, null); continue; }
            ai.target.copy(s.pos);
          } else if (!firePos(ai.subject, ai.target)) { finishJob(v, null); continue; }
          const dd = Math.hypot(ai.target.x - v.pos.x, ai.target.z - v.pos.z);
          if (dd < (ai.role === "fire" ? 16 : 12) && v.vel.length() < 1.2) {
            ai.phase = "work";
            ai.worker = crewPed(v, ai.role === "ems" ? [0xf2f2f2, 0x2a4a8a] : [0x2a2a30, 0x8a6a1a]);
            if (!ai.worker) finishJob(v, null);
          }
        } else if (ai.phase === "work" && (!ai.worker || ai.worker.worker !== v)) finishJob(v, null);
        // sirens on the way there, lights flicker while working
        const ph = Math.sin(simNow * 12 + ai.phase0) > 0;
        const on = ai.phase !== "leave";
        v.lbR.color.setHex(v.lbCols[0]).multiplyScalar(on && ph ? 3.2 : 0.35);
        v.lbB.color.setHex(v.lbCols[1]).multiplyScalar(on && !ph ? 3.2 : 0.35);
        v.siren = ai.phase === "go";
      }
    }

    /* ---------------- player knockdown + bike bail-offs ---------------- */
    function knockPlayer(vx, vz, spd, dur = 2.4, hurt) {
      if (session.mode !== "foot" || player.down > 0 || overlayT > 0) return;
      playerHurt(hurt != null ? hurt : Math.max(0, spd - 3) * 2.2, player.pos.x - vx, player.pos.z - vz);
      player.down = dur;
      player.dvel.set(vx * 0.6, 2 + spd * 0.1, vz * 0.6);
      player.heading = Math.atan2(-vx, -vz);
      for (let i = 0; i < 4; i++)
        spawnP(player.pos.x + rr2(-0.4, 0.4), 0.15, player.pos.z + rr2(-0.4, 0.4), rr2(-1.2, 1.2), rr2(0.2, 0.8), rr2(-1.2, 1.2), rr2(0.12, 0.24), 0.5, 0xb9a184);
    }
    // a helicopter that got wrecked or abandoned far away comes back to its pad
    function updateHelipads(dt) {
      for (const pad of HELIPADS) {
        const v = pad.v;
        if (v === car && session.mode !== "foot") continue;
        const away = Math.hypot(v.pos.x - pad.x, v.pos.z - pad.z) > 25;
        const youFar = Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z) > 90 && Math.hypot(player.pos.x - pad.x, player.pos.z - pad.z) > 70;
        if ((v.wreck && v.burnT > 20) || (away && youFar && !v.airborne)) heliToPad(v);
      }
    }
    function heliToPad(v) {
      const pad = HELIPADS.find((o) => o.v === v);
      if (!pad) return;
      repairVehicle(v);
      v.pos.set(pad.x, 0, pad.z); v.vel.set(0, 0, 0); v.vy = 0; v.heading = pad.h; v.spool = 0; v.airborne = false;
      v.pitch = 0; v.roll = 0; v.body.rotation.set(0, 0, 0);
      v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      if (car === v && session.mode === "foot") { car = ownCar; attachHeadlights(ownCar); }
    }
    function heliBail() {
      const v = car;
      scene.attach(player.rig.g);
      player.attached = false; player.seat = 0; player.lean = 0; player.reach = 0;
      player.seq = { phase: "idle", t: 0 };
      session.mode = "foot";
      vLocalToWorld(v, v.doors[0].side * (v.halfW + 0.9), v.doors[0].hingeZ - 0.4, player.pos);
      player.pos.y = v.pos.y + 0.6;
      player.heading = v.heading; player.tilt = 0; player.vel.set(0, 0, 0);
      player.air = { vx: v.vel.x * 0.8, vz: v.vel.z * 0.8, vy: Math.min(v.vy, 0) + 1.5, chute: false, t: 0, hbPrev: true, openT: 0 };
      v.doors[0].target = 0;
      flash("SPACE — OPEN PARACHUTE", "#9fe8ff", 2.4);
    }
    // parachute canopy (shared look for you and friends)
    function makeChute(col) {
      const g = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, side: THREE.DoubleSide });
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), m);
      canopy.scale.set(3.4, 1.15, 2.4); canopy.position.y = 3.6; canopy.castShadow = true;
      g.add(canopy);
      const stripe = new THREE.Mesh(new THREE.SphereGeometry(1.01, 18, 8, -0.35, 0.7, 0, Math.PI / 2.6),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide }));
      stripe.scale.copy(canopy.scale); stripe.position.copy(canopy.position);
      g.add(stripe);
      const lineMat = new THREE.MeshBasicMaterial({ color: 0x222226 });
      for (const [x, z] of [[-2.9, -0.9], [2.9, -0.9], [-2.9, 0.9], [2.9, 0.9]]) {
        const a = new THREE.Vector3(x, 3.55, z), b = new THREE.Vector3(Math.sign(x) * 0.2, 1.55, 0);
        const L = a.distanceTo(b);
        const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, L, 4), lineMat);
        ln.position.copy(a).add(b).multiplyScalar(0.5);
        ln.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).normalize());
        g.add(ln);
      }
      g.visible = false;
      scene.add(g);
      return g;
    }
    const myChute = makeChute(0xff4fd8);
    let chuteFold = 0;
    function updateAir(dt) {
      const a = player.air;
      a.t += dt;
      const cyaw = Math.atan2(player.pos.x - camState.pos.x, player.pos.z - camState.pos.z);
      const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
      let dx = 0, dz = 0;
      if (ix || iz) {
        const c = Math.cos(cyaw), sn = Math.sin(cyaw);
        dx = sn * iz - c * ix; dz = c * iz + sn * ix;
        const L = Math.hypot(dx, dz); dx /= L; dz /= L;
        let dh = Math.atan2(dx, dz) - player.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        player.heading += dh * Math.min(1, (a.chute ? 2.5 : 4) * dt);
      }
      const above = player.pos.y - landHeightAt(player.pos.x, player.pos.z, player.pos.y);
      // SPACE pulls the cord (it also opens by itself if you leave it late)
      if (a.jump && above > 25) { a.noChute = false; a.jump = false; }
      if (!a.chute && !a.noChute && ((keys.hb && !a.hbPrev) || (above < 28 && a.t > 0.8 && a.vy < -10))) {
        a.chute = true; a.openT = 0; myChute.visible = true; chuteFold = 0;
      } else if (a.chute && a.openT > 0.4 && keys.hb && !a.hbPrev) {   // cut away: no second canopy, gravity takes over
        a.chute = false; a.noChute = true; a.cut = true; myChute.visible = false; chuteFold = 0;
        flash("PARACHUTE CUT", "#ffb08a", 1.2);
      }
      a.hbPrev = keys.hb;
      if (a.chute) {
        a.openT += dt;
        a.vy += (-4.2 - a.vy) * Math.min(1, 2.8 * dt);
        const fx = Math.sin(player.heading) * 3.5, fz = Math.cos(player.heading) * 3.5;   // the canopy glides forward
        a.vx += (dx * 6 + fx - a.vx) * Math.min(1, 1.4 * dt);
        a.vz += (dz * 6 + fz - a.vz) * Math.min(1, 1.4 * dt);
      } else if (a.jump) {
        a.vy = Math.max(-50, a.vy - 13 * dt);
        if (dx || dz) { a.vx += (dx * 5.5 - a.vx) * Math.min(1, 1.2 * dt); a.vz += (dz * 5.5 - a.vz) * Math.min(1, 1.2 * dt); }
      } else {
        a.vy = Math.max(-50, a.vy - 9.8 * dt);
        a.vx += (dx * 10 - a.vx) * Math.min(1, 0.7 * dt);
        a.vz += (dz * 10 - a.vz) * Math.min(1, 0.7 * dt);
      }
      player.pos.x += a.vx * dt; player.pos.z += a.vz * dt; player.pos.y += a.vy * dt;
      for (const c of nearColliders(player.pos.x, player.pos.z, 1)) if (c.h > player.pos.y + 0.3) circlePush(player.pos, null, c, 0.35, 0);
      if (a.jump) pushFromVehicles(player);
      player.pos.x = THREE.MathUtils.clamp(player.pos.x, -WALL, WALL);
      player.pos.z = THREE.MathUtils.clamp(player.pos.z, -WALL, WALL);
      player.vel.set(a.vx, 0, a.vz);
      player.animSpeed = 0;
      player.tilt += ((a.chute || a.t < 0.35 || a.jump ? 0 : 1.05) - player.tilt) * Math.min(1, 4 * dt);   // belly-down in freefall
      const g = Math.max(landHeightAt(player.pos.x, player.pos.z, player.pos.y), a.vy <= 0 ? vehicleTopAt(player.pos.x, player.pos.z, player.pos.y) : -1e9);
      if (player.pos.y <= g) {
        const impact = -a.vy;
        player.pos.y = g; player.air = null; player.tilt = 0;
        if (a.chute) chuteFold = 0.001;
        if (impact > 11) knockPlayer(a.vx, a.vz, impact * 1.05, 2.2, Math.pow(impact - 10, 1.3) * 1.9);   // the higher the drop the harder you land: ~80 m+ is fatal
      }
    }
    function poseAir(ch) {
      const r = ch.rig, a = player.air;
      const setA = (arm, fore, x, z, e) => { arm.rotation.set(x, 0, z); fore.rotation.set(e, 0, 0); };
      if (a.jump) {   // a hop: knees up, arms out for balance
        setA(r.armL, r.foreL, -0.9, -0.35, -0.6); setA(r.armR, r.foreR, -0.9, 0.35, -0.6);
        r.legL.rotation.x = -0.75; r.legR.rotation.x = 0.35;
      } else if (a.chute) {   // hands up on the toggles, legs hanging
        setA(r.armL, r.foreL, -2.6, -0.35, -0.7); setA(r.armR, r.foreR, -2.6, 0.35, -0.7);
        r.legL.rotation.x = 0.12; r.legR.rotation.x = -0.05;
      } else {        // spread out, belly to the ground
        setA(r.armL, r.foreL, -0.35, -1.3, -0.5); setA(r.armR, r.foreR, -0.35, 1.3, -0.5);
        r.legL.rotation.x = 0.3; r.legR.rotation.x = 0.3;
      }
    }
    function updateChute(dt) {
      if (player.air && player.air.chute) {
        const k = Math.min(1, player.air.openT / 0.5);
        myChute.scale.set(0.2 + 0.8 * k, 0.4 + 0.6 * k, 0.2 + 0.8 * k);
        myChute.position.copy(player.pos);
        myChute.rotation.set(0, player.heading, 0);
      } else if (chuteFold > 0) {   // collapses after you land
        chuteFold += dt;
        myChute.position.y -= dt * 1.6;
        myChute.scale.y = Math.max(0.05, 1 - chuteFold);
        if (chuteFold > 1.4) { chuteFold = 0; myChute.visible = false; }
      } else myChute.visible = false;
    }
    function jumpOut() {
      const v = car, sp = v.vel.length();
      scene.attach(player.rig.g);
      player.attached = false; player.seat = 0; player.lean = 0; player.reach = 0;
      player.seq = { phase: "idle", t: 0 };
      session.mode = "foot";
      const d = v.doors && v.doors[0], side = d ? d.side : -1;
      vLocalToWorld(v, side * (v.halfW + (v.isBike ? 0.4 : 0.5)), d ? d.hingeZ - 0.45 : 0, player.pos);
      player.pos.y = v.pos.y + 0.35;
      if (d) d.target = 1;   // the door swings open as you go
      if (v.isBike) v.fallen = true;
      // you leave with the car's momentum plus a push away from the door, then tumble along the road
      const c = Math.cos(v.heading), s = Math.sin(v.heading), ox = c * side, oz = -s * side;
      const vx = v.vel.x * 0.9 + ox * 2.6, vz = v.vel.z * 0.9 + oz * 2.6;
      playerHurt(Math.max(0, sp - 7) * 1.25, player.pos.x - vx, player.pos.z - vz);
      player.down = 1.5 + Math.min(1.6, sp * 0.045);
      player.dvel.set(vx, 2.2 + sp * 0.05, vz);
      player.heading = Math.atan2(vx, vz);
      player.tilt = 0; player.vel.set(0, 0, 0); pl.onObj = null;
      for (let i = 0; i < 6; i++)
        spawnP(player.pos.x + rr2(-0.4, 0.4), 0.15, player.pos.z + rr2(-0.4, 0.4), vx * 0.2 + rr2(-1, 1), rr2(0.2, 0.9), vz * 0.2 + rr2(-1, 1), rr2(0.14, 0.26), 0.6, 0xb9a184);
      camShake = Math.max(camShake, 0.25);
    }
    function bailOff(v) {
      if (session.mode !== "drive" || car !== v) return;
      scene.attach(player.rig.g);
      player.attached = false;
      player.seat = 0; player.lean = 0; player.reach = 0;
      player.seq = { phase: "idle", t: 0 };
      session.mode = "foot";
      player.pos.copy(player.rig.g.position);
      player.pos.y = Math.max(player.pos.y, 0.3);
      v.fallen = true;
      knockPlayer(v.vel.x * 1.2, v.vel.z * 1.2, v.vel.length());
      v.vel.multiplyScalar(0.6);
      flash("BAILED!", "#ffb08a", 1.2);
    }

    /* =====================================================================
       AYAN AUTOS — drive in to repaint, change rims, add neon, tune the
       engine/brakes, fit nitro, repair, or store the car.
       ===================================================================== */
    const GARAGE = { x: -18, z: -115, slots: [[-35, -126], [-35, -119], [-35, -112], [-35, -105]] };
    {
      const gx0 = -29, gx1 = -9, gz0 = -125, gz1 = -105, H = 4.8;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a2633, roughness: 0.8 });
      const wall = (x, z, w, d) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
        m.position.set(x, H / 2, z);
        m.castShadow = true; m.receiveShadow = true;
        scene.add(m);
        addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H);
      };
      wall(gx0, (gz0 + gz1) / 2, 0.5, gz1 - gz0);            // back
      wall((gx0 + gx1) / 2, gz0, gx1 - gx0, 0.5);            // sides
      wall((gx0 + gx1) / 2, gz1, gx1 - gx0, 0.5);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(gx1 - gx0 + 0.6, 0.35, gz1 - gz0 + 0.6), wallMat);
      roof.position.set((gx0 + gx1) / 2, H + 0.17, (gz0 + gz1) / 2);
      roof.castShadow = true;
      scene.add(roof);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x3a3742, roughness: 0.35, metalness: 0.3 }));
      floor.position.set((gx0 + gx1) / 2, 0.03, (gz0 + gz1) / 2);
      floor.receiveShadow = true;
      scene.add(floor);
      // neon trim + ceiling light strips
      const neonA = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3fd2).multiplyScalar(2.2) });
      const neonB = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ee6d0).multiplyScalar(2.2) });
      const strip = (mat, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); };
      strip(neonA, gx0 + 0.3, 3.6, (gz0 + gz1) / 2, 0.05, 0.08, gz1 - gz0 - 1);
      strip(neonB, (gx0 + gx1) / 2, 3.6, gz0 + 0.3, gx1 - gx0 - 1, 0.08, 0.05);
      strip(neonB, (gx0 + gx1) / 2, 3.6, gz1 - 0.3, gx1 - gx0 - 1, 0.08, 0.05);
      const lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff4e0).multiplyScalar(1.8) });
      for (const z of [-121, -115, -109]) strip(lightMat, -19, H - 0.05, z, 14, 0.06, 0.4);
      // sign over the door
      const cv = document.createElement("canvas");
      cv.width = 1024; cv.height = 192;
      const g = cv.getContext("2d");
      g.fillStyle = "#120f1a"; g.fillRect(0, 0, 1024, 192);
      g.font = "italic 900 112px 'Segoe UI', Arial, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = "#ff3fd2"; g.shadowBlur = 28;
      g.fillStyle = "#ffd8f6"; g.fillText("AYAN AUTOS", 512, 100);
      const tx = new THREE.CanvasTexture(cv);
      tx.encoding = THREE.sRGBEncoding;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: tx }));
      sign.position.set(gx1 + 0.35, H + 1.6, (gz0 + gz1) / 2);
      sign.rotation.y = Math.PI / 2;
      scene.add(sign);
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.5, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x2ee6d0, transparent: true, opacity: 0.8 }));
      ring.position.set(GARAGE.x, 0.06, GARAGE.z);
      scene.add(ring);
      GARAGE.ring = ring;
      // storage bays with painted lines
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xe9e2cf, transparent: true, opacity: 0.7 });
      for (let k = 0; k <= 4; k++) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 0.15).rotateX(-Math.PI / 2), lineMat);
        l.position.set(-35, 0.04, -129.5 + k * 7);
        scene.add(l);
      }
    }
    const garage = { cd: 0, inRing: false };
    /* ---- STYLE STUDIO: walk in, stand on the ring, change your look (no PvP inside) ---- */
    const STYLE = { x: bcen(6), z: bcen(3) + 2 };
    {
      const X = STYLE.x, Z = STYLE.z, W = 18, D = 13, H = 5, door = 4.4;
      STYLE.x0 = X - W / 2; STYLE.x1 = X + W / 2; STYLE.z0 = Z - D / 2; STYLE.z1 = Z + D / 2;
      const wallM = new THREE.MeshStandardMaterial({ color: 0xf1e9f4, roughness: 0.6 });
      const accent = new THREE.MeshStandardMaterial({ color: 0x5a2a7a, roughness: 0.5, metalness: 0.2 });
      const wall = (x, z, w, d, mat = wallM) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), mat); m.position.set(x, H / 2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H); };
      wall(X, Z - D / 2, W, 0.4);                                   // back
      wall(X - W / 2, Z, 0.4, D); wall(X + W / 2, Z, 0.4, D);       // sides
      const seg = (W - door) / 2;                                    // front, with the doorway facing Ayan Autos
      wall(X - W / 2 + seg / 2, Z + D / 2, seg, 0.4, accent); wall(X + W / 2 - seg / 2, Z + D / 2, seg, 0.4, accent);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(door + 0.2, 1.1, 0.45), accent); lintel.position.set(X, H - 0.55, Z + D / 2); scene.add(lintel);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.35, D + 0.6), accent); roof.position.set(X, H + 0.17, Z); roof.castShadow = true; scene.add(roof);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, D - 0.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd9cfc2, roughness: 0.3, metalness: 0.1 }));
      floor.position.set(X, 0.035, Z); floor.receiveShadow = true; scene.add(floor);
      // mirrors, clothes rails, a bench, soft ceiling lights
      const mirror = new THREE.MeshStandardMaterial({ color: 0xcfe0ee, metalness: 1, roughness: 0.04, envMapIntensity: 1.5 });
      for (const sx of [-4.5, 0, 4.5]) { const m = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3, 0.06), mirror); m.position.set(X + sx, 1.9, Z - D / 2 + 0.25); scene.add(m); }
      const railM = new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.25 });
      const cloth = [0xc23b3b, 0x2f5fa8, 0xe8e2d6, 0x2e2f36, 0x3d7a4f, 0xd9a03a, 0x7a4fa8, 0xff4fd8];
      for (const sx of [-1, 1]) {
        const rx = X + sx * (W / 2 - 1.1);
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, D - 4, 8).rotateX(Math.PI / 2), railM); bar.position.set(rx, 1.75, Z); scene.add(bar);
        for (let k = 0; k < 9; k++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.12), new THREE.MeshStandardMaterial({ color: cloth[(k + (sx > 0 ? 3 : 0)) % cloth.length], roughness: 0.9 })); c.position.set(rx, 1.25, Z - (D - 5) / 2 + k * ((D - 5) / 8)); scene.add(c); }
        addCollider(rx - 0.35, rx + 0.35, Z - (D - 4) / 2, Z + (D - 4) / 2, 2);
      }
      const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2e6).multiplyScalar(1.7) });
      for (const sz of [-3, 0, 3]) { const l = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 0.5), lamp); l.position.set(X, H - 0.05, Z + sz); scene.add(l); }
      // the changing spot
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe7a8ff, transparent: true, opacity: 0.85 }));
      ring.position.set(X, 0.05, Z - 1); scene.add(ring); STYLE.ring = ring; STYLE.rz = Z - 1;
      // sign over the doorway
      const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 192;
      const g = cv.getContext("2d"); g.fillStyle = "#1a0f22"; g.fillRect(0, 0, 1024, 192);
      g.font = "italic 900 104px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.shadowColor = "#e7a8ff"; g.shadowBlur = 26; g.fillStyle = "#fbe8ff"; g.fillText("STYLE STUDIO", 512, 100);
      const tx = new THREE.CanvasTexture(cv); tx.encoding = THREE.sRGBEncoding;
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), new THREE.MeshBasicMaterial({ map: tx }));
      sign.position.set(X, H + 1.3, Z + D / 2 + 0.3); scene.add(sign);
      // a little plaza with trees around it
      for (const [ox, oz] of [[-13, 10], [13, 10], [-13, -10], [13, -10]]) addTree(X + ox, Z + oz, 1.1);
    }
    const inStyle = (x, z) => x > STYLE.x0 && x < STYLE.x1 && z > STYLE.z0 && z < STYLE.z1;
    const nearStyleRing = () => session.mode === "foot" && !player.air && Math.hypot(player.pos.x - STYLE.x, player.pos.z - STYLE.rz) < 1.8;
    let styleOpen = false;
    function openStyle() {
      if (document.pointerLockElement && document.exitPointerLock) { unlockQuiet = true; document.exitPointerLock(); }
      styleOpen = true; player.vel.set(0, 0, 0);
      for (const k in keys) keys[k] = false;
      mouse.l = mouse.r = false;
      setStyleUI(true);
    }
    function closeStyle() { if (!styleOpen) return; styleOpen = false; setStyleUI(false); }
    styleApi.current = { close: closeStyle };
    const PAINTS = [0x17c3b2, 0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8, 0xff4fd8, 0x7cff3a];
    const RIMS = [0xb9bdc6, 0x1a1a1e, 0xd4a537, 0x2ee6d0, 0xc81e1e];
    const NEONS = [null, 0xff3fd2, 0x2ee6d0, 0x3a7bff, 0x7cff3a, 0xffb020];
    function garageState() {
      const v = car;
      return {
        open: session.mode === "garage", name: v.name || "Car", health: Math.round(v.wreck ? 0 : v.health),
        paint: v.col, rim: v.mods.rim ?? RIMS[0], neon: v.mods.neon ?? null,
        engine: v.mods.engine, brakes: v.mods.brakes, nitro: v.mods.nitro,
        stored: vehicles.filter((o) => o.stored).length, isStored: !!v.stored, own: v === ownCar,
      };
    }
    function openGarage() {
      if (document.pointerLockElement && document.exitPointerLock) { unlockQuiet = true; document.exitPointerLock(); }
      session.mode = "garage";
      car.vel.set(0, 0, 0);
      garage.cd = 1;
      setGarageUI(garageState());
    }
    function closeGarage() {
      if (session.mode !== "garage") return;
      session.mode = "drive";
      garage.inRing = true;      // must roll out of the ring before it opens again
      setGarageUI(null);
    }
    garageApi.current = {
      paint(c) { car.col = c; car.baseCol.setHex(c); car.paint.color.copy(car.baseCol).multiplyScalar(0.45 + 0.55 * car.health / 100); setGarageUI(garageState()); },
      rim(c) { car.mods.rim = c; car.hubMat.color.setHex(c); car.hubMat.emissive.setHex(c === 0x2ee6d0 ? 0x0e5a52 : 0x000000); setGarageUI(garageState()); },
      neon(c) { setNeon(car, c); setGarageUI(garageState()); },
      engine(l) { car.mods.engine = l; applyMods(car); setGarageUI(garageState()); },
      brakes(l) { car.mods.brakes = l; applyMods(car); setGarageUI(garageState()); },
      nitro(on) { car.mods.nitro = on; car.nitroFuel = 1; setGarageUI(garageState()); },
      repair() { repairVehicle(car); setGarageUI(garageState()); },
      store() {
        if (car.stored || car === ownCar) return;
        const used = vehicles.filter((o) => o.stored).map((o) => o.slot);
        const slot = [0, 1, 2, 3].find((s) => !used.includes(s));
        if (slot === undefined) { flash("GARAGE FULL", "#ff6b5c", 1.4); return; }
        const v = car;
        v.stored = true; v.owned = true; v.slot = slot;
        closeGarage();
        // park it in its bay and put you on foot by the door
        scene.attach(player.rig.g);
        player.attached = false; player.seat = 0; player.lean = 0; player.reach = 0;
        player.seq = { phase: "idle", t: 0 };
        session.mode = "foot";
        const [sx, sz] = GARAGE.slots[slot];
        v.pos.set(sx, 0, sz); v.heading = 0; v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false;
        v.group.position.copy(v.pos); v.group.rotation.y = 0;
        player.pos.set(-7, 0, -115); player.heading = Math.PI / 2;
        if (fadeRef.current) {
          fadeRef.current.style.transition = "none"; fadeRef.current.style.opacity = "1";
          requestAnimationFrame(() => { if (fadeRef.current) { fadeRef.current.style.transition = "opacity 0.9s"; fadeRef.current.style.opacity = "0"; } });
        }
        flash("STORED IN BAY " + (slot + 1), "#2ee6d0", 1.6);
      },
      close: () => closeGarage(),
    };
    function updateGarage(dt) {
      garage.cd -= dt;
      GARAGE.ring.material.opacity = 0.5 + 0.3 * Math.sin(simNow * 3);
      if (session.mode !== "drive" || car.wreck) return;
      const inside = Math.hypot(car.pos.x - GARAGE.x, car.pos.z - GARAGE.z) < 3.3;
      if (!inside) { garage.inRing = false; return; }
      if (garage.inRing || garage.cd > 0 || car.vel.length() > 4) return;
      if (law.stars > 0) { if (garage.cd <= -2) { flash("LOSE THE COPS FIRST", "#ff6b5c", 1.4); garage.cd = 2; } return; }
      openGarage();
    }


    /* =====================================================================
       COMBAT — health + armour, fists and three guns, real ray hits against
       people, vehicles and buildings. Some pedestrians fight back (a few are
       armed); police open fire from two stars.
       ===================================================================== */
    const WEAPONS = [
      { id: "fists", name: "FISTS", melee: true },
      { id: "bat", name: "BASEBALL BAT", melee: true },
      { id: "pistol", name: "PISTOL", dmg: 34, rate: 3.4, mag: 12, spread: 0.012, range: 75, pellets: 1, auto: false, reload: 1.3, kick: 0.28, shake: 0.05 },
      { id: "revolver", name: "REVOLVER", dmg: 72, rate: 1.5, mag: 6, spread: 0.007, range: 90, pellets: 1, auto: false, reload: 2.2, kick: 0.6, shake: 0.12 },
      { id: "smg", name: "SMG", dmg: 17, rate: 11, mag: 30, spread: 0.032, range: 60, pellets: 1, auto: true, reload: 1.8, kick: 0.15, shake: 0.03 },
      { id: "rifle", name: "ASSAULT RIFLE", dmg: 27, rate: 8.5, mag: 30, spread: 0.014, range: 120, pellets: 1, auto: true, reload: 2.1, kick: 0.2, shake: 0.045, long: true },
      { id: "shotgun", name: "SHOTGUN", dmg: 13, rate: 1.1, mag: 6, spread: 0.085, range: 30, pellets: 8, auto: false, reload: 2.4, kick: 0.5, shake: 0.18, long: true },
      { id: "sniper", name: "SNIPER RIFLE", dmg: 130, rate: 0.75, mag: 5, spread: 0.0015, range: 240, pellets: 1, auto: false, reload: 2.8, kick: 0.8, shake: 0.2, long: true },
      { id: "rpg", name: "ROCKET LAUNCHER", dmg: 0, rate: 0.9, mag: 1, spread: 0.002, range: 220, pellets: 1, auto: false, reload: 2.2, kick: 1.3, shake: 0.45, long: true, rocket: true },
    ];
    const WI = Object.fromEntries(WEAPONS.map((w, i) => [w.id, i]));
    const pl = {
      hp: 100, armor: 0, hurtT: 9, flash: 0, wi: WI.pistol, cool: 0, reloadT: 0, aimT: 0, recoil: 0,
      // you start with fists and a loaded pistol in hand
      inv: Object.fromEntries(WEAPONS.map((w) => [w.id, { owned: w.id !== "revolver" && w.id !== "sniper", mag: 0, res: 0 }])),
      lock: null, lockHold: 0, lockGone: 0, manualT: 0, hitMark: 0,
      atk: null, atkId: 0, combo: 0, comboT: 0, queued: false, block: false, guardT: 0,
      dodgeT: 0, dodgeCD: 0, dvx: 0, dvz: 0, hbPrev: false,
      react: 0, reactKind: "head", reactSide: 1, kbx: 0, kbz: 0,
      stam: 1, stamT: 0, sprint: false, recoilCam: 0, recoilSide: 0,
    };
    const mouse = { x: 0, y: 0, l: false, r: false, in: false };
    let camYaw = 0, hitStop = 0, lastBrawlAtk = -9, combatCam = 0;
    // mouse-look camera (click the game to capture the mouse; Esc releases it)
    let camPitch = 0.05, carCamOff = 0, lastMouseLook = -9, mouseLocked = false, unlockQuiet = false, wheelVec = { x: 0, y: 0 };
    const mouseLook = () => mouseLocked && cfgRef.current.mouseCam;
    // GTA-style camera: V cycles distance / first person, hold C to look back, LMB steers with the mouse,
    // sniper scope zooms with the wheel, F2 free camera
    let adsWas = false, adsSince = 0;
    const _orb = new THREE.Vector3();
    let camDist = 1, lookBack = false, lookBackWas = false, mouseSteer = 0, mousePitchIn = 0, lastSteerT = -9, scoped = false, scopeFov = 22;
    const freeCam = { on: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60, keys: {} };
    const _fcD = new THREE.Vector3();
    function toggleFreeCam() {
      freeCam.on = !freeCam.on;
      if (freeCam.on) {
        freeCam.pos.copy(camera.position);
        camera.getWorldDirection(_fcD);
        freeCam.yaw = Math.atan2(_fcD.x, _fcD.z); freeCam.pitch = Math.asin(THREE.MathUtils.clamp(-_fcD.y, -1, 1));
        freeCam.fov = Math.max(45, camera.fov); freeCam.keys = {};
        for (const k in keys) keys[k] = false;
        mouse.l = false; mouse.r = false;
      }
      setFreeCamOn(freeCam.on);
    }
    function updateFreeCam(dt) {
      const K = freeCam.keys, sp = (K.ShiftLeft || K.ShiftRight ? 32 : 10) * dt;
      const cp = Math.cos(freeCam.pitch);
      _fcD.set(Math.sin(freeCam.yaw) * cp, -Math.sin(freeCam.pitch), Math.cos(freeCam.yaw) * cp);
      const rx = -Math.cos(freeCam.yaw), rz = Math.sin(freeCam.yaw);
      const f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), r = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0), u = (K.KeyE ? 1 : 0) - (K.KeyQ ? 1 : 0);
      freeCam.pos.addScaledVector(_fcD, f * sp);
      freeCam.pos.x += -rx * r * sp; freeCam.pos.z += -rz * r * sp;
      freeCam.pos.y = Math.max(0.3, freeCam.pos.y + u * sp);
      if (K.KeyZ) freeCam.fov = Math.max(12, freeCam.fov - 40 * dt);   // zoom in
      if (K.KeyC) freeCam.fov = Math.min(95, freeCam.fov + 40 * dt);   // zoom out
      camState.pos.copy(freeCam.pos);
      camState.look.copy(freeCam.pos).add(_fcD);
      camera.position.copy(freeCam.pos);
      camera.lookAt(camState.look);
      skyDome.position.copy(camera.position);
      camera.fov = freeCam.fov; camera.updateProjectionMatrix();
    }
    const curW = () => WEAPONS[pl.wi];
    let god = false, cheatBuf = "";
    const godOn = () => god && !(race && race.phase !== "left") && !(session.mode === "drive" && car.racing);
    const buzzed = [];
    function buzzer() {
      if ((race && race.phase !== "left") || session.mode !== "foot" || onTrackPos(player.pos.x - TO.x, player.pos.z - TO.z)) return;
      const v = buildHeli([0x1d2a44, 0x8a1d1d, 0x2b2b30, 0xe6e6e3][buzzed.length % 4]);
      // first open patch (rotor clear of walls, poles and cars): ahead, then the sides, then behind
      const clear = (x, z) => !nearColliders(x, z, 6).some((c) => c.h > player.pos.y + 0.4 && x > c.x0 - 5 && x < c.x1 + 5 && z > c.z0 - 5 && z < c.z1 + 5) &&
        !vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 5) && !traffic.some((t) => t.mode !== "off" && Math.hypot(t.pos.x - x, t.pos.z - z) < 4);
      let x = player.pos.x + Math.sin(player.heading) * 8, z = player.pos.z + Math.cos(player.heading) * 8;
      search: for (const dist of [8, 11, 14, 18])
        for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) {
          const a = player.heading + da, cx = player.pos.x + Math.sin(a) * dist, cz = player.pos.z + Math.cos(a) * dist;
          if (clear(cx, cz)) { x = cx; z = cz; break search; }
        }
      v.pos.set(x, landHeightAt(x, z, player.pos.y + 1), z); v.heading = player.heading;
      v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      v.buzz = true;
      buzzed.push(v);
      while (buzzed.length > 2) { const o = buzzed.shift(); if (o !== car || session.mode === "foot") disposeVehicle(o); }
    }
    // helicopter pilot weapons (picked from the wheel like any other)
    const HELI_W = [{ id: "hminigun", name: "MINIGUN" }, { id: "hmissile", name: "HOMING MISSILES" }];
    const hw = { sel: 0, cool: 0, spin: 0, cand: null, candY: 0, lockT: 0, lock: null, lockY: 0, side: 1 };
    let wheelHeli = false;
    // starting kit: bat, pistol, SMG, rifle and shotgun with plenty of ammo (revolver + sniper are out in the city)
    const START_AMMO = { pistol: 120, smg: 210, rifle: 180, shotgun: 36, rpg: 24 };
    for (const w of WEAPONS) if (START_AMMO[w.id]) { pl.inv[w.id].mag = w.mag; pl.inv[w.id].res = START_AMMO[w.id]; }

    // ---- weapon models (built along the forearm: barrel toward local -y, top of the gun toward +z)
    const gunMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.7, roughness: 0.35 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.55 });
    function buildWeapon(w, mat, wood) {
      const g = new THREE.Group();
      const B = (sx, sy, sz, x, y, z, m = mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); g.add(b); };
      const C = (r0, r1, len, x, y, z, m = mat) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 10), m); c.position.set(x, y, z); g.add(c); };
      let tip = -0.2;
      switch (w.id) {
        case "bat": C(0.046, 0.024, 0.84, 0, -0.38, 0.0, wood); C(0.027, 0.027, 0.12, 0, 0.05, 0, mat); tip = -0.8; break;
        case "pistol": B(0.06, 0.21, 0.085, 0, -0.07, 0.055); B(0.055, 0.06, 0.15, 0, 0, -0.03); tip = -0.18; break;
        case "revolver": C(0.018, 0.018, 0.2, 0, -0.17, 0.075); C(0.042, 0.042, 0.075, 0, -0.04, 0.055); B(0.05, 0.07, 0.15, 0, 0.01, -0.03, wood); tip = -0.27; break;
        case "smg": B(0.06, 0.32, 0.09, 0, -0.1, 0.055); B(0.04, 0.06, 0.17, 0, -0.1, -0.07); C(0.014, 0.014, 0.1, 0, -0.31, 0.07); B(0.05, 0.06, 0.13, 0, 0, -0.03); tip = -0.36; break;
        case "rifle": B(0.06, 0.42, 0.1, 0, -0.13, 0.06); C(0.016, 0.016, 0.28, 0, -0.48, 0.075); B(0.045, 0.07, 0.17, 0, -0.17, -0.06);
          B(0.05, 0.24, 0.09, 0, 0.18, 0.045); B(0.05, 0.06, 0.13, 0, 0, -0.03); B(0.025, 0.1, 0.04, 0, -0.12, 0.13); tip = -0.62; break;
        case "shotgun": C(0.026, 0.026, 0.62, 0, -0.32, 0.075); B(0.065, 0.16, 0.07, 0, -0.3, 0.025, wood); B(0.06, 0.2, 0.09, 0, -0.03, 0.06);
          B(0.055, 0.26, 0.1, 0, 0.2, 0.035, wood); tip = -0.63; break;
        case "sniper": B(0.055, 0.42, 0.09, 0, -0.12, 0.055); C(0.015, 0.015, 0.5, 0, -0.57, 0.065); C(0.032, 0.032, 0.24, 0, -0.13, 0.15);
          B(0.05, 0.3, 0.1, 0, 0.2, 0.035); B(0.04, 0.05, 0.12, 0, -0.08, -0.06); B(0.05, 0.06, 0.13, 0, 0, -0.03); tip = -0.82; break;
        case "rpg": {
          const olive = new THREE.MeshStandardMaterial({ color: 0x4a5634, roughness: 0.6, metalness: 0.3 });
          C(0.06, 0.06, 1.05, 0, -0.32, 0.1, olive);                          // the tube
          C(0.075, 0.06, 0.14, 0, 0.2, 0.1, olive);                          // rear flare
          C(0.075, 0.075, 0.08, 0, -0.84, 0.1, mat);                         // muzzle ring
          const head = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x6b6f3a, roughness: 0.5 }));
          head.rotation.x = Math.PI; head.position.set(0, -0.98, 0.1); g.add(head);   // a rocket loaded, warhead out
          B(0.05, 0.12, 0.06, 0, -0.02, 0.03); B(0.05, 0.11, 0.06, 0, -0.32, 0.02);   // grips
          B(0.04, 0.08, 0.1, 0, -0.2, 0.19);                                  // sight
          g.userData.warhead = head;
          tip = -1.05; break;
        }
        default: break;
      }
      const muzzle = new THREE.Object3D();
      muzzle.position.set(0, tip, 0.07);
      g.add(muzzle);
      g.userData.muzzle = muzzle;
      return g;
    }
    const gunGroup = new THREE.Group();
    gunGroup.position.y = -0.25;   // in the left hand
    player.rig.foreL.add(gunGroup);
    const gunModels = WEAPONS.map((w) => {
      if (w.id === "fists") return null;
      const g = buildWeapon(w, gunMat, woodMat);
      g.visible = false;
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      gunGroup.add(g);
      return g;
    });

    // ---- effects: tracers, muzzle flashes, hit markers
    const TRACERS = 40;
    const trPos = new Float32Array(TRACERS * 6);
    const trGeo = new THREE.BufferGeometry();
    trGeo.setAttribute("position", new THREE.BufferAttribute(trPos, 3).setUsage(THREE.DynamicDrawUsage));
    const trMat = new THREE.LineBasicMaterial({ color: new THREE.Color(1.8, 1.5, 0.9), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    const trLines = new THREE.LineSegments(trGeo, trMat);
    trLines.frustumCulled = false;
    scene.add(trLines);
    const trLife = new Float32Array(TRACERS);
    let trHead = 0;
    function addTracer(a, b, fromNet) {
      if (!fromNet && online() && netShots.length < 60)
        netShots.push(Math.round(a.x * 10) / 10, Math.round(a.y * 10) / 10, Math.round(a.z * 10) / 10, Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, Math.round(b.z * 10) / 10);
      const k = trHead; trHead = (trHead + 1) % TRACERS;
      // only the leading third of the path, like a real streak
      trPos.set([a.x + (b.x - a.x) * 0.55, a.y + (b.y - a.y) * 0.55, a.z + (b.z - a.z) * 0.55, b.x, b.y, b.z], k * 6);
      trLife[k] = 0.07;
    }
    const flashGeo = new THREE.SphereGeometry(0.16, 8, 6);
    const flashes = [];
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.9), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.visible = false; m.userData.t = 0;
      scene.add(m);
      flashes.push(m);
    }
    let flHead = 0;
    // spent casings: eject, spin, bounce and settle
    const CAS = 40;
    const casMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.032, 6), new THREE.MeshStandardMaterial({ color: 0xd9a63a, metalness: 0.85, roughness: 0.3 }), CAS);
    casMesh.frustumCulled = false; casMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(casMesh);
    const cas = [];
    for (let i = 0; i < CAS; i++) { cas.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), life: 0, s: 1 }); casMesh.setMatrixAt(i, zeroM); }
    let casHead = 0;
    const _cq = new THREE.Quaternion(), _cm = new THREE.Matrix4(), _cs = new THREE.Vector3();
    function ejectCasing(x, y, z, rx, rz, big) {
      const c = cas[casHead]; casHead = (casHead + 1) % CAS;
      c.p.set(x, y, z);
      c.v.set(rx * rr2(1.6, 2.6) + rr2(-0.4, 0.4), rr2(1.8, 3), rz * rr2(1.6, 2.6) + rr2(-0.4, 0.4));
      c.w.set(rr2(-20, 20), rr2(-20, 20), rr2(-20, 20)); c.life = 3.5; c.s = big ? 2.2 : 1;
      casMesh.setColorAt(casHead, _c.setHex(big ? 0xb3261e : 0xd9a63a));
      if (casMesh.instanceColor) casMesh.instanceColor.needsUpdate = true;
    }
    function updateCasings(dt) {
      for (let i = 0; i < CAS; i++) {
        const c = cas[i];
        if (c.life <= 0) continue;
        c.life -= dt;
        if (c.life <= 0) { casMesh.setMatrixAt(i, zeroM); continue; }
        c.v.y -= 9.8 * dt;
        c.p.addScaledVector(c.v, dt);
        const g = landHeightAt(c.p.x, c.p.z, c.p.y + 0.1) + 0.008;
        if (c.p.y < g) {   // bounce, then roll to a stop
          c.p.y = g;
          if (c.v.y < -0.6) { c.v.y = -c.v.y * 0.32; c.v.x *= 0.55; c.v.z *= 0.55; c.w.multiplyScalar(0.5); }
          else { c.v.set(c.v.x * 0.9, 0, c.v.z * 0.9); c.w.multiplyScalar(0.85); }
        }
        c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
        _cs.setScalar(c.s);
        casMesh.setMatrixAt(i, _cm.compose(c.p, _cq.setFromEuler(c.r), _cs));
      }
      casMesh.instanceMatrix.needsUpdate = true;
    }
    // bullet holes on walls and the street
    const HOLES = 90;
    const holeTex = (() => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 64;
      const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      gr.addColorStop(0, "rgba(8,8,10,1)"); gr.addColorStop(0.3, "rgba(20,18,18,0.9)"); gr.addColorStop(0.55, "rgba(60,55,50,0.45)"); gr.addColorStop(1, "rgba(60,55,50,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(cv);
    })();
    const holeMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.16),
      new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), HOLES);
    holeMesh.frustumCulled = false; scene.add(holeMesh);
    for (let i = 0; i < HOLES; i++) holeMesh.setMatrixAt(i, zeroM);
    let holeHead = 0;
    const _hn = new THREE.Vector3(), _hz = new THREE.Vector3(0, 0, 1), _hp = new THREE.Vector3();
    function bulletHole(h, d) {
      if (h.kind === "ground") _hn.set(0, 1, 0);
      else if (h.kind === "wall") {   // which face of the box did it hit?
        const c = h.obj, P = h.point;
        const ds = [[P.x - c.x0, -1, 0], [c.x1 - P.x, 1, 0], [P.z - c.z0, 0, -1], [c.z1 - P.z, 0, 1], [Math.abs(c.h - P.y), 0, 0]];
        ds.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
        if (ds[0].length === 3 && ds[0][1] === 0 && ds[0][2] === 0) _hn.set(0, 1, 0); else _hn.set(ds[0][1], 0, ds[0][2]);
      } else return;
      _hp.copy(h.point).addScaledVector(_hn, 0.012);
      _cq.setFromUnitVectors(_hz, _hn);
      _cs.setScalar(rr2(0.7, 1.2));
      holeMesh.setMatrixAt(holeHead, _cm.compose(_hp, _cq, _cs));
      holeHead = (holeHead + 1) % HOLES;
      holeMesh.instanceMatrix.needsUpdate = true;
    }
    // the muzzle lights up its surroundings for a frame or two
    const muzzleLight = new THREE.PointLight(0xffb060, 0, 9, 2);
    scene.add(muzzleLight);
    let muzzleT = 0;
    function muzzleFlash(p, big) {
      muzzleLight.position.copy(p); muzzleLight.intensity = big ? 5 : 3.2; muzzleT = 0.05;
      const m = flashes[flHead]; flHead = (flHead + 1) % flashes.length;
      m.position.copy(p); m.scale.setScalar(big ? 1.6 : 1); m.visible = true; m.userData.t = 0.05;
    }
    function updateFx(dt) {
      for (let k = 0; k < TRACERS; k++) {
        if (trLife[k] <= 0) continue;
        trLife[k] -= dt;
        if (trLife[k] <= 0) trPos.fill(0, k * 6, k * 6 + 6);
      }
      trGeo.attributes.position.needsUpdate = true;
      for (const m of flashes) if (m.visible) { m.userData.t -= dt; if (m.userData.t <= 0) m.visible = false; }
      muzzleT -= dt; if (muzzleT <= 0) muzzleLight.intensity = 0;
      updateCasings(dt);
    }

    // ---- ray tests
    function raySphere(o, d, cx, cy, cz, r) {
      const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
      const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r;
      const disc = b * b - c;
      if (disc < 0) return Infinity;
      const s = Math.sqrt(disc);
      const t = -b - s;
      return t > 0 ? t : -b + s > 0 ? 0.001 : Infinity;
    }
    function rayBox(o, d, x, z, h, hw, y0, y1, hl) {   // oriented box, yaw h
      const c = Math.cos(h), s = Math.sin(h);
      const dx = o.x - x, dz = o.z - z;
      const lo = [dx * c - dz * s, o.y, dx * s + dz * c];
      const ld = [d.x * c - d.z * s, d.y, d.x * s + d.z * c];
      const mn = [-hw, y0, -hl], mx = [hw, y1, hl];
      let t0 = 0, t1 = Infinity;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(ld[i]) < 1e-8) { if (lo[i] < mn[i] || lo[i] > mx[i]) return Infinity; continue; }
        let a = (mn[i] - lo[i]) / ld[i], b = (mx[i] - lo[i]) / ld[i];
        if (a > b) { const q = a; a = b; b = q; }
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) return Infinity;
      }
      return t0 > 0 ? t0 : 0.001;
    }
    function personHit(o, d, pos, down) {
      if (down) return raySphere(o, d, pos.x, pos.y + 0.25, pos.z, 0.55);
      return Math.min(raySphere(o, d, pos.x, pos.y + 0.6, pos.z, 0.33), raySphere(o, d, pos.x, pos.y + 1.25, pos.z, 0.36),
        raySphere(o, d, pos.x, pos.y + 1.68, pos.z, 0.17));
    }
    const _rh = { kind: null, obj: null, t: 0, point: new THREE.Vector3() };
    // first thing a ray hits: person, player, vehicle, traffic car, building or ground
    function rayHit(o, d, maxD, shooter, skipVeh) {
      let best = maxD, kind = null, obj = null;
      for (const p of peds) {
        if (p === shooter || p.seat > 0) continue;
        if (Math.abs(p.pos.x - o.x) > maxD || Math.abs(p.pos.z - o.z) > maxD) continue;
        const t = personHit(o, d, p.pos, p.state === "down");
        if (t < best) { best = t; kind = "ped"; obj = p; }
      }
      if (shooter !== "player" && session.mode === "foot") {
        const t = personHit(o, d, player.pos, player.down > 0);
        if (t < best) { best = t; kind = "player"; obj = player; }
      }
      for (const v of remoteVehs.length ? vehicles.concat(remoteVehs) : vehicles) {
        if (v === skipVeh) continue;
        const t = rayBox(o, d, v.pos.x, v.pos.z, v.heading, v.halfW, v.pos.y, v.pos.y + v.bodyY + (v.isBike ? 0.5 : v.isHeli ? 1.6 : 0.95), v.halfL);
        if (t < best) { best = t; kind = "veh"; obj = v; }
      }
      for (const p of remoteTargets) {
        if (Math.abs(p.pos.x - o.x) > maxD || Math.abs(p.pos.z - o.z) > maxD) continue;
        const t = personHit(o, d, p.pos, p.state === "down");
        if (t < best) { best = t; kind = "ped"; obj = p; }
      }
      for (const tr of traffic) {
        if (tr.mode === "off") continue;
        if (Math.abs(tr.pos.x - o.x) > maxD + 6 || Math.abs(tr.pos.z - o.z) > maxD + 6) continue;
        const b = tr.type.body, u = tr.type.up;
        const t = rayBox(o, d, tr.pos.x, tr.pos.z, tr.heading, b[0] / 2, 0, Math.max(b[3] + b[1] / 2, u[3] + u[1] / 2), b[2] / 2);
        if (t < best) { best = t; kind = "traffic"; obj = tr; }
      }
      // buildings / props: march the ray through the collider grid
      const flat = Math.hypot(d.x, d.z);
      if (flat > 1e-4) {
        for (let s = 0; s < best * flat; s += 2.5) {
          const x = o.x + (d.x / flat) * s, z = o.z + (d.z / flat) * s;
          for (const c of nearColliders(x, z, 2.6)) {
            let t0 = 0, t1 = best;
            if (Math.abs(d.x) > 1e-8) { let a = (c.x0 - o.x) / d.x, b = (c.x1 - o.x) / d.x; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
            else if (o.x < c.x0 || o.x > c.x1) continue;
            if (Math.abs(d.z) > 1e-8) { let a = (c.z0 - o.z) / d.z, b = (c.z1 - o.z) / d.z; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
            else if (o.z < c.z0 || o.z > c.z1) continue;
            if (t0 <= t1 && t0 > 0 && t0 < best && o.y + d.y * t0 < c.h) { best = t0; kind = "wall"; obj = c; }
          }
          if (kind === "wall" && s > best * flat) break;
        }
      }
      if (d.y < -1e-4) { const t = -o.y / d.y; if (t > 0 && t < best) { best = t; kind = "ground"; obj = null; } }
      _rh.kind = kind; _rh.obj = obj; _rh.t = best;
      _rh.point.copy(o).addScaledVector(d, best);
      return _rh;
    }

    // ---- damage to the player
    function playerHurt(amt, fx, fz) {
      if (session.mode === "drive" && car.racing) return;
      if (overlayT > 0 || amt <= 0) return;
      if (godOn()) amt /= 3;
      const absorbed = Math.min(pl.armor, amt * 0.65);
      pl.armor -= absorbed;
      pl.hp -= amt - absorbed;
      pl.hurtT = 0;
      pl.flash = Math.min(1, pl.flash + amt / 35);
      if (pl.react < 0.12) { pl.react = 0.3; pl.reactKind = amt > 14 ? "head" : "body"; pl.reactSide = Math.random() < 0.5 ? 1 : -1; }
      if (pl.hp <= 0) { pl.hp = 0; wasted(); }
    }
    // ---- reactions
    function provoke(p) {
      if (p.seat > 0 || p.worker || p.state === "down" || p.state === "getup") return;
      if (p.cop) { p.angry = true; if (law.stars > 0) p.state = "cop"; return; }
      p.mad = 12;
      if (p.fighter) { if (p.state !== "fight") { p.state = "fight"; p.fightT = 0; p.fs = "approach"; } }
      else scarePed(p, p.pos.x - player.pos.x, p.pos.z - player.pos.z, rr2(4, 7));
    }
    function hitPed(p, dmg, dx, dz, byPlayer) {
      if (p.remote && p.pvp) {   // another player: their game takes the hit
        netDirect(p.peer.id, { k: "pvp", d: Math.round(dmg), dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100 });
        for (let i = 0; i < 3; i++) spawnP(p.pos.x, p.pos.y + 1.2, p.pos.z, dx * 2 + rr2(-1, 1), rr2(0.5, 1.8), dz * 2 + rr2(-1, 1), rr2(0.08, 0.16), 0.35, 0x7a1414);
        return;
      }
      if (p.remote) {   // one of a friend's officers: their game takes the hit
        netDirect(p.peer.id, { k: "cophit", i: p.idx, d: Math.round(dmg), dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100 });
        for (let i = 0; i < 3; i++) spawnP(p.pos.x, 1.2, p.pos.z, dx * 2 + rr2(-1, 1), rr2(0.5, 1.8), dz * 2 + rr2(-1, 1), rr2(0.08, 0.16), 0.35, 0x7a1414);
        if (byPlayer) crime("ramcop", true);   // you attacked an officer right in front of them
        return;
      }
      if (p.state === "down" && p.ko) return;
      p.hp -= dmg;
      p.flinch = 0.25;
      p.react = 0.32; p.reactKind = Math.random() < 0.3 ? "head" : "body"; p.reactSide = Math.random() < 0.5 ? 1 : -1;
      const kb = Math.min(3, 0.8 + dmg * 0.035); p.kbx = dx * kb; p.kbz = dz * kb;   // bigger guns shove harder
      for (let i = 0; i < 4; i++)
        spawnP(p.pos.x, 1.2, p.pos.z, dx * 2 + rr2(-1, 1), rr2(0.5, 1.8), dz * 2 + rr2(-1, 1), rr2(0.08, 0.16), 0.35, 0x7a1414);
      if (p.hp <= 0) {
        knockPed(p, dx * 4, dz * 4, 14);   // > 13 => knocked out cold, an ambulance will come
        p.ko = true; p.koT = 0;
        if (byPlayer) crime(p.cop ? "copkill" : "hitped");
      } else {
        if (byPlayer) crime(p.cop ? "ramcop" : "hitped");
        provoke(p);
      }
    }
    function applyHit(h, dmg, dir, byPlayer) {
      if (byPlayer && godOn()) dmg *= 2;
      if (h.kind === "ped" && h.obj.state !== "down" && h.point.y - h.obj.pos.y > 1.53) {   // headshot
        for (let i = 0; i < 10; i++) spawnP(h.point.x, h.point.y, h.point.z, dir.x * 3 + rr2(-1.5, 1.5), rr2(0.5, 2.5), dir.z * 3 + rr2(-1.5, 1.5), rr2(0.08, 0.18), 0.5, 0x8a1010);
        if (byPlayer) { flash("HEADSHOT", "#ff6b5c", 0.8); pl.hitMark = 0.25; }
        dmg = 1000;
      }
      if (h.kind === "ped") hitPed(h.obj, dmg, dir.x, dir.z, byPlayer);
      else if (h.kind === "player") playerHurt(dmg, h.point.x, h.point.z);
      else if (h.kind === "veh" && h.obj.raceSkinOn && raceShot(h.obj, h.point)) { /* tyres / bodywork on the raceway */ }
      else if (h.kind === "veh") {
        damageVehicle(h.obj, dmg * 0.04, h.point.x, h.point.z, byPlayer);
        spawnP(h.point.x, h.point.y, h.point.z, rr2(-2, 2), rr2(1, 3), rr2(-2, 2), 0.08, 0.2, 0xffd07a);
        if (byPlayer && h.obj.kind === "police") crime("ramcop");
      } else if (h.kind === "traffic") {
        trafficOccupantHit(h.obj, h.point, dir, byPlayer);
        damageTraffic(h.obj, dmg * 0.1);
        spawnP(h.point.x, h.point.y, h.point.z, rr2(-2, 2), rr2(1, 3), rr2(-2, 2), 0.08, 0.2, 0xffd07a);
      } else if (h.kind === "wall" || h.kind === "ground") {
        for (let i = 0; i < 3; i++)
          spawnP(h.point.x - dir.x * 0.1, h.point.y, h.point.z - dir.z * 0.1, -dir.x * 2 + rr2(-1, 1), rr2(0.5, 2), -dir.z * 2 + rr2(-1, 1),
            rr2(0.08, 0.18), 0.4, i ? 0xb8b2a8 : 0xffc06a);
      }
    }
    // gunfire makes the street scatter; a few hard cases join in
    function shotsHeard(x, z, byPlayer) {
      for (const p of peds) {
        if (p.seat > 0 || p.cop || p.worker || p.state === "down" || p.state === "fight") continue;
        const d = Math.hypot(p.pos.x - x, p.pos.z - z);
        if (d > 28) continue;
        if (byPlayer && p.armed && d < 18 && Math.random() < 0.35) { p.mad = 12; p.state = "fight"; p.fightT = 0; p.fs = "approach"; }
        else scarePed(p, p.pos.x - x, p.pos.z - z, rr2(4, 8));
      }
      if (byPlayer) crime("shots");
    }

    // ---- aiming
    const raycaster = new THREE.Raycaster();
    const _ndc = new THREE.Vector2(), _aimPt = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _scr = new THREE.Vector3();
    function targetables() {
      const out = [];
      for (const p of peds) if (p.seat === 0 && !(p.state === "down" && p.ko)) out.push({ pos: p.pos, ped: p });
      for (const p of remoteTargets) if (p.state !== "down") out.push({ pos: p.pos, ped: p });
      return out;
    }
    // lock-on: the target nearest the cursor on screen (or nearest ahead for keyboard play)
    function findLock(useCursor) {
      const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
      let best = null, bs = useCursor ? 150 : 1e9;
      const W = mount.clientWidth, H = mount.clientHeight;
      const from = session.mode === "foot" ? player.pos : car.pos;
      for (const tg of targetables()) {
        const dx = tg.pos.x - from.x, dz = tg.pos.z - from.z, d = Math.hypot(dx, dz);
        if (d > 45 || d < 0.5) continue;
        let score;
        if (useCursor) {
          _scr.set(tg.pos.x, tg.pos.y + 1.2, tg.pos.z).project(camera);
          if (_scr.z > 1) continue;
          score = Math.hypot((_scr.x * 0.5 + 0.5) * W - mouse.x, (-_scr.y * 0.5 + 0.5) * H - mouse.y);
        } else {
          const cos = (dx * fx + dz * fz) / d;
          if (cos < 0.8) continue;
          score = d * (2 - cos) + (tg.ped.state === "fight" || tg.ped.cop ? -15 : 0);   // threats first
        }
        if (score < bs && hasLOS(from, tg.pos)) { bs = score; best = tg; }
      }
      return best;
    }
    function aimPoint(out) {
      aimObj = null;
      if (raceLock && car.racing && raceLock.v.raceSkin) return tyreWorld(raceLock.v, raceLock.k, out);
      if (pl.lock) return out.set(pl.lock.pos.x, pl.lock.pos.y + 1.15, pl.lock.pos.z);
      if (mouse.in || scoped) {
        if (scoped) _ndc.set(0, 0);
        else _ndc.set((mouse.x / mount.clientWidth) * 2 - 1, -(mouse.y / mount.clientHeight) * 2 + 1);
        raycaster.setFromCamera(_ndc, camera);
        const h = rayHit(raycaster.ray.origin, raycaster.ray.direction, 140, "player", riding ? (net.peers.get(riding.id) || {}).veh : session.mode !== "foot" ? car : null);
        if (h.kind === "player") return out.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 60);
        if (h.kind === "traffic" || h.kind === "veh") aimObj = h.obj;
        return out.copy(h.point);
      }
      const from = session.mode === "foot" ? player.pos : car.pos;
      return out.set(from.x + Math.sin(player.heading) * 30, 1.2, from.z + Math.cos(player.heading) * 30);
    }

    // ---- auto-target: whoever is fighting you first, otherwise the nearest person roughly ahead
    const _cf = new THREE.Vector3();
    const isThreat = (p) => (p.state === "fight" && p.mad > 0) || (p.cop && p.state === "cop" && law.stars > 0);
    const canTarget = (p) => p.seat === 0 && p.state !== "down" && p.state !== "getup" && !p.ko;
    function findAuto(range, melee, threatOnly) {
      const onFoot = session.mode === "foot";
      const from = onFoot ? player.pos : car.pos;
      if (melee) {   // where you're heading (or pushing the stick), not where the camera looks
        const v = player.vel.length() > 1 ? player.vel : null;
        _cf.set(v ? v.x : Math.sin(player.heading), 0, v ? v.z : Math.cos(player.heading)).normalize();
      } else { camera.getWorldDirection(_cf); _cf.y = 0; _cf.normalize(); }
      const minCos = melee ? 0.15 : onFoot ? 0.5 : 0.05;
      let best = null, bs = 1e9;
      for (const p of remoteTargets.length ? peds.concat(remoteTargets) : peds) {
        if (!canTarget(p)) continue;
        const dx = p.pos.x - from.x, dz = p.pos.z - from.z, d = Math.hypot(dx, dz);
        if (d > range || d < 0.3) continue;
        const cos = (dx * _cf.x + dz * _cf.z) / d, th = isThreat(p);
        if (threatOnly && !th) continue;
        if (p.pvp && !th) continue;   // friends are only auto-targeted once they've hit you
        if (cos < minCos && !(th && d < (melee ? 3.2 : 14))) continue;    // threats close by count from any side
        const score = d * (1.8 - cos) - (th ? (melee ? 3 : 30) : 0);
        if (score < bs && (melee || hasLOS(from, p.pos))) { bs = score; best = p; }
      }
      return best ? { pos: best.pos, ped: best } : null;
    }

    /* ---- melee: auto-targeted combos (jab, cross, hook, uppercut) or bat swings.
       You turn to and step into the nearest opponent; RMB blocks, SPACE dodges. */
    function startMelee() {
      const w = curW();
      const kind = w.id === "bat" ? "bat" : COMBO[pl.comboT > 0 ? pl.combo % COMBO.length : 0];
      pl.combo = pl.comboT > 0 ? pl.combo + 1 : 1;
      pl.atk = { kind, t: 0, done: false, target: cfgRef.current.autoAim ? findAuto(4.5, true) : null, id: ++pl.atkId };
      pl.queued = false; pl.guardT = 5; pl.block = false;
    }
    function meleeHit(p, a, dx, dz) {
      if (godOn()) a = { ...a, dmg: a.dmg * 2 };
      if (p.remote && p.pvp) {
        netDirect(p.peer.id, { k: "pvp", d: a.dmg, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, kb: a.kb, kn: a.knock, r: a.react });
        pl.hitMark = 0.15; hitStop = 0.06; camShake = Math.max(camShake, 0.05);
        return;
      }
      if (p.remote) {
        netDirect(p.peer.id, { k: "cophit", i: p.idx, d: a.dmg, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, kb: a.kb, kn: a.knock, r: a.react });
        pl.hitMark = 0.15; hitStop = 0.05; camShake = Math.max(camShake, 0.05);
        crime("ramcop", true);
        return;
      }
      // facing you with a high guard: the punch lands on the gloves
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
      const blocked = p.fs === "block" && -(dx * fx + dz * fz) > 0.4;
      pl.hitMark = 0.15;
      if (blocked) {
        p.kbx = dx * 0.9; p.kbz = dz * 0.9;
        hitStop = 0.03; camShake = Math.max(camShake, 0.03);
        p.fsT = Math.max(p.fsT, 0.15);
        return;
      }
      p.hp -= a.dmg;
      p.react = 0.42; p.reactKind = a.react; p.reactSide = a.side ? -1 : 1;
      p.kbx = dx * a.kb; p.kbz = dz * a.kb;
      p.flinch = 0;
      if (a.dmg > 15) spawnP(p.pos.x, 1.55, p.pos.z, dx * 1.5, rr2(0.3, 1), dz * 1.5, 0.06, 0.3, 0x7a1414);
      hitStop = 0.055 + (a.knock > 0.3 ? 0.035 : 0);
      camShake = Math.max(camShake, 0.04 + a.kb * 0.012);
      if (p.hp <= 0) {
        knockPed(p, dx * 6, dz * 6, 14); p.ko = true; p.koT = 0;
        crime(p.cop ? "copkill" : "hitped");
        return;
      }
      crime(p.cop ? "ramcop" : "hitped");
      if (Math.random() < a.knock) knockPed(p, dx * a.kb * 1.5, dz * a.kb * 1.5, 7);   // floored, gets back up
      else {
        if (p.state === "fight" && !p.armed) { p.fs = "stagger"; p.fsT = p.fsDur = 0.45; }   // interrupts their swing
        provoke(p);
      }
    }
    function resolveMelee(a) {
      const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
      const minCos = a.wide ? -0.15 : 0.25;
      let victim = null, bd = 1e9;
      const tryP = (p) => {
        if (!canTarget(p) && !(p.state === "getup")) return;
        const dx = p.pos.x - player.pos.x, dz = p.pos.z - player.pos.z, d = Math.hypot(dx, dz);
        if (d > a.reach + 0.4 || (dx * fx + dz * fz) / (d || 1) < minCos) return;
        if (d < bd) { bd = d; victim = p; }
      };
      if (pl.atk.target) tryP(pl.atk.target.ped);
      if (!victim) for (const p of peds) tryP(p);
      if (!victim) for (const p of remoteTargets) tryP(p);
      if (!victim) return;
      const dx = victim.pos.x - player.pos.x, dz = victim.pos.z - player.pos.z, d = Math.hypot(dx, dz) || 1;
      meleeHit(victim, a, dx / d, dz / d);
      if (a.wide) for (const p of peds) {   // a bat swing can clip a second person
        if (p === victim || !canTarget(p)) continue;
        const ex = p.pos.x - player.pos.x, ez = p.pos.z - player.pos.z, e = Math.hypot(ex, ez);
        if (e < a.reach && (ex * fx + ez * fz) / (e || 1) > 0.1) { meleeHit(p, { ...a, dmg: a.dmg * 0.6, knock: 0.2 }, ex / e, ez / e); break; }
      }
    }
    function updateMelee(dt, canAct) {
      const press = canAct && (mouse.l || keys.atk);
      pl.block = canAct && mouse.r && !pl.atk;
      if (pl.block) pl.guardT = 3;
      if (!pl.atk) {
        if (press && pl.cool <= 0) startMelee();
        return;
      }
      const at = pl.atk, a = ATK[at.kind];
      at.t += dt;
      // track the target: turn to face, step in during the wind-up
      const tp = at.target && canTarget(at.target.ped) ? at.target.ped : null;
      if (tp && at.t < a.at) {
        const dx = tp.pos.x - player.pos.x, dz = tp.pos.z - player.pos.z, d = Math.hypot(dx, dz);
        let dh = Math.atan2(dx, dz) - player.heading;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        player.heading += dh * Math.min(1, 18 * dt);
        const want = d - (a.reach - 0.3);
        if (want > 0 && d < 4.6) {
          const step = Math.min(want, 6.5 * dt);
          player.pos.x += (dx / d) * step; player.pos.z += (dz / d) * step;
        }
      }
      if (!at.done && at.t >= a.at) { at.done = true; resolveMelee(a); }
      if (press && at.t > a.at * 0.7) pl.queued = true;      // buffer the next punch: hold to keep the combo going
      if (at.t >= a.dur) {
        pl.atk = null;
        pl.comboT = at.kind === "upper" ? 0 : 0.6;        // the uppercut ends a combo
        pl.cool = at.kind === "upper" || at.kind === "bat" ? 0.18 : 0;
        if (pl.queued && canAct && pl.cool <= 0) startMelee();
      }
    }
    // an NPC's punch arriving: dodge it, block it, or take it
    function npcStrike(p, d, ux, uz) {
      const a = ATK[p.atkKind];
      if (player.down > 0 || overlayT > 0 || d > a.reach + 0.3) return;
      if (pl.dodgeT > 0.06) return;                                   // slipped it
      const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
      if (pl.block && -(ux * fx + uz * fz) > 0.35) {                    // caught on the guard
        playerHurt(a.dmg * 0.08, p.pos.x, p.pos.z);
        p.fs = "stagger"; p.fsT = p.fsDur = 0.5;
        camShake = Math.max(camShake, 0.03); hitStop = 0.03;
        return;
      }
      playerHurt(a.dmg * 0.55, p.pos.x, p.pos.z);
      pl.react = 0.42; pl.reactKind = a.react; pl.reactSide = a.side ? 1 : -1;
      pl.kbx = ux * a.kb * 0.8; pl.kbz = uz * a.kb * 0.8;
      if (pl.atk && pl.atk.t < ATK[pl.atk.kind].at * 0.8) pl.atk = null;  // a clean hit interrupts your wind-up
      camShake = Math.max(camShake, 0.07); hitStop = 0.04;
      if (Math.random() < a.knock * 0.45) knockPlayer(ux * 3, uz * 3, 4, 1.5);
    }
    function playerFire() {
      const w = curW(), inv = pl.inv[w.id];
      if (godOn()) inv.mag = w.mag + 1;   // never empty, never reloads
      if (pl.reloadT > 0) return;
      if (inv.mag <= 0) { if (inv.res > 0) pl.reloadT = w.reload; return; }
      inv.mag--;
      const onFoot = session.mode === "foot";
      aimPoint(_aimPt);
      if (onFoot) {
        // muzzle sits out in front at shoulder height (the arm pose lags a frame)
        const ax = _aimPt.x - player.pos.x, az = _aimPt.z - player.pos.z;
        player.heading = Math.atan2(ax, az);
        const reach = 0.55 + (w.long ? 0.35 : w.id === "smg" || w.id === "revolver" ? 0.15 : 0);
        _o.set(player.pos.x + Math.sin(player.heading) * reach, player.pos.y + 1.42, player.pos.z + Math.cos(player.heading) * reach);
      } else {
        // drive-by: lean out of the window on the side you're aiming
        const lx = _aimPt.x - car.pos.x, lz = _aimPt.z - car.pos.z;
        const side = (lx * Math.cos(car.heading) - lz * Math.sin(car.heading)) >= 0 ? 1 : -1;
        vLocalToWorld(car, side * (car.halfW + 0.35), car.isBike ? 0.2 : 0.4, _o);
        _o.y = car.pos.y + car.bodyY + (car.isBike ? 0.75 : 0.75);
      }
      muzzleFlash(_o, w.id === "shotgun" || w.id === "sniper" || w.id === "revolver");
      pl.recoil = w.kick;
      if (onFoot) {
        camShake = Math.max(camShake, w.shake * 0.5);
        pl.recoilCam += w.kick * 0.55; pl.recoilSide = rr2(-1, 1) * w.kick * 0.25;   // the view kicks up a little
        if (w.id !== "revolver") {   // brass out of the ejection port (the revolver keeps its own)
          const rx = Math.cos(player.heading), rz = -Math.sin(player.heading);
          ejectCasing(_o.x - Math.sin(player.heading) * 0.35, _o.y + 0.05, _o.z - Math.cos(player.heading) * 0.35, rx, rz, w.id === "shotgun");
        }
      }
      if (w.rocket) {   // a real projectile: flies, trails smoke, blows up on whatever it hits
        _d.subVectors(_aimPt, _o).normalize();
        let tg = null;
        if (aimObj && !aimObj.wreck) {   // you aimed at a car: the rocket leads it
          const o = aimObj;
          tg = () => (o.wreck || o.mode === "off" ? null : _rkT.set(o.pos.x, (o.pos.y || 0) + 0.7, o.pos.z));
        }
        fireRocket(_o, _d, riding ? (net.peers.get(riding.id) || {}).veh : onFoot ? null : car, tg, 62, 3);
        addTracer(_o, _aimPt);
        shotsHeard(_o.x, _o.z, true);
        if (inv.mag <= 0 && inv.res > 0) pl.reloadT = w.reload;
        return;
      }
      for (let k = 0; k < w.pellets; k++) {
        _d.subVectors(_aimPt, _o).normalize();
        _d.x += rr2(-w.spread, w.spread); _d.y += rr2(-w.spread, w.spread) * 0.6; _d.z += rr2(-w.spread, w.spread);
        _d.normalize();
        const h = rayHit(_o, _d, w.range, "player", riding ? (net.peers.get(riding.id) || {}).veh : onFoot ? null : car);
        addTracer(_o, h.point);
        applyHit(h, w.dmg, _d, true);
        if (h.kind === "wall" || h.kind === "ground") bulletHole(h, _d);
        if (h.kind === "ped" || h.kind === "veh" || h.kind === "traffic") pl.hitMark = 0.12;
      }
      shotsHeard(_o.x, _o.z, true);
      if (inv.mag <= 0 && inv.res > 0) pl.reloadT = w.reload;
    }
    // ---- an NPC (armed civilian or cop) firing at you
    function npcFire(p, dmg, accuracy) {
      const onFoot = session.mode === "foot";
      const tgt = onFoot ? player.pos : car.pos;
      _o.set(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
      const miss = Math.random() > accuracy;
      _aimPt.set(tgt.x + (miss ? rr2(-1.6, 1.6) : 0), tgt.y + (onFoot ? 1.15 : 0.8) + (miss ? rr2(-0.5, 0.9) : 0), tgt.z + (miss ? rr2(-1.6, 1.6) : 0));
      _d.subVectors(_aimPt, _o).normalize();
      const h = rayHit(_o, _d, 80, p, null);
      muzzleFlash(_o, false);
      addTracer(_o, h.point);
      if (h.kind === "wall" || h.kind === "ground") bulletHole(h, _d);
      if (h.kind === "player") playerHurt(dmg, p.pos.x, p.pos.z);
      else if (h.kind === "veh" && h.obj === car && session.mode !== "foot") {
        damageVehicle(car, dmg * 0.07, h.point.x, h.point.z);
        if (!car.isBike) playerHurt(dmg * 0.12, p.pos.x, p.pos.z);     // glass and doors stop most of it
        else playerHurt(dmg * 0.8, p.pos.x, p.pos.z);                   // nothing between you and them on a bike
      } else applyHit(h, dmg, _d, false);
      if (h.kind !== "player") shotsHeard(_o.x, _o.z, false);
    }
    // ---- civilian who fights back: armed ones keep their distance and shoot, others brawl
    function updateFighter(p, dt) {
      p.fightT += dt;
      p.mad -= dt;
      const onFoot = session.mode === "foot";
      const tgt = onFoot ? player.pos : car.pos;
      const dx = tgt.x - p.pos.x, dz = tgt.z - p.pos.z, d = Math.hypot(dx, dz);
      turnToward(p, dx, dz, 10, dt);
      if (d > 45 || p.mad < -8 || overlayT > 0) { p.state = "walk"; rejoinWalk(p); return 0; }
      p.cool = (p.cool || 0) - dt;
      let spd = 0;
      if (p.armed) {
        if (d > 15) spd = 4.4;
        else if (d < 5) spd = -2.5;
        if (d < 30 && p.cool <= 0 && hasLOS(p.pos, tgt)) {
          p.cool = rr2(0.8, 1.3);
          npcFire(p, 6, THREE.MathUtils.clamp(0.45 - d * 0.012 - (onFoot ? player.vel.length() * 0.035 : car.vel.length() * 0.02), 0.06, 0.45));
          p.shootT = 0.4;
        }
      } else {
        if (!onFoot) { if (p.fightT > 3) scarePed(p, -dx, -dz, 5); return 0; }   // can't punch a car
        return brawl(p, dt, d, dx, dz);
      }
      if (spd !== 0 && d > 0.01) {
        const s = Math.min(Math.abs(spd) * dt, Math.max(0, d - 1.0));
        p.pos.x += (dx / d) * s * Math.sign(spd); p.pos.z += (dz / d) * s * Math.sign(spd);
      }
      return Math.abs(spd);
    }
    // ---- street brawler: square up, circle, telegraph a punch, take turns with their mates
    function setFs(p, fs, t) { p.fs = fs; p.fsT = p.fsDur = t; }
    function brawl(p, dt, d, dx, dz) {
      p.fsT -= dt;
      let mv = 0, strafe = 0;
      const ux = dx / (d || 1), uz = dz / (d || 1);
      switch (p.fs) {
        case "circle": {
          mv = THREE.MathUtils.clamp((d - 1.45) * 3, -2, 3.5);
          strafe = (p.cw || 1) * 1.1;
          if (Math.random() < dt * 0.5) p.cw = -(p.cw || 1);
          // sees your swing coming: sometimes covers up
          if (pl.atk && pl.atk.id !== p.sawAtk && pl.atk.target && pl.atk.target.ped === p) {
            p.sawAtk = pl.atk.id;
            if (Math.random() < 0.25) { setFs(p, "block", 0.6); break; }
          }
          if (p.fsT <= 0) {
            if (d < 2.3 && player.down <= 0 && simNow - lastBrawlAtk > 0.6) {   // one attacker at a time
              lastBrawlAtk = simNow;
              p.atkKind = ["jab", "jab", "cross", "hook", "body"][Math.floor(Math.random() * 5)];
              setFs(p, "windup", p.atkKind === "hook" ? 0.5 : 0.38);
            } else p.fsT = 0.25;
          }
          break;
        }
        case "windup":
          mv = d > 1.05 ? 2.4 : 0;
          if (p.fsT <= 0) { setFs(p, "strike", 0.2); npcStrike(p, d, ux, uz); }
          break;
        case "strike": if (p.fsT <= 0) setFs(p, "recover", rr2(0.3, 0.55)); break;
        case "recover": mv = -0.8; if (p.fsT <= 0) setFs(p, "circle", rr2(0.5, 1.3)); break;
        case "stagger": mv = -0.5; if (p.fsT <= 0) setFs(p, "circle", rr2(0.35, 0.9)); break;
        case "block": if (p.fsT <= 0) setFs(p, "circle", rr2(0.3, 0.8)); break;
        default:   // approach
          mv = d > 1.7 ? 4.6 : 0;
          if (d <= 1.85) setFs(p, "circle", rr2(0.4, 1.1));
      }
      if (mv > 0) mv = Math.min(mv, Math.max(0, d - 0.95) / Math.max(dt, 1e-3));
      p.pos.x += (ux * mv - uz * strafe) * dt;
      p.pos.z += (uz * mv + ux * strafe) * dt;
      return Math.hypot(mv, strafe);
    }
    // ---- officers on foot: cuff you at one star, open fire from two
    function copShoot(p, d, dt) {
      p.cool = (p.cool || 0) - dt;
      const tgt = session.mode === "foot" ? player.pos : car.pos;
      if (p.cool <= 0 && d < 35 && hasLOS(p.pos, tgt)) {
        p.cool = rr2(1.4, 2.3);
        const mv = session.mode === "foot" ? player.vel.length() : car.vel.length();
        npcFire(p, 4, THREE.MathUtils.clamp(0.32 - d * 0.009 - mv * 0.04, 0.05, 0.32));   // moving targets are hard to hit
        p.shootT = 0.4;
      }
    }

    // ---- pickups around the city (respawn after a while)
    const pickups = [];
    {
      const kinds = ["health", "health", "health", "health", "health", "health", "health", "health",
        "armor", "armor", "armor", "armor", "armor", "armor",
        "bat", "rifle", "pistol", "revolver", "smg", "shotgun", "sniper",          // spawn neighbourhood first (see below)
        "bat", "bat", "pistol", "pistol", "revolver", "revolver", "smg", "smg", "smg",
        "rifle", "rifle", "rifle", "shotgun", "shotgun", "shotgun", "sniper"];
      const PCOL = { health: 0x46e06a, armor: 0x3a8bff, bat: 0xd9a066, pistol: 0xffc84a, revolver: 0xffe28a, smg: 0xffa040,
        rifle: 0xff7a3a, shotgun: 0xff5a3a, sniper: 0xc98bff };
      const NEAR = [[-8.4, -132], [-8.4, -86], [8.4, -150], [8.4, -118], [-22, -100.4], [22, -100.4], [-22, -83.6]];   // sidewalks
      let s = 4242;
      const prnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
      kinds.forEach((kind, i) => {
        let bi, bj;
        do { bi = Math.floor(prnd() * N); bj = Math.floor(prnd() * N); } while (zoneOf(bi, bj) === "garage" || zoneOf(bi, bj) === "racehq" || zoneOf(bi, bj) === "police" || zoneOf(bi, bj) === "style");
        const k = Math.floor(prnd() * 4);
        const p = cornerPos(bi, bj, k, new THREE.Vector3());
        p.x += (k === 0 || k === 3 ? 1 : -1) * 6; // a few steps along the sidewalk from the corner
        if (i === 0) p.set(-8.4, 0, -108);     // one health right by spawn
        if (i >= 14 && i < 21) p.set(NEAR[i - 14][0], 0, NEAR[i - 14][1]);   // one of each weapon a short walk away
        const g = new THREE.Group();
        const col = new THREE.Color(PCOL[kind]);
        const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col.clone().multiplyScalar(0.6), roughness: 0.3, metalness: 0.3 });
        if (kind === "health") {
          g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.16), mat));
          g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), mat));
        } else if (kind === "armor") {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.42, 6), mat);
          g.add(m);
        } else {   // the actual weapon, lying on its side and slowly turning
          const m = buildWeapon(WEAPONS[WI[kind]], mat, mat);
          m.rotation.set(0, 0, Math.PI / 2);
          m.scale.setScalar(kind === "bat" ? 1.1 : 1.6);
          m.position.x = kind === "bat" ? -0.4 : -0.25;
          g.add(m);
        }
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 28).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
        ring.position.y = -0.85;
        g.add(ring);
        g.position.set(p.x, 0.95, p.z);
        scene.add(g);
        pickups.push({ kind, g, pos: g.position, t: 0, col: PCOL[kind] });
      });
    }
    function updatePickups(dt) {
      for (const pk of pickups) {
        if (pk.t > 0) { pk.t -= dt; if (pk.t <= 0) pk.g.visible = true; continue; }
        pk.g.rotation.y += dt * 2;
        pk.g.position.y = 0.95 + Math.sin(simNow * 2.5 + pk.pos.x) * 0.12;
        const from = session.mode === "foot" ? player.pos : session.mode === "drive" ? car.pos : null;
        if (!from || Math.hypot(from.x - pk.pos.x, from.z - pk.pos.z) > (session.mode === "foot" ? 1.3 : 2.4)) continue;
        let msg = null;
        if (pk.kind === "health") { if (pl.hp >= 100) continue; pl.hp = Math.min(100, pl.hp + 50); msg = "+ HEALTH"; }
        else if (pk.kind === "armor") { if (pl.armor >= 100) continue; pl.armor = Math.min(100, pl.armor + 50); msg = "+ ARMOR"; }
        else {
          const w = WEAPONS[WI[pk.kind]], inv = pl.inv[pk.kind];
          const fresh = !inv.owned;
          if (w.melee && !fresh) continue;
          inv.owned = true;
          if (!w.melee) inv.res += w.mag * 3;
          if (fresh) { if (!w.melee) inv.mag = w.mag; selectWeapon(WI[pk.kind]); }
          msg = (fresh ? "NEW: " : "+ AMMO: ") + w.name + (fresh ? "  ·  TAB TO SWITCH" : "");
        }
        pk.g.visible = false; pk.t = 45;
        flash(msg, hexCss(pk.col), 1.3);
      }
    }
    const heliGun = () => session.mode === "drive" && car.isHeli && !riding && overlayT <= 0 && !car.wreck;
    function selectWeapon(i) {
      if (heliGun()) { if (i >= 0 && i < HELI_W.length && i !== hw.sel) { hw.sel = i; hw.cool = 0.25; hw.lock = hw.cand = null; hw.lockT = 0; } return; }
      if (i < 0 || i >= WEAPONS.length || !pl.inv[WEAPONS[i].id].owned || i === pl.wi) return;
      pl.wi = i; pl.reloadT = 0; pl.cool = 0.2; pl.atk = null; pl.lock = null;
      const inv = pl.inv[WEAPONS[i].id];
      if (!WEAPONS[i].melee && inv.mag <= 0 && inv.res > 0) pl.reloadT = WEAPONS[i].reload;
    }
    function cycleWeapon(dir = 1) {
      if (heliGun()) { selectWeapon((hw.sel + 1) % HELI_W.length); return; }
      for (let k = 1; k <= WEAPONS.length; k++) {
        const i = (pl.wi + dir * k + WEAPONS.length * 2) % WEAPONS.length;
        if (pl.inv[WEAPONS[i].id].owned) { selectWeapon(i); return; }
      }
    }
    // ---- weapon wheel (hold TAB): time slows while you pick
    let wheelOpen = false;
    const wheelState = () => heliGun() ? ({
      items: HELI_W.map((w) => ({ name: w.name, owned: true, txt: "∞" })), cur: hw.sel,
    }) : ({
      items: WEAPONS.map((w) => ({ name: w.name, owned: pl.inv[w.id].owned, mag: pl.inv[w.id].mag, res: pl.inv[w.id].res, melee: !!w.melee })),
      cur: pl.wi,
    });
    function openWheel() {
      if (wheelOpen || overlayT > 0 || !(session.mode === "foot" || session.mode === "drive")) return;
      wheelOpen = true; mouse.l = false; keys.atk = false;
      wheelHeli = heliGun();
      wheelSel.current = wheelHeli ? hw.sel : pl.wi; wheelVec.x = 0; wheelVec.y = 0;
      setWheel(wheelState());
    }
    function closeWheel(pick) {
      if (!wheelOpen) return;
      wheelOpen = false;
      const i = pick != null ? pick : wheelSel.current;
      if (i != null) selectWeapon(i);
      setWheel(null);
    }
    // ---- helicopter weapons: a nose minigun and homing missiles off the side pylons
    const _hgP = new THREE.Vector3(), _hgN = new THREE.Vector2();
    function heliAim(out) {
      _hgN.set((mouse.x / mount.clientWidth) * 2 - 1, -(mouse.y / mount.clientHeight) * 2 + 1);
      raycaster.setFromCamera(_hgN, camera);
      return out.copy(rayHit(raycaster.ray.origin, raycaster.ray.direction, 320, "player", car).point);
    }
    function heliScan() {   // the target nearest the crosshair, in front of you and in range
      let best = null, bestY = 0, bs = 0.2;
      const ax = (mouse.x / mount.clientWidth) * 2 - 1, ay = -(mouse.y / mount.clientHeight) * 2 + 1;
      const look = (o, yOff) => {
        const pos = o.pos;
        const dx = pos.x - car.pos.x, dz = pos.z - car.pos.z;
        if (Math.abs(dx) > 260 || Math.abs(dz) > 260 || dx * dx + dz * dz < 36) return;
        _hgP.set(pos.x, pos.y + yOff, pos.z).project(camera);
        if (_hgP.z > 1 || _hgP.z < -1) return;
        const sc = Math.hypot(_hgP.x - ax, _hgP.y - ay);
        if (sc < bs) { bs = sc; best = o; bestY = yOff; }
      };
      for (const t of traffic) if (t.mode !== "off" && !t.wreck) look(t, 0.8);
      for (const v of vehicles) if (v !== car && !v.wreck && v.group.visible) look(v, 0.9);
      for (const v of remoteVehs) if (!v.wreck) look(v, 0.9);
      for (const p of peds) if (canTarget(p)) look(p, 1);
      for (const p of remoteTargets) look(p, 1);
      hw.candY = bestY;
      return best;
    }
    function updateHeliGuns(dt) {
      hw.cool -= dt;
      if (!heliGun()) { hw.spin = Math.max(0, hw.spin - dt * 2); hw.lock = hw.cand = null; hw.lockT = 0; return; }
      const want = !wheelOpen && (mouse.l || keys.atk);
      if (hw.sel === 0) {   // minigun: spins up, then a stream of rounds
        hw.lock = hw.cand = null;
        hw.spin = want ? Math.min(1, hw.spin + dt * 3) : Math.max(0, hw.spin - dt * 1.5);
        if (want && hw.spin > 0.3 && hw.cool <= 0) {
          hw.cool = 1 / (9 + 9 * hw.spin);
          vLocalToWorld(car, 0, car.halfL * 0.62, _o); _o.y = car.pos.y + car.bodyY + 0.2;
          heliAim(_aimPt);
          _d.subVectors(_aimPt, _o).normalize();
          _d.x += rr2(-0.016, 0.016); _d.y += rr2(-0.01, 0.01); _d.z += rr2(-0.016, 0.016); _d.normalize();
          const h = rayHit(_o, _d, 320, "player", car);
          addTracer(_o, h.point);
          const k = h.kind;
          applyHit(h, 16, _d, true);
          if (k === "wall" || k === "ground") bulletHole(_rh, _d);
          if (k === "ped" || k === "veh" || k === "traffic") pl.hitMark = 0.1;
          muzzleFlash(_o, false);
          pl.recoil = 0.25; camShake = Math.max(camShake, 0.05);
          shotsHeard(_o.x, _o.z, true);
        }
        return;
      }
      // homing missiles: hold the crosshair over something for a moment to lock it
      hw.spin = 0;
      const c = mouse.in ? heliScan() : null;
      if (c && c === hw.cand) hw.lockT += dt; else { hw.cand = c; hw.lockT = 0; }
      hw.lock = hw.lockT > 0.45 ? c : null; hw.lockY = hw.candY;
      if (want && hw.cool <= 0) {
        hw.cool = 0.85; hw.side = -hw.side;
        vLocalToWorld(car, hw.side * 1.3, 0.5, _o); _o.y = car.pos.y + car.bodyY + 0.1;
        let tg = null;
        if (hw.lock) {
          const o = hw.lock, y = hw.lockY;
          tg = () => (o.wreck || o.mode === "off" || o.ko || o.state === "down" ? null : _hgP.set(o.pos.x, o.pos.y + y, o.pos.z));
          _aimPt.set(o.pos.x, o.pos.y + y, o.pos.z);
        } else heliAim(_aimPt);
        _d.subVectors(_aimPt, _o).normalize();
        fireRocket(_o, _d, car, tg, 64, 4);
        shotsHeard(_o.x, _o.z, true);
        camShake = Math.max(camShake, 0.12);
      }
    }
    // ---- per-frame combat
    function updateCombat(dt) {
      updateFx(dt);
      updatePickups(dt);
      const w = curW();
      const onFoot = session.mode === "foot";
      pl.cool -= dt; pl.aimT = Math.max(0, pl.aimT - dt); pl.comboT -= dt; pl.guardT -= dt;
      pl.recoil *= Math.exp(-12 * dt); pl.hitMark = Math.max(0, pl.hitMark - dt);
      pl.flash *= Math.exp(-2.2 * dt);
      pl.react = Math.max(0, pl.react - dt);
      pl.dodgeT = Math.max(0, pl.dodgeT - dt); pl.dodgeCD -= dt;
      // stamina: sprinting drains it, a moment's rest refills it; empty = a short breather before you can sprint again
      if (pl.sprint && player.animSpeed > 3) { pl.stam = Math.max(0, pl.stam - dt / 7); pl.stamT = 0.9; if (pl.stam <= 0) pl.stamOut = 1.6; }
      else { pl.stamT -= dt; if (pl.stamT <= 0) pl.stam = Math.min(1, pl.stam + dt / 4.5); }
      pl.stamOut = Math.max(0, (pl.stamOut || 0) - dt);
      if (godOn()) { pl.stam = 1; pl.stamOut = 0; pl.reloadT = 0; if (!w.melee) pl.inv[w.id].mag = w.mag; }
      pl.recoilCam *= Math.exp(-9 * dt);
      pl.hurtT += dt;
      if (pl.hurtT > 5 && pl.hp < 50 && pl.hp > 0) pl.hp = Math.min(50, pl.hp + 2 * dt);   // walk it off, up to half
      if (pl.reloadT > 0 && !w.melee) {
        pl.reloadT -= dt;
        if (pl.reloadT <= 0) {
          const inv = pl.inv[w.id];
          const take = Math.min(w.mag - inv.mag, inv.res);
          inv.mag += take; inv.res -= take;
        }
      }
      // SPACE on foot: jump (keeps your run-up)
      if (onFoot && keys.hb && !pl.hbPrev && player.down <= 0 && overlayT <= 0 && !player.air && pl.dodgeT <= 0 && !riding) {
        const ov = pl.onObj && pl.onObj.vel ? pl.onObj.vel : null;
        player.air = { vx: player.vel.x + (ov ? ov.x : 0), vz: player.vel.z + (ov ? ov.z : 0), vy: 6.3, chute: false, t: 0, hbPrev: true, openT: 0, noChute: true, jump: true };
        pl.onObj = null;
        player.pos.y += 0.05;
      }
      // double-tap SHIFT: dash (a quick burst in the way you're moving) that slips punches
      if (onFoot && pl.dashReq && pl.dodgeCD <= 0 && player.down <= 0 && overlayT <= 0 && !player.air && !riding) {
        const cyaw = Math.atan2(player.pos.x - camState.pos.x, player.pos.z - camState.pos.z);
        const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
        let dx, dz;
        if (ix || iz) { const c = Math.cos(cyaw), sn = Math.sin(cyaw); dx = sn * iz - c * ix; dz = c * iz + sn * ix; }
        else { dx = Math.sin(player.heading); dz = Math.cos(player.heading); }
        const L = Math.hypot(dx, dz) || 1;
        pl.dvx = (dx / L) * 13; pl.dvz = (dz / L) * 13;
        pl.dodgeT = 0.38; pl.dodgeCD = 0.6; pl.atk = null; pl.guardT = Math.max(pl.guardT, 2);
      }
      pl.dashReq = false;
      pl.hbPrev = keys.hb;
      const canAct = overlayT <= 0 && !wheelOpen && (onFoot ? player.down <= 0 && pl.dodgeT <= 0.1 && !player.air : session.mode === "drive" && !w.melee && !car.isHeli);
      // stay in a fighting stance while someone is squaring up to you
      if (onFoot && w.melee) for (const p of peds)
        if (p.state === "fight" && !p.armed && Math.abs(p.pos.x - player.pos.x) < 6 && Math.abs(p.pos.z - player.pos.z) < 6) { pl.guardT = Math.max(pl.guardT, 1); break; }

      if (w.melee) {
        pl.lock = null;
        if (onFoot) updateMelee(dt, canAct); else { pl.atk = null; pl.block = false; }
      } else {
        pl.atk = null; pl.block = false;
        // sticky auto-aim: fire (LMB / F) locks the best target and holds it; RMB picks the one under the cursor
        const wantFire = canAct && (onFoot ? mouse.l : mouse.l && mouse.r) || (canAct && keys.atk), manual = canAct && mouse.r;
        if (wantFire && !pl.fireWas) pl.threatOnly = false;   // a fresh trigger pull may pick anyone ahead
        pl.fireWas = wantFire;
        if (pl.lock) {
          const lp = pl.lock.ped, from = onFoot ? player.pos : car.pos;
          // target down: keep holding and it only moves on to people still fighting you
          if (!canTarget(lp) || Math.hypot(lp.pos.x - from.x, lp.pos.z - from.z) > w.range * 1.2) { pl.lock = null; pl.lockGone = 0.22; pl.threatOnly = true; }
        }
        pl.lockGone -= dt; pl.manualT -= dt; pl.lockHold -= dt;
        const auto = cfgRef.current.autoAim;
        if (!auto) pl.lock = null;   // free aim: bullets go where the crosshair points
        else {
          if (manual && mouse.in && pl.manualT <= 0 && !mouseLocked) { pl.manualT = 0.2; const m = findLock(true); if (m) pl.lock = m; }
          if ((wantFire || manual) && !pl.lock && pl.lockGone <= 0) pl.lock = findAuto(Math.min(w.range, 75), false, pl.threatOnly);
        }
        if (session.mode === "drive" && car.racing) {
          pl.lock = null;
          raceLock = auto && (manual || wantFire) && canAct ? bestTyre() : null;
        } else raceLock = null;
        if (wantFire || manual) pl.lockHold = 1.2;
        if (pl.lockHold <= 0) pl.lock = null;
        if (!auto) pl.lockHold = 0;
        if (onFoot && (wantFire || manual || pl.lock)) pl.aimT = 0.6;
        if (wantFire && pl.cool <= 0) {
          pl.cool = 1 / w.rate;
          playerFire();
          if (!w.auto) { mouse.l = false; if (keys.atk) pl.cool = Math.max(pl.cool, 0.3); }
        }
      }
      scoped = onFoot && w.id === "sniper" && mouse.r && canAct && pl.reloadT <= 0;
      if (scoped) pl.lock = null;   // through the scope it's all you
      // show the right weapon in your hand
      gunModels.forEach((g, i) => { if (g) g.visible = (i === pl.wi && onFoot) || warmFrames > 0; });
      if (warmFrames > 0) warmFrames--;
      updateHeliGuns(dt);
      if (gunModels[WI.rpg]) gunModels[WI.rpg].userData.warhead.visible = pl.inv.rpg.mag > 0 && pl.reloadT <= 0;
    }

    /* =====================================================================
       GRAPHICS PIPELINE ("ULTRA") — hand-built for r128 (core only, no
       examples/jsm): the scene renders in HDR into a 4x-MSAA float target
       with a depth texture, then:
         bloom (dual-filter mip chain on true HDR highlights)
         god rays (depth-masked radial blur from the sun)
         camera motion blur (depth reprojection, your own car masked out)
         lens flare (ghosts + streak, occlusion-tested against depth)
         ACES tone map, colour grade, vignette, grain, FXAA fallback
       Plus a live cube camera around you so paint, glass and wet roads
       reflect the actual city. G toggles ULTRA / CLASSIC; resolution
       scales itself to hold frame rate.
       ===================================================================== */
    const caps = renderer.capabilities;
    const isGL2 = caps.isWebGL2;
    const mkDepth = () => {
      const d = new THREE.DepthTexture(4, 4);
      d.type = THREE.UnsignedIntType;   // DEPTH24 on both sides of the MSAA depth blit
      return d;
    };
    // Not every GPU / browser can render to float targets or copy multisampled depth (some Macs,
    // Safari). Actually try each setup on a tiny target and keep the best one that really works.
    function probeTargets() {
      if (!isGL2) return null;
      const VSP = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
      let force = "";
      try { force = new URL(window.location.href).searchParams.get("gfx") || ""; } catch (e) { /* no URL */ }
      if (force === "classic") return null;                    // ?gfx=classic: skip post-processing entirely
      const floatOK = force !== "ldr" && (!!renderer.extensions.get("EXT_color_buffer_float") || !!renderer.extensions.get("EXT_color_buffer_half_float"));
      const msOK = (caps.maxSamples || 0) >= 4;
      const cands = [];
      if (floatOK && msOK) cands.push([THREE.HalfFloatType, true]);
      if (floatOK) cands.push([THREE.HalfFloatType, false]);
      if (msOK) cands.push([THREE.UnsignedByteType, true]);
      cands.push([THREE.UnsignedByteType, false]);
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
      const sc = new THREE.Scene();
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      plane.position.z = -1; sc.add(plane);   // ortho depth = 0.5
      const readM = new THREE.ShaderMaterial({ uniforms: { tD: { value: null }, tC: { value: null } }, vertexShader: VSP,
        fragmentShader: "uniform sampler2D tD, tC; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tD, vUv).x, texture2D(tC, vUv).r, 0.0, 1.0); }",
        depthTest: false, depthWrite: false });
      const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), readM); q.frustumCulled = false;
      const qs = new THREE.Scene(); qs.add(q);
      const out = new THREE.WebGLRenderTarget(8, 8, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
      const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
      let found = null;
      for (const [type, ms] of cands) {
        const o = { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, stencilBuffer: false };
        const rt = ms ? new THREE.WebGLMultisampleRenderTarget(8, 8, o) : new THREE.WebGLRenderTarget(8, 8, o);
        if (ms) rt.samples = 4;
        rt.depthTexture = mkDepth();
        let ok = false;
        try {
          renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(sc, cam);
          readM.uniforms.tD.value = rt.depthTexture; readM.uniforms.tC.value = rt.texture;
          renderer.setRenderTarget(out); renderer.clear(); renderer.render(qs, cam);
          const px = new Uint8Array(8 * 8 * 4);
          renderer.readRenderTargetPixels(out, 0, 0, 8, 8, px);
          const k = (4 * 8 + 4) * 4;
          ok = px[k] > 90 && px[k] < 170 && px[k + 1] > 200;
        } catch (e) { ok = false; }
        renderer.setRenderTarget(null);
        rt.depthTexture.dispose(); rt.dispose();
        if (ok) { found = { type, msaa: ms }; break; }
      }
      renderer.toneMapping = tm;
      out.dispose(); plane.geometry.dispose(); plane.material.dispose(); q.geometry.dispose(); readM.dispose();
      return found;
    }
    const probe = probeTargets();
    const useMSAA = !!(probe && probe.msaa);
    const HF = probe ? probe.type : THREE.HalfFloatType;   // HalfFloat = true HDR; UnsignedByte = LDR fallback
    const gfx = {
      supported: !!probe,
      ultra: !!probe,
      scale: 1, maxScale: 1, ema: 16, slowT: 0, fastT: 0, lockScale: false,
      face: 0, reflOn: false, hdr: false, floatRT: !!probe && probe.type === THREE.HalfFloatType,
    };
    gfx.hdr = gfx.ultra && gfx.floatRT;
    renderer.shadowMap.autoUpdate = false;   // re-rendered once per frame, not once per pass

    const rtOpts = { type: HF, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    let sceneRT = null;
    const down = [], up = [];
    let raysRT = null, ldrRT = null, aoRT = null, aoRT2 = null;
    if (gfx.supported) {
      const o = { type: HF, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false };
      sceneRT = useMSAA ? new THREE.WebGLMultisampleRenderTarget(4, 4, o) : new THREE.WebGLRenderTarget(4, 4, o);
      if (useMSAA) sceneRT.samples = 4;
      sceneRT.depthTexture = mkDepth();
      for (let i = 0; i < 5; i++) down.push(new THREE.WebGLRenderTarget(4, 4, rtOpts));
      for (let i = 0; i < 4; i++) up.push(new THREE.WebGLRenderTarget(4, 4, rtOpts));
      raysRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);
      aoRT = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      aoRT2 = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      if (!useMSAA) ldrRT = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    }

    // ---- live reflections: one cube face per frame around you. Two cubes: the
    // finished one is what materials read while the other is being filled, so
    // nothing samples the texture it is drawn into.
    const mkCube = () => new THREE.WebGLCubeRenderTarget(128, {
      type: HF, format: THREE.RGBAFormat, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    const cubes = gfx.supported ? [mkCube(), mkCube()] : null;
    let cubeR = 0;   // index of the cube being read
    const cubeCam = cubes ? new THREE.CubeCamera(0.6, 900, cubes[1]) : null;
    if (cubeCam) scene.add(cubeCam);
    const sharedRefl = [glassMat, whiteDoorMat, boxMat, chromeMat, tBody.material, tUp.material, tGlass.material, pMesh.material, asphalt.material];
    function applyRefl(m) {
      const want = gfx.reflOn ? cubes[cubeR].texture : null;
      if (m.envMap === want) return;
      const prog = !!m.envMap !== !!want;
      m.envMap = want;
      if (prog) m.needsUpdate = true;   // switching between two cube textures needs no recompile
    }

    // ---- full-screen passes
    const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fsScene = new THREE.Scene();
    const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    fsQuad.frustumCulled = false;
    fsScene.add(fsQuad);
    const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
    const mkPass = (frag, uniforms) => new THREE.ShaderMaterial({
      uniforms, vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false,
    });
    function pass(mat, target) {
      fsQuad.material = mat;
      renderer.setRenderTarget(target);
      renderer.render(fsScene, fsCam);
    }
    // bright-pass with a soft knee and Karis averaging (keeps single hot pixels from flickering)
    const prefilterMat = mkPass(`
      uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh, uKnee; varying vec2 vUv;
      vec3 k(vec3 c){ return c / (1.0 + max(c.r, max(c.g, c.b))); }
      void main(){
        vec3 a = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
        vec3 b = texture2D(tSrc, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
        vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
        vec3 d = texture2D(tSrc, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
        vec3 ka = k(a), kb = k(b), kc = k(c), kd = k(d);
        float wa = 1.0 / (1.0 + max(a.r, max(a.g, a.b))), wb = 1.0 / (1.0 + max(b.r, max(b.g, b.b)));
        float wc = 1.0 / (1.0 + max(c.r, max(c.g, c.b))), wd = 1.0 / (1.0 + max(d.r, max(d.g, d.b)));
        vec3 col = min((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), vec3(60.0));
        float br = max(col.r, max(col.g, col.b));
        float soft = clamp(br - uThresh + uKnee, 0.0, 2.0 * uKnee);
        soft = soft * soft / (4.0 * uKnee + 1e-4);
        float w = max(soft, br - uThresh) / max(br, 1e-4);
        gl_FragColor = vec4(col * w, 1.0);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 2.0 }, uKnee: { value: 0.6 } });
    const downMat = mkPass(`
      uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
        s += texture2D(tSrc, vUv - uTexel).rgb + texture2D(tSrc, vUv + uTexel).rgb;
        s += texture2D(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tSrc, vUv - vec2(uTexel.x, -uTexel.y)).rgb;
        gl_FragColor = vec4(s / 8.0, 1.0);
      }`, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    const upMat = mkPass(`
      uniform sampler2D tSrc, tAdd; uniform vec2 uTexel; varying vec2 vUv;
      void main(){
        vec2 t = uTexel;
        vec3 s = texture2D(tSrc, vUv + vec2(-2.0 * t.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(2.0 * t.x, 0.0)).rgb;
        s += texture2D(tSrc, vUv + vec2(0.0, 2.0 * t.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, -2.0 * t.y)).rgb;
        s += (texture2D(tSrc, vUv + vec2(-t.x, t.y)).rgb + texture2D(tSrc, vUv + vec2(t.x, t.y)).rgb
            + texture2D(tSrc, vUv + vec2(t.x, -t.y)).rgb + texture2D(tSrc, vUv + vec2(-t.x, -t.y)).rgb) * 2.0;
        gl_FragColor = vec4(s / 12.0 + texture2D(tAdd, vUv).rgb, 1.0);
      }`, { tSrc: { value: null }, tAdd: { value: null }, uTexel: { value: new THREE.Vector2() } });
    // god rays: march from each pixel toward the sun, accumulating unoccluded sky
    const raysMat = mkPass(`
      uniform sampler2D tSrc, tDepth; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
      void main(){
        const int N = 40;
        vec2 dlt = (vUv - uSun) * (0.92 / float(N));
        vec2 uv = vUv; float illum = 1.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < N; i++) {
          uv -= dlt;
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
          float sky = step(0.99999, texture2D(tDepth, uv).x);
          acc += min(texture2D(tSrc, uv).rgb, vec3(4.0)) * sky * illum;
          illum *= 0.955;
        }
        vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
        gl_FragColor = vec4(acc / float(N) * exp(-length(d) * 1.6), 1.0);
      }`, { tSrc: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } });
    // ambient occlusion (depth-only SAO, half res): contact shadow where walls meet
    // the street, under cars, in doorways and corners
    const aoMat = mkPass(`
      uniform sampler2D tDepth; uniform vec2 uTexel, uTanH; uniform float uNear, uFar, uRadius, uProjScale;
      varying vec2 vUv;
      float viewZ(float d){ return (uNear * uFar) / ((uFar - uNear) * d - uFar); }
      vec3 viewPos(vec2 uv){ float z = viewZ(texture2D(tDepth, uv).x); return vec3((uv * 2.0 - 1.0) * uTanH * -z, z); }
      void main(){
        float d = texture2D(tDepth, vUv).x;
        if (d > 0.99999) { gl_FragColor = vec4(1.0); return; }
        vec3 P = viewPos(vUv);
        vec3 px = viewPos(vUv + vec2(uTexel.x, 0.0)), nx = viewPos(vUv - vec2(uTexel.x, 0.0));
        vec3 py = viewPos(vUv + vec2(0.0, uTexel.y)), ny = viewPos(vUv - vec2(0.0, uTexel.y));
        vec3 dx = abs(px.z - P.z) < abs(P.z - nx.z) ? px - P : P - nx;   // pick the flatter side: no halos at silhouettes
        vec3 dy = abs(py.z - P.z) < abs(P.z - ny.z) ? py - P : P - ny;
        vec3 N = normalize(cross(dx, dy));
        float dist = -P.z;
        float rPx = uRadius * uProjScale / dist;                    // radius in uv
        float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        float ao = 0.0; float R2 = uRadius * uRadius;
        for (int i = 0; i < 12; i++) {
          float t = (float(i) + 0.5) / 12.0;
          float a = ang + t * 6.2831853 * 3.0;                       // 3-turn spiral
          vec2 o = vec2(cos(a), sin(a)) * rPx * t;
          vec3 Q = viewPos(vUv + o * vec2(uTexel.x / uTexel.y, 1.0));   // uv-y units -> aspect-correct
          vec3 v = Q - P;
          float vv = dot(v, v), vn = dot(v, N);
          float f = max(R2 - vv, 0.0);
          ao += f * f * f * max((vn - 0.04 - 0.002 * dist) / (vv + 0.01), 0.0);
        }
        ao = max(0.0, 1.0 - ao * 2.2 / (R2 * R2 * R2 * 12.0));
        ao = mix(ao, 1.0, smoothstep(60.0, 140.0, dist));           // fade out with distance
        gl_FragColor = vec4(vec3(ao), 1.0);
      }`, {
      tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uTanH: { value: new THREE.Vector2() },
      uNear: { value: 0.1 }, uFar: { value: 1800 }, uRadius: { value: 1.4 }, uProjScale: { value: 1 },
    });
    const aoBlurMat = mkPass(`
      uniform sampler2D tAO, tDepth; uniform vec2 uDir; uniform float uNear, uFar; varying vec2 vUv;
      float lin(float d){ return (uNear * uFar) / (uFar - d * (uFar - uNear)); }
      void main(){
        float z0 = lin(texture2D(tDepth, vUv).x);
        float sum = 0.0, wsum = 0.0;
        for (int i = -4; i <= 4; i++) {
          vec2 uv = vUv + uDir * float(i);
          float z = lin(texture2D(tDepth, uv).x);
          float w = exp(-float(i * i) / 8.0) * (1.0 / (1.0 + abs(z - z0) * 4.0 / max(z0, 1.0)));
          sum += texture2D(tAO, uv).r * w; wsum += w;
        }
        gl_FragColor = vec4(vec3(sum / wsum), 1.0);
      }`, { tAO: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uNear: { value: 0.1 }, uFar: { value: 1800 } });
    const compositeMat = mkPass(`
      uniform sampler2D tScene, tDepth, tBloom, tRays, tAO; uniform vec2 uAOTexel; uniform float uAOK;
      uniform mat4 uInvVP, uPrevVP; uniform vec3 uCamPos;
      uniform float uMB, uMaskNear, uExposure, uBloomK, uRaysK, uFlareK, uTime, uAspect, uCA, uNight, uFinal, uFilm, uLDR;
      uniform vec2 uSun; uniform vec3 uSunCol;
      varying vec2 vUv;
      vec3 RRTAndODTFit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      vec3 aces(vec3 c){
        const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        c *= uExposure / 0.6;
        return clamp(O * RRTAndODTFit(I * c), 0.0, 1.0);
      }
      vec3 toSRGB(vec3 v){ return mix(pow(v, vec3(0.41666)) * 1.055 - vec3(0.055), v * 12.92, vec3(lessThanEqual(v, vec3(0.0031308)))); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.1) * 43758.5453); }
      float disc(vec2 uv, vec2 c, float r, float soft){ return 1.0 - smoothstep(r * (1.0 - soft), r, length((uv - c) * vec2(uAspect, 1.0))); }
      void main(){
        float dc = texture2D(tDepth, vUv).x;
        float skyW = step(0.99999, dc);
        vec3 col;
        // ---- camera motion blur (depth reprojection; near pixels — your car — stay sharp)
        if (uMB > 0.001) {
          vec4 wp = uInvVP * vec4(vUv * 2.0 - 1.0, min(dc, 0.9999995) * 2.0 - 1.0, 1.0);
          wp /= wp.w;
          vec4 pc = uPrevVP * wp;
          vec2 prevUv = pc.xy / pc.w * 0.5 + 0.5;
          vec2 vel = (vUv - prevUv) * uMB;
          vel *= smoothstep(uMaskNear, uMaskNear + 7.0, distance(wp.xyz, uCamPos));
          float vl = length(vel);
          if (vl > 0.045) vel *= 0.045 / vl;
          col = vec3(0.0);
          for (int i = 0; i < 10; i++) {
            float t = float(i) / 9.0 - 0.5;
            col += texture2D(tScene, vUv + vel * t).rgb;
          }
          col /= 10.0;
        } else col = texture2D(tScene, vUv).rgb;
        // ---- ambient occlusion (4 bilinear taps = soft 4x4 blur of the half-res buffer)
        if (uAOK > 0.0 && skyW < 0.5) {
          float ao = texture2D(tAO, vUv + uAOTexel * vec2(-1.0, -1.0)).r + texture2D(tAO, vUv + uAOTexel * vec2(1.0, -1.0)).r
                   + texture2D(tAO, vUv + uAOTexel * vec2(-1.0, 1.0)).r + texture2D(tAO, vUv + uAOTexel * vec2(1.0, 1.0)).r;
          col *= mix(1.0, ao * 0.25, uAOK);
        }
        // ---- speed chromatic fringe at the edges
        if (uCA > 0.0005) {
          vec2 off = (vUv - 0.5) * uCA;
          col.r = mix(col.r, texture2D(tScene, vUv + off).r, 0.85);
          col.b = mix(col.b, texture2D(tScene, vUv - off).b, 0.85);
        }
        // ---- glow: bloom + god rays + lens flare (all HDR)
        vec3 glow = texture2D(tBloom, vUv).rgb * uBloomK + texture2D(tRays, vUv).rgb * uRaysK * uSunCol;
        if (uFlareK > 0.001) {
          // occlusion: is the sun's own pixel clear sky?
          float vis = 0.0;
          for (int i = 0; i < 9; i++) {
            vec2 o = vec2(float(i - 3 * (i / 3)) - 1.0, float(i / 3) - 1.0) * 0.006;
            vis += step(0.99999, texture2D(tDepth, uSun + o).x);
          }
          vis /= 9.0;
          float k = uFlareK * vis;
          if (k > 0.001) {
            vec2 axis = vec2(0.5) - uSun;
            vec3 f = vec3(0.0);
            f += disc(vUv, uSun + axis * 0.42, 0.035, 0.6) * vec3(0.55, 0.85, 1.0) * 0.35;
            f += disc(vUv, uSun + axis * 0.70, 0.075, 0.25) * vec3(1.0, 0.6, 0.3) * 0.16;
            f += disc(vUv, uSun + axis * 1.05, 0.022, 0.5) * vec3(0.6, 1.0, 0.6) * 0.4;
            f += disc(vUv, uSun + axis * 1.35, 0.12, 0.15) * vec3(0.5, 0.6, 1.0) * 0.09;
            f += disc(vUv, uSun + axis * 1.75, 0.05, 0.5) * vec3(1.0, 0.45, 0.7) * 0.18;
            f += disc(vUv, uSun + axis * 2.1, 0.17, 0.08) * vec3(0.9, 0.8, 0.6) * 0.05;
            vec2 d = (vUv - uSun) * vec2(uAspect, 1.0);
            f += uSunCol * exp(-abs(d.y) * 90.0) * exp(-abs(d.x) * 2.2) * 0.55;         // anamorphic streak
            float r = length(d);
            f += uSunCol * smoothstep(0.03, 0.0, abs(r - 0.24)) * 0.06;                 // halo ring
            glow += f * k;
          }
        }
        // ---- tone map: geometry through ACES; the sky shader already outputs display-referred colour
        vec3 geo = uLDR > 0.5 ? col + (1.0 - exp(-glow * 1.4)) : aces(col + glow);   // LDR fallback: already tone-mapped
        vec3 mapped = mix(geo, col + (1.0 - exp(-glow * 1.4)), skyW);
        // ---- grade: a touch of contrast + saturation, cooler shadows at night
        float l = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
        mapped = mix(vec3(l), mapped, 1.12);
        mapped = mix(mapped, mapped * vec3(0.92, 0.97, 1.1), uNight * (1.0 - smoothstep(0.0, 0.4, l)) * 0.6);
        mapped = max(mapped, 0.0);
        vec3 c = toSRGB(clamp(mapped, 0.0, 1.0));
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);                                      // gentle S-curve
        vec2 vd = vUv - 0.5;
        c *= 1.0 - dot(vd, vd) * 0.55 * uFilm;                                           // vignette
        c += (hash(vUv * 731.0) - 0.5) * 0.008 * uFilm;                                  // film grain (subtle)
        gl_FragColor = vec4(c, 1.0);
      }`, {
      tScene: { value: null }, tDepth: { value: null }, tBloom: { value: null }, tRays: { value: null },
      tAO: { value: null }, uAOTexel: { value: new THREE.Vector2() }, uAOK: { value: 1 },
      uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uMB: { value: 0 }, uMaskNear: { value: 10 }, uExposure: { value: 1 }, uBloomK: { value: 0.8 }, uRaysK: { value: 0 },
      uFlareK: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uCA: { value: 0 }, uNight: { value: 0 }, uFinal: { value: 1 }, uFilm: { value: 1 }, uLDR: { value: 0 },
      uSun: { value: new THREE.Vector2(-9, -9) }, uSunCol: { value: new THREE.Color(1, 0.85, 0.65) },
    });
    const fxaaMat = mkPass(`
      uniform sampler2D tSrc; uniform vec2 uRes; varying vec2 vUv;
      void main(){
        vec2 ip = 1.0 / uRes;
        vec3 nw = texture2D(tSrc, vUv + vec2(-1.0, -1.0) * ip).rgb, ne = texture2D(tSrc, vUv + vec2(1.0, -1.0) * ip).rgb;
        vec3 sw = texture2D(tSrc, vUv + vec2(-1.0, 1.0) * ip).rgb, se = texture2D(tSrc, vUv + vec2(1.0, 1.0) * ip).rgb;
        vec3 m = texture2D(tSrc, vUv).rgb;
        vec3 L = vec3(0.299, 0.587, 0.114);
        float lnw = dot(nw, L), lne = dot(ne, L), lsw = dot(sw, L), lse = dot(se, L), lm = dot(m, L);
        float lmin = min(lm, min(min(lnw, lne), min(lsw, lse))), lmax = max(lm, max(max(lnw, lne), max(lsw, lse)));
        vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
        float red = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0);
        float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
        dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * ip;
        vec3 a = 0.5 * (texture2D(tSrc, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tSrc, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
        vec3 b = a * 0.5 + 0.25 * (texture2D(tSrc, vUv + dir * -0.5).rgb + texture2D(tSrc, vUv + dir * 0.5).rgb);
        float lb = dot(b, L);
        gl_FragColor = vec4((lb < lmin || lb > lmax) ? a : b, 1.0);
      }`, { tSrc: { value: null }, uRes: { value: new THREE.Vector2() } });

    // ---- sizing (dynamic resolution keeps the frame rate up)
    const dbs = new THREE.Vector2();
    let rtW = 0, rtH = 0;
    function sizeTargets() {
      if (!gfx.supported) return;
      renderer.getDrawingBufferSize(dbs);
      // cap the HDR chain at ~1440p worth of pixels (retina screens upscale from there)
      gfx.maxScale = Math.min(1, Math.sqrt(3.7e6 / Math.max(1, dbs.x * dbs.y)));
      gfx.scale = Math.min(gfx.scale, gfx.maxScale);
      const W = Math.max(8, Math.round(dbs.x * gfx.scale)), H = Math.max(8, Math.round(dbs.y * gfx.scale));
      if (W === rtW && H === rtH) return;
      rtW = W; rtH = H;
      sceneRT.setSize(W, H);
      let w = W, h = H;
      for (let i = 0; i < 5; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); down[i].setSize(w, h); if (i < 4) up[i].setSize(w, h); }
      raysRT.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
      aoRT.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
      aoRT2.setSize(Math.max(1, W >> 1), Math.max(1, H >> 1));
      if (ldrRT) ldrRT.setSize(W, H);
    }
    function setUltra(on) {
      gfx.ultra = on && gfx.supported;
      gfx.hdr = gfx.ultra && gfx.floatRT;
      gfxFlags.hdr = gfx.hdr;
      gfx.reflOn = gfx.ultra;
      renderer.toneMapping = gfx.hdr ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
      skyMat.uniforms.linOut.value = gfx.ultra ? 1 : 0;
      for (const m of sharedRefl) applyRefl(m);
      for (const m of reflectList) applyRefl(m);
      lastBakeTod = -99;   // re-bake the sky env
      gfx.lastT = 0; gfx.slowT = gfx.fastT = 0;
      if (gfx.ultra) sizeTargets();
    }

    const _vp = new THREE.Matrix4(), _prevVP = new THREE.Matrix4(), _sunP = new THREE.Vector3(), _camF = new THREE.Vector3();
    let havePrev = false, gfxTime = 0;
    // character tab: swing the camera round to show you off (front, then the print on your back)
    let previewT = 0;
    const blockedAt = (x, z, y) => nearColliders(x, z, 0.5).some((c) => x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3 && c.h > y);
    let previewOn = false;
    function previewCam(dt) {
      if (!previewOn) { previewOn = true; previewT = 0; }
      previewT += dt;
      const a = player.heading + previewT * 0.5;           // one slow turn all the way round (face, sides, back)
      const sx = Math.sin(a), sz = Math.cos(a);
      const dist = 3.6, rx = -sz, rz = sx;
      _camF.set(player.pos.x + sx * dist, player.pos.y + 1.45, player.pos.z + sz * dist);
      camState.pos.lerp(_camF, previewT < 0.6 ? 1 - Math.exp(-8 * dt) : 1);
      // look a little to the left of you so you stand in the open right half of the screen, beside the menu
      camState.look.set(player.pos.x + rx * 1.15, player.pos.y + 1.02, player.pos.z + rz * 1.15);
      camera.position.copy(camState.pos);
      camera.lookAt(camState.look);
      camera.fov = 42; camera.updateProjectionMatrix();
    }
    let shadowMode = "normal";
    function applyShadows(m) {
      if (m === shadowMode) return;
      shadowMode = m;
      sun.castShadow = m !== "off";
      const sz = m === "high" ? 4096 : 2048;
      const R = m === "high" ? 110 : 80;   // high: sharper AND further
      const sc = sun.shadow.camera;
      if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.updateProjectionMatrix(); }
      if (sun.shadow.mapSize.x !== sz) {
        sun.shadow.mapSize.set(sz, sz);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }   // rebuilt at the new size
      }
    }
    function renderFrame(dt) {
      gfxTime += dt;
      // settings from the pause menu
      const S = cfgRef.current;
      if (!S.mouseCam && mouseLocked) { unlockQuiet = true; document.exitPointerLock(); }
      if (lookRef.current !== appliedLook) { appliedLook = lookRef.current; applyLook(player.rig, appliedLook); }
      if ((menuTabRef.current === "character" || styleOpen) && session.mode === "foot") previewCam(dt); else previewOn = false;
      const wantUltra = S.quality === "ultra" && gfx.supported;
      if (wantUltra !== gfx.ultra) setUltra(wantUltra);
      applyShadows(S.shadows);
      gfx.reflOn = gfx.ultra && S.refl;
      for (const m of sharedRefl) applyRefl(m);
      for (const m of reflectList) applyRefl(m);
      if (!gfx.ultra) {
        renderer.setRenderTarget(null);
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
        havePrev = false;
        return;
      }
      if (S.resScale !== gfx.resMode) {   // fixed or auto resolution
        gfx.resMode = S.resScale;
        gfx.lockScale = S.resScale !== "auto";
        gfx.scale = gfx.lockScale ? S.resScale : gfx.maxScale;
        sizeTargets();
      }
      // dynamic resolution: drop when frames run long, recover when there's headroom
      const now = performance.now();
      const ms = Math.min(100, gfx.lastT ? now - gfx.lastT : 16);   // real frame time (dt is clamped)
      gfx.lastT = now;
      gfx.ema += (ms - gfx.ema) * 0.05;
      if (!gfx.lockScale) {
        const s = ms / 1000;
        if (gfx.ema > 21) { gfx.slowT += s; gfx.fastT = 0; } else if (gfx.ema < 12.5) { gfx.fastT += s; gfx.slowT = 0; } else { gfx.slowT = 0; gfx.fastT = 0; }
        if (gfx.slowT > 2 && gfx.scale > 0.55) { gfx.scale = Math.max(0.55, gfx.scale - 0.1); gfx.slowT = 0; sizeTargets(); }
        if (gfx.fastT > 5 && gfx.scale < gfx.maxScale) { gfx.scale = Math.min(gfx.maxScale, gfx.scale + 0.1); gfx.fastT = 0; sizeTargets(); }
      }
      const focusV = session.mode === "foot" ? null : car;
      // one face of the reflection cube, centred on you (your own car hidden so it doesn't reflect itself)
      if (gfx.reflOn) {
        const fp = session.mode === "foot" ? player.pos : car.pos;
        cubeCam.position.set(fp.x, fp.y + 1.1, fp.z);
        cubeCam.updateMatrixWorld(true);
        if (focusV) focusV.group.visible = false;
        const pv = player.rig.g.visible;
        player.rig.g.visible = false;
        const W = cubes[1 - cubeR];
        W.texture.generateMipmaps = gfx.face === 5;   // build mips once all six faces are fresh
        renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(W, gfx.face);
        renderer.render(scene, cubeCam.children[gfx.face]);
        W.texture.generateMipmaps = true;
        if (focusV) focusV.group.visible = true;
        player.rig.g.visible = pv;
        gfx.face = (gfx.face + 1) % 6;
        if (gfx.face === 0) {   // swap: the freshly finished cube becomes the one everything reflects
          cubeR = 1 - cubeR;
          for (const m of sharedRefl) applyRefl(m);
          for (const m of reflectList) applyRefl(m);
        }
      }
      // main HDR scene
      renderer.shadowMap.needsUpdate = true;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      const sT = sceneRT.texture, dT = sceneRT.depthTexture;
      // AO
      const A = aoMat.uniforms;
      A.tDepth.value = dT;
      A.uTexel.value.set(1 / aoRT.width, 1 / aoRT.height);
      const th = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      A.uTanH.value.set(th * camera.aspect, th);
      A.uNear.value = camera.near; A.uFar.value = camera.far;
      A.uProjScale.value = 0.5 / th;   // metres at 1 m distance -> uv
      if (S.ao) {
        pass(aoMat, aoRT);
        const B = aoBlurMat.uniforms;
        B.tDepth.value = dT; B.uNear.value = camera.near; B.uFar.value = camera.far;
        B.tAO.value = aoRT.texture; B.uDir.value.set(1.5 / aoRT.width, 0); pass(aoBlurMat, aoRT2);
        B.tAO.value = aoRT2.texture; B.uDir.value.set(0, 1.5 / aoRT.height); pass(aoBlurMat, aoRT);
      }
      if (S.bloom) {
        // bloom chain
        prefilterMat.uniforms.tSrc.value = sT;
        prefilterMat.uniforms.uTexel.value.set(1 / rtW, 1 / rtH);
        pass(prefilterMat, down[0]);
        for (let i = 1; i < 5; i++) {
          downMat.uniforms.tSrc.value = down[i - 1].texture;
          downMat.uniforms.uTexel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
          pass(downMat, down[i]);
        }
        for (let i = 3; i >= 0; i--) {
          const src = i === 3 ? down[4] : up[i + 1];
          upMat.uniforms.tSrc.value = src.texture;
          upMat.uniforms.tAdd.value = down[i].texture;
          upMat.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
          pass(upMat, up[i]);
        }
      }
      // sun on screen? (drives god rays + lens flare)
      const U = compositeMat.uniforms;
      _sunP.copy(SUN_DIR).multiplyScalar(600).add(camera.position).project(camera);
      camera.getWorldDirection(_camF);
      const facing = THREE.MathUtils.clamp((_camF.dot(SUN_DIR) - 0.25) / 0.5, 0, 1);
      const sunVis = skyMat.uniforms.sunVis.value * (1 - wet);
      const sunUV = U.uSun.value.set(_sunP.x * 0.5 + 0.5, _sunP.y * 0.5 + 0.5);
      const onScr = sunUV.x > -0.3 && sunUV.x < 1.3 && sunUV.y > -0.3 && sunUV.y < 1.3 && _camF.dot(SUN_DIR) > 0;
      const low = 1 - smooth(0.04, 0.55, SUN_DIR.y);
      U.uRaysK.value = S.sunFx && onScr ? sunVis * facing * (0.2 + 0.6 * low) : 0;
      U.uFlareK.value = S.sunFx && onScr && sunUV.x > 0 && sunUV.x < 1 && sunUV.y > 0 && sunUV.y < 1 ? sunVis * facing : 0;
      U.uSunCol.value.copy(skyMat.uniforms.sunCol.value);
      if (U.uRaysK.value > 0.01) {
        raysMat.uniforms.tSrc.value = sT;
        raysMat.uniforms.tDepth.value = dT;
        raysMat.uniforms.uSun.value.copy(sunUV);
        raysMat.uniforms.uAspect.value = rtW / rtH;
        pass(raysMat, raysRT);
      } else if (gfx.raysDirty !== false) {
        renderer.setRenderTarget(raysRT); renderer.setClearColor(0x000000, 1); renderer.clear(true, false, false);
        gfx.raysDirty = false;
      }
      if (U.uRaysK.value > 0.01) gfx.raysDirty = true;
      // camera motion blur: how far did the view move this frame?
      camera.updateMatrixWorld();
      _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      U.uInvVP.value.copy(_vp).invert();
      U.uPrevVP.value.copy(havePrev ? _prevVP : _vp);
      const spd = session.mode === "drive" ? car.vel.length() : 0;
      U.uMB.value = havePrev && S.motionBlur ? smooth(8, 30, spd) * 0.6 * (1 - Math.min(1, camShake * 6)) : 0;
      U.uMaskNear.value = session.mode === "drive" ? camera.position.distanceTo(car.pos) + car.halfL + 0.8 : 3;
      U.uCA.value = S.speedFx ? smooth(20, 45, spd) * (car.boosting ? 0.012 : 0.006) : 0;
      U.uCamPos.value.copy(camera.position);
      U.uExposure.value = renderer.toneMappingExposure;
      U.uBloomK.value = S.bloom ? (0.32 + 0.3 * lightsOn + 0.18 * wet) / 4 : 0;
      U.uFilm.value = S.film ? 1 : 0;
      U.uLDR.value = gfx.hdr ? 0 : 1;
      prefilterMat.uniforms.uThresh.value = gfx.hdr ? 2.0 : 0.82;
      prefilterMat.uniforms.uKnee.value = gfx.hdr ? 0.6 : 0.12;
      U.uTime.value = gfxTime;
      U.uAspect.value = rtW / rtH;
      U.uNight.value = nightF;
      U.tAO.value = aoRT.texture; U.uAOTexel.value.set(1 / aoRT.width, 1 / aoRT.height);
      U.uAOK.value = S.ao ? 0.9 : 0;
      U.tScene.value = sT; U.tDepth.value = dT; U.tBloom.value = up[0].texture; U.tRays.value = raysRT.texture;
      if (ldrRT) {
        pass(compositeMat, ldrRT);
        fxaaMat.uniforms.tSrc.value = ldrRT.texture;
        fxaaMat.uniforms.uRes.value.set(rtW, rtH);
        pass(fxaaMat, null);
      } else pass(compositeMat, null);
      _prevVP.copy(_vp);
      havePrev = true;
    }
    function toggleGraphics() {
      if (!gfx.supported) { flash("ULTRA NEEDS WEBGL2 — UPDATE YOUR BROWSER", "#ffb08a", 1.8); return; }
      const next = cfgRef.current.quality === "ultra" ? "classic" : "ultra";
      setCfg((c) => ({ ...c, quality: next }));
      flash(next === "ultra" ? "GRAPHICS · ULTRA" : "GRAPHICS · CLASSIC", next === "ultra" ? "#9fe8ff" : "#ffe9c9", 1.6);
    }
    setUltra(gfx.ultra);

    // what the pause menu can read and change
    gameApi.current = {
      state: () => ({ tod, rain: rainOn, ultraOk: gfx.supported, guest: isGuest(), inRace: !!race && race.phase !== "left", ...wheelState() }),
      leaveRace: () => { if (race && race.phase === "lobby") { race = null; raceHud(""); flash("YOU LEFT THE RACE", "#ffd38a", 1.6); } else raceLeave("YOU LEFT THE RACE"); },
      setTod: (h) => { tod = h; envBakeT = 0; updateEnvironment(0); netEvent("tod", { v: h }); },
      setRain: (on) => { rainOn = on; wet = on ? 1 : 0; envBakeT = 0; updateEnvironment(0); netEvent("rain", { v: on }); },
      netJoin: (room, name) => netJoin(room, name),
      closeMap: () => toggleMap(false),
      respawn: () => { if (race) raceLeave(); if (player.air) { player.air = null; myChute.visible = false; } overlayT = 0; respawnPlayer(); flash("RESPAWNED · WANTED LEVEL CLEARED", "#9fe8ff", 2); },
      netLeave: () => netLeave(false),
      resetCar: () => resetCar(),
      releaseInputs: () => { for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; if (timeFast) netEvent("fast", { v: false }); timeFast = false; if (wheelOpen) closeWheel(); },
      selectWeapon: (i) => selectWeapon(i),
      unlockMouse: () => { if (mouseLocked) { unlockQuiet = true; document.exitPointerLock(); } },
      closeWheel: (i) => closeWheel(i),
    };
    if (!gfx.supported) setCfg((c) => ({ ...c, quality: "classic" }));
    // test builds only (TEST_HOOKS=1 npm run build): lets automated tests inspect the game
    if (typeof __TEST_HOOKS__ !== "undefined" && __TEST_HOOKS__) {
      window.__dd = { net, traffic, getTod: () => tod, getRain: () => rainOn, player, car: () => car, session, isGuest,
        law, peds, vehicles, remoteTargets, remoteVehs, hitPed, plHP: () => Math.round(pl.hp), plArmor: () => Math.round(pl.armor), setStars: (n) => { law.stars = n; law.heat = STAR_HEAT[n]; law.lastSeen = simNow; }, race: () => race, raceDef: () => RACE, trk: () => TRK, to: () => TO,
        raceShot: (v, pt) => raceShot(v, pt), tyreWorld: (v, k, o) => tyreWorld(v, k, o), riding: () => riding };
    }

    /* =====================================================================
       ONLINE — rooms on the game server (/ws/<ROOM>). The first player in a
       room is the HOST: their game runs the shared world (clock, weather,
       traffic lights, traffic) and streams it ~8x a second. Everyone sends
       their own player + car ~12x a second. Guests send world-changing
       events (hit a traffic car, steal one, change the weather) to the host.
       If the host leaves, the longest-connected guest takes over.
       ===================================================================== */
    function netSend(o) { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(o)); }
    function netEvent(k, o = {}) { if (isGuest()) netSend({ t: "e", k, ...o }); }
    function netDirect(to, o) { if (online()) netSend({ t: "d", to, ...o }); }
    function netUI() {
      setNetInfo({
        state: net.state, room: net.room, id: net.id, host: net.host, err: net.err, name: net.name,
        peers: [...net.peers.values()].map((p) => ({ id: p.id, name: p.name })),
      });
    }
    const PEER_LOOKS = [
      [0xd9a878, 0x1c1c22, 0x8a1c2b, 0x2a2a30], [0x8d5a3b, 0x0f0f12, 0x1f6f4a, 0x3b3f4a], [0xf1c9a5, 0x6b4a2b, 0xe0a321, 0x22324f],
      [0x5c3a24, 0x0d0d0f, 0x6a3fb5, 0x1d1d22], [0xe8bc96, 0xb88a4a, 0xd94f2b, 0x3a3a3a], [0xc68e62, 0x2a1c12, 0x2f8fd8, 0x2b2b33],
    ];
    function hashId(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
    function makeNameTag(name) {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 64;
      const g = c.getContext("2d");
      g.font = "700 30px ui-sans-serif, system-ui, sans-serif";
      const w = Math.min(244, g.measureText(name).width + 30);
      g.fillStyle = "rgba(18,16,38,0.72)";
      g.beginPath(); g.roundRect ? g.roundRect(128 - w / 2, 10, w, 44, 22) : g.rect(128 - w / 2, 10, w, 44); g.fill();
      g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(name, 128, 33);
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
      s.scale.set(1.9, 0.48, 1);
      s.renderOrder = 10;
      scene.add(s);
      return s;
    }
    function addPeer(id, name) {
      if (net.peers.has(id) || id === net.id) return;
      const L = PEER_LOOKS[hashId(id) % PEER_LOOKS.length];
      const rig = makeHuman({ skin: L[0], hair: L[1], top: L[2], bottom: L[3], shoe: 0xe8e8ea, backLabel: [name.toUpperCase().slice(0, 12)], backFont: 40 });
      rig.g.visible = false;
      const gun = new THREE.Group(); gun.position.y = -0.25; rig.foreL.add(gun);
      net.peers.set(id, {
        id, name, rig, gun, gunIdx: -1, tag: makeNameTag(name), st: null, rt: 0,
        x: 0, y: 0, z: 0, h: 0, walkT: 0, veh: null, vehKey: "", vx: 0, vz: 0, vh: 0, vy: 0, seen: false,
        copCars: new Map(), copPeds: new Map(), chute: null,
      });
    }
    function disposeGroup(g) {
      scene.remove(g);
      const shared = new Set([headLampMat, glassMat, gunMat, woodMat, darkTrim]);
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !shared.has(o.material)) o.material.dispose(); });
    }
    function removePeer(id) {
      const p = net.peers.get(id);
      if (!p) return;
      disposeGroup(p.rig.g);
      scene.remove(p.tag); p.tag.material.map.dispose(); p.tag.material.dispose();
      if (p.veh) disposeVehicle(p.veh);
      for (const c of p.copCars.values()) disposeVehicle(c.v);
      for (const c of p.copPeds.values()) disposeGroup(c.rig.g);
      if (p.chute) disposeGroup(p.chute);
      net.peers.delete(id);
    }
    function clearPeers() { for (const id of [...net.peers.keys()]) removePeer(id); }

    // ---- connect / leave
    function netJoin(room, name) {
      netLeave(true);
      room = String(room || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (!room) return;
      net.room = room; net.name = (name || "Player").trim().slice(0, 16) || "Player";
      net.state = "connecting"; net.err = ""; netUI();
      const proto = location.protocol === "https:" ? "wss" : "ws";
      let ws;
      try { ws = new WebSocket(`${proto}://${location.host}/ws/${room}?name=${encodeURIComponent(net.name)}`); }
      catch (e) { net.state = "error"; net.err = "Can't reach the game server"; netUI(); return; }
      net.ws = ws;
      ws.onmessage = (ev) => { if (net.ws === ws) { try { netMsg(JSON.parse(ev.data)); } catch (e) { console.error("net message failed", e); } } };
      ws.onclose = () => {
        if (net.ws !== ws) return;
        const wasOn = net.state === "on", wasGuest = isGuest();
        net.ws = null; clearPeers();
        net.state = "error"; net.err = wasOn ? "Disconnected from the room" : net.err || "Can't reach the game server";
        net.host = net.id;
        if (wasGuest) becomeHost(true);
        netUI();
        if (wasOn) flash("DISCONNECTED", "#ff6b5c", 2);
      };
      try { const u = new URL(location.href); u.searchParams.set("room", room); history.replaceState(null, "", u); } catch (e) { /* file:// */ }
    }
    function netLeave(silent) {
      const wasGuest = isGuest();
      if (net.ws) { const ws = net.ws; net.ws = null; try { ws.close(1000, "leave"); } catch (e) { /* closed */ } }
      clearPeers();
      net.state = "off"; net.host = net.id; netClockOff = 0;
      if (wasGuest) becomeHost(true);
      if (!silent) { try { const u = new URL(location.href); u.searchParams.delete("room"); history.replaceState(null, "", u); } catch (e) { /* file:// */ } }
      netUI();
    }
    function netMsg(m) {
      switch (m.t) {
        case "hello": {
          net.id = m.id; net.host = m.host; net.state = "on"; net.err = "";
          for (const p of m.peers) addPeer(p.id, p.name);
          if (isGuest()) becomeGuest();
          flash(m.peers.length ? `JOINED ROOM ${net.room}` : `ROOM ${net.room} · SHARE THE LINK`, "#9fe8ff", 2.2);
          netUI();
          break;
        }
        case "join": addPeer(m.id, m.name); net.host = m.host; flash(`${m.name.toUpperCase()} JOINED`, "#9fe870", 1.8); netUI(); break;
        case "leave": {
          const p = net.peers.get(m.id), wasGuest = isGuest();
          if (p) flash(`${p.name.toUpperCase()} LEFT`, "#ffd38a", 1.6);
          hostFastReq.delete(m.id);
          removePeer(m.id);
          net.host = m.host;
          if (wasGuest && !isGuest()) { net.worldT = 0; hostFastReq.clear(); becomeHost(false); }
          netUI();
          break;
        }
        case "full": net.err = "That room is full (8 players)"; netUI(); break;
        case "s": peerState(m); break;
        case "w": if (isGuest() && m.f === net.host) applyWorld(m); break;
        case "e": if (!isGuest()) hostEvent(m); break;
        case "d": directMsg(m); break;
        default: break;
      }
    }
    // a guest's own traffic is replaced by the host's
    function becomeGuest() {
      for (const t of traffic) t.mode = "off";
      net.ignore.clear();
    }
    // the host left (or we went offline): carry on running the world from where it was
    function becomeHost(quiet) {
      if (quiet) netClockOff = 0;          // taking over mid-session: keep the shared clock running smoothly
      for (const t of traffic) {
        if (t.mode === "ai") { t.cruise = Math.max(9, t.speed || 12); t.waitT = 0; }
        t.sCorr = 0;
      }
      if (!quiet && online()) flash("YOU'RE NOW HOSTING THE CITY", "#9fe8ff", 2);
    }

    // ---- a friend hit one of MY officers / police cars
    function directMsg(m) {
      const from = net.peers.get(m.f);
      if (m.k === "pvp") {
        if (session.mode === "foot" && inStyle(player.pos.x, player.pos.z)) return;   // the studio is a safe zone
        if (from) from.hitMeT = performance.now() / 1000;   // now they're fair game for your auto-aim
        if (overlayT > 0) return;
        const wasAlive = pl.hp > 0;
        if (session.mode === "foot") {
          const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
          const blocked = m.kb && pl.block && -(m.dx * fx + m.dz * fz) > 0.35;
          playerHurt(m.d * (m.kb ? (blocked ? 0.15 : 0.75) : 1), player.pos.x - m.dx, player.pos.z - m.dz);
          if (m.kb && !blocked) {
            pl.react = 0.42; pl.reactKind = m.r || "head"; pl.reactSide = Math.random() < 0.5 ? 1 : -1;
            pl.kbx = m.dx * m.kb * 0.8; pl.kbz = m.dz * m.kb * 0.8;
            if (pl.atk && pl.atk.t < ATK[pl.atk.kind].at * 0.8) pl.atk = null;
            if (Math.random() < (m.kn || 0) * 0.6) knockPlayer(m.dx * 3, m.dz * 3, 4, 1.6);
          } else if (!m.kb) { pl.kbx += m.dx * 0.9; pl.kbz += m.dz * 0.9; }
          camShake = Math.max(camShake, 0.06);
        } else if (session.mode === "drive") {
          damageVehicle(car, m.d * 0.05, car.pos.x, car.pos.z);
          playerHurt(m.d * (car.isBike ? 0.8 : car.isHeli ? 0.15 : 0.12), car.pos.x - m.dx, car.pos.z - m.dz);
        }
        if (wasAlive && pl.hp <= 0 && from) { netDirect(from.id, { k: "kill" }); flash(`WASTED BY ${from.name.toUpperCase()}`, "#ff6b5c", 3); }
        return;
      }
      if (m.k === "kill") { if (from) flash(`YOU TOOK DOWN ${from.name.toUpperCase()}`, "#9fe870", 2.4); return; }
      if (m.k === "ride") { if (from) rideRequest(from); return; }
      if (m.k === "seat") { if (from) startRide(from, m.s); return; }
      if (m.k === "tyre") {
        if (session.mode === "drive" && car.racing && car.raceSkin && m.w >= 0 && m.w < 4) {
          punctureLocal(car, m.w); camShake = Math.max(camShake, 0.2);
          flash(`${from ? from.name.toUpperCase() : "SOMEONE"} SHOT YOUR TYRE · GRAB A GREEN REPAIR`, "#ff6b5c", 2.2);
        }
        return;
      }
      if (m.k === "carhit") {
        if (session.mode === "drive") { if (m.d >= 300 && !car.racing && !car.wreck) { car.health = 0; explodeVehicle(car); } else damageVehicle(car, Math.min(60, m.d), car.pos.x, car.pos.z); }
        return;
      }
      if (m.k === "cophit") {
        const p = peds[m.i];
        if (!p || !p.cop || p.seat > 0) return;
        const wasAngry = p.angry;
        if (m.kb) {   // a punch / bat
          p.hp -= m.d; p.react = 0.42; p.reactKind = m.r || "head"; p.kbx = m.dx * m.kb; p.kbz = m.dz * m.kb;
          if (p.hp <= 0) { knockPed(p, m.dx * 6, m.dz * 6, 14); p.ko = true; p.koT = 0; }
          else if (Math.random() < (m.kn || 0)) knockPed(p, m.dx * m.kb * 1.5, m.dz * m.kb * 1.5, 7);
        } else hitPed(p, m.d, m.dx, m.dz, false);
        p.angry = wasAngry;   // they don't blame you for your friend
      } else if (m.k === "copcar") {
        const v = vehicles.find((o) => o.netId === m.n);
        if (v) damageVehicle(v, m.d, v.pos.x, v.pos.z);
      }
    }
    // ---- my state -> everyone
    const r2 = (v) => Math.round(v * 100) / 100;
    function sendState() {
      const drive = session.mode === "drive" || session.mode === "garage";
      const m = {
        t: "s", m: drive ? "d" : session.mode === "foot" ? "f" : "x",
        p: [r2(player.pos.x), r2(player.pos.y), r2(player.pos.z)], h: r2(player.heading), sp: r2(player.animSpeed),
        w: pl.wi, a: !curW().melee && pl.aimT > 0 ? 1 : 0, g: curW().melee && (pl.guardT > 0 || pl.block) ? 1 : 0,
        bl: pl.block ? 1 : 0, ak: pl.atk ? pl.atk.kind : 0, at: pl.atk ? r2(pl.atk.t) : 0, tl: r2(player.tilt || 0),
        ai: player.air ? (player.air.chute ? 2 : 1) : 0,
        rk: pl.react > 0.05 ? pl.reactKind : 0, sp2: pl.sprint ? 1 : 0, rl: pl.reloadT > 0 ? 1 : 0,
      };
      // my look every couple of seconds (and whenever it changes)
      net.lookT = (net.lookT || 0) - 1 / 12;
      const L = lookRef.current;
      if (net.lookT <= 0 || L !== net.lookSent) {
        net.lookT = 2; net.lookSent = L;
        m.lk = [L.skin, L.hair, L.top, L.bot, L.shoe, L.style, L.shades ? 1 : 0, L.back, L.facial || "none", L.eyes ?? 0x3b2a1a, L.hat || "none", L.hatCol ?? 0x1d1d22];
      }
      // my police: friends see them and can fight them
      const cc = [], cp = [];
      for (const v of vehicles) {
        if (v.kind !== "police" || v.remote || v === car || !v.ai) continue;
        if (!v.netId) v.netId = ++netCopId;
        cc.push([v.netId, r2(v.pos.x), r2(v.pos.z), r2(v.heading), r2(v.vel.x), r2(v.vel.z), law.stars > 0 && v.ai.active ? 1 : 0, v.wreck ? 1 : 0]);
      }
      for (const p of peds)
        if (p.cop && p.seat === 0 && cp.length < 14 && (p.state === "cop" || p.state === "down" || p.state === "getup"))
          cp.push([p.idx, r2(p.pos.x), r2(p.pos.z), r2(p.heading), r2(p.animSpeed), p.shootT > 0 || law.stars >= 3 || p.angry ? 1 : 0, p.state === "down" ? 1 : 0]);
      if (cc.length) m.cc = cc;
      if (cp.length) m.cp = cp;
      if (netShots.length) { m.sh = netShots.slice(); netShots.length = 0; }
      if (riding) m.rd = [riding.id, riding.seat];
      if (race) {
        m.rc = [race.id, race.prog, race.finishT ? Math.round(race.finishT * 1000) : 0, race.out ? 1 : 0, Math.round(race.dist * 10) / 10];
        if (race.owner === myRaceId() && race.phase !== "post" && race.phase !== "left") {
          const tt = rtNow();
          m.ro = [race.id, race.laps, race.phase === "lobby" ? 0 : race.phase === "count" ? 1 : 2,
            r2(race.phase === "lobby" ? race.lobbyEnd - tt : race.goAt - tt), race.members];
        }
      }
      if (session.mode !== "foot" || car !== ownCar || drive) {
        m.v = {
          k: car.kind, ty: car.type ? TTYPES.indexOf(car.type) : -1, c: car.col,
          x: r2(car.pos.x), y: r2(car.pos.y), z: r2(car.pos.z), h: r2(car.heading), vx: r2(car.vel.x), vz: r2(car.vel.z),
          b: car.tailMat.emissiveIntensity > 2 ? 1 : 0, hp: Math.round(car.health), wr: car.wreck ? 1 : 0,
        };
        if (car.racing && car.rr) {
          let tp = 0; if (car.raceSkin) car.raceSkin.userData.wheels.forEach((w, k) => { if (w.flat) tp |= 1 << k; });
          Object.assign(m.v, { rs: 1, tp, pt: r2(car.rr.pitch), rl: r2(car.rr.roll), bo: car.boosting ? 1 : 0 });
        }
      }
      netSend(m);
    }
    function peerState(m) {
      const p = net.peers.get(m.f);
      if (!p) return;
      const first = !p.st;
      p.st = m; p.rt = performance.now() / 1000;
      if (m.sh) for (let i = 0; i + 5 < m.sh.length; i += 6) {   // their gunfire
        _shA.set(m.sh[i], m.sh[i + 1], m.sh[i + 2]); _shB.set(m.sh[i + 3], m.sh[i + 4], m.sh[i + 5]);
        addTracer(_shA, _shB, true); muzzleFlash(_shA, false);
      }
      if (m.lk) {
        const key = m.lk.join("|");
        if (key !== p.lkKey) {
          p.lkKey = key;
          applyLook(p.rig, { skin: m.lk[0], hair: m.lk[1], top: m.lk[2], bot: m.lk[3], shoe: m.lk[4], style: m.lk[5], shades: !!m.lk[6], back: m.lk[7], facial: m.lk[8], eyes: m.lk[9], hat: m.lk[10], hatCol: m.lk[11] });
        }
      }
      if (first) { p.x = m.p[0]; p.y = m.p[1]; p.z = m.p[2]; p.h = m.h; }
      if (m.v) {
        const key = `${m.v.k}:${m.v.ty}:${m.v.c}`;
        if (key !== p.vehKey) {
          if (p.veh) disposeVehicle(p.veh);
          p.veh = buildRemoteVehicle(m.v); p.vehKey = key;
          p.veh.peerId = p.id; p.veh.peerCar = true;
          p.vx = m.v.x; p.vz = m.v.z; p.vh = m.v.h; p.vy = m.v.y;
        }
      }
    }


    /* =====================================================================
       PARKED CARS — the cars along the curbs near you are real: get in and go.
       ===================================================================== */
    const PARKED = props.filter((o) => !o.bar && o.ci != null);
    const PARK_TYPES = ["sedan", "sedan", "suv", "taxi", "super", "van", "sedan", "suv"].map((n) => TTYPES.find((t) => t.name === n));
    const _zeroM = new THREE.Matrix4().makeScale(0, 0, 0), _pm = new THREE.Matrix4();
    let parkT = 0;
    function parkedShow(o, on) {
      if (on) {
        _pm.makeScale(o.sx, o.sy, o.sz); _pm.setPosition(o.x, 0.2 + o.sy / 2, o.z); pMesh.setMatrixAt(o.i, _pm);
        _pm.makeScale(o.vertical ? 1.6 : 2.0, 0.55, o.vertical ? 2.0 : 1.6); _pm.setPosition(o.x, 1.2, o.z); pCab.setMatrixAt(o.ci, _pm);
      } else { pMesh.setMatrixAt(o.i, _zeroM); pCab.setMatrixAt(o.ci, _zeroM); }
      if (o.c) o.c.off = !on;
      pMesh.instanceMatrix.needsUpdate = pCab.instanceMatrix.needsUpdate = true;
    }
    function updateParked(dt) {
      parkT -= dt;
      if (parkT > 0) return;
      parkT = 0.5;
      const fx = focusPos.x, fz = focusPos.z;
      let live = 0;
      for (const o of PARKED) {
        if (!o.v) continue;
        const v = o.v;
        if (vehicles.indexOf(v) < 0) { o.v = null; o.taken = true; continue; }   // gone (wrecked / cleaned up)
        if (Math.hypot(v.pos.x - o.x, v.pos.z - o.z) > 3 || (v === car && session.mode !== "foot")) {   // someone drove it off: the spot stays empty
          if (Math.hypot(v.pos.x - o.x, v.pos.z - o.z) > 3) { o.v = null; o.taken = true; v.parkSpot = null; continue; }
        }
        if (Math.hypot(o.x - fx, o.z - fz) > 130 && v !== car) { disposeVehicle(v); o.v = null; parkedShow(o, true); continue; }
        live++;
      }
      if (onTrackPos(car.pos.x, car.pos.z)) return;
      const near = PARKED.filter((o) => !o.v && !o.taken && Math.abs(o.x - fx) < 95 && Math.abs(o.z - fz) < 95)
        .sort((a, b) => Math.hypot(a.x - fx, a.z - fz) - Math.hypot(b.x - fx, b.z - fz));
      for (const o of near) {
        if (live >= 10) break;
        if (Math.hypot(o.x - fx, o.z - fz) > 92) break;
        const ty = PARK_TYPES[(o.i * 7) % PARK_TYPES.length];
        const v = buildFromTraffic(ty, ty.taxi ? 0xf2c12e : o.col);
        v.parkSpot = o;
        v.heading = o.vertical ? ((o.i % 2) ? 0 : Math.PI) : ((o.i % 2) ? Math.PI / 2 : -Math.PI / 2);
        v.pos.set(o.x, 0, o.z); v.vel.set(0, 0, 0);
        v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
        o.v = v; parkedShow(o, false); live++;
      }
    }

    /* =====================================================================
       PASSENGERS — online, hop into a friend's car (3 seats) or helicopter
       (2 seats; bikes take 1 on the back). E next to their vehicle asks for a
       seat; E again gets out (in the air you jump and pull the cord).
       ===================================================================== */
    let riding = null, rideAsk = 0, carSwap = null;
    const rideSeats = (v) => (v.isHeli ? 2 : v.isBike ? 1 : 3);
    function seatLocal(v, k, out) {
      if (v.isBike) return out.set(0, (v.spec.seatY || 0.42) + 0.05, -0.45);
      if (v.isHeli) return out.set(k === 0 ? -0.42 : 0.42, v.spec.seatY || 0.6, k === 0 ? 0.55 : -0.7);
      const sx = Math.abs(v.seatX ?? 0.42) || 0.42, hz = (v.doors && v.doors[0] ? v.doors[0].hingeZ : 0.6) - 0.52;
      return out.set(k === 0 ? -sx : k === 1 ? sx : -sx, v.spec.seatY || 0.05, k === 0 ? hz : hz - 0.95);
    }
    const _seat = new THREE.Vector3();
    function seatWorld(v, k, out) {
      seatLocal(v, k, _seat);
      vLocalToWorld(v, _seat.x, _seat.z, out);
      out.y = v.pos.y + _seat.y;
      return out;
    }
    // a friend's vehicle you could ride in (they're driving it)
    function friendRideNear() {
      if (!online() || session.mode !== "foot" || riding || player.air) return null;
      let best = null, bd = 3.2;
      for (const p of net.peers.values()) {
        if (!p.veh || !p.st || p.st.m !== "d" || p.st.v && p.st.v.rs) continue;
        const v = p.veh;
        if (Math.abs(v.pos.y - player.pos.y) > 2) continue;
        const d = boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) {   // only if their car is closer than anything of yours you could get into
        const mine = nearestVehicle(2.8);
        if (mine && boxDist(player.pos.x, player.pos.z, mine.pos.x, mine.pos.z, mine.heading, mine.halfW, mine.halfL) < bd) return null;
      }
      return best;
    }
    function askRide(p) {
      if (performance.now() / 1000 - rideAsk < 1) return;
      rideAsk = performance.now() / 1000;
      netDirect(p.id, { k: "ride" });
      flash(`ASKING ${p.name.toUpperCase()} FOR A SEAT…`, "#9fe8ff", 1.2);
    }
    // driver side: who's riding with me
    function myRiders() {
      const out = [];
      for (const p of net.peers.values()) if (p.st && p.st.rd && p.st.rd[0] === net.id) out.push(p);
      return out;
    }
    function rideRequest(from) {
      if (session.mode !== "drive" || car.racing || car.wreck) { netDirect(from.id, { k: "seat", s: -1 }); return; }
      const taken = new Set(myRiders().map((p) => p.st.rd[1]));
      for (const q of pendingSeats) if (performance.now() / 1000 - q.t < 3) taken.add(q.s);
      let s = -1;
      for (let k = 0; k < rideSeats(car); k++) if (!taken.has(k)) { s = k; break; }
      if (s >= 0) pendingSeats.push({ s, t: performance.now() / 1000 });
      netDirect(from.id, { k: "seat", s });
      if (s >= 0) flash(`${from.name.toUpperCase()} HOPPED IN`, "#9fe870", 1.6);
    }
    const pendingSeats = [];
    function startRide(p, s) {
      if (s < 0) { flash(`NO SPACE IN ${p.name.toUpperCase()}'S ${p.veh && p.veh.isHeli ? "HELICOPTER" : "RIDE"}`, "#ffd38a", 1.6); return; }
      if (!p.veh || session.mode !== "foot") return;
      riding = { id: p.id, seat: s, lost: 0 };
      player.seat = 1; player.vel.set(0, 0, 0); player.animSpeed = 0;
      pl.atk = null; pl.block = false;
      flash(`RIDING WITH ${p.name.toUpperCase()} · ${keyLabel((cfgRef.current.binds || DEFAULT_BINDS).enter)} TO GET OUT`, "#9fe870", 2);
    }
    function endRide(jump) {
      if (!riding) return;
      const p = net.peers.get(riding.id), v = p && p.veh;
      riding = null; player.seat = 0;
      if (carSwap) { car = carSwap; carSwap = null; }
      if (v) {
        // step out on the side of the seat
        vLocalToWorld(v, (v.halfW + 0.9) * (Math.sign(_seat.x) || -1), 0, player.pos);
        const g = landHeightAt(player.pos.x, player.pos.z, v.pos.y + 1);
        if (v.pos.y - g > 3) {   // out of a helicopter: you're skydiving
          player.pos.y = v.pos.y - 0.5;
          player.air = { vx: v.vel.x, vz: v.vel.z, vy: 0, chute: false, t: 0, hbPrev: true, openT: 0, noChute: false };
        } else player.pos.y = g;
      }
      player.heading = v ? v.heading : player.heading;
      if (!jump) flash("OUT", "#9fe8ff", 0.8);
    }
    function updateRide(dt) {
      const p = net.peers.get(riding.id), v = p && p.veh;
      const ok = p && v && p.st && p.st.m === "d" && !(p.st.v && p.st.v.rs);
      riding.lost = ok ? 0 : riding.lost + dt;
      if (riding.lost > 0.8 || !online()) { endRide(false); return; }
      if (!ok) return;
      seatWorld(v, riding.seat, player.pos);
      player.heading = v.heading; player.vel.copy(v.vel); player.animSpeed = 0; player.seat = 1;
    }

    /* =====================================================================
       STREET RACE — drive into RACE HQ (the garage across from Ayan Autos)
       and stop on the chequered pad. Friends get 20 s to join (solo races
       get three AI rivals), then every racer goes to the Drift District
       Raceway: a circuit far outside the city with hills, banked corners,
       crests, a tunnel, a bridge and two shortcuts (a dirt route with
       jumps, and a jump over the river). Racing handling, race cars,
       pickups (nitro, overdrive, repair, ammo), drive-by tyre shooting,
       live positions, results, a winner's lap of honour, then home.
       ===================================================================== */
    const RHQ = { x0: 9, x1: 35, z0: -126, z1: -104, H: 6.5 };
    const RACE = { ring: { x: 25, z: -115 }, ringR: 4.2, laps: 3, lobby: 20, sectors: 8, rivals: 3 };
    let race = null, raceHint = "", raceCam = null, raceInviteSeen = "", raceBest = 0, raceLock = null;
    let raceClock = 0, raceReal = 0;                 // real time, minus any pause (a solo game stops while the menu is open)
    const rtNow = () => raceClock;
    const fmtT = (t) => { const m = Math.floor(t / 60), sx = t - m * 60; return m + ":" + (sx < 10 ? "0" : "") + sx.toFixed(2); };
    const ordinal = (n) => n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th");
    const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    function checkerTex(n, a, b) {
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const g = c.getContext("2d"), q = 64 / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * q, j * q, q, q); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding;
      return t;
    }
    function canvasTex(w, h, draw) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      draw(c.getContext("2d"), w, h);
      const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
      return t;
    }
    function textSprite(lines, w, h, col) {
      const t = canvasTex(512, 128, (g) => {
        g.fillStyle = "rgba(14,12,30,0.72)";
        g.beginPath(); g.roundRect ? g.roundRect(8, 8, 496, 112, 28) : g.rect(8, 8, 496, 112); g.fill();
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillStyle = col; g.font = "800 50px ui-sans-serif, system-ui, sans-serif"; g.fillText(lines[0], 256, lines[1] ? 50 : 64);
        if (lines[1]) { g.fillStyle = "#ffffff"; g.font = "600 26px ui-sans-serif, system-ui, sans-serif"; g.fillText(lines[1], 256, 96); }
      });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, toneMapped: false, fog: false }));
      sp.scale.set(w, h, 1);
      return sp;
    }
    const neonMat = (hex, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

    /* ---------- RACE HQ: a drive-in garage on the block east of spawn ---------- */
    let ringWall, ringFloor, ringSign, ringTex;
    {
      const { x0, x1, z0, z1, H } = RHQ;
      const wallMat = new THREE.MeshStandardMaterial({ color: 0x1d1b24, roughness: 0.75, metalness: 0.2 });
      const wall = (x, z, w, d) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wallMat);
        m.position.set(x, H / 2, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
        addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, H);
      };
      wall(x1, (z0 + z1) / 2, 0.6, z1 - z0);
      wall((x0 + x1) / 2, z0, x1 - x0, 0.6);
      wall((x0 + x1) / 2, z1, x1 - x0, 0.6);
      wall(x0 + 0.3, z0 + 2.2, 0.6, 4.4);
      wall(x0 + 0.3, z1 - 2.2, 0.6, 4.4);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, z1 - z0), wallMat);
      lintel.position.set(x0 + 0.3, H - 0.7, (z0 + z1) / 2); scene.add(lintel);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.8, 0.4, z1 - z0 + 0.8), wallMat);
      roof.position.set((x0 + x1) / 2, H + 0.2, (z0 + z1) / 2); roof.castShadow = true; scene.add(roof);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x24222b, roughness: 0.3, metalness: 0.4 }));
      floor.position.set((x0 + x1) / 2, 0.035, (z0 + z1) / 2); floor.receiveShadow = true; scene.add(floor);
      const strip = (mat, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); scene.add(m); };
      const red = neonMat(0xff2a3a), amber = neonMat(0xffc23a), white = neonMat(0xfff4e0, 1.8);
      strip(red, x1 - 0.35, 4.2, (z0 + z1) / 2, 0.05, 0.1, z1 - z0 - 1);
      strip(amber, (x0 + x1) / 2, 4.2, z0 + 0.35, x1 - x0 - 1, 0.1, 0.05);
      strip(amber, (x0 + x1) / 2, 4.2, z1 - 0.35, x1 - x0 - 1, 0.1, 0.05);
      for (const z of [-121, -115, -109]) strip(white, (x0 + x1) / 2 + 2, H - 0.06, z, 18, 0.06, 0.4);
      for (const dz of [-1.2, 1.2]) {
        const l = new THREE.Mesh(new THREE.PlaneGeometry(14, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.7 }));
        l.position.set(x0 + 8, 0.045, RACE.ring.z + dz); scene.add(l);
      }
      const tx = canvasTex(1024, 192, (g) => {
        g.fillStyle = "#120f1a"; g.fillRect(0, 0, 1024, 192);
        for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#eee" : "#111"; g.fillRect(i * 64, 0, 64, 14); g.fillRect(i * 64 + 32, 178, 32, 14); g.fillStyle = i % 2 ? "#111" : "#eee"; g.fillRect(i * 64 + 32, 0, 32, 14); }
        g.font = "italic 900 104px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.shadowColor = "#ff2a3a"; g.shadowBlur = 26; g.fillStyle = "#ffe2c2"; g.fillText("RACE HQ", 512, 100);
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.4), new THREE.MeshBasicMaterial({ map: tx }));
      sign.position.set(x0 - 0.12, H + 1.5, (z0 + z1) / 2); sign.rotation.y = -Math.PI / 2; scene.add(sign);
      ringTex = checkerTex(4, "#ffffff", "#15151c"); ringTex.repeat.set(8, 1);
      ringWall = new THREE.Mesh(new THREE.CylinderGeometry(RACE.ringR, RACE.ringR, 1.3, 48, 1, true),
        new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      ringWall.position.set(RACE.ring.x, 0.65, RACE.ring.z);
      ringFloor = new THREE.Mesh(new THREE.RingGeometry(RACE.ringR - 0.45, RACE.ringR, 48),
        new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      ringFloor.rotation.x = -Math.PI / 2; ringFloor.position.set(RACE.ring.x, 0.06, RACE.ring.z);
      ringSign = textSprite(["STREET RACE", "stop on the pad · ENTER"], 7, 1.75, "#ffd34d");
      ringSign.position.set(RACE.ring.x, 3.6, RACE.ring.z);
      scene.add(ringWall, ringFloor, ringSign);
    }

    /* ---------- race car body: a low, curvy supercar (worn by every car on the raceway) ---------- */
    const RC = { W: 1.96, L: 4.55, wx: 0.86, wz: 1.42, wr: 0.36 };
    const rcGeo = (() => {
      const extr = (pts, depth, bevel) => {
        const sh = new THREE.Shape();
        pts.forEach(([z, y], k) => (k ? sh.lineTo(z, y) : sh.moveTo(z, y)));
        const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
        g.rotateY(-Math.PI / 2); g.translate(depth / 2, 0, 0);
        return g;
      };
      const body = extr([[-2.2, 0.28], [2.1, 0.28], [2.24, 0.4], [2.18, 0.52], [1.6, 0.66], [0.75, 0.8], [0.25, 0.84], [-1.2, 0.86], [-2.05, 0.82], [-2.22, 0.66]], RC.W - 0.24, 0.12);
      const glass = extr([[0.72, 0.78], [0.05, 1.14], [-0.75, 1.15], [-1.45, 0.86]], 1.36, 0.1);
      const roof = extr([[0.12, 1.12], [-0.7, 1.14], [-0.7, 1.08], [0.18, 1.06]], 1.18, 0.06);
      return { body, glass, roof };
    })();
    const rcMats = {
      glass: new THREE.MeshStandardMaterial({ color: 0x0b0d14, metalness: 0.9, roughness: 0.08 }),
      black: new THREE.MeshStandardMaterial({ color: 0x111114, metalness: 0.3, roughness: 0.55 }),
      carbon: new THREE.MeshStandardMaterial({ color: 0x1c1d22, metalness: 0.6, roughness: 0.35 }),
      tyre: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 1, roughness: 0.22 }),
      head: neonMat(0xeaf6ff, 2.8), tail: neonMat(0xff1a2a, 2.4), white: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 }),
    };
    const rcTyreG = new THREE.CylinderGeometry(RC.wr, RC.wr, 0.3, 20).rotateZ(Math.PI / 2);
    const rcRimG = new THREE.CylinderGeometry(RC.wr * 0.68, RC.wr * 0.68, 0.32, 14).rotateZ(Math.PI / 2);
    const rcSpokeG = new THREE.BoxGeometry(0.33, 0.05, RC.wr * 1.25);
    function makeRaceSkin(col) {
      const S = new THREE.Group();
      const paint = new THREE.MeshStandardMaterial({ color: col, metalness: 0.55, roughness: 0.22, envMapIntensity: 1.2 });
      const add = (geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; S.add(m); return m; };
      const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      add(rcGeo.body, paint);
      add(rcGeo.glass, rcMats.glass);
      add(rcGeo.roof, paint);
      // stripes, splitter, skirts, diffuser, wing, lights, exhausts
      const stripeMat = new THREE.MeshStandardMaterial({ color: col === 0xf2f2f2 || col === 0xe6e6e3 ? 0x111111 : 0xf4f4f4, roughness: 0.35 });
      for (const sx of [-0.22, 0.22]) { add(box(0.16, 0.02, 1.5), stripeMat, sx, 0.79, 1.3); add(box(0.16, 0.02, 0.8), stripeMat, sx, 1.215, -0.3); }
      add(box(RC.W - 0.1, 0.06, 0.35), rcMats.carbon, 0, 0.24, 2.18);
      for (const sx of [-1, 1]) add(box(0.1, 0.14, 2.3), rcMats.carbon, sx * (RC.W / 2 - 0.05), 0.33, -0.05);
      add(box(RC.W - 0.3, 0.16, 0.4), rcMats.carbon, 0, 0.3, -2.2);
      for (const sx of [-0.55, -0.2, 0.2, 0.55]) add(box(0.04, 0.16, 0.38), rcMats.black, sx, 0.3, -2.25);
      add(box(RC.W - 0.15, 0.05, 0.42), rcMats.carbon, 0, 1.12, -2.0);
      for (const sx of [-0.62, 0.62]) add(box(0.06, 0.3, 0.22), rcMats.carbon, sx, 0.97, -2.0);
      for (const sx of [-0.62, 0.62]) { const h = add(box(0.46, 0.07, 0.08), rcMats.head, sx, 0.6, 2.06); h.rotation.y = sx > 0 ? -0.25 : 0.25; h.castShadow = false; }
      add(box(RC.W - 0.4, 0.06, 0.05), rcMats.tail, 0, 0.73, -2.34).castShadow = false;
      for (const sx of [-0.3, 0.3]) add(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 10).rotateX(Math.PI / 2), rcMats.rim, sx, 0.33, -2.38);
      const num = canvasTex(128, 128, (g) => { g.fillStyle = "#fff"; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill(); g.fillStyle = "#111"; g.font = "900 78px 'Segoe UI', Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(1 + ((col >>> 4) % 98)), 64, 70); });
      for (const sx of [-1, 1]) { const d = add(new THREE.PlaneGeometry(0.55, 0.55), new THREE.MeshBasicMaterial({ map: num, transparent: true }), sx * (RC.W / 2 + 0.005), 0.58, -0.2); d.rotation.y = sx * Math.PI / 2; d.castShadow = false; }
      // wheels: tyre + multi-spoke rim, spun and steered every frame
      const wheels = [];
      for (const [sx, sz] of [[RC.wx, RC.wz], [-RC.wx, RC.wz], [RC.wx, -RC.wz], [-RC.wx, -RC.wz]]) {
        const g = new THREE.Group(); g.position.set(sx, RC.wr, sz);
        const spin = new THREE.Group();
        const t = new THREE.Mesh(rcTyreG, rcMats.tyre); t.castShadow = true;
        spin.add(t, new THREE.Mesh(rcRimG, rcMats.rim));
        for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(rcSpokeG, rcMats.rim); sp.rotation.x = (k / 5) * Math.PI; sp.position.x = sx > 0 ? 0.02 : -0.02; spin.add(sp); }
        g.add(spin); S.add(g);
        wheels.push({ g, spin, t, sx, front: sz > 0, flat: false });
      }
      S.userData = { paint, wheels, spin: 0 };
      return S;
    }
    // put a car into (or out of) its race body; the hitbox becomes the race car's
    function setRaceSkin(v, on) {
      if (on && !v.raceSkin) {
        v.raceSkin = makeRaceSkin(v.col != null ? v.col : 0xc0262c);
        v.group.add(v.raceSkin);
      }
      if (!v.raceSkin) return;
      if (on === !!v.raceSkinOn) return;
      v.raceSkinOn = on;
      if (on) {
        v.rsHidden = [];
        for (const c of v.group.children) if (c !== v.raceSkin && c.visible && !c.isLight && !(c.isObject3D && c.type === "Object3D")) { c.visible = false; v.rsHidden.push(c); }
        v.rsDims = [v.halfW, v.halfL, v.bodyY, v.headZ];
        v.halfW = RC.W / 2; v.halfL = RC.L / 2; v.bodyY = 0.3; v.headZ = RC.L / 2;
      } else {
        for (const c of v.rsHidden || []) c.visible = true;
        v.rsHidden = null;
        if (v.rsDims) [v.halfW, v.halfL, v.bodyY, v.headZ] = v.rsDims;
        v.group.rotation.set(0, v.heading, 0);
      }
      v.raceSkin.visible = on;
    }
    function setFlats(v, mask) {
      if (!v.raceSkin) return;
      v.raceSkin.userData.wheels.forEach((w, k) => {
        const f = !!(mask & (1 << k));
        if (f === w.flat) return;
        w.flat = f;
        w.t.scale.set(1, f ? 0.72 : 1, f ? 0.72 : 1);
        w.g.position.y = RC.wr - (f ? 0.1 : 0);
      });
    }
    // spin + steer the race-body wheels; sparks off bare rims
    function raceSkinTick(v, dt, speed, steerA) {
      const U = v.raceSkin.userData;
      U.spin += (speed / RC.wr) * dt;
      for (const w of U.wheels) {
        w.spin.rotation.x = U.spin;
        w.g.rotation.y = w.front ? steerA * 1.3 : 0;
        if (w.flat && speed > 6 && Math.random() < dt * 30) {
          vLocalToWorld(v, w.sx, w.front ? RC.wz : -RC.wz, _rsp);
          spawnP(_rsp.x, v.pos.y + 0.08, _rsp.z, -v.vel.x * 0.15 + rr2(-2, 2), rr2(0.5, 2.5), -v.vel.z * 0.15 + rr2(-2, 2), rr2(0.06, 0.12), 0.3, Math.random() < 0.7 ? 0xffc04a : 0xffffff, 1);
        }
      }
    }
    const _rsp = new THREE.Vector3();

    /* ---------- the raceway (built the first time anyone needs it) ---------- */
    const TO = { x: 0, z: 4400 };                    // far outside the city: nothing from town is visible from here
    // layout traced from the reference map (image pixels -> metres; the in-game map shows it the same way round)
    const IMG = (px, py) => [-(px - 510) * 1.05 + 200, -(py - 430) * 1.05 - 135];
    const MAIN_PTS = [
      [230, 385], [420, 322], [620, 256], [865, 172],                     // main straight, up to the far hairpin
      [918, 176], [938, 220], [912, 266], [845, 298],                     // tight right-hand hairpin
      [765, 345], [690, 445], [615, 545], [545, 628],                     // the long diagonal down
      [488, 676], [440, 668], [428, 630], [455, 580],                     // bottom hairpin
      [520, 480], [575, 395], [590, 360], [578, 335], [550, 328], [522, 342],   // up the infield to the teardrop
      [440, 400], [340, 470], [280, 520],                                 // back down through the infield (tunnel)
      [235, 565], [190, 625], [140, 675], [95, 640], [82, 580], [100, 500], [150, 430],   // the big left sweeper home
    ].map(([x, y]) => IMG(x, y));
    const START_AT = IMG(320, 356);
    // shortcuts: [name, split near, via, merge near, half width, kind]
    const BRANCH_DEFS = [
      ["DIRT JUMPS", IMG(300, 362), [IMG(400, 268), IMG(560, 215), IMG(700, 170)], IMG(790, 197), 6.5, "dirt"],
      ["RIVER JUMP", IMG(812, 318), [IMG(800, 420), IMG(740, 500), IMG(660, 590)], IMG(565, 610), 7, "jump"],
    ];
    const RIVER = [[1300, 640], [1050, 580], [860, 545], [722, 522], [640, 505], [600, 488]].map(([x, y]) => IMG(x, y));
    const LAKE = { x: IMG(585, 475)[0], z: IMG(585, 475)[1], r: 26 };
    const KERB = 1.3;
    const TRK = { built: false, paths: [], main: null, group: null, bridge: [0, 0], tunnel: [0, 0], cpIdx: [], bg: null, BGH: 900, lights: [], pickups: [], hAt: null, crowd: null };
    const onTrackPos = (x, z) => Math.abs(z - TO.z) < 1500 && Math.abs(x - TO.x) < 1500;
    function vnoise(x, z) {
      const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
      const h = (a, b) => { let n = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
      const u = xf * xf * (3 - 2 * xf), w = zf * zf * (3 - 2 * zf);
      const a = h(xi, zi) + (h(xi + 1, zi) - h(xi, zi)) * u, b = h(xi, zi + 1) + (h(xi + 1, zi + 1) - h(xi, zi + 1)) * u;
      return (a + (b - a) * w) * 2 - 1;
    }
    function fbm(x, z) { let a = 0, amp = 1, f = 1; for (let o = 0; o < 5; o++) { a += vnoise(x * f, z * f) * amp; amp *= 0.5; f *= 2.03; } return a; }
    function riverDist(x, z) {
      let m = 1e9;
      for (let k = 0; k < RIVER.length - 1; k++) {
        const [ax, az] = RIVER[k], [bx, bz] = RIVER[k + 1], dx = bx - ax, dz = bz - az;
        const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t));
      }
      return Math.min(m, Math.max(0, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r + 22));
    }
    const inRange = (i, r) => (r[0] <= r[1] ? i >= r[0] && i <= r[1] : i >= r[0] || i <= r[1]);
    // a path: centreline samples with tangents, elevation E and banking B (height = E + lat·B)
    function makePath(pts, closed, half) {
      const N = pts.length, P = { N, closed, half, bar: half + KERB + 0.35, px: new Float32Array(N), pz: new Float32Array(N), tx: new Float32Array(N), tz: new Float32Array(N),
        s: new Float32Array(N), E: new Float32Array(N), B: new Float32Array(N), gap: new Uint8Array(N), hash: new Map(), L: 0, sMain: null };
      for (let i = 0; i < N; i++) { P.px[i] = pts[i].x; P.pz[i] = pts[i].z; }
      for (let i = 0; i < N; i++) {
        if (i) P.s[i] = P.s[i - 1] + Math.hypot(P.px[i] - P.px[i - 1], P.pz[i] - P.pz[i - 1]);
        const a = closed ? (i - 1 + N) % N : Math.max(0, i - 1), b = closed ? (i + 1) % N : Math.min(N - 1, i + 1);
        const dx = P.px[b] - P.px[a], dz = P.pz[b] - P.pz[a], l = Math.hypot(dx, dz) || 1;
        P.tx[i] = dx / l; P.tz[i] = dz / l;
        const k = (Math.floor(P.px[i] / 30) + 500) * 2000 + (Math.floor(P.pz[i] / 30) + 500);
        let arr = P.hash.get(k); if (!arr) P.hash.set(k, (arr = [])); arr.push(i);
      }
      P.L = P.s[N - 1] + (closed ? Math.hypot(P.px[0] - P.px[N - 1], P.pz[0] - P.pz[N - 1]) : 0);
      return P;
    }
    // nearest centreline point on a path (local coords): index, signed lateral (+ = right vector), along-offset, distance
    function nearestOn(P, x, z, hint) {
      let best = -1, bd = 1e18;
      if (hint != null && hint >= 0 && hint < P.N) {
        for (let k = -40; k <= 40; k++) {
          const i = P.closed ? (hint + k + P.N) % P.N : hint + k;
          if (i < 0 || i >= P.N) continue;
          const dx = x - P.px[i], dz = z - P.pz[i], d = dx * dx + dz * dz;
          if (d < bd) { bd = d; best = i; }
        }
      }
      if (best < 0 || bd > 900) {
        const cx = Math.floor(x / 30), cz = Math.floor(z / 30);
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
          const arr = P.hash.get((cx + a + 500) * 2000 + (cz + b + 500));
          if (arr) for (const i of arr) { const dx = x - P.px[i], dz = z - P.pz[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
        }
        if (best < 0) for (let i = 0; i < P.N; i += 4) { const dx = x - P.px[i], dz = z - P.pz[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
      }
      const i = best, rx = P.tz[i], rz = -P.tx[i];
      let lat = (x - P.px[i]) * rx + (z - P.pz[i]) * rz;
      const along = (x - P.px[i]) * P.tx[i] + (z - P.pz[i]) * P.tz[i], d = Math.sqrt(bd);
      // nowhere near abeam of that sample (a far-away bit of another road): it's not "inside" it
      if (Math.abs(along) > 8 && !(!P.closed && (i === 0 || i === P.N - 1))) lat = Math.sign(lat || 1) * Math.max(Math.abs(lat), d);
      return { i, lat, along, d, rx, rz, P };
    }
    const pathY = (P, i, lat) => P.E[i] + lat * P.B[i];
    function buildTrack() {
      if (TRK.built) return;
      TRK.built = true;
      const t0 = performance.now();
      const G = new THREE.Group();
      G.position.set(TO.x, 0, TO.z);
      G.visible = false;
      scene.add(G);
      TRK.group = G;
      /* --- main loop: re-indexed so sample 0 is the start line --- */
      const curve = new THREE.CatmullRomCurve3(MAIN_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "centripetal");
      const N = Math.ceil(curve.getLength() / 3);
      let pts = curve.getSpacedPoints(N).slice(0, N);
      let si = 0, sd = 1e9;
      pts.forEach((p, i) => { const d = Math.hypot(p.x - START_AT[0], p.z - START_AT[1]); if (d < sd) { sd = d; si = i; } });
      pts = pts.slice(si).concat(pts.slice(0, si));
      const M = makePath(pts, true, 9);
      TRK.main = M; TRK.paths = [M];
      M.rad = new Float32Array(M.N);
      for (let i = 0; i < M.N; i++) {
        const a = (i - 4 + M.N) % M.N, c = (i + 4) % M.N;
        const ax = M.px[a], az = M.pz[a], bx = M.px[i], bz = M.pz[i], cx = M.px[c], cz = M.pz[c];
        const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
        const cr = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
        M.rad[i] = cr < 1e-6 ? 1e4 : (ab * bc * ca) / (2 * cr);
      }
      const nearMain = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < M.N; i++) { const d = Math.hypot(M.px[i] - x, M.pz[i] - z); if (d < bd) { bd = d; b = i; } } return b; };
      // bridge and tunnel on the main loop
      let bmin = M.N, bmax = -1;
      for (let i = 0; i < M.N; i++) if (riverDist(M.px[i], M.pz[i]) < 34) { bmin = Math.min(bmin, i); bmax = Math.max(bmax, i); }
      TRK.bridge = bmax >= 0 ? [bmin - 4, bmax + 4] : [-1, -2];
      const tc = nearMain(...IMG(395, 432));
      TRK.tunnel = [tc - 24, tc + 24];
      TRK.tunnelC = [M.px[tc], M.pz[tc]];
      // elevation: a big hill through the north sweepers, a dip into the hairpin, two sharp crests after the tunnel, an arched bridge
      // elevation: a crest on the main straight, a big drop down the diagonal, a rise up the infield, a dip through the sweeper, the bridge
      const bumps = [[nearMain(...IMG(700, 232)), 4, 22], [nearMain(...IMG(790, 380)), 6, 20], [nearMain(...IMG(500, 520)), 3, 12], [nearMain(...IMG(120, 560)), 3.5, 18]];
      if (bmax >= 0) bumps.push([Math.round((bmin + bmax) / 2), 2.5, 14]);
      for (let i = 0; i < M.N; i++) {
        let e = 0;
        for (const [c, h, w] of bumps) { let di = i - c; if (di > M.N / 2) di -= M.N; if (di < -M.N / 2) di += M.N; e += h * Math.exp(-(di * di) / (2 * w * w)); }
        M.E[i] = e;
      }
      // banking: corners lean in (inner side lower), smoothed
      const raw = new Float32Array(M.N);
      for (let i = 0; i < M.N; i++) {
        const a = (i - 6 + M.N) % M.N, b = (i + 6) % M.N;
        const turn = M.tx[a] * M.tz[b] - M.tz[a] * M.tx[b];
        raw[i] = THREE.MathUtils.clamp(turn * 0.16, -0.11, 0.11);
      }
      for (let i = 0; i < M.N; i++) { let s = 0; for (let k = -8; k <= 8; k++) s += raw[(i + k + M.N) % M.N]; M.B[i] = s / 17; }
      {   // flatter camber on the start straight, bridge and tunnel — faded in and out, never a step
        const flat = (i) => (i < 40 || i > M.N - 50 || inRange(i, TRK.bridge) || inRange(i, TRK.tunnel) ? 0.2 : 1);
        const mk = new Float32Array(M.N);
        for (let i = 0; i < M.N; i++) { let sm = 0; for (let k = -14; k <= 14; k++) sm += flat((i + k + M.N) % M.N); mk[i] = sm / 29; }
        for (let i = 0; i < M.N; i++) M.B[i] *= mk[i];
      }
      /* --- shortcuts --- */
      for (const [name, s0, via, s1, half, kind] of BRANCH_DEFS) {
        const iS = nearMain(...s0), iM = nearMain(...s1);
        const V3 = (x, z) => new THREE.Vector3(x, 0, z);
        const ctrl = [V3(M.px[(iS - 6 + M.N) % M.N], M.pz[(iS - 6 + M.N) % M.N]), V3(M.px[iS], M.pz[iS]), ...via.map(([x, z]) => V3(x, z)), V3(M.px[iM], M.pz[iM]), V3(M.px[(iM + 6) % M.N], M.pz[(iM + 6) % M.N])];
        const c = new THREE.CatmullRomCurve3(ctrl, false, "centripetal"), nb = Math.ceil(c.getLength() / 2), bp = c.getSpacedPoints(nb);
        let a = 0, b = nb, da = 1e9, db = 1e9;
        bp.forEach((p, k) => { const d1 = Math.hypot(p.x - M.px[iS], p.z - M.pz[iS]); if (d1 < da) { da = d1; a = k; } const d2 = Math.hypot(p.x - M.px[iM], p.z - M.pz[iM]); if (d2 < db) { db = d2; b = k; } });
        const P = makePath(bp.slice(a, b + 1), false, half);
        P.name = name; P.kind = kind; P.iS = iS; P.iM = iM;
        const s0m = M.s[iS], s1m = M.s[iM] + (iM < iS ? M.L : 0);
        P.sMain = new Float32Array(P.N);
        for (let k = 0; k < P.N; k++) { const f = P.s[k] / P.L; P.sMain[k] = s0m + (s1m - s0m) * f; P.E[k] = M.E[iS] + (M.E[iM] - M.E[iS]) * f; }
        if (kind === "dirt") {   // rolling dirt with kicker ramps
          for (let k = 0; k < P.N; k++) {
            const d = P.s[k], f = d / P.L, env = Math.sin(Math.PI * f);
            P.E[k] += env * 4 * Math.sin(d / 22) ** 2;
            for (const r0 of [0.3, 0.55, 0.78]) { const rs = r0 * P.L, u = d - rs; if (u > 0 && u < 10) P.E[k] += (u / 10) * 1.9; }
          }
          P.kicks = [0.3, 0.55, 0.78].map((r0) => { let a = -1, b2 = -1; for (let k = 0; k < P.N; k++) { const u = P.s[k] - r0 * P.L; if (u > -0.5 && u < 10.5) { if (a < 0) a = k; b2 = k; } } return [Math.max(0, a - 1), Math.min(P.N - 1, b2 + 1)]; });
        } else {   // up to a lip, nothing over the river, land on a ramp down
          let g0 = -1, g1 = -1;
          for (let k = 0; k < P.N; k++) if (riverDist(P.px[k], P.pz[k]) < 24) { if (g0 < 0) g0 = k; g1 = k; }
          if (g0 > 0) {
            g0 -= 1; g1 += 2;
            for (let k = 0; k < P.N; k++) {
              if (k >= g0 && k <= g1) { P.gap[k] = 1; continue; }
              const before = (g0 - k) * 2, after = (k - g1) * 2;
              if (k < g0 && before < 90) P.E[k] += 5.5 * (1 - before / 90) ** 1.5 + (before < 16 ? (16 - before) * 0.11 : 0);
              if (k > g1 && after < 44) P.E[k] += 1.6 * (1 - after / 44);
            }
            P.lip = g0; P.land = g1;
          }
        }
        // where the shortcut still overlaps the main road it must BE the main road (same height and camber),
        // easing into its own profile only once the two have separated — no hidden bumps on either road
        for (let k = 0; k < P.N; k++) {
          const q = nearestOn(M, P.px[k], P.pz[k]);
          const o = Math.abs(q.lat) - (M.bar + P.bar);
          const w = o <= 0 ? 0 : o >= 28 ? 1 : (o / 28) * (o / 28) * (3 - 2 * (o / 28));
          if (w >= 1) continue;
          const gM = M.E[q.i] + q.lat * M.B[q.i];
          P.E[k] = gM + (P.E[k] - gM) * w;
          P.B[k] = M.B[q.i] + (P.B[k] - M.B[q.i]) * w;
        }
        TRK.paths.push(P);
      }
      // checkpoints (on the main loop, but never inside a section a shortcut skips)
      const skipped = (i) => TRK.paths.slice(1).some((P) => inRange(i, [P.iS, P.iM]));
      for (let k = 1; k <= RACE.sectors; k++) { let i = Math.round((k * M.N) / (RACE.sectors + 1)) % M.N; let g = 0; while (skipped(i) && g++ < 300) i = (i + 1) % M.N; TRK.cpIdx.push(i); }
      TRK.cpIdx.sort((a, b) => a - b);
      TRK.cpIdx.push(0);
      const V = new THREE.Vector3();
      const at = (P, i, lat, y, out) => out.set(P.px[i] + P.tz[i] * lat, pathY(P, i, lat) + y, P.pz[i] - P.tx[i] * lat);
      // is a point (local) inside some other path's corridor?
      const insideOther = (P, x, z, pad = 0) => TRK.paths.some((Q) => {
        if (Q === P) return false;
        const q = nearestOn(Q, x, z);
        if (!Q.closed && (q.i === 0 && q.along < 0 || q.i === Q.N - 1 && q.along > 0)) return false;
        return Math.abs(q.lat) < Q.bar + pad && !Q.gap[q.i];
      });
      // ribbon along a path between lateral offsets a..b (heights follow the road); v runs along the length
      function ribbon(P, a, b, ya, yb, vScale, mat, from, to, colorFn) {
        const pos = [], uv = [], idx = [], col = [];
        const n = to - from;
        if (n < 1) return null;
        for (let k = 0; k <= n; k++) {
          const i = P.closed ? (from + k + P.N) % P.N : from + k;
          at(P, i, a, ya, V); pos.push(V.x, V.y, V.z);
          at(P, i, b, yb, V); pos.push(V.x, V.y, V.z);
          const v = P.s[i] / vScale + (P.closed && from + k >= P.N ? P.L / vScale : 0);
          uv.push(0, v, 1, v);
          if (colorFn) { const c = colorFn(i); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
          if (k < n) { const q = k * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        if (colorFn) geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx); geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
        G.add(m);
        return m;
      }
      // the index ranges of a path where a predicate holds (for gaps, junction openings)
      const ranges = (P, ok) => {
        const out = []; let st = -1;
        const n = P.closed ? P.N + 1 : P.N;
        for (let k = 0; k < n; k++) { const i = k % P.N; if (ok(i)) { if (st < 0) st = k; } else if (st >= 0) { out.push([st, k - 1]); st = -1; } }
        if (st >= 0) out.push([st, n - 1]);
        return out;
      };
      /* --- surfaces and walls --- */
      const roadTex = canvasTex(256, 512, (g, w, h) => {
        g.fillStyle = "#3a3b40"; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 2600; k++) { const c = 50 + Math.random() * 30; g.fillStyle = `rgba(${c},${c},${c + 4},0.55)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
        g.fillStyle = "rgba(20,20,24,0.35)"; g.fillRect(w * 0.26, 0, w * 0.1, h); g.fillRect(w * 0.64, 0, w * 0.1, h);
        g.fillStyle = "#e8e8e2"; g.fillRect(6, 0, 7, h); g.fillRect(w - 13, 0, 7, h); g.fillRect(w / 2 - 3, 0, 6, h * 0.45);
      });
      roadTex.wrapT = THREE.RepeatWrapping;
      const dirtTex = canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = "#7d6446"; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 3000; k++) { const c = Math.random(); g.fillStyle = c < 0.5 ? "rgba(60,44,28,0.5)" : "rgba(160,130,95,0.45)"; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2); }
        g.fillStyle = "rgba(40,30,20,0.35)"; g.fillRect(w * 0.25, 0, w * 0.12, h); g.fillRect(w * 0.63, 0, w * 0.12, h);
      });
      dirtTex.wrapT = THREE.RepeatWrapping;
      const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.82, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1 });
      const dirtMat = new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
      const kerbTex = canvasTex(32, 64, (g) => { g.fillStyle = "#d62a2a"; g.fillRect(0, 0, 32, 32); g.fillStyle = "#f2f2f2"; g.fillRect(0, 32, 32, 32); });
      kerbTex.wrapT = THREE.RepeatWrapping;
      const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6 });
      const runMat = new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.95 });
      const cA = new THREE.Color(0xd8d4cc), cB = new THREE.Color(0xc0262c), cT = new THREE.Color(0x8a8f98), cY = new THREE.Color(0xf2c12e), cK = new THREE.Color(0x222222);
      const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
      const railMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide });
      const kickMat = new THREE.MeshStandardMaterial({ map: (() => { const t = checkerTex(4, "#f2c12e", "#151515"); t.repeat.set(3, 1); return t; })(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4 });
      for (const P of TRK.paths) if (P.kicks) for (const [a, b2] of P.kicks) ribbon(P, -P.half, P.half, 0.07, 0.07, 1.2, kickMat, a, b2);
      for (const P of TRK.paths) if (P.kind === "jump" && P.lip) {   // the river lip gets the same hazard paint + a warning board
        ribbon(P, -P.half, P.half, 0.07, 0.07, 1.2, kickMat, P.lip - 9, P.lip - 1);
        const sp = textSprite(["JUMP", "140+ km/h"], 9, 2.4, "#f2c12e");
        at(P, P.lip - 4, 0, 7.5, V); sp.position.copy(V); G.add(sp);
      }
      for (const P of TRK.paths) {
        const H = P.half, B = P.bar, dirt = P.kind === "dirt";
        const paint = dirt ? (i) => (Math.floor(P.s[i] / 6) % 2 ? cY : cK) : P === M ? (i) => (Math.floor(P.s[i] / 8) % 2 ? cA : cB) : (i) => (Math.floor(P.s[i] / 6) % 2 ? cY : cK);
        for (const [f, t] of ranges(P, (i) => !P.gap[i])) {
          ribbon(P, -H, H, 0.03 + (P === M ? 0 : 0.012), 0.03 + (P === M ? 0 : 0.012), 14, dirt ? dirtMat : roadMat, f, t);
          if (!dirt) { ribbon(P, H, H + KERB, 0.04, 0.09, 4, kerbMat, f, t); ribbon(P, -H - KERB, -H, 0.09, 0.04, 4, kerbMat, f, t); }
          ribbon(P, H + KERB, B, 0.05, 0.05, 10, dirt ? dirtMat : runMat, f, t);
          ribbon(P, -B, -H - KERB, 0.05, 0.05, 10, dirt ? dirtMat : runMat, f, t);
          // under an elevated road (the river-jump approach) the walls go all the way down
          const deep = P.kind === "jump" ? -9 : -3;
          for (const sgn of [1, -1]) {
            const b = B * sgn, o = (B + 0.55) * sgn;
            for (const [wf, wt] of ranges(P, (i) => !P.gap[i] && !insideOther(P, P.px[i] + P.tz[i] * b, P.pz[i] - P.tx[i] * b, 0.5)).filter(([a2, b2]) => a2 >= f && b2 <= t)) {
              const inner = ribbon(P, b, b, 0, 1.15, 8, wallMat, wf, wt, paint);
              const top = ribbon(P, b, o, 1.15, 1.15, 8, wallMat, wf, wt, () => cT);
              const outer = ribbon(P, o, o, 1.15, deep, 8, wallMat, wf, wt, () => cA);
              if (sgn < 0) for (const mm of [inner, top, outer]) if (mm) { mm.geometry.index.array.reverse(); mm.geometry.index.needsUpdate = true; mm.geometry.computeVertexNormals(); }
              if (inner) inner.castShadow = true;
              if (P === M) ribbon(P, b + 0.02 * sgn, b + 0.02 * sgn, 1.15, 1.5, 8, railMat, wf, wt);
            }
          }
        }
        if (P.kind === "jump" && P.lip) {   // the lip: hazard face down to the ground, and the landing ramp's front
          const hz = checkerTex(8, "#f2c12e", "#151515");
          for (const [i, back] of [[P.lip - 1, false], [P.land + 1, true]]) {
            const w = B * 2 + 1.1, h = P.E[i] + 9;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: hz, side: THREE.DoubleSide, roughness: 0.6 }));
            at(P, i, 0, -h / 2 + 0.02, V); m.position.copy(V); m.rotation.y = Math.atan2(P.tx[i], P.tz[i]) + (back ? Math.PI : 0); G.add(m);
          }
        }
      }
      // shortcut entry signs
      for (const P of TRK.paths.slice(1)) {
        const sp = textSprite([P.name, P.kind === "dirt" ? "shortcut · rough · jumps" : "shortcut · go fast or swim"], 10, 2.5, "#f2c12e");
        const i = Math.min(P.N - 1, 14); at(P, i, 0, 6.5, V); sp.position.copy(V); G.add(sp);
      }
      /* --- terrain: hills and mountains, cut to the road along every path, a river, a lake --- */
      const TS = 2600, TSEG = 250, tcx = 200, tcz = -135;
      const tg = new THREE.PlaneGeometry(TS, TS, TSEG, TSEG).rotateX(-Math.PI / 2);
      const tp = tg.attributes.position, tcol = new Float32Array(tp.count * 3), hgt = new Float32Array(tp.count);
      const grass1 = new THREE.Color(0x4c7a37), grass2 = new THREE.Color(0x6b8f45), dirtC = new THREE.Color(0x8b7a58),
        rock = new THREE.Color(0x77736c), snow = new THREE.Color(0xeef0f2), sand = new THREE.Color(0xc8b98c), tmpC = new THREE.Color();
      for (let k = 0; k < tp.count; k++) {
        const x = tp.getX(k) + tcx, z = tp.getZ(k) + tcz;
        const r = Math.hypot(x - tcx, z - tcz);
        let h = fbm(x * 0.0045, z * 0.0045) * 26 + fbm(x * 0.0013 + 7.3, z * 0.0013 - 2.1) * 55 + 12;
        h += THREE.MathUtils.smoothstep(r, 650, 1250) * (120 + fbm(x * 0.003, z * 0.003) * 90);
        h += 55 * Math.exp(-((x - TRK.tunnelC[0]) ** 2 + (z - TRK.tunnelC[1]) ** 2) / (95 * 95));
        const rd = riverDist(x, z);
        if (rd < 70) h = THREE.MathUtils.lerp(-11, h, THREE.MathUtils.smoothstep(rd, 14, 70));
        let bestQ = null, bestD = 1e9;
        for (const P of TRK.paths) {
          const q = nearestOn(P, x, z);
          if (!P.closed && (q.i === 0 && q.along < -2 || q.i === P.N - 1 && q.along > 2)) continue;
          if (q.d < bestD) { bestD = q.d; bestQ = q; }
        }
        const q = bestQ, P = q.P, band = P.bar + 2;
        const tun = P === M && inRange(q.i, TRK.tunnel), bri = P === M && inRange(q.i, TRK.bridge), gap = !!P.gap[q.i];
        const lvl = P.E[q.i] - 0.15;
        if (gap) { if (q.d < band + 25) h = Math.min(h, THREE.MathUtils.lerp(-8, h, THREE.MathUtils.smoothstep(q.d, band, band + 25))); }
        else if (bri) { if (q.d < band + 3) h = Math.min(h, -2); }
        else if (q.d < band) h = P.kind === "jump" && P.E[q.i] > 1.5 ? Math.min(h, P.E[q.i] - 4) : lvl;
        else if (q.d < band + 40) h = THREE.MathUtils.lerp(lvl, Math.max(h, tun ? lvl : h), THREE.MathUtils.smoothstep(q.d, band, band + 40));
        tp.setY(k, h); hgt[k] = h;
        const n2 = vnoise(x * 0.05, z * 0.05);
        if (h < -2.2) tmpC.copy(sand);
        else if (h > 150 + n2 * 20) tmpC.copy(snow);
        else if (h > 75 + n2 * 15) tmpC.copy(rock);
        else if (q.d < band + 6) tmpC.copy(dirtC);
        else tmpC.copy(grass1).lerp(grass2, 0.5 + 0.5 * n2);
        tcol[k * 3] = tmpC.r; tcol[k * 3 + 1] = tmpC.g; tcol[k * 3 + 2] = tmpC.b;
      }
      tg.setAttribute("color", new THREE.BufferAttribute(tcol, 3));
      tg.computeVertexNormals();
      const nrm = tg.attributes.normal;
      for (let k = 0; k < tp.count; k++) if (nrm.getY(k) < 0.72 && hgt[k] > 2) { tcol[k * 3] = rock.r; tcol[k * 3 + 1] = rock.g; tcol[k * 3 + 2] = rock.b; }
      const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
      terrain.position.set(tcx, 0, tcz); terrain.receiveShadow = true; G.add(terrain);
      const hAt = (x, z) => {
        const gx = ((x - tcx + TS / 2) / TS) * TSEG, gz = ((z - tcz + TS / 2) / TS) * TSEG;
        const ix = THREE.MathUtils.clamp(Math.floor(gx), 0, TSEG - 1), iz = THREE.MathUtils.clamp(Math.floor(gz), 0, TSEG - 1), fx = gx - ix, fz = gz - iz;
        const Hh = (a, b) => hgt[b * (TSEG + 1) + a];
        return (Hh(ix, iz) * (1 - fx) + Hh(ix + 1, iz) * fx) * (1 - fz) + (Hh(ix, iz + 1) * (1 - fx) + Hh(ix + 1, iz + 1) * fx) * fz;
      };
      TRK.hAt = hAt;
      const water = new THREE.Mesh(new THREE.PlaneGeometry(TS, TS).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x2c6b86, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.88 }));
      water.position.set(tcx, -4.2, tcz); G.add(water);
      /* --- bridge --- */
      if (TRK.bridge[1] > TRK.bridge[0]) {
        const [b0, b1] = TRK.bridge, B = M.bar;
        const deckMat = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.8 });
        ribbon(M, -B - 0.6, B + 0.6, -0.02, -0.02, 10, deckMat, b0, b1);
        ribbon(M, B + 0.6, -B - 0.6, -1.6, -1.6, 10, deckMat, b0, b1);
        ribbon(M, B + 0.6, B + 0.6, -0.02, -1.6, 10, deckMat, b0, b1);
        ribbon(M, -B - 0.6, -B - 0.6, -1.6, -0.02, 10, deckMat, b0, b1);
        const pierG = new THREE.BoxGeometry(2.2, 20, 2.2);
        for (let i = b0 + 3; i < b1 - 2; i += 7) for (const lat of [-7, 7]) { at(M, i, lat, -11.6, V); const p = new THREE.Mesh(pierG, deckMat); p.position.copy(V); p.castShadow = true; G.add(p); }
      }
      /* --- the river-jump approach stands on pillars --- */
      for (const P of TRK.paths) if (P.kind === "jump" && P.lip) {
        const pm = new THREE.MeshStandardMaterial({ color: 0x6e6a63, roughness: 0.85 });
        for (let k = 0; k < P.N; k += 6) {
          if (P.gap[k] || P.E[k] < 1.5) continue;
          for (const lat of [-P.half + 1, P.half - 1]) { const hh = P.E[k] + 9; at(P, k, lat, -hh / 2, V); const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, hh, 1.2), pm); p.position.copy(V); G.add(p); }
        }
      }
      /* --- tunnel --- */
      {
        const a0 = TRK.tunnel[0] - 4, a1 = TRK.tunnel[1] + 4, B = M.bar, tMat = new THREE.MeshStandardMaterial({ color: 0x55534f, roughness: 0.9, side: THREE.DoubleSide });
        ribbon(M, B + 0.6, B + 0.6, 0, 8.8, 10, tMat, a0, a1);
        ribbon(M, -B - 0.6, -B - 0.6, 0, 8.8, 10, tMat, a0, a1);
        const roof = ribbon(M, -B - 0.6, B + 0.6, 8.8, 8.8, 10, tMat, a0, a1); roof.castShadow = true;
        // grassy cover over the tube so the hill runs across it
        const coverMat = new THREE.MeshStandardMaterial({ color: 0x4f7c3a, roughness: 0.95 });
        ribbon(M, -B - 6, B + 6, 9.6, 9.6, 10, coverMat, a0 + 2, a1 - 2);
        ribbon(M, B + 6, B + 6, 9.6, 0, 10, coverMat, a0 + 2, a1 - 2);
        const lhs = ribbon(M, -B - 6, -B - 6, 9.6, 0, 10, coverMat, a0 + 2, a1 - 2);
        if (lhs) { lhs.geometry.index.array.reverse(); lhs.geometry.index.needsUpdate = true; lhs.geometry.computeVertexNormals(); }
        const lm = neonMat(0xffe7b0, 2.4);
        for (let i = a0; i <= a1; i += 3) { const j = (i + M.N) % M.N; at(M, j, 0, 8.7, V); const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 2.2), lm); l.position.copy(V); l.rotation.y = Math.atan2(M.tx[j], M.tz[j]); G.add(l); }
        const portalMat = new THREE.MeshStandardMaterial({ color: 0x6e6a63, roughness: 0.85 });
        for (const i of [(a0 + M.N) % M.N, (a1 + M.N) % M.N]) {
          const hd = Math.atan2(M.tx[i], M.tz[i]);
          for (const [lat, w, h, y] of [[B + 5.6, 10, 16, 8], [-B - 5.6, 10, 16, 8], [0, B * 2 + 1.4, 7, 12.3]]) {
            const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.4), portalMat);
            at(M, i, lat, y, V); p.position.copy(V); p.rotation.y = hd; p.castShadow = true; G.add(p);
          }
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(B * 2 + 1.2, 0.5, 2.5), new THREE.MeshStandardMaterial({ map: checkerTex(8, "#ffcc00", "#111111") }));
          at(M, i, 0, 9.1, V); stripe.position.copy(V); stripe.rotation.y = hd; G.add(stripe);
        }
      }
      /* --- trees & rocks --- */
      const nearAnyRoad = (x, z, pad) => TRK.paths.some((P) => { const q = nearestOn(P, x, z); return q.d < P.bar + pad && !(!P.closed && (q.i === 0 && q.along < -2 || q.i === P.N - 1 && q.along > 2)); });
      const trunkG = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6).translate(0, 1.3, 0);
      const pineG = new THREE.ConeGeometry(1.9, 6.5, 7).translate(0, 5.4, 0);
      const bushG = new THREE.IcosahedronGeometry(2.3, 0).translate(0, 3.8, 0);
      const NT = 2600;
      const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 }), NT);
      const pines = new THREE.InstancedMesh(pineG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), NT);
      const bushes = new THREE.InstancedMesh(bushG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), NT);
      const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3();
      let nt = 0, np = 0, nb = 0, tries = 0;
      const pineCols = [0x2f5a2c, 0x3a6a34, 0x24502a, 0x46703a], leafCols = [0x4f8a3a, 0x6a9a40, 0x7a8f3a, 0x3d7a3d, 0x9a8a3a];
      while (nt < NT && tries++ < NT * 8) {
        const x = tcx + (Math.random() - 0.5) * TS * 0.9, z = tcz + (Math.random() - 0.5) * TS * 0.9;
        const h = hAt(x, z);
        if (h < -2 || h > 110) continue;
        if (nearAnyRoad(x, z, 12)) continue;
        if (Math.hypot(x - tcx, z - tcz) > 900 && Math.random() < 0.6) continue;
        const sc = 0.8 + Math.random() * 0.8;
        Q.setFromAxisAngle(Y, Math.random() * 6.28); S3.set(sc, sc * (0.85 + Math.random() * 0.4), sc); P3.set(x, h - 0.2, z);
        M4.compose(P3, Q, S3);
        trunks.setMatrixAt(nt++, M4);
        if (Math.random() < 0.65) { pines.setMatrixAt(np, M4); pines.setColorAt(np++, tmpC.setHex(pineCols[(Math.random() * pineCols.length) | 0])); }
        else { bushes.setMatrixAt(nb, M4); bushes.setColorAt(nb++, tmpC.setHex(leafCols[(Math.random() * leafCols.length) | 0])); }
      }
      trunks.count = nt; pines.count = np; bushes.count = nb;
      for (const m of [trunks, pines, bushes]) { m.castShadow = true; m.receiveShadow = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; G.add(m); }
      const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.6, 0), new THREE.MeshStandardMaterial({ color: 0x86817a, roughness: 0.95, flatShading: true }), 500);
      let nr = 0;
      for (let k = 0; k < 3000 && nr < 500; k++) {
        const x = tcx + (Math.random() - 0.5) * TS * 0.8, z = tcz + (Math.random() - 0.5) * TS * 0.8, h = hAt(x, z);
        if (h < -3 || nearAnyRoad(x, z, 6)) continue;
        const sc = 0.5 + Math.random() * 2.2;
        Q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, 0)); S3.set(sc, sc * 0.7, sc * 1.1); P3.set(x, h, z);
        M4.compose(P3, Q, S3); rocks.setMatrixAt(nr++, M4);
      }
      rocks.count = nr; rocks.castShadow = true; G.add(rocks);
      /* --- start / finish: gantry, start lights, grandstands with a crowd --- */
      {
        const i0 = 0, hd = Math.atan2(M.tx[i0], M.tz[i0]), B = M.bar;
        const steel = new THREE.MeshStandardMaterial({ color: 0x2b2e36, metalness: 0.7, roughness: 0.4 });
        for (const lat of [-B - 1, B + 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9, 0.9), steel); at(M, i0, lat, 4.5, V); p.position.copy(V); p.castShadow = true; G.add(p); }
        const truss = new THREE.Mesh(new THREE.BoxGeometry(B * 2 + 3, 1.6, 1.2), steel);
        at(M, i0, 0, 8.6, V); truss.position.copy(V); truss.rotation.y = hd; truss.castShadow = true; G.add(truss);
        const banTex = canvasTex(1024, 128, (g) => {
          g.fillStyle = "#111"; g.fillRect(0, 0, 1024, 128);
          for (let k = 0; k < 32; k++) for (let j = 0; j < 2; j++) { g.fillStyle = (k + j) % 2 ? "#fff" : "#111"; g.fillRect(k * 32, j * 16, 32, 16); g.fillRect(k * 32, 96 + j * 16, 32, 16); }
          g.font = "italic 900 58px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffd34d";
          g.fillText("DRIFT DISTRICT RACEWAY", 512, 64);
        });
        for (const side of [1, -1]) {
          const ban = new THREE.Mesh(new THREE.PlaneGeometry(B * 2 + 2.6, 1.5), new THREE.MeshBasicMaterial({ map: banTex, toneMapped: false }));
          at(M, i0, 0, 8.6, V); ban.position.copy(V); ban.position.x -= M.tx[i0] * 0.62 * side; ban.position.z -= M.tz[i0] * 0.62 * side;
          ban.rotation.y = hd + (side > 0 ? Math.PI : 0); G.add(ban);
        }
        for (let k = 0; k < 5; k++) {
          const m = new THREE.MeshBasicMaterial({ color: 0x220606, toneMapped: false });
          const l = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), m);
          at(M, i0, -3.2 + k * 1.6, 7.25, V); l.position.copy(V); l.position.x -= M.tx[i0] * 0.64; l.position.z -= M.tz[i0] * 0.64;
          l.rotation.y = hd + Math.PI; G.add(l); TRK.lights.push(m);
        }
        const standMat = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.6, side: THREE.DoubleSide }), roofMat = new THREE.MeshStandardMaterial({ color: 0xc0262c, roughness: 0.5, side: THREE.DoubleSide });
        const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.8, 0.35), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 3000);
        let nc = 0;
        const shirt = [0xff4f4f, 0x4fa3ff, 0xffd34d, 0xffffff, 0x2ee6d0, 0xff4fd8, 0x222222, 0x7ad77a];
        for (const side of [1, -1]) {
          for (let tier = 0; tier < 7; tier++) {
            const l0 = side * (B + 3.15 + tier * 1.7), l1 = side * (B + 3.15 + (tier + 1) * 1.7), yT = 1 + tier * 1.0;
            ribbon(M, Math.min(l0, l1), Math.max(l0, l1), yT, yT, 10, standMat, M.N - 42, M.N + 40);
            ribbon(M, l0, l0, yT - 1, yT, 10, standMat, M.N - 42, M.N + 40);
            const lat = side * (B + 4 + tier * 1.7);
            for (let i = M.N - 40; i < M.N + 40; i += 2) {
              const j = i % M.N, hd2 = Math.atan2(M.tx[j], M.tz[j]);
              for (let c = 0; c < 4 && nc < 3000; c++) {
                if (Math.random() < 0.18) continue;
                at(M, j, lat + (Math.random() - 0.5) * 0.6, 1 + tier * 1.0 + 0.4, V);
                V.x += M.tx[j] * (c * 1.5 - 2.2); V.z += M.tz[j] * (c * 1.5 - 2.2);
                Q.setFromAxisAngle(Y, hd2 + (side > 0 ? -Math.PI / 2 : Math.PI / 2)); S3.set(1, 0.9 + Math.random() * 0.3, 1);
                M4.compose(V, Q, S3); crowd.setMatrixAt(nc, M4); crowd.setColorAt(nc++, tmpC.setHex(shirt[(Math.random() * shirt.length) | 0]));
              }
            }
          }
          ribbon(M, side * (B + 2), side * (B + 17), 11.5, 13.5, 10, roofMat, M.N - 42, M.N + 40).castShadow = true;
        }
        crowd.count = nc; crowd.instanceColor.needsUpdate = true; G.add(crowd);
        TRK.crowd = crowd;
      }
      /* --- trackside: light towers, billboards, chevrons on tight corners --- */
      {
        const pole = new THREE.MeshStandardMaterial({ color: 0x3a3d45, metalness: 0.6, roughness: 0.5 }), lamp = neonMat(0xfff1d0, 2.6), B = M.bar;
        for (let i = 0; i < M.N; i += 26) {
          if (inRange(i, TRK.tunnel) || inRange(i, TRK.bridge)) continue;
          const side = (Math.floor(i / 26) % 2) ? 1 : -1;
          if (insideOther(M, M.px[i] + M.tz[i] * side * (B + 1.6), M.pz[i] - M.tx[i] * side * (B + 1.6), 2)) continue;
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 12, 6), pole); at(M, i, side * (B + 1.6), 6, V); p.position.copy(V); G.add(p);
          const l = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 0.6), lamp); at(M, i, side * (B + 0.4), 12, V); l.position.copy(V); l.rotation.y = Math.atan2(M.tx[i], M.tz[i]); G.add(l);
        }
        const ads = [["AYAN AUTOS", "#2ee6d0", "#120f1a"], ["NITRO", "#ffffff", "#1f4f9a"], ["DRIFT DISTRICT", "#ffd34d", "#16171b"], ["RACE HQ", "#ffe2c2", "#8a1c2b"],
          ["SUNSET HEIGHTS", "#16171b", "#f2c12e"], ["THE DOCKS", "#ffffff", "#2c8a5a"], ["FULL THROTTLE", "#ff4fd8", "#120f1a"], ["SLIPSTREAM", "#16171b", "#e6e6e3"]];
        let ai = 0;
        for (let i = 60; i < M.N; i += Math.floor(M.N / 10)) {
          if (inRange(i, TRK.tunnel) || inRange(i, TRK.bridge)) continue;
          const [t, fg, bg] = ads[ai++ % ads.length];
          const side = ai % 2 ? 1 : -1;
          if (insideOther(M, M.px[i] + M.tz[i] * side * (B + 3.5), M.pz[i] - M.tx[i] * side * (B + 3.5), 8)) continue;
          const tx = canvasTex(512, 128, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 128); g.font = "italic 900 62px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = fg; g.fillText(t, 256, 66); });
          const b = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshBasicMaterial({ map: tx, side: THREE.DoubleSide }));
          at(M, i, side * (B + 3.5), 4.2, V); b.position.copy(V); b.rotation.y = Math.atan2(-side * M.tz[i], side * M.tx[i]);
          G.add(b);
          for (const e of [-6, 6]) { const lg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.4, 0.3), pole); lg.position.copy(V); lg.position.y -= 3.1; lg.position.x += M.tx[i] * e; lg.position.z += M.tz[i] * e; G.add(lg); }
        }
        const chevTex = canvasTex(128, 128, (g) => { g.fillStyle = "#c0262c"; g.fillRect(0, 0, 128, 128); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(30, 14); g.lineTo(78, 64); g.lineTo(30, 114); g.lineTo(54, 114); g.lineTo(102, 64); g.lineTo(54, 14); g.fill(); });
        const chevMat = new THREE.MeshBasicMaterial({ map: chevTex, side: THREE.DoubleSide });
        for (let i = 0; i < M.N; i += 4) {
          const a = (i - 6 + M.N) % M.N, b = (i + 6) % M.N;
          const turn = M.tx[a] * M.tz[b] - M.tz[a] * M.tx[b];
          if (Math.abs(turn) < 0.33) continue;
          const side = turn > 0 ? 1 : -1;
          if (insideOther(M, M.px[i] + M.tz[i] * side * B, M.pz[i] - M.tx[i] * side * B, 1)) continue;
          const c = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), chevMat);
          at(M, i, side * (B - 0.05), 2.3, V); c.position.copy(V);
          c.rotation.y = Math.atan2(-side * M.tz[i], side * M.tx[i]); c.scale.x = side;
          G.add(c);
        }
      }
      /* --- pickups on the road: nitro, overdrive, repair, ammo --- */
      {
        const KINDS = { N: [0x3aa0ff, "NITRO"], O: [0xb04aff, "OVERDRIVE"], R: [0x4adf6a, "REPAIR"], A: [0xffc23a, "AMMO"] };
        const canG = new THREE.CylinderGeometry(0.42, 0.42, 1.2, 14), capG = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10), ringG = new THREE.TorusGeometry(1.05, 0.07, 6, 28);
        const plan = [];
        const seq = "NANRNONANRNO";
        for (let k = 0; k < seq.length; k++) { let i = Math.round(((k + 0.5) / seq.length) * M.N) % M.N; if (i < 50) i += 60; plan.push([M, i, ((k % 3) - 1) * 4.2, seq[k]]); }
        for (const P of TRK.paths.slice(1)) { plan.push([P, Math.round(P.N * 0.42), 0, "O"]); plan.push([P, Math.round(P.N * 0.2), -2.5, "N"]); }
        for (const [P, i, lat, kind] of plan) {
          if (P.gap[i]) continue;
          const [col] = KINDS[kind];
          const g = new THREE.Group();
          const glow = neonMat(col, 1.8), body = new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.25, emissive: col, emissiveIntensity: 0.4 });
          const can = new THREE.Mesh(canG, body); g.add(can);
          const cap = new THREE.Mesh(capG, rcMats.rim); cap.position.y = 0.75; g.add(cap);
          const ring = new THREE.Mesh(ringG, glow); ring.rotation.x = Math.PI / 2; ring.position.y = -0.85; g.add(ring);
          at(P, i, lat, 1.4, V); g.position.copy(V);
          G.add(g);
          TRK.pickups.push({ g, kind, label: KINDS[kind][1], x: V.x, y: V.y, z: V.z, t: 0 });
        }
      }
      /* --- minimap of the circuit --- */
      {
        const Bh = TRK.BGH, c = document.createElement("canvas"); c.width = c.height = Bh * 2;
        const g = c.getContext("2d");
        g.fillStyle = "#2c3a2a"; g.fillRect(0, 0, Bh * 2, Bh * 2);
        g.strokeStyle = "#2c6b86"; g.lineWidth = 34; g.lineCap = "round"; g.lineJoin = "round";
        g.beginPath(); RIVER.forEach(([x, z], k) => (k ? g.lineTo(Bh - x, Bh - z) : g.moveTo(Bh - x, Bh - z))); g.stroke();
        g.fillStyle = "#2c6b86"; g.beginPath(); g.arc(Bh - LAKE.x, Bh - LAKE.z, LAKE.r, 0, Math.PI * 2); g.fill();
        for (const P of TRK.paths.slice(1).concat([M])) {
          const path = () => { g.beginPath(); const n = P.closed ? P.N + 1 : P.N; for (let k = 0; k < n; k++) { const j = k % P.N; if (P.gap[j]) { g.moveTo(Bh - P.px[j], Bh - P.pz[j]); continue; } k ? g.lineTo(Bh - P.px[j], Bh - P.pz[j]) : g.moveTo(Bh - P.px[j], Bh - P.pz[j]); } };
          g.strokeStyle = P === M ? "#d8d4cc" : "#f2c12e"; g.lineWidth = P.half * 2 + 6; path(); g.stroke();
          g.strokeStyle = P.kind === "dirt" ? "#7d6446" : "#4a4b52"; g.lineWidth = P.half * 2; path(); g.stroke();
        }
        g.save(); g.translate(Bh - M.px[0], Bh - M.pz[0]); g.rotate(-Math.atan2(M.tx[0], M.tz[0]));
        for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? "#111" : "#fff"; g.fillRect(-9 + k * 3, -2, 3, 4); }
        g.restore();
        TRK.bg = c;
      }
      TRK.N = M.N; TRK.L = M.L;
      console.info(`[raceway] built in ${Math.round(performance.now() - t0)} ms · lap ${Math.round(M.L)} m · ${TRK.paths.length - 1} shortcuts`);
    }
    const onTrack = () => TRK.built && (session.mode === "drive" ? onTrackPos(car.pos.x, car.pos.z) : onTrackPos(player.pos.x, player.pos.z));
    // where a racing car is: the path it's on (sticky), lateral offset, ground height, distance round the lap (main-loop metres)
    function raceLocate(v) {
      const R = v.rr, x = v.pos.x - TO.x, z = v.pos.z - TO.z;
      let best = null, bestEx = 1e9;
      for (let k = 0; k < TRK.paths.length; k++) {
        const P = TRK.paths[k];
        const q = nearestOn(P, x, z, R.pk === k ? R.ti : (k === 0 ? R.ti0 : -1));
        if (!P.closed && (q.i === 0 && q.along < -1 || q.i === P.N - 1 && q.along > 1)) continue;
        const ex = Math.abs(q.lat) - (P.bar - (v.halfW || 1) - 0.15);
        const score = ex + (R.pk === k ? -0.6 : 0) + (P.gap[q.i] ? 0 : 0);
        q.k = k; q.ex = ex;
        if (score < bestEx) { bestEx = score; best = q; }
        if (k === 0) R.ti0 = q.i;
      }
      R.pk = best.k; R.ti = best.i;
      // where two roads overlap (a shortcut splitting off) stand on the higher one, which is the one you see
      let over = -1e9;
      for (let k = 0; k < TRK.paths.length; k++) {
        if (k === best.k) continue;
        const P2 = TRK.paths[k], q2 = nearestOn(P2, x, z, -1);
        if (!P2.closed && (q2.i === 0 && q2.along < -1 || q2.i === P2.N - 1 && q2.along > 1)) continue;
        if (Math.abs(q2.lat) <= P2.half + KERB && !P2.gap[q2.i]) over = Math.max(over, P2.E[q2.i] + q2.lat * P2.B[q2.i]);
      }
      const P = best.P;
      // interpolate along the segment the car is actually on (never across into a jump gap)
      let i = best.i, j, f;
      const nxt = (k) => (P.closed ? (k + 1) % P.N : Math.min(P.N - 1, k + 1)), prv = (k) => (P.closed ? (k - 1 + P.N) % P.N : Math.max(0, k - 1));
      if (best.along < 0 && (P.closed || i > 0) && !P.gap[prv(i)]) { j = i; i = prv(i); }
      else j = nxt(i);
      if (P.gap[j] && !P.gap[i]) j = i;
      const ds = Math.max(0.5, Math.hypot(P.px[j] - P.px[i], P.pz[j] - P.pz[i]));
      f = THREE.MathUtils.clamp(((v.pos.x - TO.x - P.px[i]) * P.tx[i] + (v.pos.z - TO.z - P.pz[i]) * P.tz[i]) / ds, 0, 1);
      if (j === i) f = 0;
      const e = P.E[i] + (P.E[j] - P.E[i]) * f;
      best.ground = P.gap[best.i] ? Math.max(-4.2, TRK.hAt(x, z)) : e + best.lat * P.B[best.i];
      if (over > best.ground && over - best.ground < 2.5) best.ground = over;
      best.slope = j === i ? 0 : (P.E[j] - P.E[i]) / ds;
      const bi = best.i, bj = nxt(bi), bds = Math.max(0.5, Math.hypot(P.px[bj] - P.px[bi], P.pz[bj] - P.pz[bi]));
      best.sEq = P === TRK.main ? P.s[bi] + best.along : P.sMain[bi] + best.along * (P.sMain[bj] - P.sMain[bi]) / bds;
      return best;
    }
    // checkpoint arches: the next one bright, the one after faint
    function makeArch(col, op) {
      const g = new THREE.Group();
      const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(9 + KERB + 0.8, 0.42, 8, 56, Math.PI), m);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.2), m); line.rotation.x = -Math.PI / 2; line.position.y = 0.12;
      g.add(arc, line); g.visible = false;
      scene.add(g);
      return g;
    }
    const archNext = makeArch(0xffd34d, 0.85), archAfter = makeArch(0x7ad7ff, 0.3);
    function placeArch(a, k) {
      const M = TRK.main, i = TRK.cpIdx[k % TRK.cpIdx.length];
      a.position.set(TO.x + M.px[i], M.E[i], TO.z + M.pz[i]);
      a.rotation.y = Math.atan2(M.tx[i], M.tz[i]);
      a.visible = true;
    }

    const myRaceId = () => net.id || "me";
    function inRing() {
      return session.mode === "drive" && !car.isHeli && overlayT <= 0 &&
        Math.hypot(car.pos.x - RACE.ring.x, car.pos.z - RACE.ring.z) < RACE.ringR + 1.2;
    }
    function openLobbyNearby() {
      if (!online()) return null;
      for (const p of net.peers.values()) { const ro = p.st && p.st.ro; if (ro && ro[2] === 0) return { p, ro }; }
      return null;
    }
    function newRace(id, owner, laps) {
      return { id, owner, laps, phase: "lobby", members: [], lobbyEnd: 0, goAt: 0, prog: 0, dist: 0, sPrev: 0, startT: 0, finishT: 0, lapT: 0,
        firstFinT: 0, out: false, postT: 0, leftT: 0, rows: [], seen: {}, names: {}, wrongT: 0, resetT: 0, slot: 0, rivals: [], odT: 0 };
    }
    const newRR = (ti) => ({ gear: 1, shiftT: 0, nitro: 0.4, rpm: 0, driftK: 0, ti, ti0: ti, pk: 0, wallT: 0, flats: 0, pitch: 0, roll: 0, od: 0 });
    // bring my car back from the raceway to RACE HQ
    function raceReturn(slot = 0) {
      for (const r of race ? race.rivals : []) { const k = vehicles.indexOf(r.v); if (k >= 0) disposeVehicle(r.v); }
      if (race) race.rivals = [];
      if (session.mode === "drive" && car.racing) {
        const v = car;
        v.racing = false; v.rr = null;
        setRaceSkin(v, false); setFlats(v, 0);
        v.pos.set(RHQ.x0 + 7 + 6.5 * (slot % 3), 0, -121 + (6 * Math.floor(slot / 3)) % 18);
        v.heading = -Math.PI / 2; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
        v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
        camYaw = v.heading; carCamOff = 0; blendStart = performance.now() / 1000;
        camState.pos.set(v.pos.x + 7, 3, v.pos.z); camState.look.copy(v.pos);
      }
      if (TRK.group) TRK.group.visible = false;
      archNext.visible = archAfter.visible = false;
      raceLock = null;
    }
    function raceLeave(msg) {
      if (!race || race.phase === "post" || race.phase === "left") return;
      race.out = true; race.phase = "left"; race.leftT = rtNow();
      raceReturn(race.slot);
      raceBig(""); raceHud("");
      if (msg) flash(msg, "#ffd38a", 1.8);
    }
    function raceKey(action) {
      if (action === "quit") { raceLeave("YOU LEFT THE RACE"); return; }
      if (race) {
        if (race.owner === myRaceId() && race.phase === "lobby") race.lobbyEnd = rtNow();
        return;
      }
      if (!inRing()) return;
      buildTrack();
      const lob = openLobbyNearby();
      if (lob) { race = newRace(lob.ro[0], lob.p.id, lob.ro[1]); flash(`JOINED ${lob.p.name.toUpperCase()}'S RACE`, "#ffd34d", 2); return; }
      race = newRace(Math.random().toString(36).slice(2, 8), myRaceId(), RACE.laps);
      const friends = online() && net.peers.size > 0;
      race.lobbyEnd = rtNow() + (friends ? RACE.lobby : 0.3);
      if (friends) flash(`RACE OPEN · FRIENDS HAVE ${RACE.lobby} s TO JOIN`, "#ffd34d", 2.6);
    }
    const gridSpot = (slot, out) => {
      const M = TRK.main, i = (M.N - 3 - 3 * Math.floor(slot / 2)) % M.N, lat = slot % 2 ? 3.4 : -3.4;
      out.i = i; out.x = TO.x + M.px[i] + M.tz[i] * lat; out.z = TO.z + M.pz[i] - M.tx[i] * lat; out.h = Math.atan2(M.tx[i], M.tz[i]);
      return out;
    };
    function placeOnGrid(v, slot) {
      const g = gridSpot(slot, {});
      v.pos.set(g.x, 0, g.z); v.heading = g.h; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
      v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
      v.racing = true; v.rr = newRR(g.i);
      setRaceSkin(v, true);
      return g;
    }
    // off to the raceway: line up on the grid behind the start line
    function raceGrid() {
      const slot = race.members.indexOf(myRaceId());
      if (slot < 0 || session.mode !== "drive" || car.isHeli || car.wreck) {
        flash("YOU NEED A CAR TO RACE", "#ff6b5c", 2.2); race.out = true; race.phase = "left"; race.leftT = rtNow(); return;
      }
      buildTrack();
      race.slot = slot;
      repairVehicle(car);
      const g = placeOnGrid(car, slot);
      race.sPrev = TRK.main.s[g.i]; race.dist = TRK.main.s[g.i] - TRK.main.L;
      TRK.group.visible = true;
      law.stars = 0; law.heat = 0; law.reports.length = 0;
      camYaw = car.heading; carCamOff = 0; blendStart = -10;
      camState.pos.set(car.pos.x - Math.sin(car.heading) * 7, 2.6, car.pos.z - Math.cos(car.heading) * 7);
      camState.look.set(car.pos.x + Math.sin(car.heading) * 4, 1, car.pos.z + Math.cos(car.heading) * 4);
      for (const p of TRK.pickups) { p.t = 0; p.g.visible = true; }
      // a gun ready for drive-bys (best automatic you own)
      if (curW().melee) for (const id of ["smg", "rifle", "pistol", "revolver"]) if (pl.inv[id] && pl.inv[id].owned) { selectWeapon(WI[id]); break; }
      // solo: three AI rivals fill the grid
      if (race.members.length === 1) {
        const names = ["VIPER", "NOVA", "RAZOR"], cols = [0xc0262c, 0xf2c12e, 0x2f6fd8];
        const st = TTYPES.find((t) => t.name === "super") || TTYPES[0];
        for (let k = 0; k < RACE.rivals; k++) {
          const v = buildFromTraffic(st, cols[k]);
          v.kind = "rival"; v.name = names[k];
          placeOnGrid(v, k + 1);
          v.rival = { name: names[k], skill: 0.86 + k * 0.035 + Math.random() * 0.03, lane: (k % 2 ? 2 : -2), laneT: 0, stuckT: 0, prog: 0, dist: TRK.main.s[v.rr.ti] - TRK.main.L, sPrev: TRK.main.s[v.rr.ti], fin: 0, inp: { f: false, b: false, hb: false, steer: 0, nitro: false } };
          race.rivals.push({ v, id: "ai" + k, name: names[k] });
        }
      }
    }
    function raceRows() {
      const me = myRaceId(), rows = [];
      for (const id of race.members) {
        if (id === me) { rows.push({ id, name: (net.name || "YOU").toUpperCase(), me: true, prog: race.prog, dist: race.dist, fin: race.finishT, out: race.out }); continue; }
        const p = net.peers.get(id);
        if (p) race.names[id] = p.name.toUpperCase();
        let rc = p && p.st && p.st.rc;
        if (rc && rc[0] === race.id) race.seen[id] = rc; else rc = race.seen[id];
        const fin = rc && rc[2] ? rc[2] / 1000 : 0;
        rows.push({ id, name: race.names[id] || "PLAYER", prog: rc ? rc[1] : 0, dist: rc ? rc[4] || 0 : -1e9, fin, out: !fin && (!p || (rc && rc[3] === 1)) });
      }
      for (const r of race.rivals) rows.push({ id: r.id, name: r.name, ai: true, v: r.v, prog: r.v.rival.prog, dist: r.v.rival.dist, fin: r.v.rival.fin, out: false });
      rows.sort((a, b) => (a.out - b.out) || ((b.fin > 0) - (a.fin > 0)) || (a.fin && b.fin ? a.fin - b.fin : 0) || (b.dist - a.dist));
      return rows;
    }
    function raceHud(html) {
      const el = raceHudRef.current;
      if (!el) return;
      if (html) { if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } el.style.display = "block"; }
      else el.style.display = "none";
    }
    function raceBig(text, col, size) {
      const el = raceBigRef.current;
      if (!el) return;
      if (!text) { el.style.opacity = "0"; return; }
      if (el.textContent !== text) { el.textContent = text; el.style.transform = "translate(-50%,-50%) scale(1.25)"; }
      else el.style.transform = "translate(-50%,-50%) scale(1)";
      el.style.color = col; el.style.fontSize = `min(${size || 120}px, ${Math.max(4, Math.floor(150 / Math.max(3, text.length)))}vw)`; el.style.opacity = "1";
    }
    function confetti(x, y, z, n) {
      const C = [0xffd34d, 0xff4fd8, 0x7ad7ff, 0x9fe870, 0xffffff, 0xff6b5c];
      for (let i = 0; i < n; i++)
        spawnP(x + rr2(-2, 2), y + rr2(0, 1.5), z + rr2(-2, 2), rr2(-4, 4), rr2(6, 13), rr2(-4, 4), rr2(0.12, 0.22), rr2(1.8, 3), C[(Math.random() * C.length) | 0], 1);
    }
    // back onto the racing line (R, or after a swim)
    function raceResetVehicle(v) {
      const M = TRK.main, q = nearestOn(M, v.pos.x - TO.x, v.pos.z - TO.z, v.rr.ti0);
      const i = q.i;
      v.pos.set(TO.x + M.px[i], M.E[i], TO.z + M.pz[i]);
      v.heading = Math.atan2(M.tx[i], M.tz[i]); v.vel.set(0, 0, 0); v.vy = 0; v.airborne = false; v.lastGH = M.E[i];
      v.group.position.copy(v.pos); v.group.rotation.set(0, v.heading, 0);
      v.rr.pk = 0; v.rr.ti = i; v.rr.ti0 = i;
      if (v === car) carCamOff = 0;
    }
    function raceResetCar(force) {
      if (!car.racing || !race || (!force && rtNow() - race.resetT < 1.5)) return;
      race.resetT = rtNow();
      raceResetVehicle(car);
    }
    // the lap distance of a racer moves on from where it was (wraps at the line)
    function advanceDist(o, sEq) {
      let ds = sEq - o.sPrev;
      const L = TRK.main.L;
      ds = ((ds % L) + L * 1.5) % L - L / 2;
      o.sPrev = sEq; o.dist += ds;
    }
    /* ---------- AI rivals: follow the racing line, brake for corners, use nitro on straights ---------- */
    function aiRaceInput(v, dt) {
      const A = v.rival, I = A.inp, R = v.rr, M = TRK.main;
      I.f = false; I.b = false; I.hb = false; I.nitro = false; I.steer = 0;
      if (!race || race.phase !== "run" || A.fin) { I.b = true; return I; }
      const sp = Math.max(0, v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading));
      const i0 = R.ti0;
      A.laneT -= dt;
      if (A.laneT <= 0) { A.laneT = rr2(2.5, 5); A.laneTgt = rr2(-4, 4); }
      A.lane += ((A.laneTgt || 0) - A.lane) * Math.min(1, dt * 0.6);
      // dodge the player's car straight ahead
      if (car.racing) {
        const dx = car.pos.x - v.pos.x, dz = car.pos.z - v.pos.z, ahead = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
        const side = dx * Math.cos(v.heading) - dz * Math.sin(v.heading);
        if (ahead > 0 && ahead < 14 && Math.abs(side) < 2.4) A.lane += (side > 0 ? -1 : 1) * dt * 6;
      }
      A.lane = THREE.MathUtils.clamp(A.lane, -5.5, 5.5);
      const la = Math.round((7 + sp * 0.5) / 3), j = (i0 + la) % M.N;
      const tx = TO.x + M.px[j] + M.tz[j] * A.lane, tz = TO.z + M.pz[j] - M.tx[j] * A.lane;
      const want = Math.atan2(tx - v.pos.x, tz - v.pos.z);
      I.steer = THREE.MathUtils.clamp(wrapA(want - v.heading) * 2.6, -1, 1);
      // speed: the tightest corner coming up, with room to brake for it
      let vmax = 85;
      // keep it close: ease off when far ahead of you, push when far behind
      const gapM = car.racing ? A.dist - race.dist : 0;
      const band = gapM > 150 ? 0.93 : gapM < -150 ? 1.05 : 1;
      const look = Math.min(80, Math.round((20 + sp * sp / 20) / 3));
      for (let k = 2; k < look; k += 2) {
        const c = (i0 + k) % M.N, r = M.rad[c];
        const vl = Math.sqrt((25 + 0.12 * 30) * r) * A.skill * band * (1 - 0.1 * R.flats);
        const vAllowed = Math.sqrt(vl * vl + 2 * 13 * k * 3);
        if (vAllowed < vmax) vmax = vAllowed;
      }
      if (sp < vmax - 1) I.f = true; else if (sp > vmax + 2.5) I.b = true;
      if (I.f && vmax > sp + 18 && R.nitro > 0.25 && Math.abs(I.steer) < 0.2) I.nitro = true;
      // stuck against a wall: reset
      A.stuckT = sp < 2.5 ? A.stuckT + dt : 0;
      if (A.stuckT > 2.5) { raceResetVehicle(v); A.stuckT = 0; }
      return I;
    }
    // pickups: drive through to collect; back after a while
    function pickupTick(dt, t) {
      if (!car.racing) return;
      for (const p of TRK.pickups) {
        if (!p.g.visible) { if (t > p.t) p.g.visible = true; continue; }
        p.g.rotation.y += dt * 2.4; p.g.position.y = p.y + Math.sin(t * 3 + p.x) * 0.18;
        if (Math.hypot(car.pos.x - TO.x - p.x, car.pos.z - TO.z - p.z) < 3 && Math.abs(car.pos.y - p.y) < 3.5) {
          p.g.visible = false; p.t = t + 14;
          const R = car.rr;
          if (p.kind === "N") R.nitro = 1;
          else if (p.kind === "O") { R.od = 6; R.nitro = Math.max(R.nitro, 0.5); }
          else if (p.kind === "R") { R.flats = 0; setFlats(car, 0); }
          else if (p.kind === "A") { for (const w of WEAPONS) { const inv = pl.inv[w.id]; if (inv && inv.owned && !w.melee) inv.res += w.mag * 3; } }
          flash(p.label + (p.kind === "O" ? " · 6 s UNLIMITED NITRO" : p.kind === "R" ? " · TYRES FIXED" : p.kind === "A" ? " · +AMMO" : " · TANK FULL"), "#" + p.g.children[0].material.color.getHexString(), 1.6);
          confetti(car.pos.x, car.pos.y + 1, car.pos.z, 8);
        }
      }
    }
    function raceUpdate(dt) {
      const nowR = performance.now() / 1000, gapR = raceReal ? nowR - raceReal : dt;
      raceReal = nowR;
      raceClock += gapR > 1.5 ? dt : gapR;
      const t = rtNow(), me = myRaceId();
      const K = keyLabel((cfgRef.current.binds || DEFAULT_BINDS).race);
      raceHint = "";
      const racing = race && (race.phase === "count" || race.phase === "run" || race.phase === "done");
      ringWall.visible = ringFloor.visible = ringSign.visible = !racing && !raceCam;
      ringTex.offset.x = (t * 0.25) % 1;
      ringFloor.material.opacity = 0.6 + 0.3 * Math.sin(t * 4);
      archNext.visible = archAfter.visible = false;
      if (TRK.built) TRK.group.visible = onTrack();
      if (TRK.crowd && TRK.group.visible) TRK.crowd.position.y = racing && race.phase === "run" ? Math.abs(Math.sin(t * 7)) * 0.08 : 0;
      if (!TRK.built && session.mode === "drive" && Math.hypot(car.pos.x - RACE.ring.x, car.pos.z - RACE.ring.z) < 30) buildTrack();
      raceCtl(racing ? (race.phase === "count" || (race.phase === "run" && t - race.startT < 7) ? 2 : 1) : 0);
      if (!race || race.phase === "left") {
        if (race && t - race.leftT > 4) race = null;
        if (!race && session.mode === "drive" && car.racing) raceReturn(0);
        const lob = openLobbyNearby();
        if (lob && raceInviteSeen !== lob.ro[0]) {
          raceInviteSeen = lob.ro[0];
          flash(`${lob.p.name.toUpperCase()} OPENED A STREET RACE · DRIVE INTO RACE HQ (ACROSS FROM AYAN AUTOS)`, "#ffd34d", 4);
        }
        if (inRing()) raceHint = lob ? `${K} — JOIN ${lob.p.name.toUpperCase()}'S RACE` : `${K} — START A STREET RACE (${RACE.laps} LAPS)`;
        else if (session.mode === "foot" && Math.hypot(player.pos.x - RACE.ring.x, player.pos.z - RACE.ring.z) < RACE.ringR + 1) raceHint = "STREET RACE — DRIVE IN WITH A CAR";
        raceHud(lob ? `<b style="color:#ffd34d">STREET RACE OPEN</b> · ${lob.p.name} · joins close in ${Math.max(0, Math.ceil(lob.ro[3]))}s · RACE HQ` : "");
        if (!race) raceBig("");
        return;
      }
      const owner = race.owner === me;
      if (race.phase === "lobby") {
        if (owner) {
          race.members = [me];
          for (const p of net.peers.values()) { const rc = p.st && p.st.rc; if (rc && rc[0] === race.id && !rc[3]) race.members.push(p.id); }
          const left = Math.max(0, race.lobbyEnd - t);
          if (inRing()) raceHint = `${K} — START NOW`;
          raceHud(`<b style="color:#ffd34d">RACE LOBBY</b> · ${race.members.length} racer${race.members.length > 1 ? "s" : ""} · starts in ${Math.ceil(left)}s`);
          if (t >= race.lobbyEnd) { race.phase = "count"; race.goAt = t + 6; raceGrid(); }
        } else {
          const p = net.peers.get(race.owner), ro = p && p.st && p.st.ro;
          if (!ro || ro[0] !== race.id) { flash("RACE CANCELLED", "#ff6b5c", 2); race = null; raceHud(""); return; }
          raceHud(`<b style="color:#ffd34d">WAITING FOR ${p.name.toUpperCase()}</b> · starts in ${Math.max(0, Math.ceil(ro[3]))}s`);
          if (ro[2] >= 1) {
            if (ro[4].indexOf(me) < 0) { flash("THE RACE STARTED WITHOUT YOU", "#ffd38a", 2); race = null; raceHud(""); return; }
            race.members = ro[4].slice(); race.phase = "count"; race.goAt = t + Math.max(0.5, ro[3]); raceGrid();
          }
        }
        return;
      }
      if (race.phase === "count") {
        const n = Math.ceil(race.goAt - t);
        raceBig(n > 3 ? "READY" : String(Math.max(1, n)), n > 3 ? "#ffffff" : "#ffd34d", n > 3 ? 80 : 150);
        TRK.lights.forEach((m, k) => m.color.setHex(n <= 3 && k < (4 - n) * 2 - 1 ? 0xff2020 : 0x220606));
        raceHud(`<b style="color:#ffd34d">DRIFT DISTRICT RACEWAY</b> · ${race.laps} laps · ${(TRK.L / 1000).toFixed(1)} km · 2 shortcuts`);
        if (t >= race.goAt) {
          race.phase = "run"; race.startT = race.goAt; race.lapT = race.goAt; raceBig("GO!", "#9fe870", 160); race.goShown = t;
          TRK.lights.forEach((m) => m.color.setHex(0x20ff40));
        }
      }
      if (race.phase === "run" || race.phase === "done") {
        if (race.goShown && t - race.goShown > 0.9) { raceBig(""); race.goShown = 0; TRK.lights.forEach((m) => m.color.setHex(0x220606)); }
        pickupTick(dt, t);
        const L = TRK.main.L, nCp = TRK.cpIdx.length, seg = L / nCp;
        if (race.phase === "run" && t >= race.startT && session.mode === "drive" && car.racing) {
          const q = raceLocate(car);
          advanceDist(race, q.sEq);
          while (race.dist >= (race.prog + 1) * seg - 1) {
            race.prog++;
            const ci = TRK.cpIdx[(race.prog - 1) % nCp];
            confetti(TO.x + TRK.main.px[ci], TRK.main.E[ci] + 0.5, TO.z + TRK.main.pz[ci], 8);
            if (race.prog % nCp === 0) {
              const lt = t - race.lapT; race.lapT = t;
              if (race.prog >= race.laps * nCp) {
                race.finishT = t - race.startT; race.phase = "done"; race.finShown = t;
                if (!raceBest || race.finishT < raceBest) raceBest = race.finishT;
                break;
              } else flash(`LAP ${Math.floor(race.prog / nCp)} · ${fmtT(lt)}${race.prog / nCp === race.laps - 1 ? " · FINAL LAP" : ""}`, "#ffd34d", 2);
            }
          }
          const P = q.P, fdot = car.vel.x * P.tx[q.i] + car.vel.z * P.tz[q.i];
          race.wrongT = fdot < -4 ? race.wrongT + dt : 0;
          if (car.pos.y < -2.6) { for (let k = 0; k < 30; k++) spawnP(car.pos.x + rr2(-2, 2), -4, car.pos.z + rr2(-2, 2), rr2(-3, 3), rr2(4, 9), rr2(-3, 3), rr2(0.3, 0.6), 1, 0xd8f0ff, 1); flash("SPLASH! TOO SLOW FOR THE JUMP", "#7ad7ff", 2); raceResetCar(true); }
        }
        for (const r of race.rivals) {   // AI progress
          const v = r.v, A = v.rival;
          if (A.fin) continue;
          const q = raceLocate(v);
          advanceDist(A, q.sEq);
          A.prog = Math.max(A.prog, Math.floor((A.dist + 1) / seg));
          if (A.prog >= race.laps * nCp) A.fin = t - race.startT;
          if (v.pos.y < -2.6) raceResetVehicle(v);
        }
        const rows = raceRows();
        race.rows = rows;
        if (!race.firstFinT && rows.some((r) => r.fin > 0 && !r.ai)) race.firstFinT = t;
        const humans = rows.filter((r) => !r.ai);
        const allIn = humans.every((r) => r.fin > 0 || r.out);
        if (allIn || (race.firstFinT && t - race.firstFinT > 45)) { race.phase = "post"; race.postT = t; }
        else {
          if (race.phase === "run") { placeArch(archNext, race.prog); if (race.prog + 1 < race.laps * nCp) placeArch(archAfter, race.prog + 1); }
          const pos = rows.findIndex((r) => r.me) + 1;
          if (race.finShown) { if (t - race.finShown < 2.5) raceBig(`${ordinal(pos).toUpperCase()} · ${fmtT(race.finishT)}`, "#9fe870", 72); else { raceBig(""); race.finShown = 0; } }
          else if (race.wrongT > 1.2) raceBig("WRONG WAY", "#ff4f4f", 90);
          else if (!race.goShown) raceBig("");
          const lap = Math.min(race.laps, Math.floor(race.prog / nCp) + 1);
          const el = race.phase === "run" ? Math.max(0, t - race.startT) : race.finishT;
          raceHud(
            `<div style="display:flex;gap:18px;align-items:baseline;justify-content:center">` +
            (rows.length > 1 ? `<div><span style="font-size:30px;font-weight:800;color:#ffd34d">${pos}</span><span style="opacity:.7">/${rows.length}</span></div>` : "") +
            `<div><span style="opacity:.6">LAP</span> <b>${lap}/${race.laps}</b></div>` +
            `<div><span style="opacity:.6">CP</span> <b>${race.prog % nCp}/${nCp}</b></div>` +
            `<div style="font-family:ui-monospace,monospace;font-size:18px"><b>${fmtT(el)}</b></div></div>` +
            (race.phase === "done" ? `<div style="opacity:.75;margin-top:4px">Finished ${ordinal(pos)} · waiting for the others…</div>` : "") +
            (rows.length > 1 ? `<div style="margin-top:6px;font-size:11px;opacity:.8">` + rows.map((r, i) => `${i + 1}. ${r.me ? "<b>YOU</b>" : r.name}${r.fin ? " ✓" : r.out ? " ✕" : ""}`).join("&nbsp;&nbsp; ") + `</div>` : ""));
        }
      }
      if (race.phase === "post") {
        const rows = race.rows, win = rows.find((r) => !r.out && r.fin > 0) || rows[0];
        if (!raceCam) {
          raceCam = { id: win.id, ai: win.ai ? win.v : null, ang: car.heading + Math.PI, t0: t };
          const solo = rows.length === 1;
          raceBig(win && win.fin ? (win.me ? (solo ? "FINISH!" : "YOU WIN!") : `${win.name} WINS`) : "RACE OVER", "#ffd34d", 96);
          const res = raceResRef.current;
          if (res) {
            res.innerHTML = `<div style="font-size:12px;letter-spacing:3px;opacity:.6;margin-bottom:8px">STREET RACE · RESULTS</div>` +
              rows.map((r, i) => `<div style="display:flex;justify-content:space-between;gap:30px;padding:5px 0;${i === 0 ? "color:#ffd34d;font-weight:800" : ""}">` +
                `<span>${r.out ? "DNF" : ordinal(i + 1)} &nbsp;${r.me ? "YOU" : r.name}</span><span style="font-family:ui-monospace,monospace">${r.fin ? fmtT(r.fin) : "—"}</span></div>`).join("") +
              (raceBest ? `<div style="margin-top:8px;opacity:.7">Your best this session: ${fmtT(raceBest)}</div>` : "");
            res.style.display = "block";
          }
          raceHud("");
        }
        const wp = raceWinnerPos();
        if (wp && Math.random() < dt * 14) confetti(wp.x + rr2(-3, 3), wp.y + 1.5, wp.z + rr2(-3, 3), 14);
        if (t - race.postT > 8) {
          const slot = race.slot;
          raceReturn(slot);
          race = null; raceCam = null; raceBig("");
          if (raceResRef.current) raceResRef.current.style.display = "none";
          flash("BACK AT RACE HQ", "#9fe8ff", 1.8);
        }
      }
    }
    // the on-screen race controls card: big before the start, small while racing
    let raceCtlMode = -1;
    function raceCtl(mode) {
      const el = raceCtlRef.current;
      if (!el) return;
      const B = cfgRef.current.binds || DEFAULT_BINDS, k = (id) => keyLabel(B[id]);
      const key = mode + "|" + JSON.stringify(B);
      if (key === el.dataset.k) return;
      el.dataset.k = key; raceCtlMode = mode;
      if (!mode) { el.style.display = "none"; return; }
      const row = (a, b) => `<div style="display:flex;gap:10px;align-items:center;margin:${mode === 2 ? 4 : 2}px 0"><span class="ddk" style="min-width:${mode === 2 ? 74 : 58}px;text-align:center">${a}</span><span>${b}</span></div>`;
      el.innerHTML = `<div style="font-size:${mode === 2 ? 12 : 10}px;letter-spacing:3px;opacity:.65;margin-bottom:6px">RACE CONTROLS</div>` +
        row(k("fwd") + " / " + k("back"), "Throttle · brake") + row(k("left") + " / " + k("right"), "Steer") + row(k("jump"), "Handbrake drift") +
        row(k("shift"), "Nitro (drift to refill)") + row("RMB", "Aim at tyres (camera pans)") + row("RMB + LMB", "Shoot") + row(k("reset"), "Back on track") +
        row(k("camera"), "Camera") + row(k("quit"), "Leave race") +
        (mode === 2 ? `<div style="margin-top:8px;font-size:11px;opacity:.7;line-height:1.5">Pickups: <b style="color:#3aa0ff">NITRO</b> · <b style="color:#b04aff">OVERDRIVE</b> (6 s unlimited) · <b style="color:#4adf6a">REPAIR</b> tyres · <b style="color:#ffc23a">AMMO</b><br>Yellow signs = shortcuts: dirt jumps, or a jump over the river</div>` : "");
      el.style.display = "block";
      el.style.fontSize = mode === 2 ? "13px" : "11px";
      el.style.opacity = mode === 2 ? "1" : "0.82";
    }
    const _seatW = new THREE.Vector3();
    const _rwp = new THREE.Vector3(), _rvd = new THREE.Vector3(), _rbk = new THREE.Vector3(), _lkp = new THREE.Vector3();
    function raceWinnerPos() {
      if (!raceCam) return null;
      if (raceCam.ai) return _rwp.copy(raceCam.ai.pos);
      if (raceCam.id === myRaceId()) return _rwp.copy(session.mode === "drive" ? car.pos : player.pos);
      const p = net.peers.get(raceCam.id);
      if (!p) return _rwp.copy(car.pos);
      const wp = p.st && p.st.m === "d" && p.veh ? _rwp.copy(p.veh.pos) : _rwp.set(p.x, p.y || 0, p.z);
      return onTrackPos(wp.x, wp.z) ? wp : _rwp.copy(car.pos);
    }

    /* ---------- race handling: gears, nitro, drifts, barriers, banking (only on the raceway) ---------- */
    const GEAR_TOP = [0, 15, 26, 38, 51, 64, 79];
    const GEAR_ACC = [0, 10.5, 8.8, 7.2, 6.0, 5.0, 4.2];
    function raceLongitudinal(v, inp, vF, dt) {
      const R = v.rr, fl = R.flats;
      if (R.shiftT > 0) R.shiftT -= dt;
      if (R.od > 0) R.od -= dt;
      const top = GEAR_TOP[R.gear], lo = GEAR_TOP[R.gear - 1];
      if (vF > top * 0.985 && R.gear < 6) { R.gear++; R.shiftT = 0.17; }
      else if (R.gear > 1 && vF < lo * 0.84) { R.gear--; R.shiftT = 0.08; }
      const g = R.gear, gl = GEAR_TOP[g - 1] * 0.8;
      R.rpm = THREE.MathUtils.clamp((Math.abs(vF) - gl) / (GEAR_TOP[g] - gl), 0.08, 1);
      const throttle = inp && inp.f;
      let a = 0;
      const nitro = throttle && inp.nitro && (R.nitro > 0.01 || R.od > 0) && vF > 2;
      if (nitro && R.od <= 0) R.nitro = Math.max(0, R.nitro - 0.24 * dt);
      R.nitro = Math.min(1, R.nitro + 0.012 * dt);
      v.boosting = nitro ? 1 : 0;
      const cap = 1 - 0.12 * fl;
      if (throttle && R.shiftT <= 0 && vF < GEAR_TOP[g] * 1.01 * cap) a += GEAR_ACC[g] * (0.8 + 0.3 * Math.sin(Math.PI * R.rpm)) * (1 - 0.1 * fl);
      if (nitro && vF < 79 * (R.od > 0 ? 1.22 : 1.12) * cap) a += R.od > 0 ? 9.5 : 7.5;
      if (!throttle && inp) a -= Math.sign(vF) * Math.min(1.8, Math.abs(vF) * 2);
      if (inp && inp.b) { if (vF > 0.5) a -= 17; else a -= 6 * Math.max(0, 1 + vF / 12); }
      if (inp && inp.hb) a -= vF * 0.22;
      if (!inp) a -= vF * 3;
      a -= 0.00049 * vF * Math.abs(vF) + vF * (0.004 + 0.015 * fl);
      return a;
    }
    function raceLateral(v, inp, vF, vR, dt) {
      const R = v.rr, sp = Math.abs(vF);
      const steerMax = 0.6 / (1 + sp / 30) + 0.07;
      const want = !!inp && sp > 12 && inp.hb;   // drift only on the handbrake: braking into a corner just turns
      const slipA = Math.atan2(vR, Math.max(2, Math.abs(vF)));
      if (want) R.driftK = Math.min(1, R.driftK + dt * 4);
      else if (Math.abs(slipA) < 0.12 || !(inp && inp.f)) R.driftK = Math.max(0, R.driftK - dt * 2.4);
      else R.driftK = Math.max(0, R.driftK - dt * 0.8);
      const aLat = (26 + sp * 0.14) * (1 - 0.15 * wet) * (1 - 0.13 * R.flats) * (inp && inp.b && !inp.hb ? 1.12 : 1);   // braking into a turn tucks the nose in
      let omega = (vF / 2.65) * Math.tan(v.steer * steerMax);
      const cap = aLat / Math.max(5, sp);
      omega = THREE.MathUtils.clamp(omega, -cap, cap);
      if (R.driftK > 0) {
        omega += v.steer * 1.15 * R.driftK;
        if (Math.abs(slipA) > 0.78 && Math.sign(omega) === -Math.sign(vR)) omega *= 0.15;
      }
      // a flat tyre drags its side
      if (R.flats && v.raceSkin) { let pull = 0; for (const w of v.raceSkin.userData.wheels) if (w.flat) pull += w.sx > 0 ? 1 : -1; omega += pull * 0.13 * Math.min(1, sp / 20); }
      if (v.airborne) omega *= 0.25;
      const d = omega * dt, cd = Math.cos(d), sd = Math.sin(d);
      let f1 = vF * cd + vR * sd, r1 = -vF * sd + vR * cd;
      const grip = v.airborne ? 0.3 : THREE.MathUtils.lerp(12 + sp * 0.06, 2.2, R.driftK) * (1 - 0.15 * wet) * (1 - 0.12 * R.flats);
      if (f1 > 1) {
        const spd = Math.hypot(f1, r1), beta = Math.atan2(r1, f1), b2 = beta * Math.exp(-grip * dt);
        const scrub = 1 - Math.min(0.5, Math.abs(beta) * (R.driftK > 0.2 ? 0.22 : 0.6) * dt);
        f1 = spd * Math.cos(b2) * scrub; r1 = spd * Math.sin(b2) * scrub;
      } else r1 *= Math.exp(-12 * dt);
      if (Math.abs(slipA) > 0.14 && sp > 14) R.nitro = Math.min(1, R.nitro + 0.2 * dt * Math.min(1, Math.abs(slipA) * 3));
      return { omega, vF: f1, vR: r1, steerA: v.steer * steerMax };
    }
    // ground under a racing car (the road's elevation + banking, or the river below a jump)
    function raceGround(v) {
      const q = raceLocate(v);
      v.rr.q = q;
      const R = v.rr, hd = Math.atan2(q.P.tx[q.i], q.P.tz[q.i]), rel = Math.cos(v.heading - hd);
      R.slopeT = Math.atan(q.slope * rel);
      R.bankT = Math.atan(q.P.B[q.i]) * rel;
      return q.ground;
    }
    function raceBarrier(v) {
      const R = v.rr, q = R.q || raceLocate(v);
      if (q.P.gap[q.i]) return;                 // over the river: nothing to hit
      const P = q.P, lim = P.bar - v.halfW - 0.15;
      // inside another path's corridor (a junction)? then there's no wall here
      if (Math.abs(q.lat) <= lim) return;
      for (const Q of TRK.paths) {
        if (Q === P) continue;
        const o = nearestOn(Q, v.pos.x - TO.x, v.pos.z - TO.z, -1);
        if (!Q.closed && (o.i === 0 && o.along < -1 || o.i === Q.N - 1 && o.along > 1)) continue;
        if (Math.abs(o.lat) <= Q.bar - v.halfW - 0.15 && !Q.gap[o.i]) return;
      }
      const sg = Math.sign(q.lat), nx = q.rx * sg, nz = q.rz * sg, pen = Math.abs(q.lat) - lim;
      v.pos.x -= nx * pen; v.pos.z -= nz * pen;
      const vn = v.vel.x * nx + v.vel.z * nz;
      if (vn > 0) {
        v.vel.x -= nx * vn * 1.2; v.vel.z -= nz * vn * 1.2;
        v.vel.multiplyScalar(1 - Math.min(0.3, vn * 0.018));
        const th = Math.atan2(P.tx[q.i], P.tz[q.i]);
        const dh = wrapA(th - v.heading);
        if (Math.abs(dh) < 1.2) v.heading += dh * Math.min(1, vn * 0.05);
        if (v === car) camShake = Math.max(camShake, Math.min(0.3, vn * 0.015));
        for (let k = 0; k < Math.min(14, 3 + vn); k++)
          spawnP(v.pos.x + nx * v.halfW, v.pos.y + 0.5, v.pos.z + nz * v.halfW, v.vel.x * 0.4 + rr2(-3, 3), rr2(1, 4), v.vel.z * 0.4 + rr2(-3, 3), rr2(0.08, 0.16), 0.35, Math.random() < 0.6 ? 0xffc04a : 0xffffff, 1);
      } else if (v.vel.length() > 20 && Math.random() < 0.5) {
        spawnP(v.pos.x + nx * v.halfW, v.pos.y + 0.4, v.pos.z + nz * v.halfW, v.vel.x * 0.5, rr2(0.5, 2), v.vel.z * 0.5, 0.1, 0.25, 0xffc04a, 1);
      }
    }
    // pitch / roll the whole car with the road (and nose-down through the air)
    function racePose(v, dt) {
      const R = v.rr;
      let pT = -(R.slopeT || 0), rT = R.bankT || 0;
      if (v.airborne) { const sp = Math.max(5, v.vel.length()); pT = THREE.MathUtils.clamp(-Math.atan2(v.vy, sp) * 0.7, -0.5, 0.5); rT = R.roll * 0.98; }
      R.pitch += (pT - R.pitch) * Math.min(1, (v.airborne ? 3 : 10) * dt);
      R.roll += (rT - R.roll) * Math.min(1, 8 * dt);
      v.group.rotation.set(R.pitch, v.heading, R.roll, "YXZ");
    }

    /* ---------- drive-by on the raceway: aim at tyres, puncture them ---------- */
    const _tw = new THREE.Vector3(), _tys = new THREE.Vector3();
    function tyreWorld(v, k, out) {
      const w = v.raceSkin.userData.wheels[k];
      vLocalToWorld(v, w.sx, w.front ? RC.wz : -RC.wz, out);
      out.y = v.pos.y + RC.wr * 0.9;
      return out;
    }
    function raceOpponents() {
      const out = [];
      for (const v of vehicles) if (v.rival && v.raceSkinOn) out.push(v);
      for (const v of remoteVehs) if (v.raceSkinOn) out.push(v);
      return out;
    }
    // lock onto the tyre nearest the crosshair (screen centre while the mouse is captured)
    function bestTyre() {
      const W = mount.clientWidth, H = mount.clientHeight, cx = mouse.in ? mouse.x : W / 2, cy = mouse.in ? mouse.y : H / 2;
      let best = null, bs = Math.min(W, H) * 0.32;
      for (const v of raceOpponents()) {
        const d = v.pos.distanceTo(car.pos);
        if (d > 75 || d < 2) continue;
        for (let k = 0; k < 4; k++) {
          if (v.raceSkin.userData.wheels[k].flat) continue;
          tyreWorld(v, k, _tw);
          _tys.copy(_tw).project(camera);
          if (_tys.z > 1) continue;
          const sx = (_tys.x * 0.5 + 0.5) * W, sy = (-_tys.y * 0.5 + 0.5) * H, score = Math.hypot(sx - cx, sy - cy) + d * 0.6;
          if (score < bs) { bs = score; best = { v, k }; }
        }
      }
      return best;
    }
    function punctureLocal(v, k) {
      const w = v.raceSkin.userData.wheels[k];
      if (w.flat) return;
      v.rr.flats++;
      let mask = 0; v.raceSkin.userData.wheels.forEach((x, j) => { if (x.flat || j === k) mask |= 1 << j; });
      setFlats(v, mask);
      tyreWorld(v, k, _tw);
      for (let i = 0; i < 16; i++) spawnP(_tw.x, _tw.y, _tw.z, rr2(-3, 3), rr2(1, 4), rr2(-3, 3), rr2(0.25, 0.5), 0.9, i % 3 ? 0x2a2a2e : 0xd8d9de, 1);
    }
    // a shot landed on a race car: tyre (if it's near one) or bodywork
    function raceShot(v, point) {
      if (!v.raceSkin) return false;
      let bk = -1, bd = 0.85;
      for (let k = 0; k < 4; k++) { tyreWorld(v, k, _tw); const d = Math.hypot(point.x - _tw.x, point.z - _tw.z); if (d < bd && point.y < v.pos.y + 0.95) { bd = d; bk = k; } }
      if (bk >= 0) {
        if (v.rival) punctureLocal(v, bk);
        else if (v.peerCar && !v.raceSkin.userData.wheels[bk].flat) { netDirect(v.peerId, { k: "tyre", w: bk }); tyreWorld(v, bk, _tw); for (let i = 0; i < 12; i++) spawnP(_tw.x, _tw.y, _tw.z, rr2(-3, 3), rr2(1, 4), rr2(-3, 3), rr2(0.25, 0.5), 0.9, i % 3 ? 0x2a2a2e : 0xd8d9de, 1); }
        pl.hitMark = 0.2;
        flash("TYRE HIT!", "#ffc23a", 0.8);
      } else {
        for (let i = 0; i < 5; i++) spawnP(point.x, point.y, point.z, rr2(-3, 3), rr2(1, 3), rr2(-3, 3), 0.08, 0.25, 0xffd07a, 1);
        if (v.rival) v.vel.multiplyScalar(0.985);
      }
      return true;
    }
    const _shA = new THREE.Vector3(), _shB = new THREE.Vector3();
    function buildRemoteVehicle(d) {
      let v;
      if (d.k === "own") v = buildOwnCar();
      else if (d.k === "heli") v = buildHeli(d.c);
      else if (d.k === "police") v = buildPolice();
      else if (d.k === "ems" || d.k === "fire") v = buildEmergency(d.k);
      else v = buildFromTraffic(TTYPES[d.ty] || TTYPES[0], d.c);
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);   // drawn only: their own game simulates it
      v.remote = true;
      if (d.c != null && d.k !== "police" && d.k !== "ems" && d.k !== "fire") { v.col = d.c; v.baseCol.setHex(d.c); v.paint.color.setHex(d.c); }
      if (v.ai) v.ai.active = false;
      return v;
    }

    // ---- host: world snapshot -> guests
    function sendWorld(now) {
      const tr = [];
      for (const t of traffic) {
        if (t.mode === "off") continue;
        tr.push([t.idx, t.mode === "ai" ? 1 : 2, TTYPES.indexOf(t.type), t.col, r2(t.pos.x), r2(t.pos.z), r2(t.heading),
          r2(t.vel.x), r2(t.vel.z), r2(t.speed), t.brake ? 1 : 0, t.pi, t.pj, t.d, t.nd, t.seg, r2(t.s),
          Math.round(t.dmg || 0), t.wreck ? 1 : 0, t.col2 || 0, t.col3 || 0, r2(t.burnT || 0), (t.driverDead ? 1 : 0) | (t.riderGone ? 2 : 0)]);
      }
      netSend({ t: "w", ck: r2(now), tod: Math.round(tod * 1000) / 1000, r: rainOn ? 1 : 0, f: fastNow() ? 1 : 0, fl: cfgRef.current.timeFlow, tr });
    }
    // ---- guest: apply the host's world
    function applyWorld(m) {
      const myNow = performance.now() / 1000;
      net.worldRx = myNow; net.hostFlow = m.fl ?? 1;
      const off = m.ck - simClockBase(myNow);
      netClockOff = Math.abs(off - netClockOff) > 1.5 ? off : netClockOff + (off - netClockOff) * 0.2;
      let d = m.tod - tod;
      if (d > 12) d -= 24;
      if (d < -12) d += 24;
      if (Math.abs(d) > 0.3) { tod = m.tod; todErr = 0; } else todErr = d;
      if (!!m.r !== rainOn) rainOn = !!m.r;
      guestFast = !!m.f;
      const seen = new Set();
      for (const e of m.tr) {
        const [i, mode, ty, col, x, z, h, vx, vz, spd, br, pi, pj, dd, nd, seg, s, dmg, wr, c2, c3, burn, occ] = e;
        const t = traffic[i];
        if (!t) continue;
        seen.add(i);
        if ((net.ignore.get(i) || 0) > myNow) continue;   // we just stole / parked this one
        const type = TTYPES[ty] || TTYPES[0];
        const fresh = t.mode === "off";
        if (t.type !== type || t.col !== col || t.col2 !== c2 || t.col3 !== c3 || fresh) {
          t.type = type; t.col = col; t.col2 = c2; t.col3 = c3;
          paintTraffic(t);
        }
        const held = !wr && t.wreck && t.predT && myNow - t.predT < 2;   // our rocket got there before the host heard
        if (!held && ((dmg || 0) !== (t.dmg || 0) || !!wr !== !!t.wreck)) {
          t.dmg = dmg; t.wreck = !!wr;
          tintTraffic(t);
        }
        t.burnT = burn; t.brake = !!br; t.speed = spd;
        t.driverDead = !!((occ || 0) & 1); t.riderGone = !!((occ || 0) & 2);
        if (mode === 1) {
          if (t.mode !== "ai" || t.pi !== pi || t.pj !== pj || t.d !== dd || t.seg !== seg) {
            startRoad(t, pi, pj, dd);
            t.nd = nd;
            if (seg === 1) startTurn(t);
            t.s = s; t.sCorr = 0;
          } else {
            t.nd = nd;
            const ds = s - t.s;
            if (Math.abs(ds) > 5) { t.s = s; t.sCorr = 0; } else t.sCorr = ds;
          }
          t.mode = "ai";
          evalT(t);
        } else {
          if (t.mode !== "free" || fresh) { t.pos.set(x, 0, z); t.heading = h; }
          t.mode = "free";
          t.nx = x; t.nz = z; t.nh = h; t.vel.set(vx, 0, vz); t.nt = myNow;
        }
      }
      for (const t of traffic) if (!seen.has(t.idx) && !((net.ignore.get(t.idx) || 0) > myNow)) t.mode = "off";
    }
    function simClockBase(myNow) { return clock.elapsedTime; }
    // guest: move the host's traffic smoothly between snapshots
    function guestTraffic(dt) {
      const myNow = performance.now() / 1000;
      for (const t of traffic) {
        if (t.mode === "off") continue;
        if (t.mode === "ai") {
          const c = (t.sCorr || 0) * Math.min(1, 6 * dt);
          t.sCorr = (t.sCorr || 0) - c;
          t.s = Math.min(t.len, Math.max(0, t.s + t.speed * dt + c));
          evalT(t);
          t.vel.set(Math.sin(t.heading) * t.speed, 0, Math.cos(t.heading) * t.speed);
        } else {
          const age = Math.min(0.4, myNow - (t.nt || myNow));
          const tx = t.nx + t.vel.x * age, tz = t.nz + t.vel.z * age;
          const k = Math.min(1, 10 * dt);
          t.pos.x += (tx - t.pos.x) * k; t.pos.z += (tz - t.pos.z) * k;
          let dh = t.nh - t.heading;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          t.heading += dh * k;
        }
        trafficFx(t, dt);
      }
      // your car vs their traffic: you bounce off, they get told about it
      for (const v of vehicles)
        for (const t of traffic) {
          if (t.mode === "off" || v.pos.y > 2.5 || Math.abs(t.pos.x - v.pos.x) > 8 || Math.abs(t.pos.z - v.pos.z) > 8) continue;
          const h = pairHit(v.pos.x, v.pos.z, v.heading, v.half, t.pos.x, t.pos.z, t.heading, t.type.half, v.rad, t.type.rad);
          if (!h) continue;
          const relN = (v.vel.x - t.vel.x) * h.nx + (v.vel.z - t.vel.z) * h.nz;
          v.pos.x += h.nx * h.pen; v.pos.z += h.nz * h.pen;
          if (relN < 0) {
            v.vel.x -= relN * h.nx * 1.25; v.vel.z -= relN * h.nz * 1.25;
            if (-relN > 2) {
              damageVehicle(v, crashDmg(-relN, massRatio(t.type.mass, v.spec.mass)), h.cx, h.cz);
              damageTraffic(t, crashDmg(-relN, massRatio(v.spec.mass, t.type.mass)));   // forwarded to the host
              const m = v.spec.mass, tm = t.type.mass, k = (1.3 * m) / (m + tm);
              netEvent("tp", { i: t.idx, vx: r2(-relN * -h.nx * k), vz: r2(-relN * -h.nz * k) });
              if (-relN > 6 && v === car && session.mode === "drive") crime("crash");
            }
          }
        }
    }
    // ---- host: things guests did to the shared world
    function hostEvent(m) {
      const t = m.i != null ? traffic[m.i] : null;
      switch (m.k) {
        case "tj": if (t) t.mode = "off"; break;                                     // they stole it
        case "td": if (t && t.mode !== "off") damageTraffic(t, Math.min(400, +m.a || 0)); break;
        case "tk": if (t && t.mode !== "off") { if (t.type.bike) { if (!t.riderGone) killRider(t, { x: 0, z: 0 }); } else { t.driverDead = true; toFree(t); } } break;
        case "stun": if (t && t.mode === "ai") t.stunT = 3.5; break;
        case "tp": if (t && t.mode !== "off") { toFree(t); t.vel.x += +m.vx || 0; t.vel.z += +m.vz || 0; t.ang += (Math.random() - 0.5) * 1.5; } break;
        case "park": {                                                                // they left a stolen car somewhere
          const slot = traffic.find((o) => o.mode === "off");
          if (!slot) break;
          slot.type = TTYPES[m.ty] || TTYPES[0]; slot.col = m.c; slot.col2 = 0x1a1a1f; slot.col3 = 0xe8e8e8;
          slot.pos.set(m.x, 0, m.z); slot.heading = m.h; slot.vel.set(0, 0, 0); slot.speed = 0;
          slot.mode = "free"; slot.freeT = 0; slot.ang = 0; slot.tilt = 0; slot.brake = true;
          slot.dmg = 0; slot.wreck = false; slot.burnT = 0;
          paintTraffic(slot);
          break;
        }
        case "rain": rainOn = !!m.v; break;
        case "tod": tod = ((+m.v % 24) + 24) % 24; envBakeT = 0; break;
        case "fast": hostFastReq.set(m.f, !!m.v); break;
        default: break;
      }
    }
    // where traffic should be: around every player, not just the host
    function netAnchors(out) {
      out.length = 0;
      out.push(focusPos);
      if (online()) for (const p of net.peers.values()) if (p.st) {
        const a = p.st.v && p.st.m === "d" ? { x: p.st.v.x, z: p.st.v.z } : { x: p.st.p[0], z: p.st.p[2] };
        out.push(onTrackPos(a.x, a.z) ? { x: RACE.ring.x - 20, z: RACE.ring.z } : a);
      }
      return out;
    }

    // ---- per frame: draw the other players, send mine
    const _peerA = [0, 0, 0, 0];
    // bumping into a friend's (or their police) car: you bounce, people get knocked
    function remoteVehContact(v, moving) {
      if (session.mode === "drive" && !car.wreck && Math.abs(car.pos.x - v.pos.x) < 9 && Math.abs(car.pos.z - v.pos.z) < 9 && Math.abs(car.pos.y - v.pos.y) < 2) {
        const h = pairHit(car.pos.x, car.pos.z, car.heading, car.half, v.pos.x, v.pos.z, v.heading, v.half, car.rad, v.rad);
        if (h) {
          const relN = (car.vel.x - v.vel.x) * h.nx + (car.vel.z - v.vel.z) * h.nz;
          car.pos.x += h.nx * h.pen; car.pos.z += h.nz * h.pen;
          if (relN < 0) {
            car.vel.x -= relN * h.nx * 1.2; car.vel.z -= relN * h.nz * 1.2;
            if (-relN > 3) damageVehicle(car, crashDmg(-relN) * 0.6, h.cx, h.cz);
            if (-relN > 4 && performance.now() - (v.lastRam || 0) > 500) { v.lastRam = performance.now(); damageVehicle(v, crashDmg(-relN) * 0.6, h.cx, h.cz); }
          }
        }
      }
      if (moving && v.pos.y < 1.5 && v.vel.length() > 1) vehicleVsPeds(v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL, v.vel, v);
      if (moving && session.mode === "foot" && !riding && player.down <= 0 && v.vel.length() > 5 && Math.abs(v.pos.y - player.pos.y) < 1.5 &&
        player.pos.y < v.pos.y + vehTop(v) - 0.45 &&
        boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL) < 0.35) knockPlayer(v.vel.x, v.vel.z, v.vel.length());
    }
    const _seen = new Set();
    function updateRemoteCops(p, s, dt, age, k) {
      // police cars
      _seen.clear();
      for (const c of s.cc || []) {
        const [id, x, z, h, vx, vz, on, wr] = c;
        _seen.add(id);
        let e = p.copCars.get(id);
        if (!e) {
          const v = buildRemoteVehicle({ k: "police" });
          v.netId = id; v.peerId = p.id;
          e = { v, x, z, h }; p.copCars.set(id, e);
        }
        const v = e.v, tx = x + vx * age, tz = z + vz * age;
        if (Math.hypot(tx - e.x, tz - e.z) > 15) { e.x = tx; e.z = tz; e.h = h; }
        e.x += (tx - e.x) * k; e.z += (tz - e.z) * k;
        let dh = h - e.h;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        e.h += dh * k;
        v.pos.set(e.x, 0, e.z); v.heading = e.h; v.vel.set(vx, 0, vz); v.wreck = !!wr;
        v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
        const ph = Math.sin(simNow * 13 + id) > 0;
        if (v.lbR) v.lbR.color.setHex(0xff2030).multiplyScalar(on && ph ? 3.2 : 0.35);
        if (v.lbB) v.lbB.color.setHex(0x2060ff).multiplyScalar(on && !ph ? 3.2 : 0.35);
        for (const w of v.wheels) if (w.t) w.t.rotation.x += (Math.hypot(vx, vz) / (v.wr || 0.38)) * dt;
        remoteVehs.push(v);
        remoteVehContact(v, true);
      }
      for (const [id, e] of p.copCars) if (!_seen.has(id)) { disposeVehicle(e.v); p.copCars.delete(id); }
      // officers on foot
      _seen.clear();
      for (const c of s.cp || []) {
        const [i, x, z, h, sp, aim, down] = c;
        _seen.add(i);
        let e = p.copPeds.get(i);
        if (!e) {
          const rig = makeHuman({ skin: [0xd9a878, 0x8d5a3b, 0xe8bc96, 0x5c3a24][i % 4], hair: 0x111522, top: COP_LOOK.top, bottom: COP_LOOK.bot, shoe: 0x111111 });
          const gun = buildWeapon(WEAPONS[WI.pistol], gunMat, woodMat); gun.position.y = -0.25; rig.foreL.add(gun);
          e = { rig, gun, x, z, h, walkT: 0, tilt: 0, proxy: { pos: new THREE.Vector3(x, 0, z), seat: 0, state: "cop", cop: true, remote: true, peer: p, idx: i, ko: false, heading: h, mad: 0 } };
          p.copPeds.set(i, e);
        }
        if (Math.hypot(x - e.x, z - e.z) > 6) { e.x = x; e.z = z; }
        const vx = Math.sin(h) * sp, vz = Math.cos(h) * sp;
        e.x += (x + vx * age - e.x) * k; e.z += (z + vz * age - e.z) * k;
        let dh = h - e.h;
        while (dh > Math.PI) dh -= Math.PI * 2;
        while (dh < -Math.PI) dh += Math.PI * 2;
        e.h += dh * k;
        e.tilt += ((down ? -Math.PI / 2 : 0) - e.tilt) * Math.min(1, 8 * dt);
        const r = e.rig;
        r.g.position.set(e.x, down ? 0.13 : 0, e.z); r.g.rotation.set(e.tilt, e.h, 0, "YXZ");
        e.walkT += sp * 3.1 * dt;
        const amp = Math.min(sp / 4.6, 1) * 0.62, sw = Math.sin(e.walkT);
        r.legL.rotation.x = sw * amp; r.legR.rotation.x = -sw * amp;
        r.hips.position.y = 0.94 + Math.abs(Math.cos(e.walkT)) * 0.05 * amp;
        if (aim && !down) { r.armL.rotation.set(-1.52, 0, 0.25); r.foreL.rotation.set(0, 0, 0); r.armR.rotation.set(-1.4, 0, -0.42); r.foreR.rotation.set(-0.12, 0, 0); }
        else { r.armL.rotation.set(-sw * amp * 0.75 - (down ? 2.4 : 0), 0, 0.05); r.armR.rotation.set(sw * amp * 0.75 - (down ? 2.4 : 0), 0, -0.05); r.foreL.rotation.set(-0.25, 0, 0); r.foreR.rotation.set(-0.25, 0, 0); }
        e.gun.visible = !!aim && !down;
        e.proxy.pos.set(e.x, 0, e.z); e.proxy.heading = e.h; e.proxy.state = down ? "down" : "cop";
        remoteTargets.push(e.proxy);
      }
      for (const [i, e] of p.copPeds) if (!_seen.has(i)) { disposeGroup(e.rig.g); p.copPeds.delete(i); }
    }
    function netTick(dt, now) {
      remoteTargets.length = 0; remoteVehs.length = 0;
      if (!online()) return;
      const myNow = performance.now() / 1000;
      for (const p of net.peers.values()) {
        const s = p.st;
        if (!s) continue;
        const age = Math.min(0.35, myNow - p.rt);
        const k = Math.min(1, 12 * dt);
        const driving = s.m === "d" && s.v;
        // their car: extrapolate a little along its velocity, ease toward it
        if (p.veh && s.v) {
          const v = p.veh, sv = s.v;
          const tx = sv.x + sv.vx * age, tz = sv.z + sv.vz * age;
          if (Math.hypot(tx - p.vx, tz - p.vz) > 12) { p.vx = tx; p.vz = tz; p.vh = sv.h; }
          p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k; p.vy += (sv.y - p.vy) * k;
          let dh = sv.h - p.vh;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          p.vh += dh * k;
          v.pos.set(p.vx, p.vy, p.vz); v.heading = p.vh; v.vel.set(sv.vx, 0, sv.vz);
          v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
          if (!!sv.rs !== !!v.raceSkinOn) setRaceSkin(v, !!sv.rs);
          if (v.raceSkinOn) {
            setFlats(v, sv.tp || 0);
            v.group.rotation.set(sv.pt || 0, v.heading, sv.rl || 0, "YXZ");
            raceSkinTick(v, dt, Math.hypot(sv.vx, sv.vz), 0);
            v.boosting = sv.bo ? 1 : 0;
          }
          v.tailMat.emissiveIntensity = sv.wr ? 0 : sv.b ? 3.2 : 0.8;
          v.health = sv.hp; v.wreck = !!sv.wr;
          for (const w of v.wheels) if (w.t) w.t.rotation.x += (Math.hypot(sv.vx, sv.vz) / (v.wr || 0.38)) * dt;
          if (v.isHeli) {   // rotors turn while they're flying (and wind down once parked)
            v.spool = THREE.MathUtils.clamp((v.spool || 0) + (driving ? 0.5 : -0.25) * dt, 0, 1);
            v.rotor.rotation.y += v.spool * 30 * dt; v.tailRotor.rotation.x += v.spool * 42 * dt;
          }
          remoteVehs.push(v);
          remoteVehContact(v, driving);
          vehicleFx(v, dt);
        }
        // them on foot
        const r = p.rig;
        r.g.visible = !driving && s.m !== "x";
        if (r.g.visible) {
          if (Math.hypot(s.p[0] - p.x, s.p[2] - p.z) > 6) { p.x = s.p[0]; p.z = s.p[2]; }
          const vx = Math.sin(s.h) * s.sp, vz = Math.cos(s.h) * s.sp;
          p.x += (s.p[0] + vx * age - p.x) * k; p.y += (s.p[1] - p.y) * k; p.z += (s.p[2] + vz * age - p.z) * k;
          let dh = s.h - p.h;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          p.h += dh * k;
          posePeer(p, s, dt, age);
          if (s.rd) {   // a passenger: sit them in the vehicle they're riding in
            const hv = s.rd[0] === net.id ? (session.mode === "drive" ? car : null) : (net.peers.get(s.rd[0]) || {}).veh;
            if (hv) {
              seatWorld(hv, s.rd[1], _seatW);
              p.x = _seatW.x; p.y = _seatW.y; p.z = _seatW.z; p.h = hv.heading;
              r.g.position.set(p.x, p.y, p.z); r.g.rotation.set(0, p.h, 0);
              r.legL.rotation.x = -1.5; r.legR.rotation.x = -1.5; r.hips.position.y = 0.42;
              r.armL.rotation.x = -0.5; r.armR.rotation.x = -0.5;
            }
          }
          if (!p.proxy) p.proxy = { pos: new THREE.Vector3(), seat: 0, state: "pvp", remote: true, pvp: true, peer: p, idx: -1, ko: false, heading: 0, mad: 0 };
          if (!s.ai) {
            const hostile = (p.hitMeT || -99) > myNow - 15;
            const pr = p.proxy;
            pr.pos.set(p.x, p.y, p.z); pr.heading = p.h; pr.mad = hostile ? 1 : 0;
            pr.state = Math.abs(s.tl || 0) > 0.5 ? "down" : hostile ? "fight" : "pvp";
            remoteTargets.push(pr);
          }
          if (s.ai) {   // skydiving / parachuting
            if (s.ai === 1) { r.g.rotation.set(1.05, p.h, 0, "YXZ"); r.armL.rotation.set(-0.35, 0, -1.3); r.armR.rotation.set(-0.35, 0, 1.3); }
            else { r.armL.rotation.set(-2.6, 0, -0.35); r.armR.rotation.set(-2.6, 0, 0.35); r.foreL.rotation.set(-0.7, 0, 0); r.foreR.rotation.set(-0.7, 0, 0); }
          }
          // shoulder to shoulder: don't walk through each other
          if (session.mode === "foot") {
            const dx = player.pos.x - p.x, dz = player.pos.z - p.z, d = Math.hypot(dx, dz);
            if (d < 0.6 && d > 1e-4) { player.pos.x = p.x + (dx / d) * 0.6; player.pos.z = p.z + (dz / d) * 0.6; }
          }
        }
        if (s.ai === 2 && r.g.visible) {
          if (!p.chute) p.chute = makeChute(0x2ee6d0);
          p.chute.visible = true; p.chute.position.set(p.x, p.y, p.z); p.chute.rotation.set(0, p.h, 0);
        } else if (p.chute) p.chute.visible = false;
        updateRemoteCops(p, s, dt, age, k);
        // name tag over their head (or their car)
        if (driving && p.veh) p.tag.position.set(p.veh.pos.x, p.veh.pos.y + p.veh.bodyY + 1.9, p.veh.pos.z);
        else p.tag.position.set(p.x, p.y + 2.35, p.z);
        p.tag.visible = s.m !== "x" || !!p.veh;
        const dc = p.tag.position.distanceTo(camera.position);
        const ts = THREE.MathUtils.clamp(dc * 0.085, 0.55, 4.5);   // roughly constant size on screen
        p.tag.scale.set(1.9 * ts, 0.48 * ts, 1);
      }
      // send mine
      net.sendT -= dt;
      if (net.sendT <= 0) { net.sendT = 1 / 12; sendState(); }
      if (!isGuest() && net.peers.size) {
        net.worldT -= dt;
        if (net.worldT <= 0) { net.worldT = 1 / 8; sendWorld(now); }
      }
    }
    function posePeer(p, s, dt, age) {
      const r = p.rig;
      r.g.position.set(p.x, p.y, p.z);
      r.g.rotation.set(s.tl || 0, p.h, 0, "YXZ");
      p.walkT += s.sp * 3.1 * dt;
      const amp = Math.min(s.sp / 4.6, 1) * 0.62, sw = Math.sin(p.walkT);
      r.legL.rotation.x = sw * amp; r.legR.rotation.x = -sw * amp;
      r.hips.position.y = 0.94 + Math.abs(Math.cos(p.walkT)) * 0.05 * amp;
      r.hips.rotation.set(0, 0, 0); r.headG.rotation.set(0, 0, 0);
      const eb = -0.22 - (s.sp > 4.5 ? 0.75 : 0);
      const setA = (arm, fore, a) => { arm.rotation.set(a[0], a[1], a[2]); fore.rotation.set(a[3], 0, 0); };
      setA(r.armL, r.foreL, [-sw * amp * 0.75, 0, 0.05, eb]);
      setA(r.armR, r.foreR, [sw * amp * 0.75, 0, -0.05, eb]);
      const w = WEAPONS[s.w] || WEAPONS[0];
      if (s.a) {
        setA(r.armL, r.foreL, [-1.52, 0, 0.25, 0]);
        if (w.long) setA(r.armR, r.foreR, [-1.15, 0, -0.55, -0.7]); else setA(r.armR, r.foreR, [-1.4, 0, -0.42, -0.12]);
      } else if (s.g || s.ak) {
        r.hips.position.y -= 0.06; r.hips.rotation.x = 0.1;
        const GL = s.bl ? BLOCK_L : GUARD_L, GR = s.bl ? BLOCK_R : GUARD_R;
        setA(r.armL, r.foreL, GL); setA(r.armR, r.foreR, GR);
        const a = s.ak && ATK[s.ak];
        if (a) {
          const o = attackPose(_peerA, a, Math.min(a.dur, s.at + age), a.side ? GR : GL);
          if (a.side) setA(r.armR, r.foreR, o); else setA(r.armL, r.foreL, o);
          r.hips.rotation.y = attackTwist(a, Math.min(a.dur, s.at + age));
        }
      }
      if (s.rk) {   // they just got hit
        if (s.rk === "hook") r.headG.rotation.y = 0.6; else if (s.rk === "body") r.hips.rotation.x += 0.4; else { r.headG.rotation.x = -0.6; r.hips.rotation.x -= 0.25; }
      }
      if (s.sp2) r.hips.rotation.x += 0.2;
      // the weapon in their hand
      if (p.gunIdx !== s.w) {
        p.gunIdx = s.w;
        for (const c of [...p.gun.children]) { p.gun.remove(c); c.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
        if (w.id !== "fists") p.gun.add(buildWeapon(w, gunMat, woodMat));
      }
    }

    /* ---------------- minimap background (pre-rendered once) ---------------- */
    const MS = 1.0; // px per metre
    const mmBg = document.createElement("canvas");
    mmBg.width = mmBg.height = Math.ceil(HALF * 2 * MS);
    {
      const g = mmBg.getContext("2d");
      g.fillStyle = "#3a3d4f"; g.fillRect(0, 0, mmBg.width, mmBg.height);
      const MMC = { style: "#7a4f8a", police: "#3a4f8a", park: "#4f7a45", donut: "#8a7560", slalom: "#8a7560", stunt: "#8f6f55",
        industrial: "#5d5f66", suburb: "#6e7280", downtown: "#5d6275", midtown: "#646a7e", spire: "#5d6275" };
      for (let bi = 0; bi < N; bi++)
        for (let bj = 0; bj < N; bj++) {
          g.fillStyle = MMC[zoneOf(bi, bj)] || "#646a7e";
          g.fillRect((HALF - bx0(bi) - BLOCK) * MS, (HALF - bx0(bj) - BLOCK) * MS, BLOCK * MS, BLOCK * MS);
        }
      g.fillStyle = "#ff4fd8";
      g.fillRect((HALF - bcen(9) - 5) * MS, (HALF - bcen(7) - 5) * MS, 10 * MS, 10 * MS);
      g.fillStyle = "#2ee6d0";
      g.fillRect((HALF - (-18) - 5) * MS, (HALF - (-115) - 5) * MS, 10 * MS, 10 * MS);
      g.font = "bold 13px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      for (const pad of HELIPADS) {
        g.fillStyle = "#ffd38a"; g.beginPath(); g.arc((HALF - pad.x) * MS, (HALF - pad.z) * MS, 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#191430"; g.fillText("H", (HALF - pad.x) * MS, (HALF - pad.z) * MS + 1);
      }
      g.fillStyle = "rgba(20,20,32,0.55)";
      for (const b of buildings)
        g.fillRect((HALF - b.x - b.w / 2) * MS, (HALF - b.z - b.d / 2) * MS, b.w * MS, b.d * MS);
    }
    let mmZoom = 1.5, zoneName = "", zoneHideAt = 0, zoneCheck = 0, hintBinds = null, lastShiftT = -9;
    /* ---------------- full city map (M): wheel zooms, drag pans ---------------- */
    let mapOpen = false;
    const mapView = { cx: 0, cz: 0, s: 1, drag: null };
    function toggleMap(v) {
      mapOpen = v === undefined ? !mapOpen : v;
      setMapOn(mapOpen);
      if (mapOpen) {
        const fp = session.mode === "drive" ? car.pos : player.pos;
        const tr = onTrack();
        mapView.cx = tr ? TO.x + 200 : fp.x * 0.5; mapView.cz = tr ? TO.z - 135 : fp.z * 0.5;
        const cv = mapRef.current;
        mapView.s = cv ? Math.min(cv.clientWidth || 800, cv.clientHeight || 600) / (tr ? 1000 : HALF * 2) * 0.92 : 1;
        mapView.s0 = mapView.s;
        if (document.pointerLockElement && document.exitPointerLock) { unlockQuiet = true; document.exitPointerLock(); }
        for (const k in keys) keys[k] = false;
      }
    }
    const mapCv = mapRef.current;
    const onMapWheel = (e) => {
      e.preventDefault(); e.stopPropagation();
      const k = e.deltaY > 0 ? 1 / 1.2 : 1.2;
      mapView.s = THREE.MathUtils.clamp(mapView.s * k, mapView.s0 * 0.8, mapView.s0 * 8);
    };
    const onMapDown = (e) => { e.stopPropagation(); mapView.drag = { x: e.clientX, y: e.clientY, cx: mapView.cx, cz: mapView.cz }; };
    const onMapMove = (e) => {
      if (!mapView.drag) return;
      mapView.cx = mapView.drag.cx + (e.clientX - mapView.drag.x) / mapView.s;
      mapView.cz = mapView.drag.cz + (e.clientY - mapView.drag.y) / mapView.s;
    };
    const onMapUp = () => { mapView.drag = null; };
    if (mapCv) {
      mapCv.addEventListener("wheel", onMapWheel, { passive: false });
      mapCv.addEventListener("mousedown", onMapDown);
      window.addEventListener("mousemove", onMapMove);
      window.addEventListener("mouseup", onMapUp);
    }
    function drawBigMap() {
      const cv = mapRef.current;
      if (!cv) return;
      const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      const g = cv.getContext("2d"), S = mapView.s;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = "#121119"; g.fillRect(0, 0, W, H);
      const X = (x) => W / 2 + (mapView.cx - x) * S, Y = (z) => H / 2 + (mapView.cz - z) * S;   // same orientation as the minimap
      g.imageSmoothingEnabled = true;
      const atTrack = onTrack() && TRK.bg;
      if (atTrack) g.drawImage(TRK.bg, X(TO.x + TRK.BGH), Y(TO.z + TRK.BGH), TRK.BGH * 2 * S, TRK.BGH * 2 * S);
      else g.drawImage(mmBg, X(HALF), Y(HALF), (HALF * 2) * S, (HALF * 2) * S);
      const dot = (x, z, r, col, ring) => { g.fillStyle = col; g.beginPath(); g.arc(X(x), Y(z), r, 0, Math.PI * 2); g.fill(); if (ring) { g.strokeStyle = ring; g.lineWidth = 1.5; g.stroke(); } };
      const label = (txt, x, z, col, dy = -12) => {
        g.font = "700 11px ui-sans-serif, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.lineWidth = 3; g.strokeStyle = "rgba(10,10,18,0.85)"; g.strokeText(txt, X(x), Y(z) + dy); g.fillStyle = col; g.fillText(txt, X(x), Y(z) + dy);
      };
      const racing = race && (race.phase === "count" || race.phase === "run" || race.phase === "done");
      if (atTrack) {
        const Mm = TRK.main;
        label("DRIFT DISTRICT RACEWAY", TO.x + Mm.px[0], TO.z + Mm.pz[0], "#ffd34d", 20);
        for (const P of TRK.paths.slice(1)) label(P.name, TO.x + P.px[P.N >> 1], TO.z + P.pz[P.N >> 1], "#f2c12e", 0);
        for (const r of race ? race.rivals : []) { dot(r.v.pos.x, r.v.pos.z, 5, "#ff9a3a", "#ffffff"); label(r.name, r.v.pos.x, r.v.pos.z, "#ffcf9a", -12); }
        if (racing) { const ci = TRK.cpIdx[race.prog % TRK.cpIdx.length]; dot(TO.x + Mm.px[ci], TO.z + Mm.pz[ci], 8, "#ffd34d", "#15151c"); label("NEXT", TO.x + Mm.px[ci], TO.z + Mm.pz[ci], "#ffd34d", -16); }
      }
      // places
      dot(RACE.ring.x, RACE.ring.z, 7, "#ffffff", "#15151c"); label("RACE HQ", RACE.ring.x, RACE.ring.z, "#ffd34d");
      label("AYAN AUTOS", GARAGE.x, GARAGE.z, "#2ee6d0", 14);
      label("RESPRAY", bcen(9), bcen(7), "#ff4fd8", 14);
      label("POLICE HQ", PD.x, PD.z, "#8fb4ff", 14);
      label("STYLE STUDIO", STYLE.x, STYLE.z, "#e7a8ff", 14);
      label("HELIPADS", HELIPADS[0].x, (HELIPADS[0].z + HELIPADS[1].z) / 2, "#ffd38a", 18);
      for (const pad of HELIPADS.slice(2)) { dot(pad.x, pad.z, 6, "#ffd38a", "#191430"); label("HELIPORT", pad.x, pad.z, "#ffd38a", 14); }
      for (const pk of pickups) if (pk.g.visible) dot(pk.pos.x, pk.pos.z, 3, hexCss(pk.col));
      for (const v of vehicles) {
        if (v === car && session.mode === "drive") continue;
        if (v.kind === "police") dot(v.pos.x, v.pos.z, 4, Math.sin(rtNow() * 13) > 0 ? "#ff3040" : "#3070ff");
        else if (v === ownCar || v.stored) dot(v.pos.x, v.pos.z, 3.5, "#2ee6d0");
        else if (v.isHeli) dot(v.pos.x, v.pos.z, 3.5, "#ffd38a");
      }
      for (const p of peds) if (p.cop && p.state === "cop") dot(p.pos.x, p.pos.z, 2.5, "#5aa0ff");
      for (const p of net.peers.values()) {
        if (!p.st) continue;
        const px = p.st.m === "d" && p.veh ? p.veh.pos.x : p.x, pz = p.st.m === "d" && p.veh ? p.veh.pos.z : p.z;
        dot(px, pz, 6, "#ff4fd8", "#ffffff"); label(p.name, px, pz, "#ffb8f0", -14);
      }
      // you
      const fp = session.mode === "drive" ? car.pos : player.pos, hd = session.mode === "drive" ? car.heading : player.heading;
      g.save(); g.translate(X(fp.x), Y(fp.z)); g.rotate(-hd);
      g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(0,0,0,0.7)"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
      g.restore();
      label("YOU", fp.x, fp.z, "#ffffff", 18);
    }


    let remapFor, remap = new Map();
    const remapEv = (ev) => {
      const b = cfgRef.current.binds;
      if (b !== remapFor) { remapFor = b; remap = b ? buildRemap(b) : new Map(); }
      const code = remap.has(ev.code) ? remap.get(ev.code) : ev.code;
      if (!code) return null;
      return { code, repeat: ev.repeat, target: ev.target, preventDefault: () => ev.preventDefault() };
    };
    const onKeyDown = (ev) => {
      if (menuCtl.current.isOpen && ev.key && ev.key.length === 1 && !(ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA"))) {
        cheatBuf = (cheatBuf + ev.key.toLowerCase()).slice(-6);
        if (cheatBuf === "iamgod") { cheatBuf = ""; god = !god; }
        if (cheatBuf.endsWith("buzzer")) { cheatBuf = ""; buzzer(); }
      }
      const e = remapEv(ev);
      if (!e) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;   // typing a name / code
      if (!startedFlag) { startedFlag = true; setStarted(true); }
      if (styleOpen) { if (e.code === "Escape" || e.code === "KeyE") { e.preventDefault(); closeStyle(); } return; }
      if (e.code === "F2" && !menuCtl.current.isOpen) { e.preventDefault(); if (!e.repeat) toggleFreeCam(); return; }
      if (freeCam.on && e.code !== "Escape" && e.code !== "KeyP") { freeCam.keys[e.code] = true; e.preventDefault(); return; }
      if (mapOpen && (e.code === "Escape" || e.code === "KeyM")) { if (!e.repeat) toggleMap(false); e.preventDefault(); return; }
      if (mapOpen) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (e.repeat) return;
        if (menuCtl.current.isOpen) menuCtl.current.close();
        else if (garageApi.current && session.mode === "garage") garageApi.current.close();
        else menuCtl.current.open();
        e.preventDefault();
        return;
      }
      if (menuCtl.current.isOpen) return;
      switch (e.code) {
        case "KeyW": case "ArrowUp": keys.f = true; break;
        case "KeyS": case "ArrowDown": keys.b = true; break;
        case "KeyA": case "ArrowLeft": keys.l = true; break;
        case "KeyD": case "ArrowRight": keys.r = true; break;
        case "Space": keys.hb = true; break;
        case "KeyC": lookBack = true; break;
        case "KeyV":
          if (!e.repeat) {
            camDist = (camDist + 1) % 4;
            modeIdx = camDist === 3 ? 1 : 0;
            blendStart = performance.now() / 1000;
            setMode(camDist);
          }
          break;
        case "BracketLeft": if (scoped) scopeFov = Math.max(5, scopeFov / 1.2); break;
        case "BracketRight": if (scoped) scopeFov = Math.min(35, scopeFov * 1.2); break;
        case "KeyE":
          if (!e.repeat && riding) { endRide(false); break; }
          if (!e.repeat && session.mode === "foot") { const fr = friendRideNear(); if (fr) { askRide(fr); break; } }
          if (!e.repeat && nearStyleRing()) { openStyle(); break; }
          if (!e.repeat) {
            if (session.mode === "foot") {
              const v = nearestVehicle(2.8);
              const t = v ? null : nearestTraffic(2.6);
              if (v) startEnter(v);
              else if (t) startJack(t);
            } else if (session.mode === "drive" && car.racing) flash("BACKSPACE (OR THE MENU) LEAVES THE RACE", "#ffd38a", 1.6);
            else if (session.mode === "drive" && overlayT <= 0 && car.isHeli && car.pos.y - landHeightAt(car.pos.x, car.pos.z, car.pos.y) > 2.5) heliBail();
            else if (session.mode === "drive" && overlayT <= 0 && car.vel.length() < (car.health <= 0 ? 14 : 3.5)) startExit();
            else if (session.mode === "drive" && overlayT <= 0 && !car.isHeli) jumpOut();
          }
          break;
        case "KeyT": if (!e.repeat) { timeFast = true; netEvent("fast", { v: true }); } break;
        case "KeyF": keys.atk = true; break;
        case "KeyQ": if (!e.repeat) cycleWeapon(); break;
        case "Tab": if (!e.repeat) openWheel(); e.preventDefault(); break;
        case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": case "Digit6": case "Digit7": case "Digit8": case "Digit9":
          if (wheelOpen) closeWheel(+e.code.slice(5) - 1); else selectWeapon(+e.code.slice(5) - 1);
          break;
        case "ShiftLeft": case "ShiftRight":
          if (!e.repeat) { const tn = performance.now() / 1000; if (tn - lastShiftT < 0.3 && session.mode === "foot") pl.dashReq = true; lastShiftT = tn; }
          keys.nitro = true; break;
        case "KeyY": if (!e.repeat) { if (isGuest()) netEvent("rain", { v: !rainOn }); else rainOn = !rainOn; } break;
        case "KeyG": if (!e.repeat) toggleGraphics(); break;
        case "KeyR": if (!e.repeat) { if (session.mode === "drive" && car.racing) raceResetCar(); else reloadGun(); } break;
        case "Enter": if (!e.repeat) raceKey("race"); break;
        case "Backspace": if (!e.repeat) raceKey("quit"); e.preventDefault(); break;
        case "KeyM": if (!e.repeat) toggleMap(); break;
        default: return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code))
        e.preventDefault();
    };
    const onKeyUp = (ev) => {
      const e = remapEv(ev);
      if (!e) return;
      if (freeCam.on) freeCam.keys[e.code] = false;
      switch (e.code) {
        case "KeyC": lookBack = false; break;
        case "KeyW": case "ArrowUp": keys.f = false; break;
        case "KeyS": case "ArrowDown": keys.b = false; break;
        case "KeyA": case "ArrowLeft": keys.l = false; break;
        case "KeyD": case "ArrowRight": keys.r = false; break;
        case "Space": keys.hb = false; break;
        case "KeyT": timeFast = false; netEvent("fast", { v: false }); break;
        case "Tab": closeWheel(); break;
        case "KeyF": keys.atk = false; break;
        case "ShiftLeft": case "ShiftRight": keys.nitro = false; break;
        default: break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    // mouse: aim with the cursor, LMB fire / punch, RMB lock-on + over-the-shoulder
    const onMouseMove = (e) => {
      if (mouseLocked) {   // captured mouse: movement turns the camera, the crosshair stays centred
        mouse.x = mount.clientWidth / 2; mouse.y = mount.clientHeight * 0.44; mouse.in = true;
        if (wheelOpen) {   // steering the weapon wheel without a cursor
          wheelVec.x = wheelVec.x * 0.8 + e.movementX; wheelVec.y = wheelVec.y * 0.8 + e.movementY;   // follows where you're pushing now
          const L = Math.hypot(wheelVec.x, wheelVec.y);
          if (L > 90) { wheelVec.x *= 90 / L; wheelVec.y *= 90 / L; }
          if (L > 14) {
            let a = Math.atan2(wheelVec.x, -wheelVec.y); if (a < 0) a += Math.PI * 2;
            const n = wheelHeli ? HELI_W.length : WEAPONS.length;
            const i = Math.round(a / ((Math.PI * 2) / n)) % n;
            if ((wheelHeli || pl.inv[WEAPONS[i].id].owned) && wheelSel.current !== i) { wheelSel.current = i; setWheel((w) => (w ? { ...w, hi: i } : w)); }
          }
          return;
        }
        if (!cfgRef.current.mouseCam || menuOpenRef.current) return;
        const C = cfgRef.current, inv = C.invertY ? -1 : 1;
        const aiming = session.mode === "foot" && mouse.r && !curW().melee;
        const k = 0.0023 * C.sens * (scoped ? (scopeFov / 55) * (C.aimSens ?? 0.72) / 0.72 : aiming ? (C.aimSens ?? 0.72) : session.mode === "drive" ? (C.carSens ?? 1) : 1);
        if (freeCam.on) {
          freeCam.yaw -= e.movementX * k; freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + e.movementY * k * inv, -1.5, 1.5);
          return;
        }
        if (session.mode === "drive" && !mouse.r && ((C.driveMouse === "vehicle") !== (!!mouse.l && !heliGun()))) {   // mouse steering
          mouseSteer = THREE.MathUtils.clamp(mouseSteer + e.movementX * k * 1.6 * (C.steerSens ?? 1), -1, 1);
          if (car.isHeli) mousePitchIn = THREE.MathUtils.clamp(mousePitchIn + e.movementY * k * 1.4 * inv, -1, 1);
          lastSteerT = performance.now() / 1000;
          return;
        }
        if (session.mode === "foot") camYaw -= e.movementX * k;
        else carCamOff -= e.movementX * k;
        const fp = camDist === 3 || scoped || aiming;
        camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * k * 0.8 * inv, fp ? -1.35 : -1.0, fp ? 1.35 : 1.3);
        lastMouseLook = performance.now() / 1000;
        return;
      }
      if (freeCam.on && (e.buttons & 1)) {   // no captured mouse: drag with the left button to look around
        const k = 0.003 * cfgRef.current.sens;
        freeCam.yaw -= e.movementX * k; freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + e.movementY * k, -1.5, 1.5);
        return;
      }
      const r = mount.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.in = true;
    };
    const wheelClick = () => { if (wheelOpen) { closeWheel(wheelSel.current); return true; } return false; };
    const onLockChange = () => {
      const was = mouseLocked;
      mouseLocked = document.pointerLockElement === mount;
      if (was && !mouseLocked) {
        mouse.l = false; mouse.r = false;
        if (!unlockQuiet && !menuOpenRef.current && !wheelOpen && !mapOpen) menuCtl.current.open();   // Esc while playing = pause menu
      }
      unlockQuiet = false;
    };
    document.addEventListener("pointerlockchange", onLockChange);

    const onMouseDown = (e) => {
      if (!startedFlag) { startedFlag = true; setStarted(true); }
      if (menuOpenRef.current) return;
      if (wheelClick()) return;   // weapon wheel open: a click picks the highlighted weapon
      if (cfgRef.current.mouseCam && !mouseLocked && mount.requestPointerLock) { try { mount.requestPointerLock(); } catch (er) { /* not allowed here */ } }
      if (freeCam.on) return;   // free camera: the mouse only looks
      if (e.button === 0) mouse.l = true;
      if (e.button === 2) mouse.r = true;
    };
    const onMouseUp = (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; };
    const onMouseLeave = () => { if (mouseLocked) return; mouse.in = false; mouse.l = false; mouse.r = false; };
    const onCtx = (e) => e.preventDefault();
    const onWheel = (e) => {   // scroll: weapon / scope zoom / free-cam height
      if (menuOpenRef.current || wheelOpen) return;
      e.preventDefault();
      if (freeCam.on) { freeCam.pos.y = Math.max(0.3, freeCam.pos.y - e.deltaY * 0.01); return; }
      if (scoped) { scopeFov = THREE.MathUtils.clamp(scopeFov * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 5, 35); return; }
      cycleWeapon(e.deltaY > 0 ? 1 : -1);
    };
    mount.addEventListener("wheel", onWheel, { passive: false });
    mount.addEventListener("mousemove", onMouseMove);
    mount.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    mount.addEventListener("mouseleave", onMouseLeave);
    mount.addEventListener("contextmenu", onCtx);

    /* ---------------- physics + presentation loop ---------------- */
    const fwd = new THREE.Vector3();
    const right = new THREE.Vector3();
    const tmpV = new THREE.Vector3();
    const tmpV2 = new THREE.Vector3();
    const _cp = new THREE.Vector3();
    const G = 22;
    const playerInp = { f: false, b: false, hb: false, steer: 0 };

    // one vehicle's physics + presentation. `inp` is the player's keys, the police AI,
    // or null (nobody driving: brakes on, still collides so traffic can shunt it).
    function simHeli(v, dt, inp) {
      const pilot = !!inp && !v.wreck && v.health > 0;
      v.spool = THREE.MathUtils.clamp(v.spool + (pilot ? 0.5 : -0.22) * dt, 0, 1);
      const sp = v.spool, lift = sp > 0.6;
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      let thr = 0, yaw = 0, climb = 0;
      if (pilot) { thr = THREE.MathUtils.clamp((inp.f ? 1 : 0) - (inp.b ? 1 : 0) + (inp.mthr || 0), -1, 1); yaw = inp.steer; climb = (inp.hb ? 1 : 0) - (inp.nitro ? 1 : 0); }
      let g = landHeightAt(v.pos.x, v.pos.z, v.pos.y);
      const grounded = v.pos.y <= g + 0.05;
      if (lift && (!grounded || climb > 0)) v.heading += yaw * 1.55 * dt;
      if (!grounded) {
        v.vel.x += fx * thr * 15 * dt; v.vel.z += fz * thr * 15 * dt;
        const drag = Math.exp(-0.55 * dt); v.vel.x *= drag; v.vel.z *= drag;
        const hs = Math.hypot(v.vel.x, v.vel.z);
        if (hs > v.spec.maxSpd) { v.vel.x *= v.spec.maxSpd / hs; v.vel.z *= v.spec.maxSpd / hs; }
      } else { const f = Math.exp(-5 * dt); v.vel.x *= f; v.vel.z *= f; }
      // collective: the longer you hold climb / descend, the harder it pulls (up to full), it eases back to hover when you let go
      v.coll = v.coll || 0;
      if (climb !== 0) v.coll = THREE.MathUtils.clamp(v.coll + climb * (Math.sign(v.coll) === -climb ? 2.6 : 0.7) * dt, -1, 1);
      else v.coll *= Math.exp(-3.5 * dt);
      if (lift) {
        if (climb === 0 && Math.abs(v.coll) < 0.08) v.vy *= Math.exp(-1.5 * dt);        // auto-hover: vertical speed bleeds off
        else v.vy += ((v.coll > 0 ? v.coll * 11 : v.coll * 14) - v.vy * Math.abs(v.vy) * (v.vy > 0 ? 0.045 : 0.022)) * dt;   // thrust vs drag: ~15 m/s up, ~25 m/s down at full
      } else v.vy -= 9.8 * (1 - sp * 0.8) * dt;            // no pilot / dying engine: it sinks, the rotor slows the fall
      v.vy = THREE.MathUtils.clamp(v.vy, -32, 16);
      if (v.pos.y > 170 && v.vy > 0) v.vy = 0;             // service ceiling
      v.pos.x += v.vel.x * dt; v.pos.z += v.vel.z * dt; v.pos.y += v.vy * dt;
      v.pos.x = THREE.MathUtils.clamp(v.pos.x, -HALF - 150, HALF + 150);
      v.pos.z = THREE.MathUtils.clamp(v.pos.z, -HALF - 150, HALF + 150);
      for (const c of nearColliders(v.pos.x, v.pos.z, 4)) {   // buildings: below the roofline you hit the walls
        if (v.pos.y > c.h - 0.3) continue;
        const hit = circlePush(v.pos, v.vel, c, 2.4, 0.3);
        if (hit > 3) damageVehicle(v, (hit - 3) * 2.5, v.pos.x - _cnx * 2.4, v.pos.z - _cnz * 2.4);
      }
      g = landHeightAt(v.pos.x, v.pos.z, v.pos.y);
      if (v.pos.y <= g) {
        if (v.vy < -7) damageVehicle(v, (-v.vy - 7) * 5, v.pos.x, v.pos.z);   // a hard landing
        v.pos.y = g; v.vy = Math.max(0, v.vy);
      }
      v.airborne = v.pos.y > g + 0.3;
      const pitchT = v.airborne ? thr * 0.2 - THREE.MathUtils.clamp(v.vy * 0.004, -0.06, 0.06) : 0, rollT = v.airborne ? yaw * -0.18 : 0;
      v.pitch += (pitchT - v.pitch) * Math.min(1, 3 * dt);
      v.roll += (rollT - v.roll) * Math.min(1, 3 * dt);
      v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      v.body.rotation.set(v.pitch, 0, v.roll);
      v.rotor.rotation.y += sp * 30 * dt;
      v.tailRotor.rotation.x += sp * 42 * dt;
      if (sp > 0.5 && v.pos.y - g < 10 && Math.random() < dt * 25)   // rotor wash kicks up dust
        spawnP(v.pos.x + rr2(-4, 4), g + 0.2, v.pos.z + rr2(-4, 4), rr2(-3, 3), rr2(0.2, 1), rr2(-3, 3), rr2(0.25, 0.5), 0.8, 0xb9a184, 0.6);
      return false;
    }
    function simVehicle(v, dt, inp) {
      const sp = v.spec;
      const steerTarget = inp ? inp.steer : 0;
      const rate = v.racing ? (steerTarget === 0 ? 8 : 6.5) : (steerTarget === 0 ? 6.5 : 5.0) * (v.isBike ? 0.6 : 1);   // bars turn gently, no twitch
      v.steer += THREE.MathUtils.clamp(steerTarget - v.steer, -rate * dt, rate * dt);
      if (!inp && !v.airborne && v.vel.lengthSq() < 1e-4) {
        v.vel.set(0, 0, 0);
        v.group.position.copy(v.pos);
        v.group.rotation.y = v.heading;
        if (v.isBike) {   // parked bike rests on its kickstand (or lies where it fell)
          v.roll += ((v.fallen ? 1.45 : 0.17) - v.roll) * Math.min(1, 6 * dt);
          v.pitch *= 0.9; v.wheelie = 0;
          v.body.rotation.z = v.roll; v.body.rotation.x = v.pitch; v.body.position.y = 0;
        }
        v.tailMat.emissiveIntensity = v.wreck ? 0 : 0.8;
        return false;
      }
      fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
      right.set(Math.cos(v.heading), 0, -Math.sin(v.heading));
      let vF = v.vel.dot(fwd);
      let vR = v.vel.dot(right);
      const speed = Math.abs(vF);
      const hb = !!(inp && inp.hb);
      // a damaged engine loses power; a dead one gives none
      const eff = v.wreck || v.health <= 0 ? 0 : v.health < 50 ? 0.45 + (0.55 * v.health) / 50 : 1;

      /* --- longitudinal forces (real-world ballpark: m/s²) --- */
      let aF = 0;
      if (v.racing) aF = raceLongitudinal(v, inp, vF, dt);
      else if (!v.airborne) {
        const throttle = inp && inp.f && eff > 0;
        // nitro (garage upgrade): hold Shift for a burst of extra push and top speed
        let boost = 0;
        if (throttle && inp.nitro && v.mods.nitro && v.nitroFuel > 0.02) { boost = 1; v.nitroFuel = Math.max(0, v.nitroFuel - 0.2 * dt); }
        else if (v.mods.nitro) v.nitroFuel = Math.min(1, v.nitroFuel + 0.06 * dt);
        v.boosting = boost;
        if (throttle) aF += sp.engine * eff * Math.max(0, 1 - vF / (sp.maxSpd * (1 + 0.35 * boost))) + boost * sp.engine * 0.9;
        else if (inp) aF -= Math.sign(vF) * Math.min(1.1, Math.abs(vF) * 2);   // engine braking
        if (inp && inp.b) {
          if (vF > 0.5) aF -= sp.brake;
          else if (eff > 0) aF -= 4.5 * Math.max(0, 1 + vF / 8);               // reverse up to ~8 m/s
        }
        if (hb) aF -= vF * 1.1;                     // handbrake scrubs speed
        if (!inp) aF -= vF * 3.0;                   // nobody driving: brakes on
        aF -= vF * 0.04;                            // rolling resistance
        aF -= 0.0011 * vF * speed;                  // aero drag
      }
      vF += aF * dt;

      /* --- steering / yaw (bicycle-ish, speed-scaled) --- */
      const steerFactor = 1 / (1 + Math.pow(speed / (v.isBike ? 18 : 24), 1.6));   // bikes calm right down at speed
      let steerAngle = v.steer * sp.steer * steerFactor;
      let omega;
      if (v.racing) {
        const rl = raceLateral(v, inp, vF, vR, dt);
        omega = rl.omega; vF = rl.vF; vR = rl.vR; steerAngle = rl.steerA;
        v.heading += omega * dt;
      } else {
      omega = (vF / sp.wb) * Math.tan(steerAngle);
      if (hb) omega *= 1.45;                        // kick the rear out
      if (v.airborne) omega *= 0.15;
      v.heading += omega * dt;

      /* --- lateral grip (the drift model); rain costs grip --- */
      const grip = v.airborne ? 0 : hb ? sp.hbGrip * (1 - 0.15 * wet) : sp.grip * (1 - 0.3 * wet);
      vR *= Math.exp(-grip * dt);
      }
      fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
      right.set(Math.cos(v.heading), 0, -Math.sin(v.heading));
      v.vel.copy(fwd).multiplyScalar(vF).addScaledVector(right, vR);

      /* --- integrate --- */
      const prevX = v.pos.x, prevZ = v.pos.z;
      v.pos.addScaledVector(v.vel, dt);
      v.vy -= G * dt;
      v.pos.y += v.vy * dt;

      /* --- ground / ramps / air --- */
      let gH = v.racing ? raceGround(v) : groundHeightAt(v.pos.x, v.pos.z);
      if (gH - v.pos.y > 1.1) {      // tall side/back of a ramp acts as a wall
        v.pos.x = prevX; v.pos.z = prevZ;
        v.vel.multiplyScalar(-0.25);
        gH = groundHeightAt(v.pos.x, v.pos.z);
      }
      const wasAir = v.airborne;
      const vyBefore = v.vy;
      if (v.pos.y <= gH + 0.02) {
        v.pos.y = gH;
        v.vy = (gH - v.lastGH) / dt;                // terrain-follow -> launch off lips
        if (v.racing) v.vy = wasAir ? Math.min(0, v.vy) : Math.min(v.vy, 1.5 + Math.hypot(v.vel.x, v.vel.z) * 0.28);   // only real ramps launch you; steps and landings never do
        if (v.vy < -3) v.vy = -3;
        v.airborne = false;
        if (wasAir && vyBefore < -6) {
          for (let i = 0; i < 10; i++)
            spawnP(v.pos.x + rr(-1, 1), v.pos.y + 0.3, v.pos.z + rr(-1, 1),
              rr(-3, 3), rr(1, 3), rr(-3, 3), rr(0.6, 1.1), 0.7, 0xb9a184);
          if (vyBefore < -11) damageVehicle(v, (-vyBefore - 11) * 2, v.pos.x, v.pos.z);   // hard landing
          if (v.isBike && vyBefore < -12) v.bail = true;
        }
      } else if (v.pos.y > gH + 0.15) v.airborne = true;
      v.lastGH = gH;

      /* --- boundary + colliders (three circles along the body) --- */
      if (v.racing) raceBarrier(v);
      else {
      if (Math.abs(v.pos.x) > WALL) {
        v.pos.x = THREE.MathUtils.clamp(v.pos.x, -WALL, WALL);
        v.vel.x *= -0.35; v.vel.z *= 0.8;
      }
      if (Math.abs(v.pos.z) > WALL) {
        v.pos.z = THREE.MathUtils.clamp(v.pos.z, -WALL, WALL);
        v.vel.z *= -0.35; v.vel.x *= 0.8;
      }
      const R = v.halfW + 0.2, off = Math.max(0, v.halfL - R);
      for (const o of off > 0.05 ? [0, off, -off] : [0]) {
        _cp.set(v.pos.x + fwd.x * o, 0, v.pos.z + fwd.z * o);
        for (const c of nearColliders(_cp.x, _cp.z, R + 1)) {
          const hitV = circlePush(_cp, v.vel, c, R, 0.35);
          if (hitV > 0) {
            v.vel.multiplyScalar(0.86);
            damageVehicle(v, crashDmg(hitV) * (v.kind === "police" ? 0.5 : 0.9), _cp.x - _cnx * R, _cp.z - _cnz * R);
            if (v.isBike && hitV > 7) v.bail = true;
            if (hitV > 7)
              for (let i = 0; i < 6; i++)
                spawnP(_cp.x, 0.6, _cp.z, rr(-4, 4), rr(1, 3), rr(-4, 4), rr(0.4, 0.7), 0.5, 0x9aa0aa);
          }
        }
        v.pos.x = _cp.x - fwd.x * o;
        v.pos.z = _cp.z - fwd.z * o;
      }
      }

      /* --- drift FX --- */
      const slip = Math.abs(vR);
      const vlen = v.vel.length();
      const drifting = !v.airborne && slip > 3.4 && vlen > 6;
      const wx = v.halfW - 0.1, wz = -(v.halfL - 0.75);
      if (drifting) {
        v.skidAcc += vlen * dt;
        v.smokeAcc += dt;
        if (v.skidAcc > 0.55) {
          v.skidAcc = 0;
          const markYaw = Math.atan2(v.vel.x, v.vel.z);
          for (const sx of [-wx, wx]) {
            tmpV.copy(right).multiplyScalar(sx).addScaledVector(fwd, wz).add(v.pos);
            dropSkid(tmpV.x, v.pos.y, tmpV.z, markYaw);
          }
        }
        if (v.smokeAcc > 0.065) {
          v.smokeAcc = 0;
          tmpV.copy(right).multiplyScalar(Math.random() < 0.5 ? -wx : wx).addScaledVector(fwd, wz).add(v.pos);
          spawnP(tmpV.x, v.pos.y + 0.25, tmpV.z,
            v.vel.x * 0.25 + rr(-1, 1), rr(0.6, 1.4), v.vel.z * 0.25 + rr(-1, 1),
            rr(0.4, 0.7) * Math.min(slip / 8, 1.3), rr(0.6, 0.9), 0xd8d9de, v === car ? 0.75 : 1);
        }
      }
      if (v.boosting) {   // nitro flames out the back
        tmpV.copy(fwd).multiplyScalar(-(v.halfL + 0.15)).add(v.pos);
        for (const sx of v.isBike ? [0] : [-0.35, 0.35])
          spawnP(tmpV.x + right.x * sx, v.pos.y + (v.isBike ? 0.45 : 0.35), tmpV.z + right.z * sx,
            -fwd.x * 6 + v.vel.x * 0.6, rr(0, 0.4), -fwd.z * 6 + v.vel.z * 0.6,
            rr(0.18, 0.32), 0.18, Math.random() < 0.5 ? 0x4aa8ff : 0xc8ecff);
      }
      if (inp && inp.f && eff > 0 && speed < 11 && !v.airborne) {   // exhaust puffs
        v.exhaustAcc += dt;
        if (v.exhaustAcc > 0.13) {
          v.exhaustAcc = 0;
          tmpV.copy(fwd).multiplyScalar(-(v.halfL + 0.05)).add(v.pos);
          spawnP(tmpV.x + rr(-0.2, 0.2), v.pos.y + 0.35, tmpV.z,
            -fwd.x * 1.5, 0.6, -fwd.z * 1.5, rr(0.2, 0.35), 0.55, 0x777c88);
        }
      }

      /* --- presentation: body roll/pitch, wheels, brake lights --- */
      v.group.position.copy(v.pos);
      v.group.rotation.y = v.heading;
      if (v.racing) racePose(v, dt);
      if (v.raceSkinOn) raceSkinTick(v, dt, vF, steerAngle);
      let rollT, pitchT = THREE.MathUtils.clamp(-aF * 0.012, -0.06, 0.075);
      if (v.isBike) {
        // bikes lean into the turn by lateral g; feet down when stopped; wheelie on a hard launch
        if (!inp) rollT = v.fallen ? 1.45 : 0.17;
        else rollT = speed < 1 ? 0 : THREE.MathUtils.clamp(-(omega * vF) * 0.075, -0.8, 0.8);
        if (v.fallen && !inp) v.vel.multiplyScalar(Math.exp(-3 * dt));
        const want = inp && inp.f && vF > 0.5 && vF < 11 && aF > 5 ? 0.42 : 0;
        v.wheelie = (v.wheelie || 0) + (want - (v.wheelie || 0)) * Math.min(1, (want > (v.wheelie || 0) ? 2.5 : 4) * dt);
        pitchT = -v.wheelie;
      } else rollT = THREE.MathUtils.clamp(-vR * 0.028 - v.steer * speed * 0.0022, -0.11, 0.11) * (sp.mass > 1.2 ? 1.3 : 1);
      v.roll += (rollT - v.roll) * Math.min(1, 8 * dt);
      v.pitch += (pitchT - v.pitch) * Math.min(1, 8 * dt);
      v.body.rotation.z = v.roll;
      v.body.rotation.x = v.pitch;
      if (v.isBike) v.body.position.y = Math.max(0, -v.pitch) * 0.68;   // wheelie pivots on the rear axle
      v.wheelSpin += (vF / v.wr) * dt;
      for (const w of v.wheels) {
        w.t.rotation.x = v.wheelSpin;
        w.h.rotation.x = v.wheelSpin;
        if (w.front) w.g.rotation.y = steerAngle * 1.4;
      }
      v.tailMat.emissiveIntensity = v.wreck ? 0 : (inp && (inp.b || inp.hb)) || (!inp && vlen > 0.5) ? 3.2 : 0.8;
      return drifting;
    }

    function step(dt, now) {
      if (carSwap) { car = carSwap; carSwap = null; }
      if ((menuOpenRef.current || mapOpen) && !online()) return;   // paused in the settings menu / map (online the city keeps going)
      const realDt = dt;                                 // the shared clock never slows for local effects
      if (wheelOpen && !online()) dt *= 0.25;          // weapon wheel: slow motion while you pick (solo only)
      now += netClockOff;                               // online guests share the host's clock (traffic lights match)
      if (hitStop > 0) { hitStop -= dt; dt *= 0.2; }   // a beat of impact on a clean hit
      simNow = now;
      if (overlayT > 0) {                      // WASTED / BUSTED: slow-mo, then respawn
        overlayT -= dt;
        if (overlayT <= 0) respawnPlayer();
        dt *= 0.35;
      }
      updateEnvironment(online() ? realDt : dt);
      const driving = session.mode === "drive" && overlayT <= 0;
      playerInp.f = keys.f; playerInp.b = keys.b; playerInp.hb = keys.hb;
      if (session.mode !== "drive") { mouseSteer = 0; mousePitchIn = 0; }
      else if (!(mouseLocked && !mouse.r && (cfgRef.current.driveMouse === "vehicle") !== !!mouse.l)) { mouseSteer *= Math.exp(-5 * dt); mousePitchIn *= Math.exp(-4 * dt); }   // let go: wheel recentres
      playerInp.steer = THREE.MathUtils.clamp((keys.l ? 1 : 0) - (keys.r ? 1 : 0) - mouseSteer, -1, 1);
      playerInp.mthr = -mousePitchIn;
      playerInp.nitro = keys.nitro;
      if (race && race.phase === "count" && session.mode === "drive") {   // on the grid: brakes on till GO
        playerInp.f = false; playerInp.b = false; playerInp.steer = 0; playerInp.nitro = false;
        car.vel.set(0, 0, 0);
      }
      let drifting = false;
      for (const v of vehicles) {
        let inp = null;
        if (!v.wreck) {
          if (v === car && driving) inp = playerInp;
          else if (v.rival && v.racing) inp = aiRaceInput(v, dt);
          else if (v.kind === "police" && v.ai && v.ai.active && v !== car) inp = policeInput(v, dt);
          else if ((v.kind === "ems" || v.kind === "fire") && v.ai && v.ai.active && v !== car) inp = serviceInput(v, dt);
        }
        const dr = v.isHeli ? simHeli(v, dt, inp) : simVehicle(v, dt, inp);
        if (v === car) drifting = dr;
        vehicleFx(v, dt);
      }
      // drivable vehicles (yours, stolen, police) bump each other
      for (let a = 0; a < vehicles.length; a++)
        for (let b = a + 1; b < vehicles.length; b++) {
          const A = vehicles[a], B = vehicles[b];
          if (Math.abs(A.pos.x - B.pos.x) > 8 || Math.abs(A.pos.z - B.pos.z) > 8 || Math.abs(A.pos.y - B.pos.y) > 2) continue;
          const h = pairHit(A.pos.x, A.pos.z, A.heading, A.half, B.pos.x, B.pos.z, B.heading, B.half, A.rad, B.rad);
          if (!h) continue;
          const ma = A.spec.mass, mb = B.spec.mass;
          A.pos.x += (h.nx * h.pen * mb) / (ma + mb); A.pos.z += (h.nz * h.pen * mb) / (ma + mb);
          B.pos.x -= (h.nx * h.pen * ma) / (ma + mb); B.pos.z -= (h.nz * h.pen * ma) / (ma + mb);
          const vn = (A.vel.x - B.vel.x) * h.nx + (A.vel.z - B.vel.z) * h.nz;
          if (vn < 0) {
            const J = (-1.3 * vn) / (1 / ma + 1 / mb);
            A.vel.x += (J / ma) * h.nx; A.vel.z += (J / ma) * h.nz;
            B.vel.x -= (J / mb) * h.nx; B.vel.z -= (J / mb) * h.nz;
            // cops are trained drivers: their own bumps cost them far less
            const copPile = A.kind === "police" && B.kind === "police" ? 0.25 : 1;
            const youHit = driving && (A === car || B === car);
            damageVehicle(A, crashDmg(-vn, massRatio(mb, ma)) * copPile * (A.kind === "police" ? 0.7 : 1), h.cx, h.cz, youHit);
            damageVehicle(B, crashDmg(-vn, massRatio(ma, mb)) * copPile * (B.kind === "police" ? 0.7 : 1), h.cx, h.cz, youHit);
            if (A.isBike && -vn > 6) A.bail = true;
            if (B.isBike && -vn > 6) B.bail = true;
            if (-vn > 3 && driving && (A === car || B === car) && (A.kind === "police" || B.kind === "police"))
              crime("ramcop");
            if (-vn > 5)
              for (let i = 0; i < 8; i++)
                spawnP(h.cx, 0.7, h.cz, rr(-4, 4), rr(1.5, 4), rr(-4, 4), rr(0.15, 0.4), 0.45, i % 3 ? 0x9aa0aa : 0xffb347);
          }
        }
      updateParts(dt);

      /* --- people + doors --- */
      if (session.mode !== "foot" || player.air || player.down > 0 || riding) pl.onObj = null;
      if (session.mode === "enter") {
        chars.forEach((ch) => updateSeq(ch, dt));
        if (chars.every((ch) => ch.seq.phase === "seated")) session.mode = "drive";
      } else if (session.mode === "exit") {
        chars.forEach((ch) => updateSeq(ch, dt));
        if (chars.every((ch) => ch.seq.phase === "idle")) session.mode = "foot";
      } else if (session.mode === "foot" && player.down > 0) {
        // knocked flat: slide, lie there, then get back up
        player.down -= dt;
        player.dvel.y -= 22 * dt;
        player.pos.addScaledVector(player.dvel, dt);
        const gD = Math.max(0, landHeightAt(player.pos.x, player.pos.z, player.pos.y), player.dvel.y <= 0 ? vehicleTopAt(player.pos.x, player.pos.z, player.pos.y) : 0);
        if (player.pos.y <= gD) {
          player.pos.y = gD; player.dvel.y = 0;
          const fr = Math.hypot(player.dvel.x, player.dvel.z) > 6 ? 2.2 : 6;   // fast: you roll and slide a long way
          player.dvel.x *= Math.exp(-fr * dt); player.dvel.z *= Math.exp(-fr * dt);
        }
        const lying = player.down > 0.8 && player.down < 2.6;
        player.tilt += ((lying ? -Math.PI / 2 : 0) - player.tilt) * Math.min(1, (lying ? 10 : 5) * dt);
        player.animSpeed = 0; player.vel.set(0, 0, 0);
        pushWorld(player, 0.35);
        if (player.down <= 0) { player.down = 0; player.tilt = 0; }
      } else if (session.mode === "foot" && riding) {
        updateRide(dt);
      } else if (session.mode === "foot" && player.air && overlayT <= 0) {
        updateAir(dt);
      } else if (session.mode === "foot" && overlayT <= 0) {
        // riding on a car roof: move (and turn) with it
        if (pl.onObj) {
          const o = pl.onObj;
          let dh = o.heading - pl.onH;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          const rx = player.pos.x - pl.onX, rz = player.pos.z - pl.onZ, cc = Math.cos(dh), ss = Math.sin(dh);
          player.pos.x = o.pos.x + rx * cc + rz * ss; player.pos.z = o.pos.z - rx * ss + rz * cc;
          player.heading += dh;
        }
        // player: camera-relative movement (GTA style)
        const cyaw = lookBack || camDist === 3 || freeCam.on ? camYaw : Math.atan2(player.pos.x - camState.pos.x, player.pos.z - camState.pos.z);
        const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
        const iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
        cV.set(0, 0, 0);
        if (ix || iz) {
          const cy = Math.cos(cyaw), sy = Math.sin(cyaw);
          // SHIFT sprints (stamina permitting); not while aiming, blocking or mid-punch
          pl.sprint = keys.nitro && pl.stam > 0.02 && !pl.block && !pl.atk && pl.aimT <= 0 && !(pl.stamOut > 0);
          const base = pl.sprint ? (godOn() ? 13.05 : 8.7) : 5.3;
          cV.set(sy * iz - cy * ix, 0, cy * iz + sy * ix).normalize().multiplyScalar(base * (pl.block ? 0.35 : pl.atk ? 0.3 : pl.guardT > 0 && curW().melee && !pl.sprint ? 0.75 : 1));
        } else pl.sprint = false;
        player.vel.lerp(cV, 1 - Math.exp(-9 * dt));
        const psp = player.vel.length();
        if (psp > 0.15) {
          const pX = player.pos.x, pZ = player.pos.z;
          player.pos.addScaledVector(player.vel, dt);
          if (pl.aimT <= 0 && !pl.atk && !pl.block && !(pl.guardT > 0 && curW().melee && pl.lockFace)) {   // face where you're going (while aiming you strafe instead)
            const tgtH = Math.atan2(player.vel.x, player.vel.z);
            let dh = tgtH - player.heading;
            while (dh > Math.PI) dh -= Math.PI * 2;
            while (dh < -Math.PI) dh += Math.PI * 2;
            player.heading += dh * Math.min(1, 12 * dt);
          }
          const gP = Math.max(landHeightAt(player.pos.x, player.pos.z, player.pos.y), vehicleTopAt(player.pos.x, player.pos.z, player.pos.y));
          if (gP - player.pos.y > 0.9) { player.pos.x = pX; player.pos.z = pZ; }
          else if (player.pos.y - gP > 1.0)   // walked off a roof
            player.air = { vx: player.vel.x, vz: player.vel.z, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: player.pos.y - gP < 25 };
          else player.pos.y = gP;
        }
        player.animSpeed = psp;
        // dodge burst + knockback from a punch
        if (pl.dodgeT > 0 || pl.kbx || pl.kbz) {
          const k = pl.dodgeT > 0 ? Math.sin((pl.dodgeT / 0.38) * Math.PI * 0.5) : 0;
          player.pos.x += (pl.dvx * k + pl.kbx) * dt; player.pos.z += (pl.dvz * k + pl.kbz) * dt;
          const kd = Math.exp(-8 * dt); pl.kbx *= kd; pl.kbz *= kd;
          if (Math.abs(pl.kbx) + Math.abs(pl.kbz) < 0.05) pl.kbx = pl.kbz = 0;
        }
        // squared up with fists: keep facing the nearest brawler while blocking or between swings
        pl.lockFace = false; pl.faceTgt = null;
        if (curW().melee && cfgRef.current.autoAim && (pl.block || pl.guardT > 0) && !pl.atk) {
          const t = findAuto(4, true);
          if (t && isThreat(t.ped)) {
            pl.lockFace = true; pl.faceTgt = t;
            let dh = Math.atan2(t.pos.x - player.pos.x, t.pos.z - player.pos.z) - player.heading;
            while (dh > Math.PI) dh -= Math.PI * 2;
            while (dh < -Math.PI) dh += Math.PI * 2;
            player.heading += dh * Math.min(1, 8 * dt);
          }
        }
        if (pl.aimT > 0) {   // turn to the aim point
          aimPoint(_aimPt);
          pl.aimPitch = Math.atan2(_aimPt.y - (player.pos.y + 1.42), Math.max(1, Math.hypot(_aimPt.x - player.pos.x, _aimPt.z - player.pos.z)));
          let dh = Math.atan2(_aimPt.x - player.pos.x, _aimPt.z - player.pos.z) - player.heading;
          while (dh > Math.PI) dh -= Math.PI * 2;
          while (dh < -Math.PI) dh += Math.PI * 2;
          player.heading += dh * Math.min(1, 16 * dt);
        }
        pushWorld(player, 0.35);
        pushFromVehicles(player);
        // still on something? a car that drives out from under you drops you off
        {
          const gL = landHeightAt(player.pos.x, player.pos.z, player.pos.y), gV = vehicleTopAt(player.pos.x, player.pos.z, player.pos.y);
          if (gV > gL && gV > player.pos.y - 0.5) {
            player.pos.y = gV;
            const o = standOn; pl.onObj = o; pl.onX = o.pos.x; pl.onZ = o.pos.z; pl.onH = o.heading;
          } else {
            const was = pl.onObj;
            pl.onObj = null;
            if (player.pos.y - gL > 0.45 && !player.air) {
              const cv = was && was.vel ? was.vel : null;
              player.air = { vx: player.vel.x + (cv ? cv.x * 0.6 : 0), vz: player.vel.z + (cv ? cv.z * 0.6 : 0), vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
            }
          }
        }
      } else if (session.mode === "foot") player.animSpeed = 0;
      // door hinges ease toward their targets; a battered door hangs loose and flaps
      for (const v of vehicles)
        for (let k = 0; k < v.doors.length; k++) {
          const d = v.doors[k];
          if (d.loose && k > 0) d.target = 0.22 + 0.12 * Math.sin(now * 5 + k) * Math.min(1, v.vel.length() / 8);
          d.open += (d.target - d.open) * Math.min(1, 7 * dt);
          d.pivot.rotation.y = -d.side * d.open * 1.15;
        }
      // pose every character: world sync + walk cycle / seated blend
      for (const ch of chars) {
        if (!ch.attached) {
          ch.rig.g.position.copy(ch.pos);
          if (ch.tilt) ch.rig.g.position.y += 0.13 * Math.min(1, -ch.tilt / 1.5);
          ch.rig.g.rotation.set(ch.tilt || 0, ch.heading, 0, "YXZ");
        }
        ch.walkT += ch.animSpeed * (ch.animSpeed > 6.5 ? 2.25 : 3.1) * dt;   // sprint: longer strides, not just faster
        const amp = Math.min(ch.animSpeed / 4.6, 1) * 0.62 * (1 - ch.seat) * (ch.animSpeed > 6.5 ? 1.4 : 1);
        const sw = Math.sin(ch.walkT);
        // seated pose depends on the vehicle (astride a bike: knees bent, hands on the bars)
        const pose = ch.attached && ch.veh && ch.veh.pose;
        const pLeg = pose ? pose.leg : 1.5, pa = pose ? pose.arm : 0.7, ph = pose ? pose.hipY : 0.42, pn = pose ? pose.lean : 0;
        const sprawl = ch.tilt ? -ch.tilt / 1.57 : 0;
        ch.rig.legL.rotation.x = sw * amp - pLeg * ch.seat;
        ch.rig.legR.rotation.x = -sw * amp - pLeg * ch.seat;
        ch.rig.armL.rotation.x = -sw * amp * 0.75 - pa * ch.seat - sprawl * 2.4;
        ch.rig.armR.rotation.x =
          sw * amp * 0.75 - pa * ch.seat - 1.15 * ch.reach - sprawl * 2.4; // reaching for the handle
        ch.rig.hips.rotation.x = ch.lean + pn * ch.seat;      // bend through the frame
        ch.rig.headG.rotation.x = ch.lean * 0.7;              // duck the head
        ch.rig.hips.position.y =
          THREE.MathUtils.lerp(0.94, ph, ch.seat) +
          Math.abs(Math.cos(ch.walkT)) * 0.05 * amp;
        // elbows: a natural bend while walking, more when running, hands on the wheel when seated
        const ebase = -0.22 - (ch.animSpeed > 4.5 ? 0.75 : 0) - 0.5 * ch.seat - sprawl * 0.3;
        ch.rig.foreL.rotation.set(ebase, 0, 0); ch.rig.foreR.rotation.set(ebase, 0, 0);
        ch.rig.armL.rotation.y = 0; ch.rig.armR.rotation.y = 0;
        ch.rig.armL.rotation.z = 0.05; ch.rig.armR.rotation.z = -0.05;
        ch.rig.hips.rotation.y = 0; ch.rig.headG.rotation.y = 0; ch.rig.headG.rotation.z = 0;
        if (ch === player && !ch.attached && !ch.tilt && !player.air) posePlayer(ch);
        if (ch === player && player.air) poseAir(ch);
      }
      function posePlayer(ch) {
        const r = ch.rig, w = curW();
        const setA = (arm, fore, a) => { arm.rotation.set(a[0], a[1], a[2]); fore.rotation.x = a[3]; };
        if (pl.dodgeT > 0) {   // duck and slip
          const k = Math.sin((1 - pl.dodgeT / 0.38) * Math.PI);
          r.hips.position.y -= 0.22 * k; r.hips.rotation.x += 0.3 * k;
          setA(r.armL, r.foreL, GUARD_L); setA(r.armR, r.foreR, GUARD_R);
        } else if (!w.melee && pl.reloadT > 0) {   // reload: gun tipped across the chest, other hand fetches a mag and slaps it home
          const k = 1 - pl.reloadT / w.reload;
          setA(r.armL, r.foreL, [-0.85, 0, 0.55, -1.05]);
          let a;
          if (k < 0.3) a = lerp4(_aR, [-0.75, 0, -0.35, -1.3], [-0.15, 0, -0.15, -0.5], easeIO(k / 0.3));          // to the belt
          else if (k < 0.65) a = lerp4(_aR, [-0.15, 0, -0.15, -0.5], [-0.95, 0, -0.55, -1.25], easeIO((k - 0.3) / 0.35)); // up to the gun
          else { const b = Math.sin(((k - 0.65) / 0.35) * Math.PI); a = lerp4(_aR, [-0.95, 0, -0.55, -1.25], [-1.05, 0, -0.5, -1.7], b); } // slap / rack
          setA(r.armR, r.foreR, a);
          r.headG.rotation.x += 0.35;   // eyes on the gun
        } else if (!w.melee && pl.aimT <= 0) {   // carrying: long guns across the chest, pistols at low ready
          const bob = Math.sin(ch.walkT) * Math.min(ch.animSpeed / 5, 1) * 0.06;
          if (w.long) { setA(r.armL, r.foreL, [-0.6 + bob, 0, 0.55, -1.2]); setA(r.armR, r.foreR, [-0.85 - bob, 0, -0.25, -1.35]); }
          else if (ch.animSpeed < 6.5) setA(r.armL, r.foreL, [-0.4 + bob, 0, 0.14, -0.3]);
        } else if (!w.melee && pl.aimT > 0) {
          // two-handed: gun hand out, support hand on the grip (pistols) or the foregrip (long guns)
          const kick = pl.recoil, sway = Math.sin(ch.walkT) * Math.min(ch.animSpeed / 5, 1) * 0.035 + Math.sin(simNow * 1.3) * 0.008;
          const ap = THREE.MathUtils.clamp(pl.aimPitch || 0, -1.1, 1.1);   // arms follow the aim up / down
          setA(r.armL, r.foreL, [-1.52 - kick * 0.45 + sway - ap, 0, 0.25, -kick * 0.25]);
          if (w.long) setA(r.armR, r.foreR, [-1.15 - kick * 0.3 - ap, 0, -0.55, -0.7]);
          else setA(r.armR, r.foreR, [-1.4 - kick * 0.4 - ap, 0, -0.42, -0.12]);
          r.headG.rotation.x -= ap * 0.5;
          r.hips.rotation.x -= kick * 0.1;
          r.headG.rotation.x += w.id === "sniper" ? 0.15 : 0.05;   // cheek to the stock
        } else if (w.melee && (pl.atk || pl.block || pl.guardT > 0)) {
          r.hips.position.y -= 0.06 - Math.abs(Math.sin(simNow * 6.5)) * 0.02 * (pl.atk ? 0 : 1);
          r.hips.rotation.x += 0.1;
          const GL = pl.block ? BLOCK_L : GUARD_L, GR = pl.block ? BLOCK_R : GUARD_R;
          setA(r.armL, r.foreL, GL); setA(r.armR, r.foreR, GR);
          if (!pl.atk && !pl.block) {   // breathing guard: hands work, head moves off the centre line
            r.armL.rotation.x += Math.sin(simNow * 3.1) * 0.06; r.armR.rotation.x += Math.sin(simNow * 3.1 + 1.7) * 0.06;
            r.hips.rotation.y += Math.sin(simNow * 1.7) * 0.08; r.headG.rotation.z = Math.sin(simNow * 1.7 + 0.6) * 0.06;
          }
          if (pl.atk) {
            const a = ATK[pl.atk.kind];
            const o = attackPose(_aL, a, pl.atk.t, a.side ? GR : GL);
            if (a.side) setA(r.armR, r.foreR, o); else setA(r.armL, r.foreL, o);
            r.hips.rotation.y = attackTwist(a, pl.atk.t);
            if (pl.atk.kind === "upper") { const u = Math.sin(Math.min(1, pl.atk.t / a.dur) * Math.PI); r.hips.position.y += 0.08 * u - 0.05; r.hips.rotation.x -= 0.15 * u; }
            if (pl.atk.kind === "bat") r.armR.rotation.set(r.armL.rotation.x * 0.6, 0, -0.4);   // both hands on the handle-ish
          }
          r.legL.rotation.x += 0.25; r.legR.rotation.x -= 0.2;   // staggered stance
        }
        if (pl.sprint && ch.animSpeed > 6.5) r.hips.rotation.x += 0.2;   // lean into the sprint
        if (pl.react > 0) {   // got hit: head snaps, body rocks
          const k = Math.sin((pl.react / 0.42) * Math.PI * 0.5);
          if (pl.reactKind === "hook") { r.headG.rotation.y = pl.reactSide * 0.7 * k; r.hips.rotation.y += pl.reactSide * 0.3 * k; }
          else if (pl.reactKind === "upper") { r.headG.rotation.x -= 0.85 * k; r.hips.rotation.x -= 0.4 * k; }
          else if (pl.reactKind === "body") { r.hips.rotation.x += 0.45 * k; }
          else { r.headG.rotation.x -= 0.5 * k; r.hips.rotation.x -= 0.25 * k; }
        }
      }
      if (promptRef.current) {
        const B = cfgRef.current.binds || DEFAULT_BINDS, kE = keyLabel(B.enter);
        let txt = "";
        if (overlayT > 0 || raceCam) txt = "";
        else if (session.mode === "foot" && player.air && !player.air.chute && !player.air.noChute) txt = keyLabel(B.jump) + " — OPEN PARACHUTE";
        else if (session.mode === "foot" && player.air && player.air.chute && player.air.openT > 0.4) txt = keyLabel(B.jump) + " — CUT PARACHUTE";
        else if (raceHint) txt = raceHint;
        else if (riding) txt = "";
        else if (session.mode === "foot" && friendRideNear()) txt = `${kE} — RIDE WITH ${friendRideNear().name.toUpperCase()}`;
        else if (nearStyleRing()) txt = kE + " — CHANGE YOUR LOOK";
        else if (session.mode === "foot") {
          if (nearestVehicle(2.8)) txt = kE + " — GET IN";
          else if (nearestTraffic(2.6)) txt = kE + " — STEAL CAR";
        } else if (session.mode === "drive" && car.isHeli && car.airborne) txt = car.health <= 0 ? `ON FIRE — ${kE} TO JUMP!` : kE + " — JUMP OUT (PARACHUTE)";
        else if (session.mode === "drive") {
          if (!car.wreck && car.health <= 0) txt = `ENGINE ON FIRE — ${kE} TO BAIL OUT!`;
          else if (car.vel.length() < 3.5 && !car.racing) txt = kE + " — GET OUT";
        }
        promptRef.current.style.opacity = txt ? "1" : "0";
        if (txt) promptRef.current.textContent = txt;
        promptRef.current.style.color = txt.startsWith("ENGINE") ? "#ffb08a" : "#c9f6ff";
      }

      /* --- world simulation: traffic, pedestrians, police, signals --- */
      updateTraffic(dt, now);
      updatePeds(dt, now);
      updateLaw(dt);
      updateServices(dt);
      updateGarage(dt);
      updateCombat(dt);
      updateRockets(dt);
      updateChute(dt);
      updateHelipads(dt);
      updateParked(dt);
      netTick(dt, now);
      if (riding && session.mode === "foot") {   // re-seat after their car moved this frame (no lag behind it)
        updateRide(0);
        if (riding) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, player.heading, 0, "YXZ"); }
      }
      raceUpdate(dt);
      // a hard knock throws you off your bike
      for (const v of vehicles) {
        if (!v.bail) continue;
        v.bail = false;
        if (v === car && session.mode === "drive") bailOff(v);
        else if (v.isBike && !(v === car && session.mode !== "foot")) v.fallen = true;
      }
      // get hit by anything moving fast while on foot and you go down
      if (session.mode === "foot" && player.down <= 0 && !riding)
        for (const v of vehicles) {
          if (v.vel.length() < 5 || Math.abs(v.pos.y - player.pos.y) > 1.5 || player.pos.y > v.pos.y + (v.isHeli || v.isBike ? 9 : vehTop(v)) - 0.45) continue;
          if (boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL) < 0.35)
            knockPlayer(v.vel.x, v.vel.z, v.vel.length());
        }
      if (session.mode === "foot" && !riding)      // traffic shoves the player out of its way
        for (const t of traffic) {
          if (t.mode === "off") continue;
          const dx = player.pos.x - t.pos.x, dz = player.pos.z - t.pos.z;
          if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
          if (player.pos.y > tTop(t) - 0.45 && !t.type.bike) continue;   // on the roof (or clearing it)
          const c = Math.cos(t.heading), s = Math.sin(t.heading);
          let lx = dx * c - dz * s, lz = dx * s + dz * c;
          const hw = t.type.body[0] / 2 + 0.35, hl = t.type.body[2] / 2 + 0.35;
          if (Math.abs(lx) < hw && Math.abs(lz) < hl) {
            if (t.speed > 5) { knockPlayer(t.vel.x, t.vel.z, t.speed); if (isGuest()) netEvent("stun", { i: t.idx }); else t.stunT = 3.5; }
            if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw;
            else lz = Math.sign(lz || 1) * hl;
            player.pos.x = t.pos.x + lx * c + lz * s;
            player.pos.z = t.pos.z - lx * s + lz * c;
          }
        }
      // stolen cars you've left far behind go back into the traffic pool
      for (const v of vehicles.slice())
        if (v.kind === "jacked" && !v.stored && (v !== car || session.mode === "foot") &&
          Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z) > 230) returnToTraffic(v);
      renderTraffic(dt);
      renderPeds(dt);
      updateSignals(now);
      if (beacon) beacon.visible = Math.sin(now * 3.2) > 0.2;

      /* --- key light follows you for tight shadows --- */
      const focusP = session.mode === "foot" ? player.pos : car.pos;
      placeSun(focusP);
      const carVF = car.vel.x * Math.sin(car.heading) + car.vel.z * Math.cos(car.heading);

      /* --- cameras (focus = player on foot, car otherwise; a passenger watches the car they're in) --- */
      if (riding) { const rp = net.peers.get(riding.id); if (rp && rp.veh) { carSwap = car; car = rp.veh; } }
      const onFoot = session.mode === "foot" && !carSwap;
      const fpos = onFoot ? player.pos : car.pos;
      const fvel = onFoot ? player.vel : car.vel;
      // on foot the camera keeps its own yaw while you aim (no feedback spin), panning at screen edges
      const ml = mouseLook();
      if (!onFoot && ml && performance.now() / 1000 - lastMouseLook > 1.3 && !(car.racing && mouse.r)) {   // let go of the mouse: ease back behind the car
        carCamOff *= Math.exp(-2.2 * dt);
        camPitch += (0.05 - camPitch) * Math.min(1, 1.5 * dt);
      }
      while (carCamOff > Math.PI) carCamOff -= Math.PI * 2;
      while (carCamOff < -Math.PI) carCamOff += Math.PI * 2;
      if (!onFoot) { if (!ml) carCamOff = 0; camYaw = car.heading + carCamOff; }
      if (onFoot && !ml) {
        if (pl.lock || pl.atk || pl.lockFace) {   // locked on: swing the camera round behind you, toward the target
          let dy = player.heading - camYaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          camYaw += dy * Math.min(1, 3.5 * dt);
        } else if (pl.aimT > 0 || mouse.r) {
          const ex = mouse.in ? mouse.x / mount.clientWidth - 0.5 : 0;
          if (Math.abs(ex) > 0.3) camYaw -= Math.sign(ex) * (Math.abs(ex) - 0.3) * 6 * dt;
        } else {
          let dy = player.heading - camYaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          camYaw += dy * Math.min(1, 6 * dt);
        }
      }
      const fhead = (onFoot ? camYaw : car.heading + carCamOff) + (lookBack ? Math.PI : 0);
      fwd.set(Math.sin(fhead), 0, Math.cos(fhead));
      const speed01 = THREE.MathUtils.clamp(fvel.length() / 40, 0, 1);
      const fxK = cfgRef.current.speedFx ? 1 : 0;
      let dPos = tmpV, dLook = tmpV2, fovT = 64, posK = 4.2, lookK = 9;
      if (modeIdx === 0) {
        // chase: swing slightly toward velocity direction so drifts read
        const back = fwd.clone();
        if (!onFoot && car.vel.length() > 5 && carVF > 2) {
          back.lerp(car.vel.clone().normalize(), 0.3).normalize();
        }
        // fighting / aiming on foot: pull in over the right shoulder so you can see who you're fighting
        const want = onFoot && (pl.lock || pl.atk || pl.block || pl.lockFace || pl.aimT > 0 || (pl.guardT > 0 && curW().melee)) ? 1 : 0;
        combatCam += (want - combatCam) * Math.min(1, 4 * dt);
        const cc = onFoot ? combatCam : 0;
        const ft = !onFoot ? null : pl.lock ? pl.lock.pos : pl.atk && pl.atk.target ? pl.atk.target.pos : pl.faceTgt ? pl.faceTgt.pos : null;
        const near = ft ? THREE.MathUtils.clamp(1 - (Math.hypot(ft.x - fpos.x, ft.z - fpos.z) - 1.5) / 6, 0, 1) : 0;   // close fights get a wider angle
        const sh = (0.9 + 0.6 * near) * cc;
        const dk = [0.68, 1, 1.42][Math.min(2, camDist)];   // V: near / medium / far
        dPos.copy(fpos).addScaledVector(back, onFoot ? (-4.6 + (1.1 - 0.4 * near) * cc) * dk : -car.spec.camD * dk);
        dPos.x += -fwd.z * sh; dPos.z += fwd.x * sh;
        dPos.y = fpos.y + (onFoot ? (2.2 - 0.3 * cc) * (0.72 + 0.28 * dk) : car.spec.camH * (0.78 + 0.22 * dk));
        dLook.copy(fpos).addScaledVector(fwd, onFoot ? 1.6 + 2.4 * cc : 3.2);
        if (ft && near > 0) {   // frame both of you: aim between you and your opponent
          const k = near * cc * 0.8;
          dLook.x += ((fpos.x + ft.x) / 2 - dLook.x) * k; dLook.z += ((fpos.z + ft.z) / 2 - dLook.z) * k;
        }
        dLook.x += -fwd.z * 0.3 * cc; dLook.z += fwd.x * 0.3 * cc;
        dLook.y = fpos.y + (onFoot ? 1.35 - 0.1 * cc : 1.1);
        fovT = onFoot ? 55 + (pl.sprint ? 6 * fxK : 0) : 60 + fxK * (9 * speed01 + (car.boosting ? 11 : 0));
        posK = 4.2; lookK = 9;
      } else if (modeIdx === 1) {   // first person: look where the mouse points (up / down too)
        dPos.copy(fpos).addScaledVector(fwd, onFoot ? 0.16 : car.doors[0].hingeZ - 0.4);
        dPos.y = fpos.y + (onFoot ? 1.64 : car.spec.seatY + 1.32);
        const pc = ml ? camPitch : 0.05;
        dLook.copy(dPos).addScaledVector(fwd, 14 * Math.cos(pc));
        dLook.y = dPos.y - Math.sin(pc) * 14 - (onFoot ? 0 : 0.3);
        fovT = onFoot ? 68 : 72 + fxK * 10 * speed01;
        posK = 17; lookK = 17;
      } else {
        orbitAng += dt * 0.22;
        const rad = onFoot ? 6.5 : (11.5 * car.halfL) / 2.1;
        dPos.set(
          fpos.x + Math.cos(orbitAng) * rad,
          fpos.y + (onFoot ? 3.0 : 4.8) + Math.sin(now * 0.4) * 0.8,
          fpos.z + Math.sin(orbitAng) * rad
        );
        dLook.copy(fpos);
        dLook.y += onFoot ? 1.2 : 0.9;
        fovT = 50;
        posK = 2.4; lookK = 5;
      }
      if (onFoot && pl.recoilCam > 0.002) { dLook.y += pl.recoilCam; dLook.x += -fwd.z * pl.recoilSide; dLook.z += fwd.x * pl.recoilSide; }
      if (scoped) {   // sniper scope: eye to the glass, zoomed, a little natural sway
        const pc = ml ? camPitch : 0.02;
        dPos.copy(fpos).addScaledVector(fwd, 0.25); dPos.y = fpos.y + 1.6;
        dLook.copy(dPos).addScaledVector(fwd, 40 * Math.cos(pc)); dLook.y = dPos.y - Math.sin(pc) * 40;
        dLook.x += Math.sin(simNow * 0.9) * 0.05; dLook.y += Math.sin(simNow * 1.3) * 0.04;
        fovT = scopeFov; posK = 30; lookK = 30;
      } else if (onFoot && mouse.r && !curW().melee && overlayT <= 0 && modeIdx !== 1 && !player.air) {   // aim down the sights: over the gun shoulder, zoomed, free pitch
        const pc = ml ? camPitch : 0.04, cp = Math.cos(pc), spc = Math.sin(pc);
        const ax = Math.sin(fhead) * cp, ay = -spc, az = Math.cos(fhead) * cp;
        const sx = -Math.cos(fhead) * 0.62, sz = Math.sin(fhead) * 0.62;   // right shoulder
        const px = fpos.x + sx, py = fpos.y + 1.58, pz = fpos.z + sz;
        dPos.set(px - ax * 2.1, py - ay * 2.1 + 0.08, pz - az * 2.1);
        dLook.set(px + ax * 25, py + ay * 25, pz + az * 25);
        fovT = curW().long ? 38 : 44; posK = 22; lookK = 26;
      }
      if (onFoot && player.air && modeIdx === 0) {   // skydiving: pull back and up so the canopy doesn't fill the screen
        const ch = player.air.chute;
        dPos.copy(fpos).addScaledVector(fwd, ch ? -9 : -6.5);
        dPos.y = fpos.y + (ch ? 5.2 : 3.2);
        dLook.copy(fpos).addScaledVector(fwd, 3); dLook.y = fpos.y + (ch ? 1.6 : 0.4);
        fovT = 62; posK = 6; lookK = 10;
      }
      const adsOn = onFoot && mouse.r && !curW().melee && overlayT <= 0 && modeIdx !== 1 && !player.air;
      if (adsOn && !adsWas) adsSince = performance.now() / 1000;
      adsWas = adsOn;
      if (ml && modeIdx === 0 && session.mode !== "garage" && !scoped && !adsOn) {   // mouse pitch: raise / lower the camera around you
        const dist = (onFoot ? 4.2 : car.spec.camD) * [0.68, 1, 1.42][Math.min(2, camDist)];
        const pc = camPitch, piv = fpos.y + (onFoot ? 1.5 : car.spec.camH * 0.55);
        _orb.set(dPos.x - fpos.x, 0, dPos.z - fpos.z);
        const hl = _orb.length() || dist; _orb.multiplyScalar(1 / hl);
        const base = Math.atan2(dPos.y - piv, hl), R = Math.hypot(hl, dPos.y - piv);
        const an = THREE.MathUtils.clamp(base + pc, -0.45, 1.4), D = Math.max(R, dist * 0.85);
        dPos.set(fpos.x + _orb.x * D * Math.cos(an), piv + D * Math.sin(an), fpos.z + _orb.z * D * Math.cos(an));
        if (dPos.y < fpos.y + 0.35) dPos.y = fpos.y + 0.35;   // looking up: the camera sits low, near the ground
        dLook.set(fpos.x - _orb.x * 3, piv - 0.1 + (pc < 0 ? -pc * 9 : -pc * 1.2), fpos.z - _orb.z * 3);
        posK = Math.max(posK, onFoot ? 11 : 6.5); lookK = Math.max(lookK, 16);
      }
      if (session.mode === "garage") {   // showroom turntable while you shop
        orbitAng += dt * 0.3;
        dPos.set(fpos.x + Math.cos(orbitAng) * 7.2, fpos.y + 2.3, fpos.z + Math.sin(orbitAng) * 7.2);
        dLook.copy(fpos); dLook.y += 0.7;
        fovT = 46; posK = 3; lookK = 5;
      }
      if (!onFoot && car.racing && modeIdx === 0 && !raceCam) {   // racing cam
        const sp = Math.max(0, carVF), vd = car.vel.length() > 4 ? _rvd.copy(car.vel).setY(0).normalize() : _rvd.copy(fwd);
        const bk = _rbk.copy(fwd).lerp(vd, 0.35).normalize();
        const dk = [0.8, 1, 1.3][Math.min(2, camDist)];
        dPos.copy(fpos).addScaledVector(bk, -(6.2 + sp * 0.03) * dk);
        dPos.y = fpos.y + (1.75 + sp * 0.006) * (0.85 + 0.15 * dk) + (ml ? camPitch * 5 : 0);
        dLook.copy(fpos).addScaledVector(bk, 5 + sp * 0.09); dLook.y = fpos.y + 0.95;
        fovT = Math.min(96, 60 + sp * 0.3 + (car.boosting ? 9 : 0)) - (mouse.r ? 12 : 0);
        if (mouse.r) { dPos.y -= 0.35; dLook.copy(fpos).addScaledVector(fwd, 30); dLook.y = fpos.y + 0.8; }
        posK = 9; lookK = 12;
      }
      if (raceCam) {   // lap of honour: slow orbit around the winner
        const wp = raceWinnerPos();
        raceCam.ang += dt * 0.55;
        dPos.set(wp.x + Math.sin(raceCam.ang) * 8.5, wp.y + 3.2, wp.z + Math.cos(raceCam.ang) * 8.5);
        dLook.set(wp.x, wp.y + 1, wp.z);
        fovT = 52; posK = 3.5; lookK = 6;
      }
      // smooth blend on mode switch: stiffness ramps up over ~0.9s
      const bs = THREE.MathUtils.clamp(
        (performance.now() / 1000 - blendStart) / 0.9, 0, 1
      );
      const ease = bs * bs * (3 - 2 * bs);
      const kP = THREE.MathUtils.lerp(2.2, posK, ease);
      const kL = THREE.MathUtils.lerp(3.0, lookK, ease);
      camState.pos.lerp(dPos, 1 - Math.exp(-kP * dt));
      camState.look.lerp(dLook, 1 - Math.exp(-kL * dt));
      if (session.mode !== "garage" && !raceCam && (lookBack !== lookBackWas || scoped || modeIdx === 1 || (adsOn && performance.now() / 1000 - adsSince > 0.18))) { camState.pos.copy(dPos); camState.look.copy(dLook); }   // look-back flips instantly
      lookBackWas = lookBack;
      if (camState.pos.y < 0.5) camState.pos.y = 0.5;
      if (session.mode !== "garage" && modeIdx !== 1 && !scoped && !raceCam) {
        const hx = fpos.x, hy = fpos.y + 1.5, hz = fpos.z;
        for (let t = 0.12; t <= 1.0001; t += 0.08) {
          const x = hx + (camState.pos.x - hx) * t, y = hy + (camState.pos.y - hy) * t, z = hz + (camState.pos.z - hz) * t;
          if (nearColliders(x, z, 0.4).some((c) => x > c.x0 - 0.25 && x < c.x1 + 0.25 && z > c.z0 - 0.25 && z < c.z1 + 0.25 && c.h > y && c.h > 2)) {
            const k = Math.max(0.08, t - 0.1);
            camState.pos.set(hx + (camState.pos.x - hx) * k, hy + (camState.pos.y - hy) * k, hz + (camState.pos.z - hz) * k);
            break;
          }
        }
      }
      camState.fov += (fovT - camState.fov) * (1 - Math.exp(-6 * dt));
      camera.position.copy(camState.pos);
      if (camShake > 0.002) {
        const sk = cfgRef.current.shake ? camShake : 0;
        camera.position.x += (Math.random() - 0.5) * sk * 0.5;
        camera.position.y += (Math.random() - 0.5) * sk * 0.35;
        camShake *= Math.exp(-4 * dt);
      }
      camera.lookAt(camState.look);
      skyDome.position.copy(camera.position);
      mountains.position.set(camera.position.x, 0, camera.position.z);
      camera.fov = scoped ? camState.fov : camState.fov + cfgRef.current.fov;
      camera.updateProjectionMatrix();
      // first person / scope: hide your own head (and your whole body behind the scope)
      player.rig.headG.visible = !(onFoot && (modeIdx === 1 || scoped) && !raceCam);
      player.rig.hips.visible = !(onFoot && scoped);
      if (scopeRef.current) scopeRef.current.style.display = scoped ? "block" : "none";
      if (freeCam.on) updateFreeCam(dt);

      /* --- HUD (direct DOM, no React re-render) --- */
      const mm = minimapRef.current;
      if (mm) {
        const g = mm.getContext("2d");
        const W = mm.width, C = W / 2;
        const zT = onFoot ? 1.7 : 1.35 - 0.55 * speed01;
        mmZoom += (zT - mmZoom) * Math.min(1, 2 * dt);
        g.clearRect(0, 0, W, W);
        g.save();
        g.beginPath(); g.arc(C, C, C - 2, 0, Math.PI * 2); g.clip();
        g.fillStyle = "#1b1a26"; g.fillRect(0, 0, W, W);
        g.translate(C, C);
        g.rotate(fhead);
        g.scale(mmZoom, mmZoom);
        if (TRK.bg && onTrackPos(fpos.x, fpos.z)) g.drawImage(TRK.bg, -(TRK.BGH - (fpos.x - TO.x)) * MS, -(TRK.BGH - (fpos.z - TO.z)) * MS);
        else g.drawImage(mmBg, -(HALF - fpos.x) * MS, -(HALF - fpos.z) * MS);
        for (const pk of pickups) {
          if (!pk.g.visible) continue;
          g.fillStyle = hexCss(pk.col);
          g.beginPath(); g.arc((fpos.x - pk.pos.x) * MS, (fpos.z - pk.pos.z) * MS, 2.2, 0, Math.PI * 2); g.fill();
        }
        for (const p of peds) {
          g.fillStyle = p.state === "fight" ? "#ff9a3a" : p.cop ? "#5aa0ff" : p.state === "down" ? "#ff6b6b" : "#f2d7a8";
          g.fillRect((fpos.x - p.pos.x) * MS - 1, (fpos.z - p.pos.z) * MS - 1, 2, 2);
        }
        for (const t of traffic) {
          if (t.mode === "off") continue;
          g.save();
          g.translate((fpos.x - t.pos.x) * MS, (fpos.z - t.pos.z) * MS);
          g.rotate(-t.heading);
          g.fillStyle = t.mode === "free" ? "#ff8a5c" : t.type.taxi ? "#f2c12e" : "#d4d6e0";
          g.fillRect(-1.1, -2.2, 2.2, 4.4);
          g.restore();
        }
        for (const v of vehicles) {
          if (v === car && !onFoot) continue;
          g.save();
          g.translate((fpos.x - v.pos.x) * MS, (fpos.z - v.pos.z) * MS);
          g.rotate(-v.heading);
          g.fillStyle = v.kind === "police" ? (Math.sin(now * 13) > 0 ? "#ff3040" : "#3070ff") : v.kind === "ems" ? "#ffffff" : v.kind === "fire" ? "#ff5030" : v.wreck ? "#555" : v === ownCar ? "#2ee6d0" : v.stored ? "#2ee6d0" : "#9fd8ff";
          g.fillRect(-v.halfW * 1.6, -v.halfL * 1.35, v.halfW * 3.2, v.halfL * 2.7);
          g.restore();
        }
        // friends online: pink dots (pinned to the rim when they're off the map)
        for (const p of net.peers.values()) {
          if (!p.st) continue;
          const px = p.st.m === "d" && p.veh ? p.veh.pos.x : p.x, pz = p.st.m === "d" && p.veh ? p.veh.pos.z : p.z;
          let dx = (fpos.x - px) * MS, dy = (fpos.z - pz) * MS;
          const L = Math.hypot(dx, dy), R = C - 9;
          if (L > R) { dx *= R / L; dy *= R / L; }
          g.fillStyle = "#ff4fd8"; g.strokeStyle = "#ffffff"; g.lineWidth = 1.5;
          g.beginPath(); g.arc(dx, dy, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
        }
        for (const r of race ? race.rivals : []) { g.fillStyle = "#ff9a3a"; g.strokeStyle = "#fff"; g.lineWidth = 1.2 / mmZoom; g.beginPath(); g.arc((fpos.x - r.v.pos.x) * MS, (fpos.z - r.v.pos.z) * MS, 3.6 / mmZoom, 0, Math.PI * 2); g.fill(); g.stroke(); }
        // race: next checkpoint (pinned to the rim), or the start ring nearby
        {
          const ci = race && (race.phase === "run" || race.phase === "count") && TRK.built ? TRK.cpIdx[race.prog % TRK.cpIdx.length] : -1;
          const tgt = ci >= 0 ? [TO.x + TRK.main.px[ci], TO.z + TRK.main.pz[ci]] : !race ? [RACE.ring.x, RACE.ring.z] : null;
          if (tgt) {
            let dx = (fpos.x - tgt[0]) * MS, dy = (fpos.z - tgt[1]) * MS;
            const L = Math.hypot(dx, dy), R = (C - 9) / mmZoom;
            if (race || L < R) {
              if (L > R) { dx *= R / L; dy *= R / L; }
              g.fillStyle = race ? "#ffd34d" : "#ffffff"; g.strokeStyle = "#15151c"; g.lineWidth = 1.5 / mmZoom;
              g.beginPath(); g.arc(dx, dy, 5 / mmZoom, 0, Math.PI * 2); g.fill(); g.stroke();
              if (!race) { g.fillStyle = "#15151c"; g.fillRect(dx - 2 / mmZoom, dy - 2 / mmZoom, 2 / mmZoom, 2 / mmZoom); g.fillRect(dx, dy, 2 / mmZoom, 2 / mmZoom); }
            }
          }
        }
        g.restore();
        // you-are-here arrow
        g.fillStyle = "#ffffff";
        g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(C, C - 8); g.lineTo(C + 6, C + 6); g.lineTo(C, C + 3); g.lineTo(C - 6, C + 6);
        g.closePath(); g.fill(); g.stroke();
      }
      zoneCheck -= dt;
      if (zoneCheck <= 0) {
        zoneCheck = 0.4;
        const zn = onTrackPos(fpos.x, fpos.z) ? "DRIFT DISTRICT RACEWAY" : ZONE_NAMES[zoneAt(fpos.x, fpos.z)];
        if (zn !== zoneName && zoneRef.current) {
          zoneName = zn;
          zoneRef.current.textContent = zn;
          zoneRef.current.style.opacity = "1";
          zoneHideAt = now + 2.8;
        }
      }
      if (zoneRef.current && now > zoneHideAt) zoneRef.current.style.opacity = "0";

      if (speedRef.current)
        speedRef.current.textContent = Math.round(fvel.length() * (cfgRef.current.units === "mph" ? 2.23694 : 3.6));
      if (raceDashRef.current) {
        const on = session.mode === "drive" && car.racing && car.rr;
        const el = raceDashRef.current;
        el.style.display = on ? "block" : "none";
        if (on) {
          const R = car.rr, q = (k) => el.querySelector(`[data-k="${k}"]`);
          q("gear").textContent = R.shiftT > 0 ? "–" : String(R.gear);
          q("rpm").style.width = Math.round(R.rpm * 100) + "%";
          q("nos").style.width = Math.round(R.nitro * 100) + "%";
          q("nos").style.opacity = car.boosting ? "1" : "0.75";
          q("noskey").textContent = keyLabel((cfgRef.current.binds || DEFAULT_BINDS).shift);
          q("nostitle").textContent = R.od > 0 ? `OVERDRIVE ${R.od.toFixed(1)}s` : "NITRO";
          q("nostitle").style.color = R.od > 0 ? "#d08bff" : "";
          q("nos").style.background = R.od > 0 ? "linear-gradient(90deg,#b04aff,#f0c8ff)" : "linear-gradient(90deg,#4aa8ff,#c8ecff)";
          if (R.od > 0) q("nos").style.width = "100%";
          if (car.raceSkin) car.raceSkin.userData.wheels.forEach((w, k) => { q("t" + k).style.background = w.flat ? "#ff4f4f" : "#9fe870"; });
        }
        const lk = raceLockRef.current;
        if (lk) {
          if (on && raceLock && raceLock.v.raceSkin) {
            tyreWorld(raceLock.v, raceLock.k, _lkp); _lkp.project(camera);
            lk.style.display = _lkp.z < 1 ? "block" : "none";
            lk.style.left = ((_lkp.x * 0.5 + 0.5) * mount.clientWidth) + "px"; lk.style.top = ((-_lkp.y * 0.5 + 0.5) * mount.clientHeight) + "px";
          } else lk.style.display = "none";
        }
      }
      // context control hints (top-left), only rewritten when the situation changes
      if (hintRef.current) {
        const hk = session.mode === "drive" ? (car.racing ? "r" : car.isHeli ? "h" : car.mods && car.mods.nitro ? "dn" : "d") : session.mode === "foot" ? (curW().melee ? "f" : "fg") : "x";
        const B = cfgRef.current.binds || DEFAULT_BINDS;
        if (hintRef.current.dataset.k !== hk || hintBinds !== B) {
          hintRef.current.dataset.k = hk; hintBinds = B;
          const K = (k, t) => `<span style="white-space:nowrap"><span class="ddk">${k}</span>${t}</span>`;
          const L = (id) => keyLabel(B[id]);
          hintRef.current.innerHTML =
            hk === "r" ? [K(L("jump"), "drift"), K(L("shift"), "nitro"), K("RMB", "aim tyres"), K("RMB+LMB", "shoot"), K(L("reset"), "reset"), K(L("quit"), "leave race")].join("")
            : hk === "h" ? [K(L("fwd") + "/" + L("back"), "fly"), K(L("left") + "/" + L("right"), "turn"), K(L("jump"), "up"), K(L("shift"), "down"), K("LMB", "fire"), K("TAB", "weapons"), K(L("enter"), "jump out")].join("")
            : hk === "d" || hk === "dn" ? [K(L("jump"), "drift"), hk === "dn" ? K(L("shift"), "nitro") : "", K("LMB", "mouse steer"), K(L("camera"), "camera"), K(L("lookback"), "look back"), K(L("enter"), "get out"), K(L("map"), "map")].join("")
            : hk === "fg" ? [K("LMB", cfgRef.current.autoAim ? "fire (auto-aim)" : "fire"), K("RMB", "aim"), K(L("reset"), "reload"), K(L("jump"), "jump"), K(L("wheel"), "weapons"), K(L("enter"), "get in"), K(L("map"), "map")].join("")
            : hk === "f" ? [K(L("shift"), "sprint"), K("LMB", "combo"), K("RMB", "block"), K(L("jump"), "jump"), K(L("shift") + "×2", "dash"), K(L("wheel"), "weapons"), K(L("camera"), "camera"), K(L("map"), "map")].join("")
            : "";
        }
      }
      if (starsRef.current) {
        const s = law.stars;
        const key = s + (law.seen ? "s" : "u");
        if (starsRef.current.dataset.k !== key) {
          starsRef.current.dataset.k = key;
          starsRef.current.textContent = "★".repeat(s) + "☆".repeat(5 - s);
          starsRef.current.style.animation = s > 0 && !law.seen ? "starBlink 0.7s steps(2) infinite" : "none";
        }
        starsRef.current.style.opacity = s > 0 ? "1" : "0.25";
      }
      {
        const w = curW();
        const hG = heliGun() ? HELI_W[hw.sel] : null;
        const gunUp = !!hG || (!w.melee && overlayT <= 0 && ((session.mode === "foot" && !player.air) || (session.mode === "drive" && !car.isHeli)));
        if (crossRef.current) {
          const ch = crossRef.current;
          let cx = mouse.x, cy = mouse.y, show = gunUp && mouse.in;
          if (pl.lock) {
            _scr.set(pl.lock.pos.x, pl.lock.pos.y + 1.15, pl.lock.pos.z).project(camera);
            cx = (_scr.x * 0.5 + 0.5) * mount.clientWidth; cy = (-_scr.y * 0.5 + 0.5) * mount.clientHeight; show = gunUp;
          }
          let col = pl.lock ? "#ff5a4a" : "rgba(255,255,255,0.85)";
          if (hG && hw.cand && hw.sel === 1) {   // missile lock: the ring jumps onto the target
            _scr.set(hw.cand.pos.x, hw.cand.pos.y + hw.candY, hw.cand.pos.z).project(camera);
            cx = (_scr.x * 0.5 + 0.5) * mount.clientWidth; cy = (-_scr.y * 0.5 + 0.5) * mount.clientHeight;
            col = hw.lock ? "#ff3b30" : "#ffb340";
          }
          ch.style.display = show && !scoped && !raceCam ? "block" : "none";
          ch.style.transform = `translate(${cx - 18}px, ${cy - 18}px) scale(${hG && hw.sel === 1 ? (hw.lock ? 1.25 : 1.6 - hw.lockT) : 1 + pl.recoil * 0.8})`;
          ch.style.borderColor = col;
          if (hitRef.current) { hitRef.current.style.opacity = pl.hitMark > 0 ? "1" : "0"; }
        }
        mount.style.cursor = gunUp ? "none" : "default";
        if (wIconRef.current && hG) {
          if (wIconRef.current.dataset.k !== hG.id) {
            wIconRef.current.dataset.k = hG.id;
            wIconRef.current.innerHTML = `<svg width="64" height="26" viewBox="0 0 64 26" style="flex-shrink:0">${weaponIcon(hG.id)}</svg>` +
              `<div style="text-align:right;line-height:1.1"><div style="font-size:10px;letter-spacing:1.5px;opacity:.75">${hG.name}</div>` +
              `<div style="font-family:ui-monospace,monospace;font-size:15px;font-weight:800;color:#fff">∞</div></div>`;
          }
          wIconRef.current.style.display = cfgRef.current.minimap ? "flex" : "none";
        } else if (wIconRef.current) {
          const inv = pl.inv[w.id];
          const key = w.id + "|" + (w.melee ? "" : pl.reloadT > 0 ? "R" : inv.mag + "/" + inv.res);
          if (wIconRef.current.dataset.k !== key) {
            wIconRef.current.dataset.k = key;
            wIconRef.current.innerHTML = `<svg width="64" height="26" viewBox="0 0 64 26" style="flex-shrink:0">${weaponIcon(w.id)}</svg>` +
              `<div style="text-align:right;line-height:1.1"><div style="font-size:10px;letter-spacing:1.5px;opacity:.75">${w.name}</div>` +
              (w.melee ? "" : `<div style="font-family:ui-monospace,monospace;font-size:15px;font-weight:800;color:${inv.mag ? "#fff" : "#ff6b5c"}">${pl.reloadT > 0 ? "RELOAD" : inv.mag + '<span style="opacity:.5;font-size:12px"> / ' + inv.res + "</span>"}</div>`) + `</div>`;
          }
          wIconRef.current.style.display = cfgRef.current.minimap ? "flex" : "none";
        }
        if (weapRef.current) {
          const inv = pl.inv[w.id];
          const txt = hG ? hG.name : w.melee ? w.name : pl.reloadT > 0 ? `${w.name} · RELOADING` : `${w.name}  ${inv.mag} / ${inv.res}`;
          if (weapRef.current.dataset.t !== txt) { weapRef.current.dataset.t = txt; weapRef.current.textContent = txt; }
        }
        if (hpRef.current) hpRef.current.style.width = Math.max(0, pl.hp) + "%";
        if (godRef.current) godRef.current.style.display = godOn() ? "block" : "none";
        if (hpRef.current) hpRef.current.style.background = pl.hp > 40 ? "linear-gradient(90deg,#3fbf5f,#7be08a)" : "linear-gradient(90deg,#c0342a,#ff6a5a)";
        if (armRef.current) armRef.current.style.width = pl.armor + "%";
        if (stamRef.current) {
          stamRef.current.style.width = (pl.stam * 100).toFixed(1) + "%";
          stamRef.current.parentNode.style.opacity = pl.stam < 0.995 && session.mode === "foot" ? "1" : "0";
          stamRef.current.style.background = pl.stamOut > 0 ? "#ff8a5c" : "linear-gradient(90deg,#e0a321,#ffe08a)";
        }
        if (hurtRef.current) hurtRef.current.style.opacity = Math.min(0.85, pl.flash * 0.7 + (pl.hp < 30 ? 0.25 + 0.15 * Math.sin(now * 5) : 0)).toFixed(2);
      }
      if (nitroRef.current && nitroWrapRef.current) {
        const show = session.mode !== "foot" && car.mods.nitro;
        nitroWrapRef.current.style.opacity = show ? "1" : "0";
        if (show) nitroRef.current.style.width = car.nitroFuel * 100 + "%";
      }
      if (healthRef.current && healthWrapRef.current) {
        const show = session.mode !== "foot";
        healthWrapRef.current.style.opacity = show ? "1" : "0";
        if (show) {
          const hp = car.wreck ? 0 : car.health;
          healthRef.current.style.width = hp + "%";
          healthRef.current.style.background = hp > 55 ? "#7be08a" : hp > 25 ? "#f2c14e" : "#ff5a4a";
        }
      }
      if (driftRef.current)
        driftRef.current.style.opacity = drifting ? "1" : "0";
      if (airRef.current)
        airRef.current.style.opacity = car.airborne ? "1" : "0";
      if (vignetteRef.current)
        vignetteRef.current.style.opacity = (0.2 + 0.5 * speed01 * speed01 * (cfgRef.current.speedFx ? 1 : 0)).toFixed(2);
      if (carSwap) { car = carSwap; carSwap = null; }
    }

    /* ---------------- main loop ---------------- */
    const clock = new THREE.Clock();
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (typeof __TEST_HOOKS__ !== "undefined" && __TEST_HOOKS__ && window.__ddSub) { for (let q = 0; q < window.__ddSub; q++) step(1 / 30, clock.elapsedTime); } else
      if (dt > 0) step(dt, clock.elapsedTime);
      if (mapOpen) drawBigMap();
      renderFrame(dt);
    };
    loop();

    const onResize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      sizeTargets();
    };
    window.addEventListener("resize", onResize);

    /* ---------------- cleanup ---------------- */
    return () => {
      cancelAnimationFrame(raf);
      if (net.ws) try { net.ws.close(1000, "bye"); } catch (e) { /* closed */ }
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      if (mapCv) { mapCv.removeEventListener("wheel", onMapWheel); mapCv.removeEventListener("mousedown", onMapDown); }
      window.removeEventListener("mousemove", onMapMove);
      window.removeEventListener("mouseup", onMapUp);
      mount.removeEventListener("mousemove", onMouseMove);
      mount.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      mount.removeEventListener("mouseleave", onMouseLeave);
      mount.removeEventListener("contextmenu", onCtx);
      mount.removeEventListener("wheel", onWheel);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (document.pointerLockElement) document.exitPointerLock();
      envRT.dispose();
      pmrem.dispose();
      for (const t of [sceneRT, ...down, ...up, raysRT, ldrRT, aoRT, aoRT2, ...(cubes || [])]) if (t) t.dispose();
      if (sceneRT && sceneRT.depthTexture) sceneRT.depthTexture.dispose();
      for (const m of [prefilterMat, downMat, upMat, raysMat, aoMat, aoBlurMat, compositeMat, fxaaMat]) m.dispose();
      fsQuad.geometry.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  /* ---------------- HUD ---------------- */
  const glassStyle = {
    background: "rgba(18, 16, 38, 0.42)",
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
    border: "1px solid rgba(255,255,255,0.14)",
    borderRadius: 16,
    color: "rgba(255,255,255,0.92)",
    pointerEvents: "none",
  };
  const kbd = {
    display: "inline-block", minWidth: 20, textAlign: "center",
    padding: "1px 6px", marginRight: 6, borderRadius: 6,
    background: "rgba(255,255,255,0.12)", border: "1px solid rgba(255,255,255,0.2)",
    fontSize: 11, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  };

  return (
    <div
      style={{
        position: "relative", width: "100%", height: "100vh", overflow: "hidden",
        background: "#191430",
        fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
      }}
    >
      <style>{`
        @keyframes chipPop { 0% { transform: scale(1.25); opacity: 0.3; } 100% { transform: scale(1); opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes starBlink { 0% { opacity: 1; } 100% { opacity: 0.3; } }
        .ddk { display: inline-block; padding: 0 5px; margin-right: 5px; border-radius: 5px; font-size: 10px; line-height: 16px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: rgba(18,16,38,0.55);
          border: 1px solid rgba(255,255,255,0.25); }
      `}</style>

      <div ref={mountRef} style={{ position: "absolute", inset: 0 }} />

      {/* speed vignette */}
      <div
        ref={vignetteRef}
        style={{
          position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.2,
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0) 44%, rgba(10,8,24,0.8) 100%)",
        }}
      />

      {/* cinematic letterbox */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, pointerEvents: "none",
        height: mode === 2 ? "9%" : 0, background: "#05040c", transition: "height 0.7s ease",
      }} />
      <div style={{
        position: "absolute", bottom: 0, left: 0, right: 0, pointerEvents: "none",
        height: mode === 2 ? "9%" : 0, background: "#05040c", transition: "height 0.7s ease",
      }} />

      {/* menu button + context hints (full controls live in the pause menu) */}
      <div style={{ position: "absolute", top: 16, left: 16, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
        <div onClick={openMenu} style={{ ...glassStyle, pointerEvents: "auto", cursor: "pointer", padding: "7px 12px 7px 10px",
          display: "flex", alignItems: "center", gap: 9, fontSize: 12, fontWeight: 700, letterSpacing: 1.5 }}>
          <span style={{ display: "inline-flex", flexDirection: "column", gap: 3 }}>
            {[0, 1, 2].map((k) => <span key={k} style={{ width: 13, height: 2, borderRadius: 1, background: "rgba(255,255,255,0.85)" }} />)}
          </span>
          MENU <span style={{ ...kbd, marginRight: 0, fontSize: 10 }}>ESC</span>
        </div>
        {netInfo.state !== "off" && (
          <div onClick={() => { lastTab.current = "online"; openMenu(); }} style={{ ...glassStyle, pointerEvents: "auto", cursor: "pointer",
            padding: "6px 12px", fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: netInfo.state === "on" ? "#5be37d" : netInfo.state === "connecting" ? "#ffd38a" : "#ff6b5c",
              boxShadow: netInfo.state === "on" ? "0 0 8px #5be37d" : "none" }} />
            {netInfo.state === "on" ? `ROOM ${netInfo.room} · ${netInfo.peers.length + 1} ONLINE` : netInfo.state === "connecting" ? "CONNECTING…" : "OFFLINE · TAP TO RETRY"}
          </div>
        )}
        <div ref={hintRef} style={{ display: cfg.hints ? "flex" : "none", flexWrap: "wrap", gap: "4px 10px", maxWidth: 380,
          fontSize: 11.5, color: "rgba(255,255,255,0.88)", textShadow: "0 1px 3px rgba(0,0,0,0.8)", pointerEvents: "none" }} />
      </div>

      {/* camera mode chip */}
      <div
        key={mode}
        style={{
          ...glassStyle, position: "absolute", top: 16, right: 16, display: cfg.camChip ? "block" : "none",
          padding: "8px 16px", fontSize: 13, fontWeight: 600, letterSpacing: 1,
          animation: "chipPop 0.45s ease",
          boxShadow: "0 0 24px rgba(255,180,110,0.25)",
        }}
      >
        <span style={{ opacity: 0.55, fontSize: 10, letterSpacing: 2, marginRight: 8 }}>CAM</span>
        {MODES[mode].toUpperCase()}
      </div>

      {/* race controls + tyre lock reticle */}
      <div ref={raceCtlRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", left: 16, top: 120, padding: "10px 14px", maxWidth: 300, zIndex: 4, pointerEvents: "none", transition: "opacity .4s" }} />
      <div ref={raceLockRef} style={{ display: "none", position: "absolute", width: 34, height: 34, marginLeft: -17, marginTop: -17, pointerEvents: "none", zIndex: 5,
        border: "2px solid #ff4f4f", borderRadius: 6, boxShadow: "0 0 12px rgba(255,79,79,0.7)" }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 6, height: 6, margin: -3, borderRadius: 3, background: "#ff4f4f" }} />
      </div>

      {/* racing dash: gear, revs, nitro */}
      <div ref={raceDashRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", bottom: 108, right: 20, padding: "8px 14px", width: 190 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
          <span style={{ fontSize: 10, letterSpacing: 2, opacity: 0.6 }}>GEAR</span>
          <span data-k="gear" style={{ fontSize: 30, fontWeight: 900, fontFamily: "ui-monospace, Menlo, monospace", color: "#ffd34d" }}>1</span>
        </div>
        <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
          <div data-k="rpm" style={{ height: "100%", width: "20%", background: "linear-gradient(90deg,#9fe870,#ffd34d 70%,#ff4f4f)" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, letterSpacing: 2, opacity: 0.6, marginTop: 7 }}><span data-k="nostitle">NITRO</span><span data-k="noskey">SHIFT</span></div>
        <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.12)", overflow: "hidden", marginTop: 3 }}>
          <div data-k="nos" style={{ height: "100%", width: "40%", background: "linear-gradient(90deg,#4aa8ff,#c8ecff)" }} />
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 7, fontSize: 10, letterSpacing: 2, opacity: 0.8 }}>
          <span style={{ opacity: 0.75 }}>TYRES</span>
          {[0, 1, 2, 3].map((k) => <span key={k} data-k={"t" + k} style={{ width: 12, height: 16, borderRadius: 3, background: "#9fe870", display: "inline-block" }} />)}
        </div>
      </div>

      {/* speedometer */}
      <div style={{ ...glassStyle, position: "absolute", bottom: 20, right: 20, padding: "12px 20px 14px", textAlign: "right" }}>
        <span
          ref={speedRef}
          style={{
            fontSize: 46, fontWeight: 800, lineHeight: 1,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: "#ffe9c9", textShadow: "0 0 18px rgba(255,190,120,0.45)",
          }}
        >
          0
        </span>
        <span style={{ fontSize: 12, marginLeft: 8, opacity: 0.65, letterSpacing: 1 }}>{cfg.units === "mph" ? "MPH" : "KM/H"}</span>
        <div ref={healthWrapRef} style={{ marginTop: 8, height: 5, borderRadius: 3, background: "rgba(255,255,255,0.15)", overflow: "hidden", opacity: 0, transition: "opacity 0.4s" }}>
          <div ref={healthRef} style={{ height: "100%", width: "100%", background: "#7be08a", transition: "width 0.25s, background 0.4s" }} />
        </div>
        <div ref={nitroWrapRef} style={{ marginTop: 5, height: 4, borderRadius: 3, background: "rgba(255,255,255,0.12)", overflow: "hidden", opacity: 0, transition: "opacity 0.4s" }}>
          <div ref={nitroRef} style={{ height: "100%", width: "100%", background: "linear-gradient(90deg,#3a7bff,#9fe8ff)", boxShadow: "0 0 8px #4aa8ff" }} />
        </div>
      </div>

      {/* drift + air indicators */}
      <div
        ref={driftRef}
        style={{
          position: "absolute", bottom: 34, left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.15s",
          fontSize: 15, fontWeight: 800, letterSpacing: 8, color: "#ffd166",
          textShadow: "0 0 16px rgba(255,180,80,0.8)",
        }}
      >
        DRIFT
      </div>
      <div
        ref={airRef}
        style={{
          position: "absolute", bottom: 62, left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.15s",
          fontSize: 12, fontWeight: 700, letterSpacing: 6, color: "#9fd8ff",
          textShadow: "0 0 14px rgba(120,190,255,0.8)",
        }}
      >
        AIR
      </div>

      {/* clock */}
      <div
        ref={clockRef}
        style={{
          ...glassStyle, position: "absolute", top: cfg.camChip ? 62 : 16, right: 16, display: cfg.clock ? "block" : "none",
          padding: "6px 14px", fontSize: 13, fontWeight: 700, letterSpacing: 1.5,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: "#ffe9c9",
        }}
      >
        18:18
      </div>

      {/* wanted stars */}
      <div
        ref={starsRef}
        style={{
          position: "absolute", top: 16 + (cfg.camChip ? 46 : 0) + (cfg.clock ? 42 : 0), right: 18, pointerEvents: "none",
          fontSize: 26, letterSpacing: 3, color: "#fff2c4", opacity: 0.25,
          textShadow: "0 0 10px rgba(255,200,90,0.6), 0 2px 3px rgba(0,0,0,0.7)",
        }}
      >
        ☆☆☆☆☆
      </div>

      {/* current weapon under the wanted level */}
      <div ref={wIconRef} className="keep" style={{ ...glassStyle, position: "absolute", top: 16 + (cfg.camChip ? 46 : 0) + (cfg.clock ? 42 : 0) + 40, right: 18, pointerEvents: "none",
        padding: "6px 12px", display: "flex", alignItems: "center", gap: 10, minWidth: 150, justifyContent: "flex-end" }} />

      {/* centre message (WANTED / EVADED / RESPRAYED) */}
      <div
        ref={msgRef}
        style={{
          position: "absolute", top: "30%", left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.4s",
          fontSize: 22, fontWeight: 900, letterSpacing: 6, whiteSpace: "nowrap",
          textShadow: "0 2px 14px rgba(0,0,0,0.75)",
        }}
      />

      {/* WASTED / BUSTED */}
      <div
        ref={bigRef}
        style={{
          position: "absolute", top: "42%", left: 0, right: 0, textAlign: "center",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.5s",
          fontFamily: "Georgia, 'Times New Roman', serif", fontStyle: "italic",
          fontSize: 92, fontWeight: 700, letterSpacing: 2,
          textShadow: "0 4px 0 rgba(0,0,0,0.85), 0 0 30px rgba(0,0,0,0.6)",
        }}
      />

      {/* respray fade */}
      <div ref={fadeRef} style={{ position: "absolute", inset: 0, background: "#000", opacity: 0, pointerEvents: "none" }} />

      {/* damage vignette */}
      <div ref={hurtRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0,
        background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(170,10,10,0.75) 100%)" }} />

      {/* crosshair + hit marker */}
      <div ref={crossRef} style={{ position: "absolute", left: 0, top: 0, width: 32, height: 32, borderRadius: "50%",
        border: "2px solid rgba(255,255,255,0.85)", boxShadow: "0 0 6px rgba(0,0,0,0.6)", pointerEvents: "none", display: "none" }}>
        <div style={{ position: "absolute", left: 13, top: 13, width: 4, height: 4, borderRadius: 2, background: "#fff" }} />
        <div ref={hitRef} style={{ position: "absolute", inset: -8, opacity: 0, transition: "opacity 0.08s",
          background: "linear-gradient(45deg, transparent 46%, #ff5a4a 46%, #ff5a4a 54%, transparent 54%), linear-gradient(-45deg, transparent 46%, #ff5a4a 46%, #ff5a4a 54%, transparent 54%)" }} />
      </div>

      {/* health + armour under the minimap, weapon beside it */}
      <div style={{ display: cfg.minimap ? "block" : "none" }}>
      <div style={{ position: "absolute", left: 22, bottom: 14, width: 182, pointerEvents: "none" }}>
        <div ref={godRef} style={{ display: "none", position: "absolute", right: 0, top: -11, width: 6, height: 6, borderRadius: "50%",
          background: "#ffd54a", boxShadow: "0 0 6px #ffd54a", animation: "fadeIn 0.4s ease" }} />
        <div style={{ height: 6, borderRadius: 3, background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
          <div ref={hpRef} style={{ height: "100%", width: "100%", background: "#7be08a", transition: "width 0.2s" }} />
        </div>
        <div style={{ height: 4, marginTop: 3, borderRadius: 3, background: "rgba(255,255,255,0.1)", overflow: "hidden" }}>
          <div ref={armRef} style={{ height: "100%", width: "0%", background: "linear-gradient(90deg,#2f6bff,#8fc4ff)", transition: "width 0.2s" }} />
        </div>
        <div style={{ height: 3, marginTop: 3, borderRadius: 2, background: "rgba(255,255,255,0.1)", overflow: "hidden", opacity: 0, transition: "opacity 0.4s" }}>
          <div ref={stamRef} style={{ height: "100%", width: "100%" }} />
        </div>
      </div>
      <div ref={weapRef} style={{ display: "none", position: "absolute", left: 216, bottom: 18, padding: "8px 14px",
        fontSize: 13, fontWeight: 800, letterSpacing: 1.5, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: "#ffe9c9" }}>
        FISTS
      </div>

      {/* minimap */}
      <div style={{
        position: "absolute", left: 20, bottom: 34, width: 184, height: 184, borderRadius: "50%",
        padding: 2, background: "rgba(18,16,38,0.42)", border: "1px solid rgba(255,255,255,0.18)",
        boxShadow: "0 8px 30px rgba(0,0,0,0.35)", pointerEvents: "none",
        backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
      }}>
        <canvas ref={minimapRef} width={180} height={180} style={{ display: "block", borderRadius: "50%" }} />
      </div>
      </div>

      {/* district name */}
      <div
        ref={zoneRef}
        style={{
          position: "absolute", top: 70, left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.8s ease",
          fontSize: 26, fontWeight: 800, letterSpacing: 10, color: "#fff3df",
          textShadow: "0 2px 18px rgba(255,160,90,0.55), 0 0 2px rgba(0,0,0,0.6)",
          fontStyle: "italic", whiteSpace: "nowrap",
        }}
      />

      {/* enter / exit prompt */}
      <div
        ref={promptRef}
        style={{
          ...glassStyle, position: "absolute", bottom: 96, left: "50%",
          transform: "translateX(-50%)", padding: "8px 18px",
          fontSize: 13, fontWeight: 700, letterSpacing: 2,
          opacity: 0, transition: "opacity 0.2s", color: "#c9f6ff",
        }}
      >
        E — GET IN
      </div>

      {/* AYAN AUTOS menu */}
      {styleUI && (
        <div style={{ position: "absolute", inset: 0, zIndex: 20, display: "flex", alignItems: "center", paddingLeft: "3vw",
          background: "linear-gradient(90deg, rgba(8,6,20,0.55) 0%, rgba(8,6,20,0.12) 55%, rgba(8,6,20,0) 100%)", animation: "fadeIn 0.25s ease" }}>
          <div style={{ ...glassStyle, pointerEvents: "auto", background: "rgba(18,16,38,0.82)", width: "min(520px, 94vw)", height: "min(580px, 90vh)",
            display: "flex", flexDirection: "column", padding: "18px 22px", boxShadow: "0 24px 70px rgba(0,0,0,0.55)" }}>
            <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 20, letterSpacing: 2, background: "linear-gradient(90deg,#ffb3f0,#c79bff)", WebkitBackgroundClip: "text", color: "transparent" }}>STYLE STUDIO</div>
            <div style={{ fontSize: 10.5, letterSpacing: 1.5, opacity: 0.5, marginBottom: 4 }}>NO FIGHTING INSIDE · ESC OR E TO LEAVE</div>
            <div style={{ flex: 1, overflowY: "auto", paddingRight: 4 }}>
              <CharacterPanel look={look} setLook={setLook} head={{ fontSize: 10, letterSpacing: 2.5, opacity: 0.55, fontWeight: 700, marginTop: 16, marginBottom: 2 }}
                btn={(accent) => ({ padding: "10px 16px", borderRadius: 10, fontWeight: 800, fontSize: 12, letterSpacing: 1.2, cursor: "pointer", color: "#fff", background: accent || "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)" })} />
            </div>
            <button style={{ marginTop: 10, padding: "11px 16px", borderRadius: 10, fontWeight: 800, fontSize: 13, letterSpacing: 1.4, cursor: "pointer", color: "#fff",
              background: "linear-gradient(135deg,#ff4fd8,#7a5cff)", border: "1px solid rgba(255,255,255,0.2)" }}
              onClick={() => styleApi.current && styleApi.current.close()}>DONE</button>
          </div>
        </div>
      )}
      {garageUI && garageUI.open && (
        <GarageMenu ui={garageUI} api={garageApi} glass={glassStyle} kbd={kbd} />
      )}

      {/* street race: live standings, countdown, results */}
      <div ref={raceHudRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", top: 58, left: "50%", transform: "translateX(-50%)",
        padding: "8px 18px", fontSize: 13, letterSpacing: 0.5, textAlign: "center", zIndex: 4, minWidth: 220, pointerEvents: "none" }} />
      <div ref={raceBigRef} style={{ position: "absolute", left: "50%", top: "38%", transform: "translate(-50%,-50%)", fontWeight: 900, fontSize: 120,
        letterSpacing: 4, opacity: 0, transition: "opacity .25s, transform .35s", pointerEvents: "none", zIndex: 6, whiteSpace: "nowrap",
        textShadow: "0 4px 30px rgba(0,0,0,0.6), 0 0 40px rgba(255,211,77,0.35)" }} />
      <div ref={raceResRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", left: "50%", top: "56%", transform: "translateX(-50%)",
        padding: "14px 22px", fontSize: 14, minWidth: 260, zIndex: 6, pointerEvents: "none" }} />

      {/* full map */}
      <div style={{ position: "absolute", inset: 0, zIndex: 8, display: mapOn ? "block" : "none", background: "#121119" }}>
        <canvas ref={mapRef} style={{ width: "100%", height: "100%", display: "block", cursor: "grab" }} />
        <div className="keep" style={{ ...glassStyle, position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", padding: "8px 16px", fontSize: 12, fontWeight: 700, letterSpacing: 1.5 }}>
          CITY MAP · wheel zooms · drag to pan · <span style={kbd}>M</span> / <span style={kbd}>ESC</span> close
        </div>
        <div className="keep" style={{ ...glassStyle, position: "absolute", bottom: 14, left: 14, padding: "8px 12px", fontSize: 11, lineHeight: 1.7 }}>
          <div><span style={{ color: "#ffffff" }}>▲</span> You &nbsp; <span style={{ color: "#ff4fd8" }}>●</span> Friends &nbsp; <span style={{ color: "#2ee6d0" }}>●</span> Your cars</div>
          <div><span style={{ color: "#ff3040" }}>●</span> Police &nbsp; <span style={{ color: "#ffd34d" }}>- -</span> Race route &nbsp; <span style={{ color: "#9fe870" }}>●</span> Pickups</div>
        </div>
        <div className="keep" style={{ ...glassStyle, position: "absolute", top: 14, right: 14, padding: "8px 14px", fontSize: 11, fontWeight: 700, letterSpacing: 1, cursor: "pointer" }}
          onClick={() => gameApi.current && gameApi.current.closeMap()}>CLOSE</div>
      </div>

      {/* sniper scope */}
      <div ref={scopeRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", display: "none", zIndex: 5,
        background: "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 33vmin, rgba(0,0,0,0.96) 33.4vmin)" }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", width: "66vmin", height: 1, transform: "translate(-50%,-50%)", background: "rgba(0,0,0,0.85)" }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 1, height: "66vmin", transform: "translate(-50%,-50%)", background: "rgba(0,0,0,0.85)" }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 6, height: 6, borderRadius: 3, transform: "translate(-50%,-50%)", background: "#ff3b30" }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", width: "66vmin", height: "66vmin", borderRadius: "50%", transform: "translate(-50%,-50%)",
          boxShadow: "inset 0 0 6vmin rgba(0,0,0,0.75)", border: "2px solid rgba(0,0,0,0.9)" }} />
        <div style={{ position: "absolute", left: "50%", bottom: "8%", transform: "translateX(-50%)", color: "rgba(255,255,255,0.75)", fontSize: 12, letterSpacing: 2 }}>
          WHEEL / [ ] ZOOM
        </div>
      </div>

      {freeCamOn && (
        <div className="keep" style={{ ...glassStyle, position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", padding: "8px 16px",
          fontSize: 12, fontWeight: 700, letterSpacing: 1.5, zIndex: 6 }}>
          FREE CAMERA · WASD move · mouse / LMB-drag look · Q/E or wheel height · Z/C zoom · SHIFT fast · <span style={kbd}>F2</span> exit
        </div>
      )}

      {/* weapon wheel */}
      {wheel && <WeaponWheel data={wheel} sel={wheelSel} onPick={(i) => gameApi.current && gameApi.current.closeWheel(i)} />}

      {/* pause / settings menu */}
      {menu && (
        <SettingsMenu cfg={cfg} setCfg={setCfg} tab={menu} setTab={(t) => { lastTab.current = t; setMenu(t); }}
          api={gameApi} info={info} setInfo={setInfo} onClose={closeMenu} glass={glassStyle} kbd={kbd}
          net={netInfo} name={playerName} setName={setPlayerName} look={look} setLook={setLook} />
      )}

      {/* invited via a room link: pick a name and jump in */}
      {invite && inviteOpen && netInfo.state === "off" && !menu && (
        <div style={{ ...glassStyle, pointerEvents: "auto", position: "absolute", left: "50%", top: "38%", transform: "translate(-50%,-50%)",
          padding: "20px 24px", width: "min(360px, 88vw)", background: "rgba(18,16,38,0.82)", zIndex: 12, animation: "fadeIn 0.5s ease",
          boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
          <div style={{ fontSize: 11, letterSpacing: 2.5, opacity: 0.6, fontWeight: 700 }}>YOU'RE INVITED</div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 1, marginTop: 4 }}>Room <span style={{ fontFamily: "ui-monospace, Menlo, monospace", letterSpacing: 4 }}>{invite}</span></div>
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 12 }}>Your name</div>
          <input value={playerName} maxLength={16} autoFocus onChange={(e) => setPlayerName(cleanName(e.target.value))}
            onKeyDown={(e) => { if (e.key === "Enter" && gameApi.current) { gameApi.current.netJoin(invite, playerName); setInviteOpen(false); } }}
            style={{ ...inputStyle, width: "100%", boxSizing: "border-box", marginTop: 6 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button onClick={() => { if (gameApi.current) gameApi.current.netJoin(invite, playerName); setInviteOpen(false); }}
              style={{ flex: 1, padding: "11px 0", borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", color: "#fff", fontWeight: 800,
                letterSpacing: 1.5, cursor: "pointer", background: "linear-gradient(135deg,#ff4fd8,#7a5cff)" }}>JOIN</button>
            <button onClick={() => setInviteOpen(false)} style={{ padding: "11px 14px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)",
              color: "#fff", fontWeight: 700, cursor: "pointer", background: "rgba(255,255,255,0.08)" }}>Play solo</button>
          </div>
        </div>
      )}

      {/* start hint */}
      {!started && !(invite && inviteOpen && netInfo.state === "off") && (
        <div
          style={{
            ...glassStyle, position: "absolute", left: "50%", top: "58%",
            transform: "translate(-50%,-50%)", padding: "14px 26px",
            fontSize: 14, fontWeight: 600, letterSpacing: 1,
            animation: "fadeIn 0.8s ease",
          }}
        >
          Click to play — <span style={kbd}>W A S D</span> walk, <span style={kbd}>E</span> by the car to get in, <span style={kbd}>ESC</span> settings & all controls
        </div>
      )}
    </div>
  );
}
