// Stage 18.3 HUD redesign (headless, real game code):
//  - on foot: no speed cluster, the weapon card shows, wanted stars are hidden while you're clean;
//  - wanted stars are drawn (filled ones = your level) and show as soon as you're wanted;
//  - health shows its number, armour only when you have some, stamina only on foot while it's spent;
//  - the weapon card shows the ammo (amber when low, red when empty) and a reload bar that fills;
//  - prompts show as a key cap and a label, and the plain text the game writes is unchanged;
//  - driving: the speed cluster shows, the gear climbs as you speed up, R when rolling backwards,
//    the rev bar moves, and the engine sound is in the same gear as the HUD;
//  - fists in a car hide the weapon card; a helicopter shows its altitude where the gear goes;
//  - the minimap's N sits on the rim and turns with the map (top when you head north, right when you head east... in map terms);
//  - the wasted / busted screen hides the corners;
//  - the React HUD renders (server render through Vite) with every redesigned piece in it.
// Exit code 1 on any failure.   npm run check:hud
import { bootGame } from "./headless.mjs";
import { FakeCtx, REC } from "./fake-audio.mjs";
import { MM_PX, MM_SIZE } from "../src/ui/hudTheme.js";

let t = 0, fails = 0;
performance.now = () => 1e6 + t * 1000;
const m = await bootGame();
{   // stage 27 new map: drive from a long straight street (the start's road ends at a crossing after 115 m)
  const { NEWMAP } = await import("../src/game/map-mode.js");
  if (NEWMAP) { const S = (await import("./test-spots.mjs")).straightLane(250), c = m["04"].ownCar; c.pos.set(S.x, S.y, S.z); c.heading = S.h; c.group.position.copy(c.pos); }
}
globalThis.AudioContext = FakeCtx;
const LST = [];   // the key listeners the audio code registers (sound starts on the first key press)
globalThis.addEventListener = (ev, fn) => LST.push([ev, fn]);
globalThis.removeEventListener = () => {};
const { ui } = await import("../src/game/ctx.js");
const AU = await import("../src/game/37-audio.js");
const GB = await import("../src/game/gearbox.js");
const HD = await import("../src/game/hud-dom.js");
const V = m["04"], P = m["05"], K = m["06"], W = m["11"], L = m["14"], C = m["18"], S = m["35"], DM = m["10"];
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

// plain stand-ins for the HUD elements, so we can read back exactly what the game wrote
const rl = { style: {} };
const el = () => ({ style: {}, dataset: {}, textContent: "", innerHTML: "", parentNode: { style: {} }, querySelector: (q) => (q.includes("rl") ? rl : { style: {} }) });
for (const k of ["starsRef", "wIconRef", "promptRef", "healthWrapRef", "nitroWrapRef", "healthRef", "nitroRef", "hpRef", "armRef", "stamRef", "speedRef", "weapRef",
  "driveRef", "gearRef", "revRef", "hpTxtRef", "armRowRef", "stamRowRef", "promptViewRef"]) ui[k] = { current: el() };
ui.revRef.current.parentNode = { style: {} };
// the minimap: a 2D context that records the text drawn on it and ignores the rest
const texts = [];
const ctx2d = new Proxy({}, { get: (o, k) => (k === "fillText" ? (s, x, y) => texts.push({ s, x, y }) : k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
ui.minimapRef = { current: { width: MM_PX, height: MM_PX, getContext: () => ctx2d } };
ui.cfgRef.current = { ...ui.cfgRef.current, minimap: true };

AU.stopAudio(); AU.init();
for (const [ev, fn] of LST) if (ev === "keydown") fn({ code: "KeyQ", repeat: false, shiftKey: false, target: {}, preventDefault() {} });
if (!(AU.A && AU.A.ctx)) { console.log("FAIL no audio after a key press"); process.exit(1); }
const actx = () => AU.A && AU.A.ctx;
const frame = (dt = 1 / 60) => { t += dt; texts.length = 0; S.step(dt, t); if (actx()) actx().currentTime += dt; AU.updateAudio(dt); };
const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { frame(); if (each) each(i); } };
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100; L.clearPolice && L.clearPolice(); };
const R = (k) => ui[k].current;
const vis = (k) => R(k).style.opacity === "1" && R(k).style.display !== "none";
const golds = (html) => html.split(`fill="${HD.HC.gold}"`).length - 1;   // R25: colours come from the HUD theme
const svgs = (html) => (html.match(/<svg/g) || []).length;

run(1); calm(); run(0.2);

/* 1. on foot */
guard("on foot", () => {
  P.session.mode = "foot"; calm(); C.pl.armor = 0; C.pl.stam = 1; run(0.5);
  if (vis("driveRef")) fail("the speed cluster shows on foot");
  if (R("gearRef").style.display !== "none") fail("a gear shows on foot");
  if (vis("starsRef")) fail("the wanted stars show while you're clean");
  if (svgs(R("starsRef").innerHTML) !== 5 || golds(R("starsRef").innerHTML) !== 0) fail("clean: expected 5 empty stars");
  if (R("wIconRef").style.display !== "flex") fail("the weapon card is hidden on foot");
  if (vis("armRowRef")) fail("the armour row shows with no armour");
  if (vis("stamRowRef")) fail("the stamina row shows with full stamina");
  if (R("hpTxtRef").textContent !== "100") fail(`health reads ${R("hpTxtRef").textContent}, expected 100`);
  if (!fails) ok("on foot: no speed cluster or gear, weapon card on, stars hidden, armour and stamina rows hidden, health 100");
});

/* 2. wanted stars */
guard("stars", () => {
  W.law.stars = 3; W.law.lastSeen = DM.simNow + 1 / 60; W.law.seen = true; frame();
  const h = R("starsRef").innerHTML;
  if (golds(h) !== 3 || svgs(h) !== 5) fail(`3 stars wanted, the HUD shows ${golds(h)} of ${svgs(h)}`);
  else if (!vis("starsRef")) fail("the stars stay hidden while wanted");
  else ok("wanted 3: three filled stars of five, shown");
  calm(); frame();
  if (vis("starsRef")) fail("the stars stay up after the stars are cleared");
});

/* 3. vitals */
guard("vitals", () => {
  C.pl.armor = 60; C.pl.stam = 0.4; C.pl.hp = 37; frame();
  const hp = R("hpTxtRef").textContent;
  C.pl.hp = 100;
  if (hp !== "37") fail(`health number ${hp}, expected 37`);
  if (!vis("armRowRef")) fail("the armour row stays hidden with 60 armour");
  if (R("armRef").style.width !== "60%") fail(`armour bar ${R("armRef").style.width}`);
  if (!vis("stamRowRef")) fail("the stamina row stays hidden while it's spent");
  if (!fails) ok("vitals: health 37 with its number, armour row at 60%, stamina row while it recovers");
  C.pl.armor = 0; C.pl.stam = 1; frame();
});

/* 4. weapon card: ammo, low ammo, reload */
guard("weapon card", () => {
  const wi = C.WEAPONS.findIndex((w) => w.id === "pistol"), w = C.WEAPONS[wi];
  C.pl.wi = wi; C.pl.reloadT = 0; C.pl.inv.pistol.mag = 9; C.pl.inv.pistol.res = 24; frame();
  let h = R("wIconRef").innerHTML;
  if (!h.includes("PISTOL") || !/>9<span[^>]*> \/ 24</.test(h)) fail(`the card doesn't show PISTOL 9 / 24: ${h.slice(0, 300)}`);
  else ok("weapon card: PISTOL 9 / 24");
  C.pl.inv.pistol.mag = 2; frame(); h = R("wIconRef").innerHTML;
  if (!h.includes(HD.HC.warn)) fail("2 rounds left isn't shown as low");
  C.pl.inv.pistol.mag = 0; C.pl.inv.pistol.res = 0; frame(); h = R("wIconRef").innerHTML;
  if (!h.includes(HD.HC.bad)) fail("an empty gun isn't shown red");
  C.pl.inv.pistol.mag = 0; C.pl.inv.pistol.res = 24; C.pl.reloadT = w.reload; frame(); run(w.reload * 0.5);
  h = R("wIconRef").innerHTML;
  const pct = parseInt(rl.style.width, 10);
  if (!h.includes("RELOADING")) fail("the card doesn't say RELOADING");
  else if (!(pct > 30 && pct < 70)) fail(`halfway through a reload the bar is at ${rl.style.width}`);
  else ok(`reload: RELOADING with the bar at ${rl.style.width} halfway through`);
  run(w.reload); h = R("wIconRef").innerHTML;
  if (h.includes("RELOADING") || !/>12</.test(h)) fail("after the reload the card doesn't show a full magazine");
  C.pl.wi = C.WEAPONS.findIndex((x) => x.melee); frame();
});

/* 5. prompts */
guard("prompt", () => {
  const car = V.ownCar;
  P.session.mode = "foot"; car.vel.set(0, 0, 0);
  P.player.pos.set(car.pos.x + Math.cos(car.heading) * 2.2, car.pos.y, car.pos.z - Math.sin(car.heading) * 2.2);
  run(0.3);
  const src = R("promptRef"), view = R("promptViewRef");
  if (!/— GET IN|— STEAL CAR/.test(src.textContent) || src.style.opacity !== "1") fail(`next to a car the prompt text is "${src.textContent}" (${src.style.opacity})`);
  else if (!/class="ddcap">F<\/span>GET IN/.test(view.innerHTML) || view.style.opacity !== "1") fail(`the prompt isn't drawn as a key cap: ${view.innerHTML}`);
  else ok(`prompt: "${src.textContent}" drawn as a key cap and a label`);
  if (HD.promptHtml("ENGINE ON FIRE — E TO BAIL OUT!").includes("ddcap")) fail("a sentence before the dash was drawn as a key");
  if (!HD.promptHtml("C — CLIMB  ·  HOLD S + C — CLIMB DOWN").includes('ddcap">C<')) fail("a two-part prompt lost its key cap");
  if (HD.promptHtml("E — RIDE WITH <B>").includes("<B>")) fail("a friend's name isn't escaped in the prompt");
  P.player.pos.x += 40; run(0.3);
  if (view.style.opacity !== "0") fail("the prompt stays up after walking away");
});

/* 6. driving: gear, revs, the engine sound in the same gear */
guard("driving", () => {
  const car = V.ownCar;
  P.session.mode = "drive"; V.set_car(car); car.vel.set(0, 0, 0); run(0.5);
  if (!vis("driveRef")) fail("the speed cluster is hidden while driving");
  if (R("gearRef").textContent !== "1") fail(`standing still the gear reads "${R("gearRef").textContent}"`);
  if (R("wIconRef").style.display !== "none") fail("fists in a car still show the weapon card");
  let maxG = 1, mism = 0, revMax = 0, n = 0;
  K.keys.f = true;
  run(9, () => {
    calm(); n++;
    const g = R("gearRef").textContent;
    maxG = Math.max(maxG, +g || 0);
    revMax = Math.max(revMax, parseInt(R("revRef").style.width, 10) || 0);
    if (String(GB.gb.gear) !== g) mism++;
    else if (AU.audioDebug().gear !== GB.gb.gear) mism++;
  });
  K.keys.f = false;
  const kmh = Math.round(car.vel.length() * 3.6);
  if (maxG < 3) fail(`flat out for 9 s (${kmh} km/h) the gear only reached ${maxG}`);
  else if (mism > 0) fail(`the HUD gear and the engine sound's gear differed on ${mism} of ${n} frames`);
  else if (revMax < 70) fail(`the rev bar peaked at ${revMax}%`);
  else ok(`driving: gear climbed to ${maxG} by ${kmh} km/h, the engine sound in the same gear every frame, revs up to ${revMax}%`);
  // backwards
  car.vel.set(0, 0, 0); run(0.3);
  K.keys.b = true; run(2.5, calm); const g = R("gearRef").textContent; K.keys.b = false;
  if (g !== "R") fail(`rolling backwards the gear reads "${g}"`);
  else ok("reversing: R");
  car.vel.set(0, 0, 0); run(0.3);
});

/* 7. a gun up in a car shows the card; the wasted screen hides the corners */
guard("adapts", () => {
  C.pl.wi = C.WEAPONS.findIndex((x) => x.id === "pistol"); C.pl.inv.pistol.mag = 12; frame();
  if (R("wIconRef").style.display !== "flex") fail("a pistol up in a car doesn't show the weapon card");
  L.set_overlayT(2); frame();
  const hid = R("driveRef").style.opacity === "0" && R("wIconRef").style.display === "none";
  L.set_overlayT(0); frame();
  if (!hid) fail("the wasted / busted screen leaves the speed cluster or weapon card up");
  else ok("adapts: a pistol in the car shows the card, the wasted screen hides the corners");
  C.pl.wi = C.WEAPONS.findIndex((x) => x.melee); frame();
});

/* 8. helicopter: altitude where the gear goes */
guard("helicopter", () => {
  const h = V.vehicles.find((v) => v.isHeli && !v.wreck && v.kind !== "police");
  if (!h) { ok("helicopter: none parked in this city, skipped"); return; }
  V.set_car(h); P.session.mode = "drive"; frame();
  const g = R("gearRef").textContent;
  if (!/^ALT \d+$/.test(g)) fail(`in a helicopter the gear spot reads "${g}"`);
  else ok(`helicopter: "${g}"`);
  V.set_car(V.ownCar); frame();
});

/* 8b. the minimap is much bigger (R25, Sir Dec 15: "make the minimap much larger"; was 214 px, before that 184),
   and shrinks on short or narrow windows so it stays clear of the panels above it and fits a phone */
guard("minimap size", () => {
  const big = MM_SIZE.match(/min\((\d+)px,\s*(\d+)vh(?:,\s*(\d+)vw)?\)/);
  if (!big) { fail(`minimap size isn't a min(px, vh[, vw]): ${MM_SIZE}`); return; }
  const px = +big[1], vh = +big[2], vw = big[3] ? +big[3] : 100, grow = px / 214 - 1;
  if (grow < 0.45) fail(`minimap is ${px} px, only ${(grow * 100).toFixed(0)}% bigger than the old 214`);
  else if (Math.abs(MM_PX - (px - 4)) > 1) fail(`canvas buffer ${MM_PX} doesn't match the ${px} px box`);
  else {
    // the left column (vitals 14..~56, minimap from 60, GPS strip above it ~40 tall) must leave the top 40% free
    const bad = [540, 600, 720, 900, 1080, 1440].filter((h) => 60 + Math.min(px, (vh / 100) * h) + 8 + 40 > 0.6 * h);
    // and on a 360 px wide phone it must leave room beside it (left 20 + box <= 60% of the width)
    const narrow = 20 + Math.min(px, (vw / 100) * 360) > 0.6 * 360;
    if (bad.length) fail(`minimap + GPS strip reach too high on ${bad.join(", ")} px tall windows`);
    else if (narrow) fail(`minimap takes most of a 360 px wide screen`);
    else ok(`minimap: ${px} px (+${(grow * 100).toFixed(0)}% vs 214), shrinks below ${Math.ceil(px / (vh / 100))} px tall windows, clear of the top on 540 to 1440 px screens`);
  }
});

/* 9. the minimap's N */
guard("minimap N", () => {
  const car = V.ownCar; P.session.mode = "drive"; V.set_car(car); car.vel.set(0, 0, 0);
  const at = (hd) => { car.heading = hd; car.group.rotation.y = hd; run(0.6); frame(); return texts.find((x) => x.s === "N"); };
  const n0 = at(0), n1 = at(Math.PI / 2);
  if (!n0 || !n1) { fail("no N drawn on the minimap"); return; }
  const C = MM_PX / 2, r0 = Math.hypot(n0.x - C, n0.y - C - 0.5), r1 = Math.hypot(n1.x - C, n1.y - C - 0.5);
  if (Math.abs(r0 - (C - 11)) > 3 || Math.abs(r1 - (C - 11)) > 3) fail(`the N is off the rim (radius ${r0.toFixed(1)}, ${r1.toFixed(1)})`);
  else if (!(n0.y < 30)) fail(`heading north the N isn't at the top (${n0.x.toFixed(0)}, ${n0.y.toFixed(0)})`);
  else if (!(n1.x > MM_PX - 30)) fail(`heading the other way round the N didn't turn (${n1.x.toFixed(0)}, ${n1.y.toFixed(0)})`);
  else ok(`minimap: N on the rim, top when heading north, turns with the car (${n1.x.toFixed(0)}, ${n1.y.toFixed(0)})`);
  car.heading = 0; car.group.rotation.y = 0;
});

/* 10. the React HUD renders */
await (async () => {
  try {
    const { createServer } = await import("vite");
    const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
    try {
      const React = await import("react");
      const { renderToString } = await import("react-dom/server");
      const { default: DD } = await vite.ssrLoadModule("/src/DriftDistrict.jsx");
      const html = renderToString((React.default || React).createElement(DD));
      const { CrewStatus } = await vite.ssrLoadModule("/src/ui/HudParts.jsx");
      const peers = [100, 84, 55, 14, 2].map((hp, id) => ({ id, hp, name: "Crewmate" + id }));
      peers[0].goal = "SURVIVAL";
      const crewView = members => renderToString(React.createElement(CrewStatus, {
        net: { state: "on", crew: { members }, peers },
      }));
      if (crewView([])) fail("crew status visible when solo");
      const compact = crewView([0, 1, 2, 3]);
      if (!compact.includes("SURVIVAL") || !compact.includes("Crewmate3") || compact.includes("Crewmate4") ||
          (compact.match(/Crewmate/g) || []).length !== 3) fail("crew objective, low health priority, or privacy");
      const want = ["KM/H", "18:18", "CAM", `width="${MM_PX}" height="${MM_PX}"`, MM_SIZE.split(",")[0], "M12 20.5s-7.2", "E — GET IN", "GEAR", "TYRES"];
      const miss = want.filter((w) => !html.includes(w));
      if (miss.length) fail(`the rendered HUD is missing: ${miss.join(", ")}`);
      else ok(`React HUD renders (${(html.length / 1024).toFixed(0)} KB of markup with every redesigned piece)`);
    } finally { await vite.close(); }
  } catch (e) { fail(`React HUD render: ${e.stack || e.message}`); }
})();

if (REC.errors.length) fail(`Web Audio errors: ${REC.errors.slice(0, 3).join("; ")}`);
console.log(fails ? `\n${fails} HUD check(s) failed` : "\nall HUD checks passed");
process.exit(fails ? 1 : 0);
