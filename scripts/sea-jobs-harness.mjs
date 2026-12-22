// Shared by check:anchorage (41.9), check:offshore (41.10) and check:kingfisherjob (41.11): the sea heists as real jobs, headless with the real game
// and the real worker World (worker-harness). runSeaJobsCheck(ids) checks those jobs:
//  - the data: a real job of its own activity, crew only 2-4, the smuggler's or the broker's, in whole $500s, the PLAN's
//    range with the +10% scouting bonus inside it, real objectives steps;
//  - the server: refused alone (crew only) and without the Rep; a crew of two pays fee + loot (x1.1 scouted), +25% for
//    the second player, split, once; too fast, too much loot, off-step loot refused; the board lists it under its contact;
//  - the place: the start circle on open ground clear of every other activity, each member's ride in the water (the
//    rig's pilot: a helicopter by the heliport), the target built only while a run is on (decks, colliders), nothing at
//    load;
//  - the game: a guest plays it alone start to finish (every step on the tracker with a target, the two-person parts on
//    the slower fallback) with zero API calls; signed in with a crew taken on the board, the 37.5 bridge pays exactly
//    what the server works out, once; a run left mid-way pays nothing and sets no cooldown.
import { bootGame } from "./headless.mjs";
import { makeWorld } from "./worker-harness.mjs";

export async function runSeaJobsCheck(ids, label) {
  let fails = 0;
  const fail = (msg) => { fails++; console.log("FAIL " + msg); };
  const ok = (msg) => console.log("ok   " + msg);
  const expect = (c, msg, info) => (c ? ok(msg) : fail(msg + (info !== undefined ? ": " + JSON.stringify(info) : "")));
  const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
  const usd = (n) => "$" + n.toLocaleString("en-US");
  const { checkMission, missionById, missionByMinigame } = await import("../src/game/missions/catalogue.js");
  const { boardSections, levelsOf } = await import("../src/game/missions/contacts.js");
  const { scaleForCrew } = await import("../src/game/missions/crew-rules.js");
  const SD = await import("../src/game/missions/data/sea-jobs.js");
  const JOBS = ids.map((id) => SD.seaJobById(id));

  // ---------------------------------------------------------------- the data
  for (const J of JOBS) {
    const d = missionById(J.id);
    expect(d && !d.test && checkMission(d).length === 0 && missionByMinigame(J.id) === d && d.crewOnly && d.crew.min === 2 && d.crew.max === 4 && ["smuggler", "broker"].includes(d.contact) &&
      d.lootStep === 500 && d.limits.maxLoot % 500 === 0 && d.payout.max === d.payout.min + d.limits.maxLoot && d.payout.min === J.range[0] &&
      (J.noScout ? d.payout.max === J.range[1] && !d.bonuses.scouted : Math.round(d.payout.max * 1.1) <= J.range[1] && d.payout.max * 1.1 > J.range[1] - 1000 && d.bonuses.scouted === 0.1) && d.objectives.steps.length >= 5 && d.group === "Heists",
    `${J.id} (${J.part}): a real crew-only job (2-4) of the ${d && d.contact}, ${usd(d.payout.min)}-${usd(d.payout.max)} (${J.noScout ? "no scouting" : usd(Math.round(d.payout.max * 1.1)) + " scouted"}, the PLAN's ${usd(J.range[0])}-${usd(J.range[1])}), ${d && d.objectives.steps.length} tracker steps`, d && checkMission(d));
    const mains = [0, 0.3, 0.999].map((r) => SD.seaMainPrize(J, r));
    expect(mains.every((v) => v % 500 === 0 && v >= 0 && v + SD.SEA_JOB_RULES.extra <= SD.seaMaxLoot(J)) && mains[0] === 0 && mains[2] > mains[1] && SD.seaLoot(J, mains[2], 1) <= SD.seaMaxLoot(J),
      `${J.id}: the main prize rolls in whole $500s, room left for the ${usd(SD.SEA_JOB_RULES.extra)} extra`, mains);
  }
  expect(JOBS.every((J) => !/gta|rockstar|los santos|merryweather|cayo|perico|claude|anthropic|openai|codex/i.test(J.name + J.desc + J.extraName)), "original names");

  // ---------------------------------------------------------------- the server
  const m = await bootGame();
  const Wd = await makeWorld();
  const { call, clock, db, world } = Wd;
  const S_ = (sec) => { clock.t += sec * 1000; };
  async function account(n) {
    const r = await call("/api/signup", { name: n, password: "long enough 9" });
    const u = { name: n, token: r.token, id: db.prepare("SELECT id FROM users WHERE name = ?").get(n).id };
    world.wallet.balance(u.id);
    return u;
  }
  let fakeN = 0;
  function giveRep(u, contact, xp) {
    const ref = "fsj" + String(++fakeN).padStart(9, "0");
    db.prepare("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, ended, total, result) VALUES (?, ?, 'meridian-job', ?, NULL, ?, ?, 'done', ?, 0, ?)")
      .run(ref, "h" + ref, u.id, clock.t - 9e7, clock.t - 8e7, clock.t - 8e7, JSON.stringify({ loot: 0, flags: [], cheats: false, contact, rep: xp }));
    db.prepare("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, 'leader')").run(ref, u.id, u.name);
  }
  const cash = (u) => db.prepare("SELECT cash + bank AS t FROM wallets WHERE user_id = ?").get(u.id).t;
  const tag = label.replace(/\W/g, "").slice(0, 4);

  await guard("server", async () => {
    const X = await account(tag + "_X"), Y = await account(tag + "_Y");
    let r = await call("/api/mission/start", { token: X.token, id: JOBS[0].id, crew: [Y.name] });
    expect(!r.ok && r.need >= 3, `${JOBS[0].id}: without the Rep: refused`, r);
    for (const u of [X, Y]) { giveRep(u, "smuggler", 8000); giveRep(u, "broker", 8000); }
    for (const J of JOBS) {
      const d = missionById(J.id);
      r = await call("/api/mission/start", { token: X.token, id: J.id });
      expect(!r.ok && /crew only|at least 2/i.test(r.error), `${J.id}: alone: refused (crew only)`, r);
      const s = await call("/api/mission/start", { token: X.token, id: J.id, crew: [Y.name] });
      const inv = ((await call("/api/mission/status", { token: Y.token })).invites || []).find((q) => q.ref === s.ref);
      const ac = inv && (await call("/api/mission/accept", { token: Y.token, ref: s.ref, accept: true }));
      expect(s.ok && ac && ac.ok, `${J.id}: X leads with Y in the crew (Y accepts)`, { s, ac });
      let f = await call("/api/mission/finish", { token: X.token, mtoken: s.mtoken, result: { loot: 500, flags: ["scouted"] } });
      expect(!f.ok && /impossibly fast/.test(f.error), `${J.id}: a finish before ${d.limits.minTime} s is refused`, f);
      S_(d.limits.minTime + 2);
      f = await call("/api/mission/finish", { token: X.token, mtoken: s.mtoken, result: { loot: d.limits.maxLoot + 500 } });
      expect(!f.ok && /more loot/.test(f.error), `${J.id}: more loot than the job holds is refused`, f);
      f = await call("/api/mission/finish", { token: X.token, mtoken: s.mtoken, result: { loot: 750 } });
      expect(!f.ok && /add up/.test(f.error), `${J.id}: loot off its $500 steps is refused`, f);
      const loot = d.limits.maxLoot, x0 = cash(X), y0 = cash(Y);
      f = await call("/api/mission/finish", { token: X.token, mtoken: s.mtoken, result: { loot, flags: ["scouted"] } });
      const k = J.noScout ? 1 : 1.1, want = scaleForCrew(Math.round((d.payout.min + loot) * k), 0, 2).payout;
      expect(f.ok && Math.abs(f.total - want) <= 2 && Math.round((d.payout.min + loot) * k) <= J.range[1] && cash(X) - x0 + cash(Y) - y0 === f.total && Math.abs((cash(X) - x0) - (cash(Y) - y0)) <= 1,
        `${J.id}: the full take${J.noScout ? " (a scouted flag counts for nothing here)" : ", scouted"}, a crew of two: (${usd(d.payout.min)} + ${usd(loot)})${J.noScout ? "" : " x 1.1"} x 1.25 = ${usd(f.total)}, split evenly`, { f, want, x: cash(X) - x0, y: cash(Y) - y0 });
      const again = await call("/api/mission/finish", { token: X.token, mtoken: s.mtoken, result: { loot } });
      expect(!again.ok, `${J.id}: once`, again);
      S_(5);
    }
    const st = await call("/api/mission/status", { token: X.token });
    const levels = levelsOf(Object.fromEntries(Object.entries(st.rep).map(([k, v]) => [k, v.xp])));
    const sec = Object.fromEntries(boardSections(st.missions.map((q) => ({ ...missionById(q.id), status: q.status })), levels).map((s) => [s.contact.id, s.jobs.map((j) => j.id)]));
    expect(JOBS.every((J) => (sec[J.contact] || []).includes(J.id)), `the job board lists ${JOBS.map((J) => J.id + " under the " + J.contact).join(", ")}`, sec);
  });

  // ---------------------------------------------------------------- the game
  const { ui } = await import("../src/game/ctx.js");
  const ACC = await import("../src/game/account.js");
  const ECO = await import("../src/game/economy.js");
  const A = await import("../src/game/activity.js");
  const AP = await import("../src/game/activity-places.js");
  const EN = await import("../src/game/missions/engine.js");
  const V = await import("../src/game/04-vehicles.js");
  const O = await import("../src/game/objectives.js");
  const { openDry } = await import("../src/game/mg-bounty.js");
  const { waterAt } = await import("../src/game/water.js");
  const { landHeightAt } = await import("../src/game/02-city-build.js");
  const { colliders } = await import("../src/game/01-city-layout.js");
  const { NEWMAP } = await import("../src/game/map-mode.js");
  const eng = EN.missions, bridge = EN.minigameJobs;
  const P = m["05"], LW = m["11"], LL = m["14"], S = m["35"];
  const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
  ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
  const calls = [];
  const fetchFake = async (url, o) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "");
    calls.push(path);
    const res = await Wd.raw(path, o && o.body ? JSON.parse(o.body) : undefined);
    return { status: res.status, text: async () => res.text, json: async () => res.json };
  };
  globalThis.fetch = fetchFake;
  const store = new Map();
  ACC.configure({ fetch: fetchFake, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
  ECO.configureEconomy({ fetch: fetchFake, now: () => clock.t });
  eng.configure({ wall: () => clock.t, storage: null });
  const settle = async (n = 40) => { for (let i = 0; i < n; i++) await new Promise((res) => setTimeout(res, 0)); };
  let t = 0;
  const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { if (each) each(); t += 1 / 60; clock.t += 1000 / 60; S.step(1 / 60, t); } };
  const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
  const phase = () => (A.actCur() ? A.actCur().phase : "none");
  const D = () => A.actCur().ctx.data;
  const HS = () => A.actCur() && A.actCur().ctx.data.S;
  const putAt = (x, z) => { A.dismountNow(x, z, 0); run(0.05); };
  const skip = async (sec) => { for (let i = 0; i < sec; i++) { clock.t += 1000; eng.tick(1); await eng.waitSend(); } await settle(); };
  const toRun = () => { A.actKey("race"); run(0.6); for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60); };
  const endRun = () => { for (let i = 0; i < 15 * 60 && A.actCur(); i++) run(1 / 60); if (A.actCur()) { A.actKey("quit"); run(0.2); } calm(); run(0.2); };
  const won = () => phase() === "results" && A.actCur().res.won;
  for (let k = 0; k < 6; k++) { run(0.3); await settle(); }
  if (!NEWMAP) { console.log("the sea jobs are on the redeveloped map only"); return fails; }
  const SJm = await import("../src/game/missions/sea-jobs.js");
  const T = SJm.__test;
  const IW = await import("../src/game/isles/isle-world.js");
  const TW = await import("../src/game/03-time-weather.js");
  const isleOn = (J) => !!J.isle && IW.isleSite(J.isle).force > 0 && IW.isleSite(J.isle).solid && colliders.some((c) => c.isle === J.isle && !c.off);
  const night = (J) => { if (J.night) TW.set_tod(22); };
  // stand (on foot) at a point for sec seconds: y given (a deck) or the ground
  const stand = (p, sec, y) => { if (P.session.mode !== "foot") A.dismountNow(p.x, p.z, 0); run(sec, () => { P.player.pos.set(p.x, y ?? p.y ?? landHeightAt(p.x, p.z, 0.5), p.z); P.player.vel.set(0, 0, 0); P.player.air = null; if (P.player.swim) P.player.swim = null; }); };
  const swimTo = (p, sec) => { if (P.session.mode !== "foot") A.dismountNow(p.x, p.z, 0); run(sec, () => { P.player.pos.set(p.x, -3.4, p.z); P.player.vel.set(0, 0, 0); P.player.air = null; if (!P.player.swim) P.player.swim = { vy: 0, t: 0 }; }); };
  const boatAt = (v, x, z, sec) => run(sec, () => { v.pos.set(x, v.pos.y, z); v.vel.set(0, 0, 0); v.group.position.copy(v.pos); });
  const st = () => O.objState();
  const ids0 = new Set(V.vehicles);

  await guard("place", async () => {
    const all = A.ACT_DEFS.map((d) => ({ id: d.id, p: AP.place(d.place || d.id) })).filter((q) => q.p);
    for (const J of JOBS) {
      const p = AP.place(J.id), clash = all.find((q) => q.id !== J.id && Math.hypot(q.p.x - p.x, q.p.z - p.z) < p.r + (q.p.r || 6) + 4);
      expect(A.actDef(J.id) && openDry(p.x, p.z, 2) && !clash, `${J.id}: the start circle is on open ground, clear of every other activity (${Math.round(p.x)}, ${Math.round(p.z)})`, clash && clash.id);
      const rides = [0, 1, 2, 3].map((k) => T.rideSpot(J, k));
      expect(rides.every((r) => r && (r.heli || (waterAt(r.x, r.z) && waterAt(r.x, r.z).depth > 1.4))) && new Set(rides.map((r) => Math.round(r.x) + "," + Math.round(r.z))).size === 4,
        `${J.id}: four members, four rides ready by the start (${rides.map((r) => (r.heli ? "helicopter" : "boat")).join(", ")})`, rides);
    }
    expect(!(T.site.anch && T.site.anch.getActiveVessels().length) && !(T.site.rig && T.site.rig.on) && !(T.site.barge && T.site.barge.on) && !colliders.some((c) => c.seaJob && !c.off) && !IW.ISLE_SITES.some((q) => q.force),
      "nothing of the sea jobs is out or solid while no run is on");
  });

  // ---------------------------------------------------------------- playing a job alone (the steps in order, from the script)
  const myRide = () => D().rides && D().rides[0];
  const far = (c, d = 270) => ({ x: c.x + d, z: c.z + 30 });
  async function play(J, o = {}) {
    calm();
    const p = AP.place(J.id);
    night(J);
    putAt(p.x, p.z); toRun(); await settle(); run(0.1); await settle();
    if (phase() !== "run") { fail(`${J.id}: didn't start (${phase()}: ${ui.msgRef && ui.msgRef.current ? ui.msgRef.current.textContent : ""})`); return null; }
    const ride = myRide();
    expect(ride && V.car === ride && P.session.mode === "drive" && (J.rig ? ride.isHeli : ride.isBoat), `${J.id}: my ride by the start, me at the ${J.rig ? "controls" : "helm"}`);
    const s0 = st();
    expect(s0.on && s0.title === J.name.toUpperCase() && s0.steps.length >= 6 && s0.steps.every((q) => q.text) && s0.steps.filter((q) => q.at || q.target).length >= 4,
      `${J.id}: the tracker shows the job's ${s0.steps.length} steps (one player: both roles' steps)`, s0.steps.map((q) => q.text));
    const built = J.isle ? isleOn(J) : J.vessel ? T.SHIP_STATE[J.vessel] && T.SHIP_STATE[J.vessel].on : J.rig ? T.site.rig.on : T.site.barge.on;
    expect(built && (J.isle || colliders.some((c) => c.seaJob && !c.off) === !J.barge), `${J.id}: the target is out (${J.isle ? "the island held solid wherever you are, its helicopter on the helipad, the quiet launch at the boatyard" : "decks" + (J.barge ? ", a moving barge" : ", colliders")})`);
    if (J.isle) expect(D().heli && D().heli.isHeli && Math.hypot(D().heli.pos.x - IW.kingPt("helipad").x, D().heli.pos.z - IW.kingPt("helipad").z) < 1 && T.site.launch && T.site.launch.isBoat && T.site.launch !== myRide(),
      `${J.id}: the island's helicopter waits on its helipad; the quiet launch is moored by the start`);
    const seen = [];
    guardsSeen = 0; shotAt = 0; firedSeen = false; waveSeen = 0;
    for (let guardN = 0; guardN < 40; guardN++) {
      const S = HS();
      if (!S || S.won || S.lost || phase() !== "run") break;
      const list = T.myBlocks(J, "A", true), idx = list.findIndex((e) => e.bi > S.b || (e.bi === S.b && (e.side === undefined || e.si >= (e.side ? S.bb : S.a))));
      const e = list[idx], s = e && e.s;
      if (!s) break;
      seen.push(s.id);
      if (S.alarm && D().sq && !J.rig) {   // (the rig's waves: checked in its download below)
        guardsSeen = Math.max(guardsSeen, D().sq.peds.length);
        if (!shotAt) { run(4); shotAt = 1; firedSeen = D().sq.peds.some((q) => q.mgFired > 0); }
        killGuards();
      }
      if (!o.noExtra && !S.extra && S.alarm && (s.type === "escape" || s.id === "heli")) {
        if (J.vessel) stand(T.shipPt(J.vessel, "extra"), 2.5);
        if (J.rig) stand(T.rigPt(-16, 18, "deck"), 3.4);
        if (J.isle) stand(T.kfSpot(T.KFJ.extra[0], T.KFJ.extra[1], IW.KF.vaultY), 2.5);
        expect(HS().extra === 1, `${J.id}: ${J.extraName} taken (the extra)`);
      }
      const at = typeof s.at === "function" ? s.at(S) : s.at;
      const trk = st();
      if (s.at && guardN < 30 && !trk.target) fail(`${J.id}: step "${trk.steps[trk.cur] && trk.steps[trk.cur].text}" has no target on the tracker`);
      if (o.stopAt === s.id) return { S, stopped: true };
      if (s.type === "scout") { if (o.noScout) { boatOrHeli(myRide(), at.x + (s.band ? s.band[0] - 20 : 32), at.z + (s.band ? 0 : 32), 0.3); continue; } const v = myRide(); boatOrHeli(v, at.x + (s.band ? (s.band[0] + s.band[1]) / 2 : 110), at.z, R.scoutSec + 0.6); continue; }
      if (s.type === "go" && s.drive) { boatAt(V.car && V.car.isBoat && P.session.mode === "drive" ? V.car : myRide(), at.x, at.z, 0.5); continue; }
      if (s.type === "go" || s.type === "hold") { stand(at, (s.sec ? s.sec / (s.who === "any" || s.who === "A" || s.who === "B" ? 1 : 1) : 0) + 0.6); continue; }
      if (s.type === "board") { const st0 = T.SHIP_STATE[J.vessel], c = st0.P.climbs.find((q) => q.swimOnly) || st0.P.climbs[0], w = st0.F.toW(c.c[0], c.c[1]); swimTo(w, 1.4); run(0.3); continue; }
      if (s.type === "pair") { const [a, b] = at.map((f) => f(S)); stand(a, 1.3); stand(b, 1.3); run(0.1); continue; }
      if (s.type === "duo") {
        for (let k = 0; k < Math.ceil(s.sec / R.soloSlow + 1); k++) {
          stand(at, 1);
          const q = D().sq;
          if (q && q.peds.length) {
            if (!shotAt) { stand(at, 9); shotAt = 1; firedSeen = q.peds.some((g) => g.mgFired > 0); }
            waveSeen += q.peds.filter((g) => !g.mgDead).length;
          }
          killGuards();
        }
        guardsSeen = Math.max(guardsSeen, waveSeen);
        continue;
      }
      if (s.type === "escape") {
        if (J.vessel || J.rig || J.isle) { const v = myRide(); const c = J.isle ? IW.kingPt("center") : J.vessel ? { x: T.SHIP_STATE[J.vessel].F.wx, z: T.SHIP_STATE[J.vessel].F.wz } : { x: 830, z: -60 }; A.seatNow(v); run(0.2); boatOrHeli(v, c.x - (s.escR || R.escapeR) - 20, c.z, 0.6); }
        continue;
      }
      if (s.type === "custom") { await custom(J, s, o); continue; }
      fail(`${J.id}: no way to play step ${s.id}`); break;
    }
    return { S: HS(), seen, guards: guardsSeen, fired: firedSeen };
  }
  let guardsSeen = 0, shotAt = 0, firedSeen = false, waveSeen = 0;
  const killGuards = () => { const q = D().sq; if (!q) return; for (const g of q.peds) g.hp = 0; m["18"].pl.hp = 100; };
  const R = SD.SEA_JOB_RULES;
  function boatOrHeli(v, x, z, sec) {
    if (V.car !== v || P.session.mode !== "drive") { A.seatNow(v); run(0.1); }
    run(sec, () => { v.pos.set(x, v.isHeli ? Math.max(v.pos.y, 40) : v.pos.y, z); v.vel.set(0, 0, 0); if (v.isHeli) { v.vy = 0; v.airborne = true; } v.group.position.copy(v.pos); });
  }
  async function custom(J, s, o) {
    const S = HS(), at = typeof s.at === "function" ? s.at(S) : null;
    if (s.id === "land") { stand(T.rigPt(20, 20, "pad"), 0.4); return; }
    if (s.id === "launch") { A.seatNow(T.site.launch); run(0.3); return; }
    if (s.id === "heli") { A.seatNow(myRide()); run(0.4); return; }
    if (s.id === "bridge") { const b = T.cutBridges()[0]; stand({ x: b.x, z: b.z }, 0.3, b.y); return; }
    if (s.id === "drop" || s.id === "follow") { onBarge(0.4); return; }
    if (s.id === "bags") {
      for (let i = 0; i < 3 && HS().thrown < 3; i++) onBarge(1.7, [0, -3]);
      expect(HS().thrown === 3 && (HS().bagXZ || []).length === 3 && LW.law.stars >= 2, `${J.id}: three bags thrown over the side; the barge crew called the police (${LW.law.stars} stars)`, HS());
      if (!o.noExtra) { onBarge(3.3, [0, 4]); expect(HS().extra === 1, `${J.id}: the strongbox off the barge (the extra)`); }
      for (const b of (HS().bagXZ || []).slice()) swimTo({ x: b[0], z: b[1] }, 0.4);
      return;
    }
    if (s.id === "police") { calm(); run(0.3); return; }
    if (at) stand(at, 0.5);
  }
  // on the moving barge (each frame where it is now)
  function onBarge(sec, l = [0, 0]) { if (P.session.mode !== "foot") A.dismountNow(T.site.barge.pos.x, T.site.barge.pos.z, 0); run(sec, () => { const q = T.bargeLocal(l[0], l[1]); P.player.pos.set(q.x, q.y, q.z); P.player.vel.set(0, 0, 0); P.player.air = null; if (P.player.swim) P.player.swim = null; }); }

  await guard("guest", async () => {
    ACC.playAsGuest(); ECO.startEconomy(); await settle();
    calls.length = 0;
    for (const J of JOBS) {
      if (J.night) {   // 41.11: the start circle opens only at night on the game's clock
        TW.set_tod(13);
        const p = AP.place(J.id);
        putAt(p.x, p.z);
        const why = A.cantStart(A.actDef(J.id));
        A.actKey("race"); run(0.5);
        expect(/NIGHT/.test(why) && phase() !== "run" && phase() !== "count", `${J.id}: at 1 PM it won't start ("${why}")`, phase());
        if (A.actCur()) { A.actKey("quit"); run(0.3); }
        TW.set_tod(22);
        expect(A.cantStart(A.actDef(J.id)) === "" && SJm.isNight(22) && SJm.isNight(3) && !SJm.isNight(5.6) && !SJm.isNight(19.9), `${J.id}: at 10 PM it opens (night is 8 PM - 5:30 AM)`, A.cantStart(A.actDef(J.id)));
      }
      const r = await play(J);
      const S = r && r.S;
      if (J.vessel) expect(r && r.guards >= 3 && r.fired, `${J.id}: the alarm brought the guards out on deck (${r && r.guards}); they shoot`);
      if (J.rig) expect(r && r.guards >= 4 && r.fired && S.wave === 3, `${J.id}: three guard waves came up from the boat landing during the download (${r && r.guards} guards)`, S && S.wave);
      if (J.isle) expect(r && r.guards >= 3 && S.dark === 1, `${J.id}: the blackout (searchlights out), the vault alarm brought the guards out on the plateau (${r && r.guards})`, S);
      const loot = S && SD.seaLoot(J, S.main, S.extra);
      expect(S && won() && S.won && S.scout === (J.noScout ? 0 : 1) && S.extra === 1 && S.loot === loot && loot > 0, `guest ${J.id}: played alone start to finish (${(r.seen || []).join(" > ")}): ${J.noScout ? "" : "scouted, "}the extra, ${usd(J.fee + loot)} for fun`, S);
      endRun();
      expect(!V.vehicles.some((v) => v.sideJob === "seajob") && !colliders.some((c) => c.seaJob && !c.off) && !(T.site.anch && T.site.anch.getActiveVessels().length) && !(T.site.rig && T.site.rig.on) && !(T.site.barge && T.site.barge.on) && !IW.ISLE_SITES.some((q) => q.force) && !colliders.some((c) => c.isle && !c.off),
        `${J.id}: after the run the rides, the target and its colliders are gone`);
    }
    expect(calls.length === 0, "guests: zero API calls through every run", calls);
  });

  // ---------------------------------------------------------------- a crew of two (the leader's game; the partner a peer)
  // the partner's position comes in as a peer would (on foot at a spot, or driving out at sea); roles split the steps
  const SC = await import("../src/game/00-scene.js"), ON = await import("../src/game/23-online.js");
  async function crewRun(J) {
    const net = SC.net, sent = [];
    net.state = "on"; net.host = "h1"; net.id = "h1"; net.name = "Lead"; net.ws = { readyState: 1, send(x) { sent.push(x); } };
    for (const id of [...net.peers.keys()]) ON.removePeer(id);
    ON.addPeer("me1", "Mate");
    const mate = net.peers.get("me1");
    // (out at sea "in a boat": a peer's own boat needs the full net state; a swimmer at that spot counts the same here)
    const mateAt = (q, drive = false) => { mate.st = { ...(mate.st || {}), m: "f", p: [q.x, q.y ?? (drive ? -3.4 : 0), q.z], h: 0, sp: 0 }; mate.x = q.x; mate.z = q.z; mate.y = q.y ?? (drive ? -3.4 : 0); };
    calm();
    const p = AP.place(J.id);
    mateAt({ x: p.x + 1.5, z: p.z });
    putAt(p.x, p.z);
    A.actKey("race"); run(0.3);
    const sid = A.actCur() && A.actCur().sid;
    mate.st.ac = [sid, 0, 0, 0, 0]; run(0.3);
    A.actKey("race"); run(0.2);
    mate.st.ac = [sid, 1, 0, 0, 0];
    for (let k = 0; k < 300 && A.actCur() && A.actCur().phase !== "run"; k++) run(0.05);
    mate.st.ac = [sid, 2, 0, 0, 0];
    await settle(); run(0.1);
    const out = { ok: phase() === "run" && A.actCur().members.join() === "h1,me1" };
    expect(out.ok, `crew ${J.id}: the leader runs it with the partner (role ${J.roles[1]}) in the crew`, A.actCur() && A.actCur().members);
    if (!out.ok) { ON.removePeer("me1"); net.state = "off"; return out; }
    const s0 = st(), bTexts = T.myBlocks(J, "B", false).map((e) => e.s.textB || e.s.text);
    expect(s0.subtitle === `JOB · ${J.roles[0].toUpperCase()}` && s0.steps.length === T.myBlocks(J, "A", false).length && s0.steps.length < T.myBlocks(J, "A", true).length && !bTexts.every((x) => s0.steps.some((q) => q.text === x)),
      `crew ${J.id}: my tracker has my role's steps only (${J.roles[0]}: ${s0.steps.length}); the partner's list has theirs (${bTexts.length})`, { sub: s0.subtitle, mine: s0.steps.map((q) => q.text), b: bTexts });
    return { ...out, mate, mateAt, end: () => { if (A.actCur()) { A.leave(""); run(0.2); } ON.removePeer("me1"); net.state = "off"; net.ws = null; calm(); run(0.2); } };
  }
  await guard("crew of two", async () => {
    let c = null;
    try { for (const J of JOBS.filter((q) => q.id === "anchorage-job" || q.id === "saltpan-rig" || q.id === "kingfisher-island")) {
      night(J);
      c = await crewRun(J);
      if (!c.ok) continue;
      const v = myRide();
      if (J.isle) {
        const K = IW.kingPt, cen = K("center"), kf = (lx, lz, y) => T.kfSpot(lx, lz, y);
        boatOrHeli(v, cen.x + 315, cen.z, R.scoutSec + 0.6);
        A.seatNow(T.site.launch); run(0.4);
        // the runner copies the rotation at the radio mast while the sniper's launch is still out at sea
        c.mateAt(K("radioMast")); boatAt(V.car, cen.x - 300, cen.z, 4.6);
        expect(HS().b === 2 && HS().bb === 1 && HS().a === 0, `crew ${J.id}: the runner's rotation copied while the sniper's still bringing the launch (B ${HS().bb}/1, A ${HS().a}/2)`, HS());
        boatAt(V.car, K("berth").x, K("berth").z, 0.5);
        stand(K("generator"), 4.6);
        expect(HS().b === 3, `crew ${J.id}: the launch at the quiet berth, the charge on the generator: the preps are done`, HS());
        stand(K("generator"), 3.6);
        expect(HS().b === 4 && HS().dark === 1, `crew ${J.id}: the sniper blacks the compound out`, HS());
        c.mateAt(kf(T.KFJ.cross[0], T.KFJ.cross[1] + 12, IW.KF.top)); stand(K(T.KFJ.tower), 0.6);
        expect(HS().b === 5, `crew ${J.id}: the sniper's up the tower, the runner's on the plateau`, HS());
        // the crossing waits while nobody covers it; with the sniper back on the tower it goes
        c.mateAt(kf(T.KFJ.cross[0], T.KFJ.cross[1], IW.KF.top)); stand(K("breaker"), 2);
        expect(HS().b === 5 && HS().cov === 0 && D().hold < 0.05, `crew ${J.id}: the sniper off the tower: the runner's crossing waits`, HS());
        stand(K(T.KFJ.tower), 3.6);
        expect(HS().b === 6, `crew ${J.id}: covered from the tower, the runner crosses`, HS());
        c.mateAt(K("vaultIn")); stand(K("breaker"), 0.6);
        expect(HS().b === 7, `crew ${J.id}: the runner's down in the vault, the sniper at the breaker`, HS());
        stand(K("breaker"), 2.4);
        c.mateAt(K("vaultIn")); run(0.1);
        expect(HS().b === 7 && !D().pair.completed, `crew ${J.id}: the breaker alone doesn't open the vault`);
        c.mateAt(K("panel")); stand(K("breaker"), 2.6);
        expect(HS().b === 8 && HS().alarm === 1 && D().pair.completed && !D().pair.usedFallback && D().pair.sides.a.playerId !== D().pair.sides.b.playerId,
          `crew ${J.id}: breaker and panel together, by two players: the vault opens (no fallback); the alarm`, D().pair);
        killGuards();
        c.mateAt(K("plinth")); stand(K("breaker"), 6.6); killGuards();
        stand(kf(T.KFJ.extra[0], T.KFJ.extra[1], IW.KF.vaultY), 2.5);
        c.mateAt({ x: cen.x - 470, z: cen.z }, true);
        boatOrHeli(v, cen.x - 460, cen.z, 0.8);
      } else if (J.vessel) {
        const st0 = T.SHIP_STATE[J.vessel], F = st0.F;
        boatOrHeli(v, F.wx + 110, F.wz, R.scoutSec + 0.6);
        stand(T.quaySpot(J, "prep"), 0.5);
        // the climber goes up the chain and does the engine room while the waiter boards at the stern
        c.mateAt(T.shipPt(J.vessel, "chain")); run(0.3);
        c.mateAt(T.shipPt(J.vessel, "cams")); stand(T.quaySpot(J, "prep"), 4.4);
        c.mateAt(T.shipPt(J.vessel, "power")); run(4.4);
        expect(HS().b === 2 && HS().bb === 3 && HS().a === 0, `crew ${J.id}: the climber's chain, cameras and power done while the waiter's still ashore (B ${HS().bb}/3, A ${HS().a}/1)`, HS());
        const w = F.toW(st0.P.climbs[0].c[0], st0.P.climbs[0].c[1]); swimTo(w, 1.4); run(0.3);
        expect(HS().b === 3, `crew ${J.id}: the waiter aboard: on to the safe room`, HS());
        // the handle alone does nothing; with the relay at the same moment the door opens (two players: no fallback)
        stand(T.shipPt(J.vessel, "safe"), 3);
        expect(HS().b === 3 && !D().pair.completed, `crew ${J.id}: the safe handle alone doesn't open it`);
        c.mateAt(T.shipPt(J.vessel, "relay")); stand(T.shipPt(J.vessel, "safe"), 2.6);
        expect(HS().b === 4 && HS().alarm === 1 && D().pair.completed && !D().pair.usedFallback && D().pair.sides.a.playerId !== D().pair.sides.b.playerId,
          `crew ${J.id}: handle and relay together, by two players: the safe room opens (no fallback); the alarm`, D().pair);
        killGuards();
        stand(T.shipPt(J.vessel, "vault"), 5.6); killGuards();
        stand(T.shipPt(J.vessel, "extra"), 2.5);
        c.mateAt({ x: F.wx - 300, z: F.wz }, true);
        boatOrHeli(v, F.wx - 290, F.wz, 0.8);
      } else {
        const rp = T.rigPt;
        boatOrHeli(v, 940, -60, R.scoutSec + 0.6);
        stand(rp(20, 20, "pad"), 0.4);
        expect(HS().b === 1 && HS().a === 1 && HS().bb === 0, `crew ${J.id}: the pilot's down on the pad; the defender's boat isn't at the landing yet`, HS());
        c.mateAt(rp(-36, 0, "dock")); stand(rp(20, -20, "deck"), 0.6);
        expect(HS().b === 2, `crew ${J.id}: the defender at the boat landing, the hacker at the terminal: the download starts`, HS());
        c.mateAt({ x: 700, z: -60 }, true); stand(rp(20, -20, "deck"), 3); killGuards();
        const p0 = HS().p;
        expect(HS().cov === 0 && p0 < 0.02, `crew ${J.id}: the defender off the rig: the download waits`, HS());
        c.mateAt(rp(0, 0, "deck"));
        for (let k = 0; k < 47 && HS().b === 2; k++) { stand(rp(20, -20, "deck"), 1); killGuards(); }
        expect(HS().b === 3 && HS().wave === 3, `crew ${J.id}: defended the whole way: the 45 s download done at full pace, three waves`, HS());
        stand(rp(-16, 18, "deck"), 3.4);
        A.seatNow(v); run(0.4);
        c.mateAt({ x: 830 - 300, z: -60 }, true);
        boatOrHeli(v, 830 - 290, -60, 0.8);
      }
      const S = HS();
      expect(A.actCur() && A.actCur().ctx.done === 1 && S.won && S.scout && S.extra, `crew ${J.id}: done as a crew of two (${usd(J.fee + S.loot)} for fun)`, S);
      c.end(); c = null;
    } } finally { if (c && c.end) c.end(); SC.net.state = "off"; SC.net.ws = null; for (const id of [...SC.net.peers.keys()]) ON.removePeer(id); }
  });

  let LEAD = null, MATE = null;
  await guard("sign in", async () => {
    const su = await ACC.signUp(tag + "_Lead", "long enough 8");
    if (!su.ok) throw new Error("sign up failed: " + JSON.stringify(su));
    await settle();
    LEAD = { name: tag + "_Lead", token: ACC.sessionToken(), id: db.prepare("SELECT id FROM users WHERE name = ?").get(tag + "_Lead").id };
    world.wallet.balance(LEAD.id);
    MATE = await account(tag + "_Mate");
    for (const u of [LEAD, MATE]) { giveRep(u, "smuggler", 8000); giveRep(u, "broker", 8000); }
    eng.reset(); bridge.reset();
    await eng.refresh();
    const list = eng.missionList();
    expect(JOBS.every((J) => list.some((j) => j.id === J.id && j.status === "ready" && j.crewOnly)), "signed in (Rep 5): the sea jobs are on the board, ready, crew only", list.filter((j) => JOBS.some((J) => J.id === j.id)).map((j) => [j.id, j.status]));
  });
  for (const J of JOBS) await guard(`signed in: ${J.id}`, async () => {
    const d = missionById(J.id), l0 = cash(LEAD), m0 = cash(MATE), n0 = calls.filter((c) => c === "/api/prize").length;
    const s = await eng.start(J.id, { crew: [MATE.name] });
    const inv = ((await call("/api/mission/status", { token: MATE.token })).invites || []).find((q) => q.id === J.id);
    const ac = inv && (await call("/api/mission/accept", { token: MATE.token, ref: inv.ref, accept: true }));
    expect(s.ok && ac && ac.ok, `${J.id}: taken on the board with ${MATE.name} (accepted)`, s);
    const r = await play(J, { noScout: J.id === "iron-tide" });
    const S = r && r.S;
    await settle(); run(0.1); await settle();
    expect(S && won() && eng.current() && eng.current().id === J.id && bridge.run() && bridge.run().role === "leader", `${J.id}: won; the run carried the crew job`);
    await skip(d.limits.minTime + 5);
    const cur = eng.current(), loot = SD.seaLoot(J, S.main, S.extra), base = Math.min(d.payout.max, d.payout.min + loot), want = scaleForCrew(Math.round(base * (S.scout ? 1.1 : 1)), 0, 2).payout;
    expect(cur && cur.phase === "done" && Math.abs(cur.result.total - want) <= 2 && cash(LEAD) - l0 + cash(MATE) - m0 === cur.result.total && calls.filter((c) => c === "/api/prize").length === n0,
      `${J.id}: the server pays (${usd(d.payout.min)} + ${usd(loot)})${S.scout ? " x 1.1 scouted" : ""} x 1.25 = ${usd(want)}, split with ${MATE.name}, once`, { r: cur && cur.result, want });
    endRun(); eng.clear();
    S_(d.cooldown * 60 + 5);
  });
  await guard("left mid-way", async () => {
    const J = JOBS[0], l0 = cash(LEAD);
    const s = await eng.start(J.id, { crew: [MATE.name] });
    const inv = ((await call("/api/mission/status", { token: MATE.token })).invites || []).find((q) => q.id === J.id);
    if (inv) await call("/api/mission/accept", { token: MATE.token, ref: inv.ref, accept: true });
    const r = await play(J, { stopAt: J.barge ? "meet" : "escape" });
    expect(s.ok && r && r.stopped, `${J.id}: started and played half way`);
    A.actKey("quit"); run(0.4); await settle(); run(0.4); await settle();
    const stt = await call("/api/mission/status", { token: LEAD.token });
    expect(!stt.active && !(stt.cooldowns || {})[J.id] && cash(LEAD) === l0, "left mid-way: no pay, no cooldown", { active: stt.active, cd: stt.cooldowns });
    endRun(); eng.clear();
  });
  return fails;
}
