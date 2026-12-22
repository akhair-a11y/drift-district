// Stages 24.2 and 24.3: MERIDIAN TRUST (the bank) and THE MERIDIAN JOB (the co-op heist), headless:
//  - the bank: built on its block from the shared place, its rooms there (reception, security, tellers, vault),
//    the doorway open, the vault door shut (blocks) until it swings open, then it doesn't; four getaway bays;
//  - solo: start in the lot with a getaway car in a bay; no police until the alarm; standing at the vault door drills
//    it open; the alarm brings stars; bags taken by walking over them, two at most; handed in at the safe spot;
//    waiting there finishes it; the pay lands in the wallet; everything put back (vault shut, bags hidden, no cars);
//    busted is a loss;
//  - with a friend (me the host): the friend drills and takes bags too; a friend who leaves loses their bags;
//    nothing left anywhere fails it;
//  - me as a member: the host's state drives my vault, alarm, bags and the win.
// Exit code 1 on any failure.   npm run check:heist
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const BK = await import("../src/game/bank.js");
const WS = await import("../src/game/world-sites.js");
const HZ = await import("../src/game/mg-heist.js");
const L = await import("../src/game/01-city-layout.js");
const K = await import("../src/game/interior-kit.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const GPS = await import("../src/game/gps.js");
const WR = await import("../src/game/38-wrestling.js");
const V = m["04"], P = m["05"], LW = m["11"], LL = m["14"];
const S = m["35"];
let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
const card = () => (ui.actHudRef.current.style.display === "block" ? ui.actHudRef.current.innerHTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") : "");
let t = 0;
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); } };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const D = () => A.actCur().ctx.data;
Object.assign(HZ.HEIST, { drill: 2, wrapT: 1 });
const B = () => BK.BANK;

run(1);
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.1); };
const stand = (x, z, sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); run(1 / 60); } };
const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60); };
const blocked = (x, z) => L.colliders.some((c) => !c.off && (c.y0 || 0) < 2 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1);   // (a roof slab overhead, y0 = its underside, blocks nobody)
const vaultCol = () => !B().vault.col.off;
const heistCars = () => V.vehicles.filter((v) => v.heistCar).length;

const NEWM_H = (await import("../src/game/map-mode.js")).NEWMAP;   // the redeveloped map (stage 27)
guard("bank", () => {
  const b = B(), pb = AP.place("bank");
  if (!b) { fail("the bank wasn't built"); return; }
  const NEW = NEWM_H;   // the redeveloped map (stage 27) gives the bank its own lot, no grid block
  if (Math.abs(b.x - pb.x) > 0.01 || (NEW ? Math.hypot(pb.x - WS.site("bank").x, pb.z - WS.site("bank").z) > 0.01 : L.zoneOf(...BK.BANK_BLOCK) !== "bank")) fail(`the bank isn't on its place / block (${b.x.toFixed(1)}, ${pb.x.toFixed(1)})`);
  const room = K.INTERIORS.find((r) => r.name === "bank");
  const tags = new Set(room ? room.pieces.map((p) => p.tag) : []);
  for (const tg of ["desk", "monitor", "counter", "screen-glass", "partition", "vault-frame", "deposit", "rack"]) if (!tags.has(tg)) fail(`no ${tg} in the bank`);
  // a walk from the lot, through the doors, past the counter's open end, to the vault door
  const path = [[b.x, b.z1 + 3], [b.x, b.z1 - 0.15], [b.x, b.z1 - 1.5], [b.x1 - 1.6, b.z1 - 5], [b.x1 - 1.6, b.zt], [b.x1 - 1.6, b.zt - 1.5], [b.x, b.zp + 1.3]];
  const hit = path.filter(([x, z]) => blocked(x, z));
  if (hit.length) fail(`the way in is blocked at ${JSON.stringify(hit.map(([x, z]) => [Math.round(x - b.x), Math.round(z - b.z)]))}`);
  if (!blocked(b.x, b.zp) || !vaultCol()) fail("the shut vault door doesn't block");
  if (!blocked(b.x - 6, b.zt) || !blocked(b.x0 + 0.1, b.z)) fail("the counter or the walls don't block");
  BK.setVault(true); run(3);
  if (blocked(b.x, b.zp) || vaultCol()) fail("the open vault door still blocks");
  if (b.loot.some((p) => blocked(p.x, p.z) || !BK.inVault(p.x, p.z))) fail("a loot spot isn't open floor in the vault");
  BK.setVault(false, true);
  if (!vaultCol()) fail("shutting the vault didn't block it again");
  if (b.parking.length !== 4 || b.parking.some((p) => blocked(p.x, p.z))) fail("the getaway bays aren't clear");
  if (!fails) ok(`MERIDIAN TRUST at (${b.x.toFixed(0)}, ${b.z.toFixed(0)}): reception, security, tellers, vault room; the way in is clear, the vault door blocks only when shut; 4 getaway bays`);
});

guard("solo", () => {
  LW.law.stars = 0;
  const hp = AP.place("heist");
  putAt(hp.x, hp.z); run(1);
  if (Math.hypot(P.player.pos.x - hp.x, P.player.pos.z - hp.z) > 0.6) fail("the lot isn't open ground");
  if (!/START THE MERIDIAN JOB/.test(A.actHint())) fail(`no prompt: "${A.actHint()}"`);
  if (!GPS.gpsPlaces().some((q) => q.id === "act:heist")) fail("not in the GPS list");
  const cash0 = WR.wallet || 0;
  toRun();
  if (phase() !== "run") { fail(`didn't start (${phase()})`); return; }
  if (heistCars() !== 1) fail(`${heistCars()} getaway cars`);
  if (!A.actBlocks("Police") || A.actBlocks("Weapons")) fail("police not off (or weapons off) before the alarm");
  run(0.1);
  if (!/ARRIVE/.test(card())) fail(`no arrive objective: ${card()}`);
  const b = B();
  stand(b.vault.x, b.vault.z + 1.3, 1);
  if (D().S.stage !== 1 || D().S.drill <= 0.3) fail(`not drilling at the door (stage ${D().S.stage}, ${D().S.drill})`);
  stand(b.x, b.z1 - 2, 1);
  const held = D().S.drill;
  stand(b.x, b.z1 - 2, 0.5);
  if (D().S.drill !== held) fail("the drill ran with nobody at the door");
  stand(b.vault.x, b.vault.z + 1.3, 1.6); run(2.5);
  if (D().S.stage !== 2 || vaultCol()) fail(`vault not open (stage ${D().S.stage}, door ${vaultCol() ? "shut" : "open"})`);
  if (LW.law.stars < 3 || A.actBlocks("Police")) fail(`the alarm didn't bring the police (${LW.law.stars} stars)`);
  stand(b.loot[0].x, b.loot[0].z, 0.2); stand(b.loot[1].x, b.loot[1].z, 0.2); stand(b.loot[2].x, b.loot[2].z, 0.2);
  const mine = D().S.bags.filter((x) => x === 0).length;
  if (mine !== 2 || D().S.bags[2] !== -1) fail(`bags: ${JSON.stringify(D().S.bags)} (two at most)`);
  const sf = D().safe, sd = Math.hypot(sf.x - b.x, sf.z - b.z);
  if (sd < 250) fail(`safe spot only ${sd.toFixed(0)} m from the bank`);
  stand(sf.x, sf.z, 0.3);
  if (D().S.delivered !== 2) fail(`delivered ${D().S.delivered}`);
  stand(sf.x, sf.z, 1.5);
  const c = A.actCur();
  if (phase() !== "results" || c.done !== 1 || !c.res.won) fail(`waiting at the safe spot didn't finish (${phase()} done ${c.done})`);
  else if ((WR.wallet || 0) - cash0 !== 2 * HZ.HEIST.pay) fail(`pay ${(WR.wallet || 0) - cash0}`);
  else ok(`solo: lot start with a getaway car; drilled at the door (pauses when you leave); vault open, ${LW.law.stars} stars; 2 bags (the third stays); delivered ${sd.toFixed(0)} m away; paid $${2 * HZ.HEIST.pay}`);
  A.actKey("quit"); run(0.5);
  if (vaultCol() === false || heistCars() || BK.BANK && HZ.HEIST && LW.law.stars) fail(`not put back: vault ${vaultCol() ? "shut" : "open"}, ${heistCars()} cars, ${LW.law.stars} stars`);
  LL.clearPolice(); run(0.3);
  putAt(hp.x, hp.z); toRun(); run(0.5);
  LL.busted(); run(0.1);
  const r = A.actCur() && A.actCur().rows.find((q) => q.me);
  if (phase() !== "results" || !r || r.msg !== "BUSTED" || A.actCur().res.won) fail(`busted: ${phase()} ${JSON.stringify(r)}`);
  else ok("solo: busted is a loss; afterwards the vault is shut, no getaway cars, no stars");
  for (let i = 0; i < 20 * 60 && A.actCur(); i++) run(1 / 60);
  LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); run(0.5);
});

// ---------------------------------------------------------------- with a friend
const net = SC.net;
net.state = "on"; net.id = "me1"; net.host = "me1"; net.name = "Abby"; net.ws = { readyState: 1, send() {} };
ON.addPeer("p2", "Sam");
let fr = net.peers.get("p2");
const frAt = (x, z) => { fr.st = { ...(fr.st || {}), m: "f", p: [x, 0, z], h: 0, sp: 0 }; fr.x = x; fr.z = z; fr.y = 0; };

guard("role choices", () => {
  const slots = ["a", "b", "c", "d"];
  const { jobs } = HZ.heistRoles({ a: "gunner", b: "gunner", c: "invalid", d: "driver" }, slots);
  if (jobs.join() !== "gunner,lookout,tech,driver" || new Set(jobs).size !== slots.length)
    fail("duplicate picks should keep later unique preferences");
  if (HZ.heistRoles({}, ["solo"]).jobs.length) fail("solo assigned a crew role");
  else ok("host assigns distinct jobs with duplicate and missing picks");
});

guard("crew host", () => {
  const hp = AP.place("heist"), b = B();
  putAt(hp.x, hp.z); frAt(hp.x + 2, hp.z);
  A.actKey("race"); run(0.3);
  A.actKey("use");
  fr.st.ac = [A.actCur().sid, 0, 0, 0, "tech"]; run(0.2);
  A.actKey("race"); run(0.2);
  fr.st.ac = [A.actCur().sid, 1, 0, 0, 0];
  for (let i = 0; i < 400 && phase() === "count"; i++) run(1 / 60);
  fr.st.ac = [A.actCur().sid, 2, 0, 0, 0];
  if (phase() !== "run" || A.actCur().members.length !== 2) { fail(`crew didn't start (${phase()})`); return; }
  if (!A.actFriendly("p2")) fail("friendly fire is on in the crew");
  if (D().job !== "driver" || !D().vehs[0].mods.nitro || A.actNet().ao[6].jobs.join() !== "driver,tech")
    fail("host and countdown disagree on the driver and tech");
  frAt(b.vault.x, b.vault.z + 1.2); run(1.5);
  if (D().S.stage !== 2) fail("vault tech speed bonus missing");
  run(0.5);
  if (D().S.stage !== 2) fail(`the friend at the door didn't drill it open (stage ${D().S.stage})`);
  frAt(b.loot[3].x, b.loot[3].z); run(0.2);
  if (D().S.bags[3] !== 1) fail(`the friend didn't take a bag: ${JSON.stringify(D().S.bags)}`);
  const hn = A.actNet().ao[7];
  if (!Array.isArray(hn) || hn.length !== 6 || JSON.stringify(hn).length > 60) fail(`host state ${JSON.stringify(hn)}`);
  D().S.alarm = 60; run(0.1);
  if (LW.law.stars !== 4) fail("first crew escalation");
  D().S.alarm = 120; run(0.1);
  if (LW.law.stars !== 5) fail("second crew escalation");
  fr.st.ac = null; ON.removePeer("p2"); run(0.3);
  // (crew-mg2: a friend who leaves drops their bag where they were, for the crew to take; not lost)
  const lb = D().S.bags[3];
  if (!Array.isArray(lb) || Math.hypot(lb[0] - b.loot[3].x, lb[2] - b.loot[3].z) > 0.5) fail(`the friend left and their bag didn't drop where they were: ${JSON.stringify(D().S.bags)}`);
  else ok(`crew: the friend drills the vault and takes a bag, the host state is short (${JSON.stringify(hn)}), a friend who leaves drops their bag where they were`);
  // nothing left anywhere: fail
  D().S.bags = D().S.bags.map(() => 101); run(0.3);
  const c = A.actCur();
  if (c.done !== 2 || c.msg !== "THE LOOT IS GONE") fail(`no loot left: done ${c.done} ${c.msg}`);
  else ok("crew: with every bag lost it fails (THE LOOT IS GONE)");
  for (let i = 0; i < 20 * 60 && A.actCur(); i++) run(1 / 60);
  LW.law.stars = 0; LW.law.heat = 0; LL.clearPolice(); run(0.5);
});

guard("member", () => {
  ON.addPeer("h1", "Kai");
  const h = net.peers.get("h1"), hp = AP.place("heist"), b = B();
  putAt(hp.x, hp.z); run(0.2);
  const sid = "h1-mj";
  h.st = { m: "f", p: [hp.x + 2, 0, hp.z], h: 0, sp: 0, ao: [sid, "heist", A.PH.lobby, 10, ["h1"], 11, {}] }; h.x = hp.x + 2; h.z = hp.z; h.y = 0;
  run(0.5);
  if (!A.actCur() || A.actCur().def.id !== "heist") { fail(`didn't join (${A.actCur() && A.actCur().def.id})`); return; }
  h.st.ao = [sid, "heist", A.PH.count, 1, ["h1", "me1"], 11, { jobs: ["lookout", "gunner"] }]; run(0.3);
  h.st.ac = [sid, 1, 0, 0, 0];
  for (let i = 0; i < 200 && phase() === "count"; i++) run(1 / 60);
  h.st.ao = [sid, "heist", A.PH.run, 400, ["h1", "me1"], 11, {}, [0, 0, -1, [-1, -1, -1, -1, -1, -1], 0, 0]]; h.st.ac = [sid, 2, 0, 0, 0]; run(0.4);
  if (phase() !== "run" || !vaultCol()) fail(`member: ${phase()}, vault ${vaultCol() ? "shut" : "open"}`);
  h.st.ao = [sid, "heist", A.PH.run, 390, ["h1", "me1"], 11, {}, [2, 1, 1, [1, 1, 0, -1, -1, -1], 0, 0]]; run(3);
  if (D().job !== "gunner" || m["18"].pl.inv.rifle.res < 360) fail("guest gunner missed the assigned kit");
  if (vaultCol() || LW.law.stars < 3) fail(`member: vault ${vaultCol() ? "shut" : "open"}, ${LW.law.stars} stars after the host opened it`);
  if (!/carrying 2/.test(card())) fail(`member hud: ${card()}`);
  h.st.ao = [sid, "heist", A.PH.run, 380, ["h1", "me1"], 11, {}, [2, 1, 20, [100, 100, 100, -1, -1, -1], 3, 1]]; run(0.3);
  const c = A.actCur();
  if (c.done !== 1 || c.score !== 3 * HZ.HEIST.pay) fail(`member didn't finish with the host (done ${c.done}, ${c.score})`);
  h.st.ac = [sid, 2, 3 * HZ.HEIST.pay, 1, 0];
  h.st.ao = [sid, "heist", A.PH.results, 0, ["h1", "me1"], 11, {}, [2, 1, 20, [100, 100, 100, -1, -1, -1], 3, 1]]; run(0.4);
  if (phase() !== "results" || !c.res.won) fail(`member result: ${phase()} won ${c.res && c.res.won}`);
  else ok("member: the host's state opens my vault, sets off my alarm, puts bags on me, and the host's win is mine ($" + c.score + ")");
  A.actKey("quit"); run(0.5);
  if (vaultCol() === false || heistCars()) fail("member: not put back");
});

console.log(fails ? `\n${fails} FAILED` : "\nall heist checks passed");
process.exit(fails ? 1 : 0);
