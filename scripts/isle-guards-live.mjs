// check:isleguards, the live part (41.6): the real game headless (scripts/headless.mjs).
//  - Free roam on Kingfisher Island: nothing at load and nothing drawn from the shared random numbers far away; the
//    guards come out only near the island (on open ground, the tower guards on their platforms) and go when you leave;
//    the meter in the live world is slower at night and crouched and faster up close; the warning (leave and they let
//    you go); stay and they fire, radio it in, the alarm, two boats out of the docks and the helicopter off its pad;
//    a body found raises the alarm; the radio mast cut (and the radio-desk guard down) delays it; the boats and the
//    helicopter give up once you're far; Gull Rock and Coral Key have none; frame cost.
//  - The sea jobs (41.9-41.11): Iron Tide's deck patrol before the alarm: seen, the radio call, the alarm early (its
//    guards and stars), and the job still played to the end; the Kingfisher job runs its own watch (free roam's stays
//    off), the blackout puts the searchlights out, the guards show on the map once the rotation's copied; the
//    waiter's uniform keeps the yacht's deck guards off you.
import { bootGame } from "./headless.mjs";

export async function runIsleGuardsLive() {
  let fails = 0;
  const fail = (msg) => { fails++; console.log("FAIL " + msg); };
  const ok = (msg) => console.log("ok   " + msg);
  const expect = (c, msg, info) => (c ? ok(msg) : fail(msg + (info !== undefined ? ": " + JSON.stringify(info) : "")));
  const guard = async (name, fn) => { try { await fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

  // nothing at import: the module has no meshes, no guards, no vehicles of its own
  const realRandom = Math.random;
  const m = await bootGame();
  const P = m["05"], S = m["35"], LW = m["11"], LL = m["14"], CB = m["02"], V = m["04"], C18 = m["18"];
  const A = await import("../src/game/activity.js");
  const GLm = await import("../src/game/isles/guard-live.js");
  const IG = await import("../src/game/isles/isle-guards.js");
  const IW = await import("../src/game/isles/isle-world.js");
  const TW = await import("../src/game/03-time-weather.js");
  const NPC = await import("../src/game/mg-npc.js");
  const { STANCE } = await import("../src/game/stance.js");
  const { NEWMAP } = await import("../src/game/map-mode.js");
  const { WATER_Y, waterAt } = await import("../src/game/water.js");
  if (!NEWMAP) { console.log("the islands are on the redeveloped map only"); return 0; }
  let t = 0;
  const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { if (each) each(); t += 1 / 60; S.step(1 / 60, t); } };
  const calm = () => { LW.law.stars = 0; LW.law.heat = 0; LW.law.reports.length = 0; LL.clearPolice(); };
  const KC = { x: 780, z: 740 };
  const FR = GLm.freeRoamWatch(), RESP = GLm.isleResponse();
  const heal = () => { C18.pl.hp = 100; };
  const put = (x, z, y) => {
    if (P.session.mode !== "foot") A.dismountNow(x, z, 0);
    P.player.pos.set(x, y ?? CB.landHeightAt(x, z, 40), z); P.player.vel.set(0, 0, 0); P.player.air = null; P.player.swim = null;
  };
  const hold = (x, z, y) => () => { put(x, z, y); heal(); };
  const swimAt = (x, z) => () => { put(x, z, -3.4); P.player.swim = { vy: 0, t: 0 }; heal(); };
  const stand = (sec, x, z, y) => run(sec, hold(x, z, y));
  run(0.5);
  expect(!FR.W && !RESP.on && !V.vehicles.some((v) => v.isleResp) && NPC.activeSquads() === 0, "at load: no island guards, no squad, no boats or helicopter of theirs");
  // far away (the city): stepping draws nothing from the shared random numbers for the islands' guards
  {
    put(0, 0);
    run(0.3);
    let n = 0; const r0 = Math.random; Math.random = () => { n++; return r0(); };
    const W0 = GLm.stepIsleGuards; for (let i = 0; i < 120; i++) W0(1 / 60);
    Math.random = r0;
    expect(n === 0 && !FR.W, "away from Kingfisher the guards' step draws no random numbers and puts nobody out", n);
  }
  void realRandom;

  // ---------------------------------------------------------------- free roam: out near, gone far
  const beach = { x: KC.x - 150, z: KC.z + 10 };   // the west beach, by the docks' patrol (out of its path a while)
  const sea = { x: KC.x - 250, z: KC.z + 60 };     // in the water, out of every guard's reach
  const reset = () => { GLm.resetIsleGuards(); calm(); heal(); STANCE.want = "stand"; };
  await guard("free roam: near and far", async () => {
    reset(); TW.set_tod(13);
    run(1, swimAt(sea.x, sea.z));
    const W = FR.W;
    expect(W && W.peds.size === 10 && W.living() === 10, `in the water 250 m off Kingfisher: the island's 10 guards are out (${W && W.peds.size})`);
    const site = IW.isleSite("kingfisher");
    let groundOk = true, why = [];
    for (const [id, p] of W.peds) {
      const q = W.posts.get(id);
      const want = q.y != null ? q.y : CB.landHeightAt(p.pos.x, p.pos.z, p.pos.y + 0.6);
      const wet = waterAt(p.pos.x, p.pos.z);
      if (Math.abs(p.pos.y - want) > 0.05 || (q.y == null && (p.pos.y < WATER_Y + 0.3 || (wet && wet.depth > 0.3)))) { groundOk = false; why.push([id, p.pos.y, want]); }
    }
    expect(groundOk && site.solid, "every guard on open ground (none in the sea), the three tower guards up on their platforms", why);
    const towersN = [...W.peds.keys()].filter((id) => W.posts.get(id).towerId).length, lights = W.sys.towers.length;
    expect(towersN === 3 && lights === 4 && W.sys.towers.filter((q) => q.guardId).length === 3 && W.sys.radioDeskGuardId === "desk", "three manned searchlights and an unmanned one (south-west), the radio desk's guard");
    const h0 = W.sys.towers.map((q) => q.heading); run(1, swimAt(sea.x, sea.z));
    const pv = IW.isleObj("kingfisher").nearGroup.getObjectByName("kf-tower-nw-searchlight");
    expect(W.sys.towers.every((q, i) => q.heading !== h0[i]) && pv && Math.abs(pv.rotation.y - (W.sys.towers[0].heading - 0.78)) < 1e-6 && pv.rotation.x > Math.PI / 2,
      "the searchlights sweep (the beams turn with the system's cones, tipped down at the ground)");
    const r0 = W.sys.guards.find((g) => g.id === "court-a"); const x0 = r0.x, z0 = r0.z; run(1, swimAt(sea.x, sea.z));
    const r1 = W.sys.guards.find((g) => g.id === "court-a");
    expect(Math.hypot(r1.x - x0, r1.z - z0) > 1 && Math.abs(W.peds.get("court-a").pos.x - r1.x) < 0.2, "they walk their rounds (the gunmen follow the patrol routes)");
    const sq = W.sq, peds = [...W.peds.values()];
    put(KC.x - 600, KC.z - 600, -3.4); P.player.swim = { vy: 0, t: 0 };
    run(1, swimAt(KC.x - 600, KC.z - 600));
    expect(!FR.W && !NPC.activeSquads() && !sq.alive && peds.every((p) => !p.isleW && p.mg !== sq), "far out to sea (600 m off): every guard gone, the gunmen back to the city's people");
    expect(!IW.ISLE_SITES.filter((q) => q.id === "gull-rock" || q.id === "coral-key").some(() => FR.W), "Gull Rock and Coral Key are public: no guards (only Kingfisher has a watch)");
    put(IW.ISLE_SITES.find((q) => q.id === "coral-key").c.x, IW.ISLE_SITES.find((q) => q.id === "coral-key").c.z);
    run(1.5, hold(IW.ISLE_SITES.find((q) => q.id === "coral-key").c.x, IW.ISLE_SITES.find((q) => q.id === "coral-key").c.z));
    expect(!FR.W && NPC.activeSquads() === 0, "standing on Coral Key: nobody comes for you");
  });

  // ---------------------------------------------------------------- the meter in the live world: dark, crouched, closer
  // the radio desk's guard stands still at the shack's door looking out (+z): stand in front of them and count
  const deskFill = (o) => {
    reset(); TW.set_tod(o.night ? 23 : 13);
    run(0.6, swimAt(sea.x, sea.z));
    STANCE.want = o.crouch ? "crouch" : "stand";   // (after the swim: swimming stands you up)
    const W = FR.W, g = W.sys.guards.find((q) => q.id === "desk"), dz = o.d || 6;
    // (only the desk can see this spot: the others are moved well away for the count)
    for (const q of W.sys.guards) if (q.id !== "desk") W.sys = IG.placeGuard(W.sys, q.id, KC.x - 500, KC.z - 500, 0);
    W.sys = { ...W.sys, towers: W.sys.towers.map((q) => ({ ...q, baseSearchlightOn: false, searchlightOn: false })) };
    let n = 0;
    for (; n < 1200; n++) {
      for (const q of W.sys.guards) if (q.id !== "desk") W.sys = IG.placeGuard(W.sys, q.id, KC.x - 500, KC.z - 500, 0);
      run(1 / 60, () => { put(g.x, g.z + dz); heal(); });
      if (W.meter >= 1 || W.spotted) break;
    }
    STANCE.want = "stand";
    return n;
  };
  await guard("free roam: the meter", async () => {
    const day = deskFill({}), night = deskFill({ night: true }), crouch = deskFill({ crouch: true }), both = deskFill({ night: true, crouch: true }), close = deskFill({ d: 3 }), far = deskFill({ d: 12 });
    expect(day > 20 && night > day * 1.4 && crouch > day * 1.5 && both > night && both > crouch && both < 1200, `in the live world: seen in ${(day / 60).toFixed(1)} s by day, ${(night / 60).toFixed(1)} s at night, ${(crouch / 60).toFixed(1)} s crouched, ${(both / 60).toFixed(1)} s both`, { day, night, crouch, both });
    expect(close < day && far > day, `closer is faster: ${(close / 60).toFixed(1)} s at 3 m, ${(far / 60).toFixed(1)} s at 12 m`, { close, far });
  });

  // ---------------------------------------------------------------- the warning, then the alarm and what it brings
  await guard("free roam: warning and alarm", async () => {
    deskFill({});
    const W = FR.W, g = W.sys.guards.find((q) => q.id === "desk");
    run(0.3, () => { put(g.x, g.z + 6); heal(); });
    expect(FR.warned && W.sys.alarmState === "idle" && !W.alarmed, "spotted on the island: a warning first (no radio call yet)");
    // off the island in time: they let you go
    run(1, swimAt(sea.x, sea.z));
    expect(!FR.warned && W.sys.alarmState === "idle" && !W.hostileN && FR.cool > 0, "off the island in time: they let you go (no call, nobody hostile)");
    // spotted again (after the cool-down) and staying: they open fire and radio it in, then the alarm
    run(GLm.GL.coolSec + 0.2, swimAt(sea.x, sea.z));
    let n = 0; for (; n < 600 && !FR.warned; n++) run(1 / 60, () => { for (const q of W.sys.guards) if (q.id !== "desk") W.sys = IG.placeGuard(W.sys, q.id, KC.x - 500, KC.z - 500, 0); put(g.x, g.z + 6); heal(); });
    run(GLm.GL.warnSec + 0.3, () => { put(g.x, g.z + 6); heal(); });
    expect(W.sys.alarmState === "countdown" && W.hostileN >= 1 && W.sys.radioCall && W.sys.radioCall.kind === "spotted", "stayed past the warning: they turn on you and radio it in (the countdown)", { st: W.sys.alarmState, h: W.hostileN });
    const left = W.sys.alarmRemainingMs / 1000;
    run(left + 0.2, () => { put(g.x, g.z + 6); heal(); });
    expect(W.alarmed && FR.alarm && [...W.peds.values()].every((p) => p.mgDead || p.isleHostile) && LW.law.stars === 0,
      "the alarm: every guard fights (no police stars: it's the island's own security)", { stars: LW.law.stars });
    const pad = IW.kingPt("helipad");
    expect(RESP.on && RESP.boats.length === 2 && RESP.boats.every((b) => b.isBoat && b.noEnter && waterAt(b.pos.x, b.pos.z)) && RESP.heli && RESP.heli.isHeli && Math.hypot(RESP.heli.pos.x - pad.x, RESP.heli.pos.z - pad.z) < 25,
      "two of the compound's boats come out of the docks; the island's helicopter on its helipad", { b: RESP.boats.length, h: !!RESP.heli });
    const hy = RESP.heli.pos.y, fired0 = [...W.peds.values()].reduce((a, p) => a + (p.mgFired | 0), 0);
    run(4, () => { put(g.x, g.z + 6); heal(); });
    const fired = [...W.peds.values()].reduce((a, p) => a + (p.mgFired | 0), 0);
    expect(RESP.heli.pos.y > hy + 8 && fired !== fired0, "the helicopter lifts off and comes round; the guards shoot", { y: RESP.heli.pos.y, hy });
    // the boats chase you out at sea, then give up once you're far
    const b0 = RESP.boats.map((b) => b.pos.clone());
    run(4, swimAt(sea.x, sea.z));
    expect(RESP.boats.some((b, i) => b.pos.distanceTo(b0[i]) > 8), "the boats come after you", RESP.boats.map((b) => [b.pos.x, b.pos.z]));
    run(GLm.GL.alarmEndSec + 8, swimAt(KC.x - 700, KC.z));
    expect(!FR.W && RESP.leaving && (RESP.on === false || (RESP.boats.length + (RESP.heli ? 1 : 0)) <= 3), "far away for a while: the guards are gone and the boats and the helicopter give up");
    run(25, swimAt(KC.x - 900, KC.z));
    expect(!RESP.on && !V.vehicles.some((v) => v.isleResp), "and they're gone (nothing of theirs left in the world)");
  });

  // ---------------------------------------------------------------- a body found; the mast cut and the radio desk down
  await guard("free roam: a body, the mast, the radio desk", async () => {
    reset(); TW.set_tod(23);
    run(0.6, swimAt(sea.x, sea.z));
    let W = FR.W;
    const desk = W.sys.guards.find((q) => q.id === "desk");
    // court-a is taken down where the desk's guard is looking (you're out at sea, unseen)
    run(0.1, () => { W.sys = IG.placeGuard(W.sys, "court-a", desk.x + 1, desk.z + 7, 0); swimAt(sea.x, sea.z)(); });
    W.peds.get("court-a").hp = 0;
    run(0.6, swimAt(sea.x, sea.z));
    expect(W.sys.alarmState === "countdown" && W.sys.radioCall.kind === "body" && W.sys.bodySeenBy === "desk", "a guard down where another can see it: the body is found and radioed in", { st: W.sys.alarmState, k: W.sys.radioCall });
    expect(W.sys.alarmRemainingMs <= IG.ISLE_GUARD_TUNING.alarmDelayMs, "(the base delay: mast and desk intact)");
    // the mast: crouched at its foot at night, behind the desk's guard; then a call takes longer to become the alarm
    reset(); TW.set_tod(23);
    run(0.6, swimAt(sea.x, sea.z));
    W = FR.W;
    const M = GLm.KF_MAST;
    STANCE.want = "crouch";
    stand(GLm.GL.mastSec + 0.4, M.x, M.z, CB.landHeightAt(M.x, M.z, M.y + 1));
    STANCE.want = "stand";
    expect(W.mastCut && !W.sys.radioMastIntact, "crouched at the radio mast's foot for 3 s: its cable cut");
    W.callIn("ridge", null);
    const withMast = W.sys.alarmRemainingMs;
    W.peds.get("desk").hp = 0;
    run(0.1, swimAt(sea.x, sea.z));
    const withBoth = W.sys.alarmRemainingMs;
    expect(withMast >= IG.ISLE_GUARD_TUNING.alarmDelayMs + IG.ISLE_GUARD_TUNING.mastCutDelayBonusMs - 50 && withBoth > withMast + 3500 && !W.sys.radioDeskIntact,
      `the mast cut: a call takes ${(withMast / 1000).toFixed(1)} s to become the alarm (5 s intact); the radio-desk guard down too: ${(withBoth / 1000).toFixed(1)} s`, { withMast, withBoth });
    run(IG.ISLE_GUARD_TUNING.alarmDelayMs / 1000 + 0.3, swimAt(sea.x, sea.z));
    expect(!W.alarmed, "at the base 5 s there's still no alarm");
    run(withBoth / 1000, swimAt(sea.x, sea.z));
    expect(W.alarmed, "it comes after the longer delay");
    reset();
    run(2, swimAt(KC.x - 900, KC.z));
  });

  // ---------------------------------------------------------------- frame cost
  await guard("frame cost", async () => {
    reset(); TW.set_tod(13);
    run(0.6, swimAt(sea.x, sea.z));
    const W = FR.W, N = 600;
    let t0 = performance.now();
    for (let i = 0; i < N; i++) GLm.stepIsleGuards(1 / 60);
    const step = (performance.now() - t0) / N;
    // all ten out and patrolling, me in a searchlight's way: the watch's step alone
    const tg = [{ id: "me", x: beach.x, y: 0, z: beach.z, foot: true }];
    t0 = performance.now();
    for (let i = 0; i < N; i++) W.step(1 / 60, tg, { isNight: true });
    const wstep = (performance.now() - t0) / N;
    console.log(`     frame cost: stepIsleGuards ${(step * 1000).toFixed(1)} µs a frame with Kingfisher's 10 guards out (the watch's own step ${(wstep * 1000).toFixed(1)} µs); 0 when nobody's near`);
    expect(step < 0.6 && wstep < 0.6, "frame cost: well under a millisecond a frame with every guard out", { step, wstep });
    reset();
    run(2, swimAt(KC.x - 900, KC.z));
  });

  // ---------------------------------------------------------------- the sea jobs before the alarm
  await guard("sea jobs: the watch", async () => {
    const ACC = await import("../src/game/account.js");
    const ECO = await import("../src/game/economy.js");
    const AP = await import("../src/game/activity-places.js");
    const O = await import("../src/game/objectives.js");
    const { ui } = await import("../src/game/ctx.js");
    const SD = await import("../src/game/missions/data/sea-jobs.js");
    const el = () => ({ style: {}, dataset: {}, innerHTML: "", textContent: "" });
    ui.actHudRef = { current: el() }; ui.actBigRef = { current: el() }; ui.actResRef = { current: el() };
    const calls = [];
    const noNet = async (url) => { calls.push(String(url)); return { status: 503, text: async () => "{}", json: async () => ({ ok: false }) }; };
    globalThis.fetch = noNet;
    const store = new Map();
    ACC.configure({ fetch: noNet, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } });
    ECO.configureEconomy({ fetch: noNet });
    ACC.playAsGuest(); ECO.startEconomy();
    const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((res) => setTimeout(res, 0)); };
    await settle();
    for (let k = 0; k < 6; k++) { run(0.3); await settle(); }
    const SJm = await import("../src/game/missions/sea-jobs.js");
    const T = SJm.__test;
    const phase = () => (A.actCur() ? A.actCur().phase : "none");
    const D = () => A.actCur().ctx.data, HS = () => D().S;
    const start = async (id) => {
      reset();
      const p = AP.place(id);
      A.dismountNow(p.x, p.z, 0); run(0.1);
      A.actKey("race"); run(0.6);
      for (let i = 0; i < 600 && phase() === "count"; i++) run(1 / 60);
      await settle(); run(0.1);
      return phase() === "run";
    };
    const endRun = () => { if (A.actCur()) { A.actKey("quit"); run(0.3); } for (let i = 0; i < 600 && A.actCur(); i++) run(1 / 60); calm(); run(0.2); };
    const killAll = () => { const q = D().sq; if (q) for (const g of q.peds) g.hp = 0; heal(); };
    const deck = (kind, lx, lz) => { const st = T.SHIP_STATE[kind], w = st.F.toW(lx, lz); return { x: w.x, y: st.y, z: w.z }; };

    // Iron Tide (the freighter): on deck in front of the bow patrol, before the manifest's alarm
    TW.set_tod(13);
    expect(await start("iron-tide"), "iron-tide: started as a guest");
    const J = SD.seaJobById("iron-tide");
    expect(!D().watch && !D().sq, "iron-tide: no deck guards while the crew's far off (at the quay)");
    const g0 = deck("freighter", 0, 26);
    stand(0.3, g0.x, g0.z, g0.y);
    const W = D().watch;
    expect(W && W.peds.size === 3 && D().sq && W.sq === D().sq && !HS().alarm, "iron-tide: aboard the freighter: its three deck patrols are out (in the job's squad), no alarm yet", W && W.peds.size);
    let sawSeen = false, sawCall = false;
    for (let i = 0; i < 60 * 12 && !HS().alarm; i++) {
      const bow = W.sys.guards.find((q) => q.id === "bow"), fx = bow.x + Math.sin(bow.heading) * 5, fz = bow.z + Math.cos(bow.heading) * 5;
      run(1 / 60, () => { put(fx, fz, g0.y); heal(); });
      if (HS().sn > 0) sawSeen = true;
      if (HS().call > 0) sawCall = true;
    }
    const hud = ui.actHudRef.current.innerHTML || "";
    expect(sawSeen && sawCall && HS().alarm === 1 && HS().early === 1 && HS().b < 4 && !HS().read, "iron-tide: seen on deck: the meter (SEEN %), the radio call, the alarm comes early (before the manifest's)", { b: HS().b, sn: sawSeen, call: sawCall });
    run(0.5, () => { put(g0.x, g0.z, g0.y); heal(); });
    expect(D().sq.peds.filter((p) => !p.mgDead).length >= 3 && [...W.peds.values()].every((p) => p.isleHostile || p.mgDead) && LW.law.stars >= 2,
      "iron-tide: the early alarm brings its consequences: every guard fights, more come up, the stars", { stars: LW.law.stars });
    void hud;
    // and the job can still be done: the steps from the script, the guards taken out as they come
    killAll();
    const play = () => {
      for (let n = 0; n < 40; n++) {
        const S = HS();
        if (!S || S.won || S.lost || phase() !== "run") return;
        killAll();
        const list = T.myBlocks(J, "A", true), idx = list.findIndex((e) => e.bi > S.b || (e.bi === S.b && (e.side === undefined || e.si >= (e.side ? S.bb : S.a))));
        const e = list[idx], s = e && e.s;
        if (!s) return;
        const at = typeof s.at === "function" ? s.at(S) : s.at;
        if (s.type === "scout") { const v = D().rides[0]; A.seatNow(v); run(0.2); run(0.4, () => { v.pos.set(at.x + 90, v.pos.y, at.z + 90); v.vel.set(0, 0, 0); }); continue; }
        if (s.type === "go" && s.drive) { const v = D().rides[0]; A.seatNow(v); run(0.2); run(0.5, () => { v.pos.set(at.x, v.pos.y, at.z); v.vel.set(0, 0, 0); }); continue; }
        if (s.type === "go" || s.type === "hold") { stand((s.sec || 0) + 0.6, at.x, at.z, at.y ?? undefined); continue; }
        if (s.type === "board") { const st0 = T.SHIP_STATE[J.vessel], c = st0.P.climbs[0], w = st0.F.toW(c.c[0], c.c[1]); run(1.4, swimAt(w.x, w.z)); run(0.3); continue; }
        if (s.type === "duo") { for (let k = 0; k < Math.ceil(s.sec / SD.SEA_JOB_RULES.soloSlow + 2); k++) { stand(1, at.x, at.z, at.y); killAll(); } continue; }
        if (s.type === "escape") { const v = D().rides[0]; A.seatNow(v); run(0.2); const st0 = T.SHIP_STATE[J.vessel]; run(0.8, () => { v.pos.set(st0.F.wx - SD.SEA_JOB_RULES.escapeR - 30, v.pos.y, st0.F.wz); v.vel.set(0, 0, 0); heal(); }); continue; }
        fail(`iron-tide: no way to play ${s.id}`); return;
      }
    };
    play();
    const S = HS();
    expect(S && S.won && phase() === "results" && A.actCur().res.won, "iron-tide: spotted early and still played to the end (won)", S && { b: S.b, won: S.won, lost: S.lost });
    endRun();
    expect(!V.vehicles.some((v) => v.sideJob === "seajob") && NPC.activeSquads() === 0, "iron-tide: after the run its guards and rides are gone");

    // the yacht: the waiter's uniform keeps the deck guards off you (A)
    expect(await start("anchorage-job"), "anchorage-job: started as a guest");
    const up = T.quaySpot(SD.seaJobById("anchorage-job"), "prep");
    const v0 = D().rides[0]; A.seatNow(v0); run(0.2);
    const st1 = T.SHIP_STATE.superyacht;
    run(SD.SEA_JOB_RULES.scoutSec + 0.6, () => { v0.pos.set(st1.F.wx + 110, v0.pos.y, st1.F.wz); v0.vel.set(0, 0, 0); });   // (scouted)
    stand(0.8, up.x, up.z);
    expect(HS().disg === 1, "anchorage-job: the waiter's uniform collected");
    const yd = deck("superyacht", 0, 0);
    stand(0.3, yd.x, yd.z, yd.y);
    const WY = D().watch;
    for (let i = 0; i < 60 * 6; i++) { const g = WY.sys.guards[0]; run(1 / 60, () => { put(g.x + Math.sin(g.heading) * 3, g.z + Math.cos(g.heading) * 3, yd.y); heal(); }); }
    expect(WY && WY.peds.size === 2 && !HS().alarm && WY.meter === 0, "anchorage-job: in the uniform, 3 m in front of a deck guard for 6 s: they take no notice", WY && { m: WY.meter, a: HS().alarm });
    endRun();

    // Kingfisher: the job's own watch (free roam's stays off), the blackout puts the searchlights out, the map
    TW.set_tod(22);
    expect(await start("kingfisher-island"), "kingfisher-island: started as a guest at night");
    const cen = IW.kingPt("center");
    run(0.5, swimAt(cen.x - 240, cen.z + 60));
    const WK = D().watch;
    expect(WK && WK.peds.size === 10 && !FR.W && WK.sys.towers.length === 4 && O.objState().markers.every((q) => q.label !== "Guard"),
      "kingfisher-island: near the island the job's own watch (10 guards, 4 searchlights); free roam's is off; no guards on the map before the rotation's copied", { w: WK && WK.peds.size, fr: !!FR.W });
    D().S.rot = 1; run(0.6, swimAt(cen.x - 240, cen.z + 60));
    expect(O.objState().markers.some((q) => q.label === "Guard"), "kingfisher-island: the rotation copied: the guards show on the map");
    D().S.dark = 1; run(0.3, swimAt(cen.x - 240, cen.z + 60));
    expect(WK.sys.towers.every((q) => !q.searchlightOn), "kingfisher-island: the blackout: every searchlight out (no searchlight spots anyone)");
    endRun();
    expect(!RESP.on && !V.vehicles.some((v) => v.isleResp || v.sideJob === "seajob") && NPC.activeSquads() === 0, "kingfisher-island: after the run nothing of it is left");
    expect(calls.length === 0, "guests: no API calls", calls);
  });

  // the Coral Key villa's dock: a call point for an owned boat (owned-craft.js callAnchors)
  await guard("coral key berth", async () => {
    const OC = await import("../src/game/owned-craft.js");
    const B = IW.ISLE_BERTHS.find((q) => q.id === "coral-key");
    const anchors = OC.callAnchors("boat");
    const a = anchors.find((q) => Math.hypot(q.x - B.x, q.z - B.z) < 1);
    put(B.x, B.z + 12); run(0.6, hold(B.x, B.z + 12));
    const spots = a ? OC.spotsNear("boat", { ...a, kind: "motor" }, null, 3) : [];
    expect(a && spots.length > 0 && spots.every((q) => waterAt(q.x, q.z) && waterAt(q.x, q.z).depth > 1.2), `Coral Key's landing (the villa's dock) is a call point for an owned boat: ${spots.length} berths in deep water by it`, spots);
  });
  return fails;
}
