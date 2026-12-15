// R26 phone-only touch controls: shows on phones only, and the stick maps to the right move keys.
// Run: npm run check:touch
import { isPhone, stickKeys } from "../src/ui/touch-controls.js";

let fail = 0;
const ok = (c, msg) => { console.log((c ? "ok   " : "FAIL ") + msg); if (!c) fail++; };

ok(isPhone({ coarse: true, w: 390, h: 844 }), "phone (390x844, touch) gets touch controls");
ok(isPhone({ coarse: true, w: 844, h: 390 }), "phone held sideways gets them too");
ok(!isPhone({ coarse: false, w: 1920, h: 1080 }), "desktop with a mouse: none");
ok(!isPhone({ coarse: false, w: 400, h: 800 }), "small window with a mouse: none");
ok(!isPhone({ coarse: true, w: 1024, h: 1366 }), "large tablet: none");
ok(isPhone({ coarse: false, w: 1920, h: 1080, search: "?touch=1" }), "?touch=1 forces them on");
ok(!isPhone({ coarse: true, w: 390, h: 844, search: "?x=1&touch=0" }), "?touch=0 forces them off");

const on = (k) => Object.keys(k).filter((c) => k[c]).sort().join("+") || "none";
ok(on(stickKeys(0, 0)) === "none", "centred stick holds nothing");
ok(on(stickKeys(0.1, -0.15)) === "none", "inside the dead zone holds nothing");
ok(on(stickKeys(0, -1)) === "KeyW", "up = W");
ok(on(stickKeys(0, 1)) === "KeyS", "down = S");
ok(on(stickKeys(-1, 0)) === "KeyA", "left = A");
ok(on(stickKeys(1, 0)) === "KeyD", "right = D");
ok(on(stickKeys(0.7, -0.7)) === "KeyD+KeyW", "up-right = W+D");
ok(on(stickKeys(-0.7, 0.7)) === "KeyA+KeyS", "down-left = S+A");

if (fail) { console.log(`check:touch FAILED (${fail})`); process.exit(1); }
console.log("check:touch passed");
