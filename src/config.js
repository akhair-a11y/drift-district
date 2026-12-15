// shared settings, defaults, key bindings and small helpers (used by the menus and the game)

export const MODES = ["Near", "Medium", "Far", "First person"];
export const PAINTS = [0x17c3b2, 0xb81d24, 0x1f4f9a, 0xe6e6e3, 0x16171b, 0xf2c12e, 0x2c8a5a, 0x6a2a8a, 0xd8641e, 0x8fa6b8, 0xff4fd8, 0x7cff3a];
export const RIMS = [0xb9bdc6, 0x1a1a1e, 0xd4a537, 0x2ee6d0, 0xc81e1e];
export const NEONS = [null, 0xff3fd2, 0x2ee6d0, 0x3a7bff, 0x7cff3a, 0xffb020];
export const hexCss = (c) => "#" + c.toString(16).padStart(6, "0");

export const DEFAULT_CFG = {
  quality: "ultra",            // ultra | classic
  bloom: true, motionBlur: true, sunFx: true, ao: true, refl: true, film: true,
  shadows: "normal",           // off | normal | high
  carModel: "new",             // your Ayan GT: new (made in Blender) | classic (built in code)
  charModel: "base",           // people: base (the free fitted MakeHuman body with sliders, the default) | new (realistic, made in Blender) | classic (built in code)
  resScale: "auto",            // auto | 1 | 0.75 | 0.5
  fov: 0,                      // degrees added to every camera
  speedFx: true,               // FOV kick, speed vignette, colour fringe
  shake: true,
  units: "kmh",                // kmh | mph
  timeFlow: 1,                 // 0 frozen, 0.5 slow, 1 normal, 3 fast
  minimap: true, clock: true, camChip: true, hints: true, perfHud: true,
  autoAim: false,              // lock onto targets when you fire / swing (off: free aim)
  mouseCam: true,              // click the game to capture the mouse and look around with it
  sens: 1,                     // mouse-look sensitivity
  aimSens: 0.72,               // while aiming (RMB) / scoped, relative to the look speed
  carSens: 1,                  // camera speed in vehicles
  steerSens: 1,                // mouse steering speed
  driveMouse: "camera",        // driving / flying: mouse moves the camera (hold LMB to steer) or steers (hold LMB for camera)
  invertY: false,
  binds: null,                 // custom keys (null = defaults)
  // audio (Settings > Audio): volumes 0..1, music mode always | vehicle | off, radio station index
  volMaster: 0.8, volMusic: 0.6, volSfx: 0.9, volVeh: 0.3, volEnv: 0.75, volUi: 0.7,
  musicMode: "always", station: 0, radioOff: false, radioHud: true, chaseMusic: true, bgMute: true,
  ver: 6,
};
// bring settings saved by an older version up to date (called on load, before they're merged over DEFAULT_CFG)
export function migrateCfg(sv) {
  if (!sv.ver || sv.ver < 2) { sv.autoAim = false; sv.ver = 2; }   // new default: free aim
  if (sv.ver < 3) {   // stage 18.2 put DRIFT FM, DISTRICT BEATS and OVERDRIVE RADIO first: keep the station you had
    sv.station = [0, 3, 4, 1, 5, 6][sv.station | 0] ?? 0; sv.ver = 3;
  }
  if (sv.ver < 4) {   // vehicle sound now starts at 30%: a save still on the old default (85%) moves to it, a changed one is kept
    if (sv.volVeh == null || Math.abs(sv.volVeh - 0.85) < 0.001) sv.volVeh = 0.3;
    sv.ver = 4;
  }
  if (sv.ver < 5) {   // F now gets you in and out of vehicles, E is "use" and the kick key moved to X: saved keys still on the old defaults move with them
    if (sv.binds) { if (sv.binds.enter === "KeyE") delete sv.binds.enter; if (sv.binds.attack === "KeyF") delete sv.binds.attack; }
    sv.ver = 5;
  }
  if (sv.ver < 6) {   // BASE (the free fitted body) is the default character model now: a save still on the old default moves to it
    if (!sv.charModel || sv.charModel === "new") sv.charModel = "base";
    sv.ver = 6;
  }
  return sv;
}
export const DEFAULT_LOOK = { skin: 0xd9a878, hair: 0x20242c, top: 0x002a5c, bot: 0x2b3a55, shoe: 0xe8e8ea, style: "short", shades: false, back: "UNIVERSITY\nOF TORONTO",
  facial: "none", eyes: 0x3b2a1a, hat: "none", hatCol: 0x1d1d22,
  gender: "m", topType: "tee", jacket: 0x1d1d22, botType: "pants", shoeType: "sneakers", build: "skinny",
  mh: { mus: 0.5, fat: 0.45 } };   // BASE body: a regular build (the rest of the BASE look comes from base-body.js mhLook)
export const LOOK_SWATCH = {
  skin: [0xf3d2b3, 0xe8bc96, 0xd9a878, 0xc68e62, 0x8d5a3b, 0x5c3a24],
  hair: [0x0d0d0f, 0x20242c, 0x5a3a22, 0xb88a4a, 0xe3c27a, 0xb03a2e, 0x8a8f99, 0x2f6fd8],
  top: [0x002a5c, 0xffffff, 0x1d1d22, 0x8a1c2b, 0x1f6f4a, 0xe0a321, 0x6a3fb5, 0xd94f2b, 0x2f8fd8, 0xff4fd8],
  bot: [0x2b3a55, 0x1d1d22, 0x3b3f4a, 0x6b5a45, 0xc9b28a, 0x7a2a2a, 0xe8e8ea],
  shoe: [0xe8e8ea, 0x1d1d22, 0xb03a2e, 0x2f6fd8, 0xe0a321, 0x6b4a2b],
  eyes: [0x3b2a1a, 0x1a1410, 0x2f6fd8, 0x3d7a4f, 0x8a8f99, 0x6b4a2b],
  hatCol: [0x1d1d22, 0xb03a2e, 0x2f6fd8, 0xe8e8ea, 0x2c8a5a, 0xe0a321],
  jacket: [0x1d1d22, 0x5a3a22, 0x2b3a55, 0x3f4a2e, 0x8a1c2b, 0xc9b28a, 0xe8e8ea, 0x2f6fd8],
};
// rebindable keys: [id, what it does, default key]
export const BIND_DEFS = [
  ["fwd", "Forward · throttle", "KeyW"], ["back", "Back · brake / reverse", "KeyS"], ["left", "Left", "KeyA"], ["right", "Right", "KeyD"],
  ["jump", "Dodge · handbrake · climb · parachute", "Space"], ["shift", "Sprint · nitro · descend", "ShiftLeft"],
  ["enter", "Get in / out of a vehicle · jump out (hold: ride with a friend)", "KeyF"], ["use", "Use: shops, the look shop, lifts, wrestlers", "KeyE"], ["attack", "Fire · kick (fists) · bat swing", "KeyX"], ["cycle", "Next weapon", "KeyQ"],
  ["wheel", "Weapon wheel (hold)", "Tab"], ["camera", "Camera view", "KeyV"], ["lookback", "Crouch / prone on foot · look behind (hold) in a vehicle", "KeyC"],
  ["freecam", "Free camera", "F2"], ["map", "Full map", "KeyM"], ["reset", "Reload (racing: back on track)", "KeyR"], ["time", "Fast-forward time (hold)", "KeyT"],
  ["rain", "Toggle rain", "KeyY"], ["radio", "Next radio station (SHIFT: previous)", "KeyN"], ["horn", "Horn (hold, in a car)", "KeyH"], ["graphics", "Graphics mode", "KeyG"], ["race", "Start / join a street race", "Enter"], ["quit", "Leave the race", "Backspace"],
];
// little white silhouettes for the weapon HUD (64×26)
export function weaponIcon(id) {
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
export const BIND_LABEL = Object.fromEntries(BIND_DEFS.map(([id, d]) => [id, d]));
export const DEFAULT_BINDS = Object.fromEntries(BIND_DEFS.map(([id, , k]) => [id, k]));
export function keyLabel(code) {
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
export function buildRemap(binds) {
  const map = new Map(), cur = new Set(BIND_DEFS.map(([id, , def]) => binds[id] || def));   // keys added after you saved yours keep their default
  for (const [id, , def] of BIND_DEFS) { const k = binds[id] || def; if (k !== def) map.set(k, def); }
  for (const [id, , def] of BIND_DEFS) if (!cur.has(def) && !map.has(def)) map.set(def, "");
  if (binds.shift !== "ShiftLeft" && !cur.has("ShiftRight")) map.set("ShiftRight", "");
  return map;
}

// the Controls tabs: rows are [keys, description]; keys as an array of bind ids are clickable to change
export const CONTROLS = [
  ["On foot", [
    [["fwd", "left", "back", "right"], "Walk · turn (arrow keys work too)"],
    [["enter"], "Get in a car · steal one from traffic or a parked one"],
    [["enter"], "Online, next to a friend's car or helicopter: tap to take it (they're pulled out), hold to ride along as a passenger; again to get out"],
    [["use"], "Use: the look shop, the 3INCH PUNISHER gun shop, rooftop lifts, challenge a wrestler"],
    [["shift"], "Sprint (hold; uses stamina: the yellow bar under your health)"],
    [["jump"], "Jump"],
    ["SHIFT ×2", "Dash: double-tap sprint for a quick burst (slips punches)"],
    [["lookback"], "Crouch (again to stand): slower and lower, harder to hit, steadier aim; hold sprint while moving to get up and run"],
    ["SHIFT + C", "Lie prone (again to stand): crawl, shoot along the ground, a small target; jump gets you back up"],
    ["Mouse", "Orbit the camera (click the game to capture the mouse, Esc releases it)"],
  ]],
  ["Fighting", [
    ["LMB", "Fists: keep pressing for jab → cross → hook → uppercut (auto-aim on: steps in to the nearest opponent)"],
    ["RMB + LMB", "Fists: heavy punch out of your guard (breaks a raised guard, leaves you open a moment)"],
    [["attack"], "Fists: kick (middle mouse button too); kick again quickly for a roundhouse that breaks a guard"],
    ["RMB (hold)", "Fists / bat: block (punches land on your guard and stagger them)"],
    [["attack"], "Guns: fire (same as LMB) · bat: swing"],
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
    [["radio"], "Next radio station (SHIFT + it: previous). Volumes and stations: Settings → Audio"],
    [["horn"], "Horn (hold)"],
  ]],
  ["Helicopter", [
    [["enter"], "Board at a helipad (H on the map, east of where you start)"],
    [["fwd", "back"], "Fly forward / back"],
    [["left", "right"], "Turn"],
    ["Shift + A / D", "Sharp turn: the tail rotor swings the tail round (about twice as fast; you keep your height)"],
    [["jump", "shift"], "Climb / descend"],
    ["LMB / F", "Fire the helicopter weapon: MINIGUN or HOMING MISSILES (TAB, Q, wheel or 1 / 2 to switch)"],
    ["Missiles", "Hold the crosshair on a car or person: orange ring = locking, red = locked, then fire"],
    ["Mouse flying", "Settings → mouse steers the vehicle: the mouse turns and pitches the helicopter"],
    [["enter"], "In the air: jump out, then the dodge key opens your parachute (move keys steer)"],
  ]],
  ["Skydiving", [
    [["shift"], "Dive head-down: much faster fall (up to ~300 km/h)"],
    [["shift", "fwd"], "Track: dive forward and glide across the city"],
    [["back"], "Flare: spread out and fall slower"],
    [["left", "right"], "Steer on your belly · turn under the canopy"],
    [["jump"], "Open the parachute (it opens by itself if you leave it late) · again to cut it away"],
    ["Landing", "Land while moving and you roll; hitting the ground at full fall speed without a parachute is fatal"],
  ]],
  ["Camera", [
    [["camera"], "Near · medium · far · first person"],
    [["lookback"], "In a vehicle: look behind you (hold)"],
    ["RMB (sniper)", "Scope in; mouse wheel or [ / ] zooms"],
    [["freecam"], "Free camera: move keys fly, mouse (or LMB-drag) looks, Q/E or wheel height, Z/C zoom, SHIFT fast"],
    [["map"], "Full city map (wheel zooms, drag pans). Click a spot to set a waypoint: the minimap shows the route along the roads. Click it again or right-click to remove it"],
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
  ["Minigames", [
    ["Starts", "Coloured rings on the minimap and map (GPS: Activities). Walk or drive into one"],
    [["race"], "In a start ring: open it (solo, or friends online get 15 s to join by walking in) · press again to start now · at the results: play again"],
    [["quit"], "Quit or leave a minigame. Your health, weapons and car are put back afterwards"],
    ["MANHUNT", "Central Plaza. With friends: one fugitive with a 20 s head start, hunters get a rough circle every 30 s, catch within 4 m, survive 5:00; roles rotate. Solo: the police hunt you (2 to 4 stars) for 3:00"],
    ["HELI RACES", "Three routes from heliport aprons: SKYLINE SLALOM, HELIPAD HOP, RING ROAD RUSH. You get a race helicopter; fly the glowing rings in order (the faint one is next after). First through the last ring wins; solo is a time trial with your best time saved. Heli guns off"],
    ["OBSTACLE COURSE", "A sky course over the STUNT PARK: walk in and press ENTER. Stepping stones, a narrow walkway, a ramp, two red rotating barriers (jump them or time them), a sliding platform, a wall to climb (SPACE at the wall), a lift, the finish. Fall off and you are back on your last checkpoint. First to the finish wins; solo is a time trial with your best time saved"],
    ["ZOMBIE SURVIVAL", "The FREIGHT YARD: walk into the left start and press ENTER (the right one is ENDLESS). Fog, barricades, burnt-out cars, flickering lights. Waves of zombies come in from the edges: walkers, fast runners from wave 2, big brutes from wave 3. You get a pistol, SMG, shotgun and bat; health and ammo pickups in the yard and a breather between waves. Survive 5 waves to win (ENDLESS: as long as you can). Down or out of the yard for 10 s and you are out. 1 to 4 players, police off"],
    ["PROTECT THE VIP", "THE COURTS (Midtown): walk in and press ENTER. A VIP in a white suit stands behind sandbags with a health bar over their head. Waves of brawlers and gunmen come from the edges, some after you, some after the VIP. You get a pistol, SMG, rifle and bat, pickups and a breather between waves. Hold all 4 waves with the VIP alive to win; the VIP going down loses it for everyone. 1 to 4 players, police off"],
    ["BATTLE ROYALE", "GAS STATION (east side): walk in and press ENTER. Everyone drops at their own spot in a big circle with fists, a pistol, an SMG and some armour; crates around the circle hold rifles, shotguns, a sniper, armour and health. AI rivals with guns fill the field up to 6. The circle shrinks in steps over about 6 minutes and hurts more each step if you are outside it. One life, no respawn; the last one standing wins. 1 to 6 players, friendly fire on, police off"],
    ["POLICE VS ROBBERS", "PRECINCT STREET (east side of the precinct): press ENTER, friends walk in, E picks COP or ROBBER. 1 cop vs 1 to 3 robbers or 2 vs 2. Cops get the uniform, a cruiser with lights and siren, a pistol and a shotgun, and wait out a 10 s head start. Robbers get a getaway car and a pistol: pick up the marked package, the store loot or the marked car, then reach the escape point (both on the map). A cop next to a stopped robber for 2 s arrests them; E surrenders. Any robber escaping wins; arresting them all or lasting 6:00 wins for the cops. Solo: you rob and the regular police chase you"],
    ["THE MERIDIAN JOB", "MERIDIAN TRUST bank (Downtown): stand in the getaway lot and press ENTER, solo or a crew of up to 4 (no friendly fire). Go in past the teller counter and stand at the vault door while the drill runs. When it opens the alarm goes off and the police come. Walk over the loot bags in the vault (2 each), drive them to the safe spot on your map, then wait there to finish. $750 a bag for each of you. Fails if everyone is out, every bag is lost, or 8:00 runs out"],
    ["TANK BATTLE", "TANK YARD at the docks (next to the FREIGHT YARD): stand by the yard's south gate and press ENTER, solo practice or up to 4. Everyone gets a tank inside the green wall. Aim with the mouse, fire with the left button (the cannon reloads). Knock out a tank for a point: first to 5 wins, or the most when 5:00 runs out; you get a new tank a few seconds after yours goes. Solo: knock out the AI tank 3 times with 3 tanks in 4:00. Leaving the wall damages your tank"],
    ["TANKS IN FREE ROAM", "Three tanks stand in the TANK YARD: walk up and press F to get in. W/S drive, A/D steer (it turns on the spot when stopped), the turret follows your aim, left button fires the cannon. Heavy armour: three direct hits knock one out. Taking one draws a little police interest, firing the cannon a lot. A taken tank's bay refills later"],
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

export const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newRoomCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
export const inviteLink = (room) => { try { const u = new URL(window.location.href); u.search = ""; u.hash = ""; u.searchParams.set("room", room); return u.toString(); } catch (e) { return ""; } };
export const cleanName = (v) => v.replace(/[^\w .\-]/g, "");
export const inputStyle = {
  background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 9, color: "#fff",
  padding: "8px 11px", fontSize: 13, outline: "none", fontFamily: "inherit",
};
