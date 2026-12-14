// Wrestling AI never stalls (headless, real game code, fixed random seed so it runs the same every time):
//  1. a ringside wrestler with a full meter still goes after you when you just stand there, whatever its finisher
//     (a diving finisher used to make it wait for you to fall down first, so it stood still for good);
//  2. AI against AI, every pairing several times: every match ends with a result, and no match sits with both
//     wrestlers in the same state for 12 s (two full-meter divers used to stand face to face forever).
// Exit code 1 on any failure.   npm run check:wrestleai
import { bootGame } from "./headless.mjs";

let rs = 20261214;
Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
const S = m["35"], P = m["05"], K = m["06"], W = m["11"], LL = m["14"], C = m["18"], WR = m["38"];
const { player } = P, keys = K.keys;
const { STYLE_KEYS } = await import("../src/game/wrestle-moves.js");
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const step = () => { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); };
const M = () => WR.match;
const put = (x, y, z, h = 0) => { player.pos.set(x, y, z); player.vel.set(0, 0, 0); player.heading = h; player.air = null; player.down = 0; };
const press2 = (code) => { WR.arenaKey(code, keys, false); WR.arenaKeyUp(code); };
for (let i = 0; i < 30; i++) step();

function challenge(bi, style) {
  if (M()) WR.endMatch();
  const w = WR.wrestlers[bi];
  put(w.x + 1.1, 0, w.z, -Math.PI / 2); for (let i = 0; i < 3; i++) step();
  if (!WR.arenaKey("KeyE", keys)) { fail(`E next to ${w.S.name} didn't start a match`); return null; }
  press2("Digit" + (STYLE_KEYS.indexOf(style) + 1));
  for (let i = 0; i < 180 && !(M() && M().phase === "fight"); i++) step();
  if (!M() || M().phase !== "fight") { fail(`match against ${w.S.name} didn't get to the fight`); return null; }
  return M();
}

/* ---- 1. full meter, you stand still: the AI still comes for you ---- */
{
  const slow = [];
  for (let bi = 0; bi < WR.wrestlers.length; bi++) {
    const w = WR.wrestlers[bi];
    if (!challenge(bi, STYLE_KEYS[0])) continue;
    const mt = M();
    let hit = -1;
    for (let n = 0; n < 60 * 15 && M() && M().phase === "fight"; n++) {
      mt.b.mom = 100;   // the meter stays full the whole time
      step();
      if (M() && (M().a.hp < 100 || M().a.st !== "idle" && M().a.st !== "move")) { hit = n / 60; break; }
    }
    if (hit < 0) slow.push(`${w.key} (finisher ${w.S.fin})`);
    WR.endMatch();
  }
  if (slow.length) fail(`with a full meter these never touched you in 15 s while you stood still: ${slow.join(", ")}`);
  else ok(`every wrestler with a full meter goes after a player who just stands there`);
}

/* ---- 2. AI against AI, every pairing, several times: always a result, never a standoff ---- */
{
  const ROUNDS = 3;
  let games = 0, stuck = 0, nores = 0, secs = 0;
  for (let r = 0; r < ROUNDS; r++) for (const sa of STYLE_KEYS) for (let bi = 0; bi < WR.wrestlers.length; bi++) {
    if (!challenge(bi, sa)) continue;
    M().a.ai = { think: 0 };
    let n = 0, last = "", same = 0, why = "";
    while (M() && M().phase !== "end" && n < 60 * 240) {
      step(); n++;
      const mt = M(); if (!mt) break;
      const key = mt.a.st + "|" + mt.b.st + "|" + mt.phase;
      same = key === last ? same + 1 : 0; last = key;
      if (same > 60 * 12 && mt.phase === "fight") { stuck++; why = `both stayed ${mt.a.st}/${mt.b.st} for 12 s`; break; }
    }
    games++; secs += n / 60;
    if (!M() || M().phase !== "end") { nores++; fail(`${sa} vs ${WR.wrestlers[bi].key} (round ${r + 1}): no result after ${(n / 60).toFixed(0)} s${why ? ", " + why : ""}`); }
    WR.endMatch();
  }
  if (!stuck && !nores) ok(`${games} AI-vs-AI matches, every pairing ${ROUNDS} times: all ended with a result (average ${(secs / games).toFixed(0)} s)`);
}

console.log(bad ? `\n${bad} wrestling AI check(s) FAILED` : "\nall wrestling AI checks passed");
process.exit(bad ? 1 : 0);
