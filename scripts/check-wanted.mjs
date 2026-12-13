// Wanted level and the cheat (headless, real game code):
//  with the cheat on, stars never fade or clear: not out of sight, not over time, not at the respray;
//  dying or getting busted still resets them; with the cheat off, losing the police clears them as normal.
// Exit code 1 on any failure.   npm run check:law
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const S = m["35"], W = m["11"], C = m["18"], L = m["14"], P = m["05"];
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
// police get removed every frame so they never reach you: this tests the fading alone, not a bust
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { t += 1 / 60; S.step(1 / 60, t); C.pl.hp = 100; L.clearPolice(); } };
run(0.5);
const far = () => { P.session.mode = "foot"; P.player.pos.set(400, 0, 400); };   // far from any police
// cheat on: stars stay
C.set_god(true);
far(); W.law.stars = 3; W.law.heat = W.STAR_HEAT[3]; W.law.lastSeen = -99;
run(60);
console.log(`cheat on, 60 s out of sight: ${W.law.stars} stars`);
if (W.law.stars !== 3) fail(`stars faded with the cheat on (${W.law.stars} of 3 left)`);
W.law.stars = 5; W.law.heat = W.STAR_HEAT[5]; run(20);
if (W.law.stars !== 5) fail(`five stars faded with the cheat on (${W.law.stars})`);
// dying / busted resets
L.respawnPlayer();
if (W.law.stars !== 0) fail(`respawn didn't reset the stars (${W.law.stars})`);
// cheat off: losing the police clears them
C.set_god(false);
far(); W.law.stars = 2; W.law.heat = W.STAR_HEAT[2]; W.law.lastSeen = t;
run(20);
console.log(`cheat off, 20 s out of sight: ${W.law.stars} stars`);
if (W.law.stars !== 0) fail(`stars didn't clear with the cheat off (${W.law.stars})`);
console.log(bad ? `${bad} problem(s)` : "wanted checks passed");
process.exit(bad ? 1 : 0);
