// crew-mg2 (docs/handoff/crew-mg2.md): the crew rules inside the jobs, for every job left on the old rule, headless with
// the real game and the real worker World in Node (worker-harness):
//  - the host hand-over (adoptHost) for the armored trucks, the jewelry shop and the bank, the contracts, the exports, the
//    store holdups, the hostage rescues, the convoy ambush, the base raid, the lab raids, the turf wars and the heist
//    preps: the leader's game leaves mid-run, my game (the friend's) hosts the run from the last state the old host sent
//    (its enemies where they stood) and the job can still be finished (won, with its loot measured once);
//  - smuggling and cargo drops: the cargo passes on (the old leader's boat or helicopter stays with the cargo for the
//    one who takes over) and the run can be finished;
//  - carried loot: a member who leaves (or is out for good) with bags, cash, product, valuables or a heist bag drops it
//    where they were, as a pickup any crew member takes (E, or walking over a heist bag);
//  - the sea jobs' guard groups keep their roles after a hand-over (the watch posts, hostile or not; the foe boat's crew
//    on its boat);
//  - a returning old host (its game went quiet, the crew moved on) gives way cleanly: its enemies go (yieldHost);
//  - signed in: the member who takes a holdup over takes the lead on the server and its finish pays once.
// Exit code 1 on any failure.   npm run check:crewmg2
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";
import { missionById } from "../src/game/missions/catalogue.js";
import { scaleForCrew } from "../src/game/missions/crew-rules.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const expect = (c, m, info) => (c ? ok(m) : fail(m + (info !== undefined ? ": " + JSON.stringify(info).slice(0, 600) : "")));
const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

const m = await bootGame();
const W = await makeWorld();
const { call, raw, clock, db, world } = W;
const S_ = (sec) => { clock.t += sec * 1000; };
async function account(n) {
  const r = await call("/api/signup", { name: n, password: "long enough 7" });
  const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
  world.wallet.balance(u.id);
  return u;
}
const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
const pay = (def, loot, n) => scaleForCrew(Math.round(Math.min(def.payout.max, def.payout.min + loot)), 0, n).payout;
const CR = await import("../src/game/missions/crew-run.js");

// ---------------------------------------------------------------- the game
const { ui } = await import("../src/game/ctx.js");
const ACC = await import("../src/game/account.js");
const ECO = await import("../src/game/economy.js");
const A = await import("../src/game/activity.js");
const AP = await import("../src/game/activity-places.js");
const O = await import("../src/game/objectives.js");
const SC = await import("../src/game/00-scene.js");
const ON = await import("../src/game/23-online.js");
const EN = await import("../src/game/missions/engine.js");
const V = await import("../src/game/04-vehicles.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const eng = EN.missions, bridge = EN.minigameJobs;
const P = m["05"], LW = m["11"], LL = m["14"], CB = m["18"], S = m["35"];

const el = () => { let h = ""; return { style: {}, dataset: {}, textContent: "", get innerHTML() { return h; }, set innerHTML(v) { h = v; } }; };
ui.objRef = { current: el() }; ui.objCardRef = { current: el() }; ui.objEndRef = { current: el() };
ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() }; ui.msgRef = { current: el() };
const fetchFake = async (url, o) => {
  const path = String(url).replace(/^https?:\/\/[^/]+/, "");
  const res = await raw(path, o && o.body ? JSON.parse(o.body) : undefined);
  return { status: res.status, text: async () => res.text, json: async () => res.json };
};
globalThis.fetch = fetchFake;
const store = new Map();
ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
ECO.configureEconomy({ fetch: fetchFake });
eng.configure({ wall: () => clock.t, storage: null });
bridge.configure({ sleep: () => settle(4), pollTries: 6, leadMs: 1 });
const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
let t = 0;
const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); if (LL.overlayT > 0) LL.set_overlayT(0); if (CB.pl.hp < 50) CB.pl.hp = 100; };
const run = (sec, each) => { for (let i = 0; i < Math.max(1, Math.round(sec * 60)); i++) { if (each) each(); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
const stand = (x, z, sec) => run(sec, () => { P.player.pos.x = x; P.player.pos.z = z; P.player.vel.set(0, 0, 0); });
const hold = (x, z, sec) => { stand(x, z, 0.05); A.actKey("use"); if (sec > 0) stand(x, z, Math.max(0.05, sec - 0.1)); stand(x, z, 0.4); };
const holdV = (v, x, y, z, sec) => run(sec, () => { v.pos.set(x, y ?? v.pos.y, z); v.vel.set(0, 0, 0); v.vy = 0; if (v.group) v.group.position.copy(v.pos); });
const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
const phase = () => (A.actCur() ? A.actCur().phase : "none");
const C = () => A.actCur().ctx;
const D = () => A.actCur().ctx.data;
const flashText = () => String(ui.msgRef.current.textContent || "");
const clone = (o) => JSON.parse(JSON.stringify(o));
const won = () => phase() === "results" && A.actCur().res.won;
A.ACT_CFG.count = 0.4;

run(1); await settle(); run(0.2); await settle(); run(0.2);   // (the mission packs load a moment after start-up)
for (let i = 0, n = -1; i < 60; i++) { run(0.02); await new Promise((r) => setTimeout(r, 30)); if (A.ACT_DEFS.length === n && i > 10) break; n = A.ACT_DEFS.length; }
if (!NEWMAP) { console.log("the jobs are on the redeveloped map only: nothing more to check here"); process.exit(fails ? 1 : 0); }

const net = SC.net;
net.state = "on"; net.host = "h1"; net.name = "Lead"; net.ws = { readyState: 1, send() {} };
const asLeader = () => { net.id = "h1"; for (const id of [...net.peers.keys()]) ON.removePeer(id); };
const asFriend = () => { net.id = "me1"; for (const id of [...net.peers.keys()]) ON.removePeer(id); };
let mate = null;
const mateAt = (x, z, y = 0) => { mate.st = { ...(mate.st || {}), m: "f", p: [x, y, z], h: 0, sp: 0 }; mate.x = x; mate.z = z; mate.y = y; mate.rt = performance.now() / 1000; };
const leave = () => { if (A.actCur()) { A.leave(""); run(0.2); } };
// the leader's game (me, "h1") opens a job's run with the friend "me1" in it
async function leaderStart(id, mateName = "Mate") {
  calm(); asLeader(); leave();
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
  O.objClear();
  const p = AP.place(id);
  if (!p) { fail(`${id}: no place`); return null; }
  ON.addPeer("me1", mateName); mate = net.peers.get("me1"); mateAt(p.x + 1.5, p.z);
  putAt(p.x, p.z);
  A.actKey("race"); run(0.3);
  if (!A.actCur()) { fail(`${id}: the leader couldn't open it (${flashText()})`); return null; }
  const sid = A.actCur().sid;
  mate.st.ac = [sid, 0, 0, 0, 0]; run(0.3);
  A.actKey("race"); run(0.2);
  mate.st.ac = [sid, 1, 0, 0, 0];
  for (let k = 0; k < 400 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
  mate.st.ac = [sid, 2, 0, 0, 0];
  await settle(); run(0.1);
  if (phase() !== "run") { fail(`${id}: the leader's run didn't start (${phase()}: ${flashText()})`); return null; }
  return sid;
}
const leaderEnd = () => { leave(); ON.removePeer("me1"); mate = null; calm(); run(0.2); };
const snapAo = () => { run(0.05); const n = A.actNet(); return n && n.ao && n.ao[7] != null ? clone(n.ao) : null; };
// my game as the friend ("me1") in the leader's ("h1") run of `id`, from the leader's shared state `ao`
async function friendJoin(id, ao, hostName = "Lead") {
  leave(); O.objClear(); calm(); asFriend();
  if (P.session.mode !== "foot") A.dismountNow(P.player.pos.x, P.player.pos.z, 0);
  ON.addPeer("h1", hostName);
  const h = net.peers.get("h1"), p = AP.place(id), sid = "h1-" + id + "-" + Math.round(t * 10);
  h.st = { m: "f", p: [p.x + 1.5, 0, p.z], h: 0 }; h.x = p.x + 1.5; h.z = p.z; h.y = 0; h.rt = performance.now() / 1000;
  const crew = ["h1", "me1"];
  h.st.ao = [sid, id, A.PH.lobby, 20, ["h1"], ao[5], ao[6]]; h.st.ac = [sid, 0, 0, 0, 0];
  putAt(p.x, p.z); run(0.5);
  if (!A.actCur() || A.actCur().def.id !== id) { fail(`${id}: the friend didn't join (${A.actCur() ? A.actCur().def.id + " " + phase() : "nothing"})`); return null; }
  h.st.ao = [sid, id, A.PH.count, 0.3, crew, ao[5], ao[6], clone(ao[7])]; h.st.ac = [sid, 1, 0, 0, 0]; run(0.2);
  h.st.ao = [sid, id, A.PH.run, ao[3], crew, ao[5], ao[6], clone(ao[7])]; h.st.ac = [sid, 2, 0, 0, 0];
  for (let k = 0; k < 60 && phase() !== "run"; k++) run(0.05);
  await settle(); run(0.2);
  if (phase() !== "run") { fail(`${id}: the friend's run didn't start (${phase()})`); return null; }
  return { h, sid };
}
// the leader's game leaves the run (their state for it stops): my game takes it over after CREW_RUN.handoverS
function hostLeaves(h) { h.st.ao = undefined; h.st.ac = undefined; run(CR.CREW_RUN.handoverS + 0.6); }
const iHost = () => !!(A.actCur() && C().owner && A.actCur().owner === "me1");
const living = (sq) => (sq ? sq.peds.filter((p) => !p.mgDead && p.hp > 0).length : 0);
const rowsLiving = (rows) => (Array.isArray(rows) ? rows.filter((r) => !(r[6] & 1)).length : 0);
// the generic case: the leader's run (prep(): the leader gets it going), its state to a friend, the leader leaves, my
// game hosts it (check(S0): the new host's side from the old host's state), then finish() plays it out here
async function handover(id, { prep, check, finish, name = id, noLoot = false } = {}) {
  if (!(await leaderStart(id))) return null;
  run(0.5);
  if (prep) await prep();
  const ao = snapAo();
  leaderEnd();
  if (!ao) { fail(`${name}: the leader sends no shared state`); return null; }
  const j = await friendJoin(id, ao);
  if (!j) return null;
  hostLeaves(j.h);
  const S0 = ao[7];
  let okc = false;
  try { okc = iHost() && (!check || check(S0)); } catch (e) { console.error(e); }
  expect(okc && /LEAD THE JOB NOW/.test(flashText()), `${name}: the leader's game left mid-run: my game hosts it from the last state it sent`, { owner: A.actCur() && A.actCur().owner, f: flashText(), S: D().S && Object.keys(D().S).slice(0, 12) });
  run(0.5);
  expect(phase() === "run" && iHost(), `${name}: the run goes on with me hosting`, phase());
  if (finish) {
    calm();
    const def = A.actCur().def, orig = def.missionLoot, got = [];   // (the loot the run measures at its end, and how often)
    def.missionLoot = (ctx) => { const v = orig ? orig(ctx) : 0; got.push(v); return v; };
    try {
      await finish(S0);
      for (let k = 0; k < 40 && phase() === "run"; k++) run(0.1);
    } finally { def.missionLoot = orig; }
    expect(won() && got.length === 1 && (noLoot ? got[0] === 0 : got[0] > 0), `${name}: the one left finishes it: won, the loot measured once ($${got[0]})`, { phase: phase(), got, S: D().S && D().S.peds ? "squad" : D().S && clone({ ...D().S, e: undefined }) });
  }
  leave(); ON.removePeer("h1"); calm();
  return true;
}

// ---------------------------------------------------------------- the hand-over, job by job
const TR = await import("../src/game/missions/armored-truck.js");
const JBm = await import("../src/game/missions/jewelry-bank.js");
const AS = await import("../src/game/missions/assassination.js");
const EX = await import("../src/game/missions/export.js");
const HU = await import("../src/game/missions/holdup.js");
const HO = await import("../src/game/missions/hostage.js");
const CV = await import("../src/game/missions/convoy.js");
const BR = await import("../src/game/missions/base-raid.js");
const LB = await import("../src/game/missions/lab-raid.js");
const TU = await import("../src/game/missions/turf.js");
const HP = await import("../src/game/missions/heist-prep.js");
const SM = await import("../src/game/missions/smuggle.js");
const CD = await import("../src/game/missions/cargo-drop.js");
const TK = await import("../src/game/tank.js");
const P1 = await import("../src/game/missions/data/pack1.js");
const RS = await import("../src/game/missions/data/rescues.js");
const GA = await import("../src/game/missions/data/gangs.js");
const HD = await import("../src/game/missions/data/heists.js");
const DL = await import("../src/game/missions/data/delivery.js");
const R2 = await import("../src/game/missions/data/robberies-2.js");

await guard("hand-over: armored truck", async () => {
  await handover("truck-midtown", {
    prep: () => { TR.__test.hitTruck(C(), 200, true); run(0.3); },   // (stopped: the guards are out)
    check: (S0) => D().S.stop === S0.stop && D().S.eng === S0.eng && D().v && D().v.motorInput === D().inp && !D().v.motorHold && living(D().sq) === rowsLiving(S0.e) && living(D().sq) > 0,
    finish: () => {
      const ctx = C();
      D().S.doors = 1;
      TR.apply(ctx, { a: "grab" }, "me1"); TR.apply(ctx, { a: "grab" }, "me1");
      putAt(D().S.sx + R2.TRUCK.clearR + 40, D().S.sz); calm(); run(0.5);
    },
  });
});
await guard("hand-over: jewelry shop, bank", async () => {
  for (const id of ["jewel-marina", "bank-branch"]) {
    await handover(id, {
      prep: () => { if (id === "bank-branch") JBm.apply(C(), D().H, { a: "card" }, "h1"); },
      check: (S0) => D().S.tk.join() === S0.tk.join() && D().S.card === S0.card && (id !== "bank-branch" || (living(D().sq) === rowsLiving(S0.e) && living(D().sq) > 0 && D().sq.peds.every((p) => p.post))),
      finish: () => {
        const ctx = C(), H = D().H, i = JBm.__test.itemsOf(H).findIndex((it) => it.kind !== "bag");
        expect(JBm.apply(ctx, H, { a: "take", i }, "me1") && JBm.apply(ctx, H, { a: "bank" }, "me1") && JBm.apply(ctx, H, { a: "wrap" }, "me1"), `${id}: the new host takes something, banks it and calls it`);
        run(0.3);
      },
    });
  }
});
await guard("hand-over: a contract", async () => {
  const c = P1.CONTRACTS[0];
  await handover(c.id, {
    check: (S0) => D().S.dead === S0.dead && D().tg && !D().tg.mgDead && living(D().sq) === rowsLiving(S0.e),
    finish: () => {
      const ctx = C(), tg = D().tg;
      AS.__test.onKill(ctx, c, tg, "me"); tg.hp = 0; tg.mgDead = true;
      AS.__test.takeCase(ctx);   // (the briefcase: the contract's loot)
      putAt(D().S.kx + P1.CONTRACT.clearR + 30, D().S.kz); calm(); run(0.5);
    },
  });
});
await guard("hand-over: an export", async () => {
  const o = P1.EXPORT_ORDERS[0];
  await handover(o.id, { check: (S0) => D().S.del === S0.del, finish: () => { EX.apply(C(), o, "deliver", 100, "me1"); run(0.3); } });
});
await guard("hand-over: a holdup", async () => {
  await handover("hold-pike", {
    check: (S0) => D().S.ck === S0.ck && living(D().sq) === rowsLiving(S0.e) && living(D().sq) === 1,
    finish: () => { const S0 = D().S; HU.apply(C(), D().H, "enter", "me1"); S0.ck = 1; S0.bag = 600; HU.apply(C(), D().H, "take", "me1"); run(0.5); },
  });
});
await guard("hand-over: a hostage rescue", async () => {
  await handover(RS.HOSTAGES[0].id, {
    prep: () => { HO.apply(C(), { a: "enter" }, "h1"); run(0.2); },
    check: (S0) => D().S.entered === 1 && D().S.fl.length === S0.fl.length && living(D().sq) === rowsLiving(S0.e) && living(D().sq) > 0 && D().sq.peds.every((p) => p.post),
    finish: () => {
      const H = D().H;
      for (const f of D().S.fl) if (f.st === "held") { f.st = "free"; f.f = "me1"; f.in = 0; f.x = H.safe.x; f.z = H.safe.z; }
      putAt(H.safe.x + 1, H.safe.z); calm(); run(0.5);
    },
  });
});
await guard("hand-over: the convoy ambush", async () => {
  await handover(RS.CONVOY.id, {
    prep: () => { CV.__test.halt(C(), "SHOT UP"); run(0.3); },
    check: (S0) => D().S.stop === 1 && D().v && !D().v.copy && Math.hypot(D().v.pos.x - S0.c[0], D().v.pos.z - S0.c[1]) < 3 && living(D().sq) === rowsLiving(S0.e) && living(D().sq) > 0,
    finish: () => {
      const S1 = D().S, sp = D().sp.safe;
      CV.apply(C(), { a: "open" }, "me1");
      Object.assign(S1.fl[0], { st: "free", f: "me1", in: 0, x: sp.x, z: sp.z });
      putAt(sp.x + 1, sp.z); calm(); run(0.5);
    },
  });
});
await guard("hand-over: the base raid", async () => {
  await handover(RS.BASE.id, {
    check: (S0) => D().S.took === S0.took && living(D().sq) === rowsLiving(S0.e) && living(D().sq) > 0,
    finish: () => {
      const B = D().B, v = TK.buildTank(0x556b2f);
      v.pos.set(B.drop.x, v.pos.y, B.drop.z);
      if (!V.vehicles.includes(v)) V.vehicles.push(v);
      A.seatNow(v); calm(); holdV(v, B.drop.x, null, B.drop.z, 1);
    },
  });
});
await guard("hand-over: a lab raid", async () => {
  await handover(GA.LABS[0].id, {
    check: (S0) => living(D().sq) === rowsLiving(S0.e) && living(D().sq) > 0 && D().sq.peds.every((p) => p.post),
    finish: () => {
      const ctx = C(), H = D().H;
      for (const p of D().sq.peds) { p.hp = 0; p.mgDead = true; }
      run(0.2);
      expect(LB.apply(ctx, H, { a: "take", i: 0 }, "me1") && LB.apply(ctx, H, { a: "bank" }, "me1") && LB.apply(ctx, H, { a: "wrap" }, "me1"), "lab: the new host clears the gunmen, takes a crate, gets it away and calls it");
      run(0.3);
    },
  });
});
await guard("hand-over: a turf war", async () => {
  const Cn = GA.CORNERS.find((c) => c.mode === "defend");
  await handover(Cn.id, {
    prep: () => { run(TU.TW.prep + 2); },   // (wave 1 comes)
    check: (S0) => D().w === S0.w && D().st === S0.st && living(D().S) >= rowsLiving(S0.e) && living(D().S) + D().toSpawn === S0.l,
    finish: () => {
      const Dd = D(), s = Dd.site;
      putAt(s.cx + 1, s.cz);
      Dd.w = Cn.waves.length; Dd.st = "wave"; Dd.toSpawn = 0;
      for (const p of Dd.S.peds) { p.hp = 0; p.mgDead = true; }
      run(0.5);
    },
  });
});
await guard("hand-over: heist preps", async () => {
  for (const p of HD.PREPS.filter((q, i, a) => a.findIndex((r) => r.kind === q.kind) === i)) {
    await handover(p.id, {
      prep: () => { if (p.kind === "steal") { A.seatNow(D().v); run(0.3); } },
      check: (S0) => (p.kind === "steal" ? D().v && V.vehicles.includes(D().v) && Math.hypot(D().v.pos.x - S0.vp[0], D().v.pos.z - S0.vp[1]) < 1 : p.kind === "grab" ? living(D().sq) === rowsLiving(S0.e) : D().S.h.length === S0.h.length),
      finish: () => {
        const Dd = D(), Sx = Dd.S, sp = Dd.sp;
        if (p.kind === "scout") Sx.h = Sx.h.map(() => p.hold);
        else if (p.kind === "grab") { Sx.holder = C().members.indexOf("me1"); Sx.took = 1; putAt(sp.to.road.x, sp.to.road.z); }
        else { A.seatNow(Dd.v); calm(); run(0.2); calm(); holdV(Dd.v, sp.to.road.x, null, sp.to.road.z, 0.6); }
        calm(); run(0.4);
      },
      name: `${p.id} (${p.kind})`, noLoot: true,   // (a prep pays its flat fee: no loot)
    });
  }
});

// ---------------------------------------------------------------- smuggling and cargo drops: the cargo passes on
await guard("smuggling: the cargo passes on", async () => {
  const s = DL.SMUGGLES[0];
  await handover(s.id, {
    prep: () => { const Dd = D(), v = Dd.boat; holdV(v, Dd.pick[0] + 6, null, Dd.pick[1], DL.SMUGGLE.pickSec + 0.3); },
    check: (S0) => S0.ph === "run" && D().S.ph === "run" && D().S.c === S0.c && D().boat && D().jobBoat === D().boat && Math.hypot(D().boat.pos.x - S0.b[0], D().boat.pos.z - S0.b[1]) < 1 && !!SM.__test.meshes.deck,
    finish: () => {
      const Dd = D(), v = Dd.boat;
      A.seatNow(v); calm();
      holdV(v, s.cove[0], null, s.cove[1], DL.SMUGGLE.dropSec + 0.6);
    },
  });
});
await guard("cargo drop: the crate on the hook passes on", async () => {
  const c = DL.CARGOS[0];
  await handover(c.id, {
    prep: () => { const Dd = D(), R = Dd.R; holdV(Dd.heli, R.pick.x + 1, R.pick.y + 6, R.pick.z, DL.CARGO.hookSec + 0.3); },
    check: (S0) => S0.carry === 1 && D().S.carry === 1 && D().S.k === S0.k && D().heli && D().jobHeli === D().heli && !!D().hook,
    finish: () => {
      const Dd = D(), v = Dd.heli, R = Dd.R;
      A.seatNow(v); calm();
      for (let k = Dd.S.k; k < c.drops.length && phase() === "run"; k++) {
        if (!Dd.S.carry) holdV(v, R.pick.x + 1, R.pick.y + 6, R.pick.z, DL.CARGO.hookSec + 0.3);
        const T = R.drops[k];
        holdV(v, T.x - 1, T.y + 4, T.z, DL.CARGO.hookSec + 0.3);
      }
    },
  });
});

// ---------------------------------------------------------------- carried loot: dropped where they were, any of the crew takes it
await guard("carried loot: armored truck bags", async () => {
  if (!(await leaderStart("truck-midtown"))) return;
  const ctx = C();
  TR.__test.hitTruck(ctx, 200, true); run(0.2);
  D().S.doors = 1;
  TR.apply(ctx, { a: "grab" }, "me1"); TR.apply(ctx, { a: "grab" }, "me1");
  const at = { x: P.player.pos.x + 6, z: P.player.pos.z + 3 };
  mateAt(at.x, at.z); run(0.2);
  ON.removePeer("me1"); run(0.3);
  const dr = D().S.dr || [];
  expect(dr.length === 1 && dr[0].n === 2 && Math.hypot(dr[0].x - at.x, dr[0].z - at.z) < 0.5 && !D().S.cy.me1 && phase() === "run", "a carrier leaves with 2 bags: they drop where they were (not lost), the job goes on", { dr, cy: D().S.cy });
  hold(at.x, at.z, 1);
  expect((D().S.cy.h1 | 0) === 2 && !(D().S.dr || []).length, "I pick the dropped bags up (E): they're mine to get away with", { cy: D().S.cy, dr: D().S.dr });
  leaderEnd();
});
await guard("carried loot: jewelry shop and lab raid", async () => {
  for (const [id, M] of [["jewel-marina", JBm], [GA.LABS[0].id, LB]]) {
    if (!(await leaderStart(id))) continue;
    const ctx = C(), H = D().H;
    if (M === LB) for (const p of D().sq.peds) { p.hp = 0; p.mgDead = true; }
    run(0.2);
    M.apply(ctx, H, { a: "take", i: 0 }, "me1");
    const c0 = clone(D().S.cy.me1), at = { x: H.door.x + 2, z: H.door.z + 1 };
    stand(at.x, at.z, 0.1); mateAt(at.x, at.z, P.player.pos.y); stand(P.player.pos.x, P.player.pos.z, 0.2);
    ON.removePeer("me1"); run(0.3);
    const dr = D().S.dr || [];
    expect(c0.v > 0 && dr.length === 1 && dr[0].v === c0.v && dr[0].kg === c0.kg && !(D().S.cy.me1 && D().S.cy.me1.v) && phase() === "run", `${id}: a carrier leaves: what they carried ($${c0.v}) drops where they were`, { dr, c0 });
    hold(at.x, at.z, 1);
    expect(D().S.cy.h1 && D().S.cy.h1.v === c0.v && !(D().S.dr || []).length, `${id}: I pick it up (E)`, { cy: D().S.cy });
    leaderEnd();
  }
});
await guard("carried loot: house robbery valuables", async () => {
  const RB = await import("../src/game/missions/robbery.js");
  if (!(await leaderStart("rob-linden"))) return;
  const ctx = C(), H = D().H, items = RB.__test.itemsOf(H), i = items.findIndex((it) => it.kind === "valuable");
  RB.__test.apply(ctx, H, "take", i, "me1");
  const at = { x: items[i].x + 0.5, z: items[i].z };
  mateAt(at.x, at.z, H.origin.y); run(0.2);
  ON.removePeer("me1"); run(0.3);
  const dr = D().S.dr || [];
  expect(i >= 0 && dr.length === 1 && dr[0].l.join() === String(i) && Math.abs(dr[0].y - H.origin.y) < 0.5 && D().S.st !== "won", "a member leaves with a valuable: it drops where they were, in the house (the job isn't won without it)", { dr, st: D().S.st });
  D().in = 1; P.player.pos.y = H.origin.y + 0.02;
  hold(at.x, at.z, 1);
  expect((D().S.cy.h1 || []).includes(i) && !(D().S.dr || []).length, "I pick the valuable up (E)", { cy: D().S.cy });
  leaderEnd();
});
await guard("carried loot: the Meridian Job's bags", async () => {
  if (!(await leaderStart("heist"))) return;
  const Sx = D().S;
  Sx.stage = 2; Sx.bags[0] = 1;   // (the mate, slot 1, carries a bag)
  const at = { x: P.player.pos.x + 8, z: P.player.pos.z + 2 };
  mateAt(at.x, at.z); run(0.2);
  ON.removePeer("me1"); run(0.3);
  const b = D().S.bags[0];
  expect(Array.isArray(b) && Math.hypot(b[0] - at.x, b[2] - at.z) < 0.5 && phase() === "run", "a bag carrier leaves: the bag drops where they were (not lost)", { b });
  stand(at.x, at.z, 0.4);
  expect(D().S.bags[0] === 0, "I walk over it: the bag is mine", D().S.bags);
  leaderEnd();
});

// ---------------------------------------------------------------- sea jobs: the guard groups keep their roles
await guard("sea: the watch and the foe boat's crew keep their roles", async () => {
  const SJ = await import("../src/game/missions/sea-jobs.js"), SD = await import("../src/game/missions/data/sea-jobs.js");
  const TWm = await import("../src/game/03-time-weather.js");
  for (const [J, alarm] of [["gull-rock-cache", false], ["gull-rock-cache", true], ["kingfisher-island", false], ["kingfisher-island", true]].map(([id, a]) => [SD.seaJobById(id), a])) {
    const cfg = SJ.__test.watchCfg(J), nm = J.isle ? "kingfisher" : "gull rock";
    if (J.night) TWm.set_tod(22);
    if (!(await leaderStart(J.id))) continue;
    // (the crew near the rock: the watch comes out)
    SJ.__test.watchStep(C(), J, { active: [{ id: "h1", k: 0, x: cfg.center.x, y: 0, z: cfg.center.z, foot: true, alive: true, me: true }], all: [], solo: true }, 0.05);
    run(0.2);
    if (!D().watch) { fail(`${nm}: no watch on the leader's game`); leaderEnd(); continue; }
    if (alarm) { if (J.cache) SJ.__test.raiseAlarm(C(), J, SJ.__test.crewOf(C()), "SPOTTED"); else D().watch.forceAlarm(); run(0.3); }
    const posts = [...D().watch.peds.keys()], ao = snapAo();
    const roles = ao[7].er || [], boatN = roles.filter((r) => Array.isArray(r) && r[0] === "b").length;
    leaderEnd();
    const j = await friendJoin(J.id, ao);
    if (!j) continue;
    hostLeaves(j.h);
    const Wn = D().watch, peds = Wn ? [...Wn.peds.values()] : [];
    const plain = D().sq ? D().sq.peds.filter((p) => !p.isleW && !p.mgDead && !p.onBoat && !p.rival).length : 0, plain0 = roles.filter((r) => r === 0).length;
    expect(iHost() && Wn && posts.length > 0 && peds.length === posts.length && peds.every((p) => p.isleW === Wn && !p.mgDead) && peds.every((p) => !!p.isleHostile === alarm) && plain === plain0,
      `${nm}${alarm ? " after the alarm" : ""}: the new host's watch has the same ${posts.length} posts' guards (on watch, ${alarm ? "hostile" : "not hostile"}), not plain guards; ${plain0} plain guards stay plain`, { n: peds.length, posts: posts.length, hostile: peds.map((p) => !!p.isleHostile), plain, plain0 });
    if (alarm && J.cache) {
      const crew = D().sq.peds.filter((p) => p.onBoat && !p.isleW);
      expect(boatN > 0 && crew.length === boatN && crew.every((p) => p.rival), `${nm}: the smugglers' skiff crew (${boatN}) ride the foe boat again`, { boatN, n: crew.length });
    }
    leave(); ON.removePeer("h1");
  }
  TWm.set_tod(13);
});

// ---------------------------------------------------------------- a returning old host gives way (yieldHost)
await guard("yield: a returning old host gives its enemies back", async () => {
  const sid = await leaderStart("truck-midtown");
  if (!sid) return;
  TR.__test.hitTruck(C(), 200, true); run(0.3);
  expect(living(D().sq) > 0 && !D().v.motorHold, "the leader's game hosts the stopped truck and its guards");
  const ao = snapAo(), params = { ...ao[6], hv: 1 };
  mate.st.ao = [sid, "truck-midtown", A.PH.run, ao[3], ao[4], ao[5], params, clone(ao[7])];
  run(0.3);
  expect(A.actCur() && A.actCur().owner === "me1" && !C().owner && !D().sq && D().v && D().v.motorHold && D().v.motorInput !== D().inp && /WENT QUIET/.test(flashText()),
    "the crew moved on while my game was quiet: I give way (the run's new host leads), my guards go, the truck's a copy", { owner: A.actCur() && A.actCur().owner, sq: !!D().sq, f: flashText() });
  leaderEnd();
  const sid2 = await leaderStart(RS.HOSTAGES[0].id);
  if (sid2) {
    run(0.3);
    const ao2 = snapAo(), n0 = living(D().sq);
    mate.st.ao = [sid2, RS.HOSTAGES[0].id, A.PH.run, ao2[3], ao2[4], ao2[5], { ...ao2[6], hv: 1 }, clone(ao2[7])];
    run(0.3);
    expect(n0 > 0 && !C().owner && !D().sq, "a hostage rescue's returning old host gives its kidnappers back", { n0, sq: !!D().sq });
    leaderEnd();
  }
});

// ---------------------------------------------------------------- signed in: the take-over takes the lead and pays once
await guard("signed in: a holdup handed over pays once", async () => {
  // the leader's state (any run of it, as a guest) for my game to follow
  if (!(await leaderStart("hold-pike"))) return;
  const ao = snapAo();
  leaderEnd();
  const L = await account("Crew2_L");
  const su = await ACC.signUp("Crew2_G", "long enough 8");
  if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
  await settle();
  ECO.startEconomy(); await settle();
  const G = { name: "Crew2_G", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = 'Crew2_G'").get().id };
  world.wallet.balance(G.id);
  eng.reset(); bridge.reset(); await eng.refresh();
  const D1 = missionById("hold-pike");
  const sL = await call("/api/mission/start", { token: L.token, id: D1.id, crew: [G.name] });
  expect(sL.ok, "Crew2_L reserves the Pike holdup with Crew2_G (this game) invited", sL);
  const j = await friendJoin("hold-pike", ao, L.name);
  if (!j) return;
  for (let i = 0; i < 20 && !(bridge.run() && bridge.run().role === "member"); i++) { await settle(); run(0.05); }
  await (bridge.run() && bridge.run().pending);
  const lf = await call("/api/mission/fail", { token: L.token, mtoken: sL.mtoken, handover: true });
  hostLeaves(j.h);
  for (let i = 0; i < 30 && bridge.run().role !== "leader"; i++) { await settle(); run(0.05); }
  const cur = eng.current();
  expect(lf.handover && iHost() && bridge.run().role === "leader" && cur && cur.mtoken && cur.mtoken !== sL.mtoken && cur.ref === sL.ref,
    "the leader left: my game hosts the holdup and takes the lead on the server", { lf, role: bridge.run().role });
  const g0 = cash(G), l0 = cash(L);
  const Sx = D().S; HU.apply(C(), D().H, "enter", "me1"); Sx.ck = 1; Sx.bag = 800; HU.apply(C(), D().H, "take", "me1"); calm(); run(0.5);
  expect(won(), "I take the bag and get away: won", phase());
  const loot = D().S.loot;
  await settle(); run(0.1); await settle();
  await skip(D1.limits.minTime + 5);
  const done = eng.current(), want = pay(D1, loot, 1);
  expect(done && done.phase === "done" && done.result.total === want && cash(G) - g0 === want && cash(L) === l0, `the server pays my finish once: $${want} (the old leader nothing)`, { r: done && done.result, g: cash(G) - g0 });
  const again = await call("/api/mission/finish", { token: G.token, mtoken: done.mtoken, result: { loot } });
  const old = await call("/api/mission/finish", { token: L.token, mtoken: sL.mtoken, result: { loot } });
  expect(!again.ok && !old.ok, "a second finish (mine, or the old leader's token) is refused", { again, old });
  leave(); eng.clear();
});

console.log(fails ? `\n${fails} check(s) FAILED` : "\nall crew-mg2 checks passed");
process.exit(fails ? 1 : 0);
