// check:isleguards (online plan 41.6): island guard AI stub, headless & pure Node.
//  - patrol routes move guards cleanly and wrap waypoints; dead guards hold position;
//  - searchlight cones sweep smoothly and turn off during blackout;
//  - detection is strictly slower at night vs day, strictly slower crouched vs standing,
//    strictly faster inside an active searchlight cone, and searchlight detection stops in blackout;
//  - detection reaching 1.0 or seeing a "body" / "cut_fence" triggers a radio call & alarm countdown;
//  - disabling the radio mast or incapacitating the radio-desk guard strictly delays the alarm
//    (both before and during countdown, stacking together, idempotent);
//  - firing the alarm summons patrol boats on all islands and a helicopter ONLY on hasHeli: true islands;
//  - state transitions are pure/immutable and deterministic.
// Exit code 1 on any failure.   npm run check:isleguards
import assert from "node:assert/strict";
import {
  ISLE_GUARD_TUNING,
  computeAlarmDelayMs,
  createIsleGuardSystem,
  disableRadioMast,
  incapacitateRadioDesk,
  isPointInCone,
  reportSuspicious,
  stepDetection,
  stepPatrol,
  tickAlarm,
} from "../src/game/isles/isle-guards.js";

let fails = 0;
const ok = (m) => console.log("ok   " + m);
const fail = (m) => { fails++; console.log("FAIL " + m); };
const expect = (c, m, info = "") => (c ? ok(m) : fail(m + (info ? ": " + info : "")));

// 1. Tuning bounds
expect(ISLE_GUARD_TUNING.baseDetectRate > 0, "baseDetectRate > 0");
expect(ISLE_GUARD_TUNING.crouchMult > 0 && ISLE_GUARD_TUNING.crouchMult < 1, "crouchMult < 1");
expect(ISLE_GUARD_TUNING.nightMult > 0 && ISLE_GUARD_TUNING.nightMult < 1, "nightMult < 1");
expect(ISLE_GUARD_TUNING.searchlightMult > 1, "searchlightMult > 1");
expect(ISLE_GUARD_TUNING.alarmDelayMs > 0, "alarmDelayMs > 0");
expect(ISLE_GUARD_TUNING.mastCutDelayBonusMs > 0, "mastCutDelayBonusMs > 0");
expect(ISLE_GUARD_TUNING.radioDeskDownDelayBonusMs > 0, "radioDeskDownDelayBonusMs > 0");
expect(ISLE_GUARD_TUNING.patrolBoatCount >= 1, "patrolBoatCount >= 1");
expect(ISLE_GUARD_TUNING.kingfisherHeliEnabled === true, "kingfisherHeliEnabled is true");

// 2. Patrol routes & searchlight sweep / blackout
{
  const base = createIsleGuardSystem({
    islandId: "gull-rock",
    guards: [
      {
        id: "g1",
        patrolPoints: [{ x: 0, z: 0 }, { x: 0, z: 10 }, { x: 10, z: 10 }],
        x: 0,
        z: 0,
        heading: 0,
        viewRange: 20,
        viewHalfAngle: Math.PI / 4,
        speed: 5,
        alive: true,
        detection: 0,
      },
      {
        id: "g_dead",
        patrolPoints: [{ x: 5, z: 5 }, { x: 15, z: 5 }],
        x: 5,
        z: 5,
        heading: 0,
        viewRange: 20,
        viewHalfAngle: Math.PI / 4,
        alive: false,
        detection: 0,
      },
    ],
    towers: [
      {
        id: "t1",
        x: 0,
        z: 0,
        heading: 0,
        sweepHalfAngle: Math.PI / 3,
        range: 40,
        coneHalfAngle: Math.PI / 8,
        searchlightOn: true,
      },
    ],
  });

  const s1 = stepPatrol(base, 1.0); // g1 moves 5 m toward (0, 10)
  expect(Math.abs(s1.guards[0].z - 5) < 1e-6 && Math.abs(s1.guards[0].x) < 1e-6, "guard moves along patrol leg");
  expect(Math.abs(s1.guards[0].heading - 0) < 1e-6, "guard heading aligns with +z leg");
  expect(s1.guards[1].x === 5 && s1.guards[1].z === 5, "incapacitated guard does not patrol");
  expect(s1.towers[0].searchlightOn === true && s1.towers[0].heading !== base.towers[0].heading, "tower searchlight sweeps when on");

  const s2 = stepPatrol(s1, 2.0); // 10 m more: reaches (0,10) and turns +x to (5,10)
  expect(Math.abs(s2.guards[0].x - 5) < 1e-6 && Math.abs(s2.guards[0].z - 10) < 1e-6, "guard turns cleanly onto next patrol leg");
  expect(Math.abs(s2.guards[0].heading - Math.PI / 2) < 1e-6, "guard heading updates to +x leg");

  // Wrap around with larger step
  const s3 = stepPatrol(s2, 4.0);
  expect(Number.isFinite(s3.guards[0].x) && Number.isFinite(s3.guards[0].z), "guard patrol wraps cleanly on multi-leg dt");

  // Blackout turns searchlights off and stops sweep
  const bo1 = stepPatrol(s1, 1.0, { blackout: true });
  expect(bo1.towers[0].searchlightOn === false, "blackout turns tower searchlight cone off");
  const bo2 = stepPatrol(bo1, 1.0, { blackout: true });
  expect(bo2.towers[0].heading === bo1.towers[0].heading && bo2.towers[0].searchlightOn === false, "blackout keeps cone off and stops sweep");
  const restored = stepPatrol(bo2, 0.5, { blackout: false });
  expect(restored.towers[0].searchlightOn === true, "searchlight cone restores when blackout clears");

  // Original snapshot untouched (immutable)
  expect(base.guards[0].z === 0 && base.towers[0].heading === 0 && base.towers[0].searchlightOn === true, "stepPatrol does not mutate input state");
}

// 3. Detection rates: day vs night, standing vs crouched, searchlight on vs off vs blackout
{
  const mkSys = (searchlightOn = true) =>
    createIsleGuardSystem({
      islandId: "kingfisher",
      hasHeli: true,
      guards: [
        {
          id: "g1",
          patrolPoints: [{ x: 0, z: 0 }],
          x: 0,
          z: 0,
          heading: 0,
          viewRange: 25,
          viewHalfAngle: Math.PI / 4,
          alive: true,
          detection: 0,
        },
      ],
      towers: [
        {
          id: "t1",
          x: 0,
          z: 0,
          heading: 0,
          sweepHalfAngle: 0,
          range: 30,
          coneHalfAngle: Math.PI / 6,
          searchlightOn,
        },
      ],
    });

  const targetInFront = { x: 0, z: 10 };
  const targetBehind = { x: 0, z: -10 };
  const dt = 0.25;

  const noLight = mkSys(false);
  const dDayStand = stepDetection(noLight, targetInFront, { dt, isNight: false, crouched: false, blackout: false }).guards[0].detection;
  const dNightStand = stepDetection(noLight, targetInFront, { dt, isNight: true, crouched: false, blackout: false }).guards[0].detection;
  const dDayCrouch = stepDetection(noLight, targetInFront, { dt, isNight: false, crouched: true, blackout: false }).guards[0].detection;
  const dNightCrouch = stepDetection(noLight, targetInFront, { dt, isNight: true, crouched: true, blackout: false }).guards[0].detection;

  expect(dNightStand > 0 && dNightStand < dDayStand, "detection strictly slower at night vs day", `${dNightStand} vs ${dDayStand}`);
  expect(dDayCrouch > 0 && dDayCrouch < dDayStand, "detection strictly slower crouched vs standing", `${dDayCrouch} vs ${dDayStand}`);
  expect(dNightCrouch > 0 && dNightCrouch < dNightStand && dNightCrouch < dDayCrouch, "night + crouch slows detection further");

  const withLight = mkSys(true);
  const dLitDay = stepDetection(withLight, targetInFront, { dt, isNight: false, crouched: false, blackout: false }).guards[0].detection;
  const dLitNight = stepDetection(withLight, targetInFront, { dt, isNight: true, crouched: false, blackout: false }).guards[0].detection;
  const dBlackout = stepDetection(withLight, targetInFront, { dt, isNight: false, crouched: false, blackout: true }).guards[0].detection;

  expect(dLitDay > dDayStand, "detection strictly faster inside active searchlight cone (day)", `${dLitDay} vs ${dDayStand}`);
  expect(dLitNight > dNightStand, "detection strictly faster inside active searchlight cone (night)", `${dLitNight} vs ${dNightStand}`);
  expect(Math.abs(dBlackout - dDayStand) < 1e-9, "blackout disables searchlight boost");

  // Searchlight cone alone (target behind guard) detects when on, disabled when blackout
  const litOnlyTower = createIsleGuardSystem({
    islandId: "kingfisher",
    guards: [{ id: "g1", patrolPoints: [{ x: 0, z: 0 }], x: 0, z: 0, heading: 0, viewRange: 20, viewHalfAngle: Math.PI / 6, alive: true, detection: 0 }],
    towers: [{ id: "t1", x: 0, z: 0, heading: Math.PI, sweepHalfAngle: 0, range: 25, coneHalfAngle: Math.PI / 6, searchlightOn: true }],
  });
  const spotLit = stepDetection(litOnlyTower, targetBehind, { dt: 0.5, isNight: true, crouched: false, blackout: false });
  const spotBlackout = stepDetection(litOnlyTower, targetBehind, { dt: 0.5, isNight: true, crouched: false, blackout: true });
  expect(spotLit.guards[0].detection > 0, "active tower searchlight spots target outside guard cone");
  expect(spotBlackout.guards[0].detection === 0 && spotBlackout.towers[0].searchlightOn === false, "blackout turns tower cones off and disables searchlight detection");

  // Detection hitting 1.0 triggers radio call -> alarm countdown
  let spotted = mkSys(false);
  spotted = stepDetection(spotted, targetInFront, { dt: 5.0, isNight: false, crouched: false, blackout: false });
  expect(spotted.guards[0].detection === 1, "detection clamps at 1.0");
  expect(spotted.alarmState === "countdown" && spotted.radioCall?.kind === "spotted", "detection 1.0 starts radio call and alarm countdown");
  expect(spotted.alarmActive === false, "alarm is not active immediately during countdown");

  // Cone helper sanity
  expect(isPointInCone(0, 0, 0, 10, Math.PI / 4, 0, 10) === true, "isPointInCone includes range boundary on axis");
  expect(isPointInCone(0, 0, 0, 10, Math.PI / 4, 0, 10.5) === false, "isPointInCone excludes outside range");
  expect(isPointInCone(0, 0, 0, 10, Math.PI / 4, 10, 0) === false, "isPointInCone excludes outside half-angle");
}

// 4. Suspicious reports ("body" and "cut_fence") start countdown
{
  const base = createIsleGuardSystem({
    islandId: "coral-key",
    hasHeli: false,
    guards: [{ id: "g1", patrolPoints: [{ x: 0, z: 0 }], x: 0, z: 0, heading: 0, viewRange: 20, viewHalfAngle: Math.PI / 4, alive: true, detection: 0 }],
    towers: [],
  });

  const bodyCall = reportSuspicious(base, "body", { x: 12, z: -4 });
  expect(bodyCall.alarmState === "countdown" && bodyCall.radioCall?.kind === "body", "seeing a body triggers radio call and alarm countdown");
  expect(bodyCall.alarmRemainingMs === ISLE_GUARD_TUNING.alarmDelayMs, "body call uses base alarm delay when mast & desk intact");

  const fenceCall = reportSuspicious(base, "cut_fence", { x: 30, z: 8 });
  expect(fenceCall.alarmState === "countdown" && fenceCall.radioCall?.kind === "cut_fence", "seeing a cut_fence triggers radio call and alarm countdown");
  expect(fenceCall.suspiciousEvents.length === 1 && base.suspiciousEvents.length === 0, "reportSuspicious is immutable");

  assert.throws(() => reportSuspicious(base, "noise", { x: 0, z: 0 }), RangeError);
  ok("unknown suspicious kind throws RangeError");
}

// 5. Cutting the radio mast or incapacitating the radio-desk guard strictly delays the alarm
{
  const makeIsland = (hasHeli) =>
    createIsleGuardSystem({
      islandId: hasHeli ? "kingfisher" : "saltpan-rig",
      hasHeli,
      radioDeskGuardId: "desk",
      radioMastIntact: true,
      guards: [
        { id: "g1", patrolPoints: [{ x: 0, z: 0 }], x: 0, z: 0, heading: 0, viewRange: 20, viewHalfAngle: Math.PI / 4, alive: true, detection: 0 },
        { id: "desk", patrolPoints: [{ x: -5, z: -5 }], x: -5, z: -5, heading: 0, viewRange: 15, viewHalfAngle: Math.PI / 4, alive: true, detection: 0 },
      ],
      towers: [],
    });

  const baseDelayS = ISLE_GUARD_TUNING.alarmDelayMs / 1000;
  const mastDelayS = (ISLE_GUARD_TUNING.alarmDelayMs + ISLE_GUARD_TUNING.mastCutDelayBonusMs) / 1000;
  const deskDelayS = (ISLE_GUARD_TUNING.alarmDelayMs + ISLE_GUARD_TUNING.radioDeskDownDelayBonusMs) / 1000;
  const bothDelayS = computeAlarmDelayMs({ radioMastIntact: false, radioDeskIntact: false }) / 1000;

  // Baseline fires right at baseDelayS
  const baseline = tickAlarm(reportSuspicious(makeIsland(false), "body", { x: 0, z: 0 }), baseDelayS);
  expect(baseline.alarmActive === true, "baseline alarm fires after base delay");
  expect(
    baseline.reinforcements.patrolBoats === ISLE_GUARD_TUNING.patrolBoatCount && baseline.reinforcements.helicopter === false,
    "non-Kingfisher alarm summons patrol boats only (no helicopter)"
  );

  // Mast cut BEFORE call delays alarm
  const mastBefore = reportSuspicious(disableRadioMast(makeIsland(true)), "body", { x: 0, z: 0 });
  const mastBeforeAtBase = tickAlarm(mastBefore, baseDelayS);
  expect(mastBeforeAtBase.alarmActive === false && mastBeforeAtBase.alarmRemainingMs === ISLE_GUARD_TUNING.mastCutDelayBonusMs, "cutting mast before radio call strictly delays alarm");
  const mastBeforeFired = tickAlarm(mastBefore, mastDelayS);
  expect(mastBeforeFired.alarmActive === true, "mast-cut alarm fires after extended delay");
  expect(
    mastBeforeFired.reinforcements.patrolBoats === ISLE_GUARD_TUNING.patrolBoatCount && mastBeforeFired.reinforcements.helicopter === true,
    "Kingfisher (hasHeli: true) alarm summons patrol boats AND helicopter"
  );

  // Mast cut DURING countdown delays alarm & is idempotent
  const mastDuring0 = reportSuspicious(makeIsland(false), "cut_fence", { x: 1, z: 2 });
  const mastDuring1 = disableRadioMast(disableRadioMast(mastDuring0));
  expect(
    mastDuring1.alarmRemainingMs === ISLE_GUARD_TUNING.alarmDelayMs + ISLE_GUARD_TUNING.mastCutDelayBonusMs,
    "cutting mast during countdown adds bonus once (idempotent)"
  );
  expect(tickAlarm(mastDuring1, baseDelayS).alarmActive === false, "alarm still pending at base delay after mid-countdown mast cut");

  // Radio-desk guard down BEFORE and DURING countdown delays alarm & marks desk guard dead
  const deskBefore = incapacitateRadioDesk(makeIsland(false));
  expect(deskBefore.guards.find((g) => g.id === "desk").alive === false, "incapacitateRadioDesk marks desk guard not alive");
  const deskCalled = reportSuspicious(deskBefore, "body", { x: 2, z: 2 });
  expect(tickAlarm(deskCalled, baseDelayS).alarmActive === false, "radio-desk down before call strictly delays alarm");
  expect(tickAlarm(deskCalled, deskDelayS).alarmActive === true, "radio-desk down alarm fires after extended delay");

  const deskDuring = incapacitateRadioDesk(incapacitateRadioDesk(reportSuspicious(makeIsland(false), "body", { x: 2, z: 2 })));
  expect(
    deskDuring.alarmRemainingMs === ISLE_GUARD_TUNING.alarmDelayMs + ISLE_GUARD_TUNING.radioDeskDownDelayBonusMs,
    "taking out radio-desk guard during countdown adds bonus once (idempotent)"
  );

  // Both mast cut and radio-desk down stack
  const both = incapacitateRadioDesk(disableRadioMast(reportSuspicious(makeIsland(true), "body", { x: 0, z: 0 })));
  expect(both.alarmRemainingMs === bothDelayS * 1000, "mast cut and radio-desk down bonuses stack");
  expect(tickAlarm(both, mastDelayS).alarmActive === false, "combined delay outlasts mast-only delay");
  expect(tickAlarm(both, bothDelayS).alarmActive === true, "combined delay fires after full stacked duration");
}

// 6. Determinism check
{
  const runScenario = () => {
    let s = createIsleGuardSystem({
      islandId: "kingfisher",
      hasHeli: true,
      radioDeskGuardId: "d1",
      guards: [
        { id: "g1", patrolPoints: [{ x: 0, z: 0 }, { x: 0, z: 12 }], x: 0, z: 0, heading: 0, viewRange: 25, viewHalfAngle: Math.PI / 4, alive: true, detection: 0 },
        { id: "d1", patrolPoints: [{ x: 10, z: 0 }], x: 10, z: 0, heading: 0, viewRange: 10, viewHalfAngle: Math.PI / 4, alive: true, detection: 0 },
      ],
      towers: [{ id: "t1", x: 0, z: 0, heading: 0, sweepHalfAngle: 0.6, range: 30, coneHalfAngle: 0.3, searchlightOn: true }],
    });
    s = stepPatrol(s, 0.5);
    s = stepDetection(s, { x: 0, z: 8 }, { dt: 0.4, isNight: true, crouched: true, blackout: false });
    s = disableRadioMast(s);
    s = reportSuspicious(s, "body", { x: 3, z: 4 });
    s = tickAlarm(s, 1.5);
    return s;
  };
  assert.deepStrictEqual(runScenario(), runScenario());
  ok("identical inputs produce deeply identical deterministic output");
}

if (fails > 0) {
  console.log(`\ncheck:isleguards FAILED (${fails})`);
  process.exit(1);
}
console.log("\ncheck:isleguards PASS");
