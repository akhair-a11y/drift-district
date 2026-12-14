// QA wrestling fuzz: challenge random ringside wrestlers with random styles and mash random match controls (keys,
// clicks, movement) through the real input handlers, sometimes with an explosion, wanted stars or a time change
// mid-match. Every match must end; afterwards you're back on foot, out of ring gear, your weapon and health handling
// restored, nothing left in the scene, no NaN in either body, no exceptions.   node scripts/qa/wrestle-fuzz.mjs [seed] [n]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), N = +(process.argv[3] || 10);
let rs = SEED * 1597 + 3;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const SC = await import("../../src/game/00-scene.js");
const S = m["35"], P = m["05"], K = m["06"].keys, D = m["10"], W = m["11"], LL = m["14"], C = m["18"], H = m["33"], WR = m["38"];
const { STYLE_KEYS } = await import("../../src/game/wrestle-moves.js");
let t = 0;
const fin = (...a) => a.every(Number.isFinite);
const issues = new Map();
let desc = "";
const note = (k, msg) => { const e = issues.get(k); if (e) e.n++; else { issues.set(k, { n: 1, msg, desc }); console.log(`${k}: ${msg}   [${desc}]`); } };
const step = () => { t += 1 / 60; try { S.step(1 / 60, t); } catch (e) { note("exception", e.stack.split("\n").slice(0, 4).join(" | ")); } };
const ev = (code) => ({ code, key: "", repeat: false, target: null, preventDefault() {} });
const down = (c) => { try { H.onKeyDown(ev(c)); } catch (e) { note("exception", e.stack.split("\n").slice(0, 4).join(" | ")); } };
const up = (c) => { try { H.onKeyUp(ev(c)); } catch (e) { note("exception", e.stack.split("\n").slice(0, 4).join(" | ")); } };
const countScene = () => { let n = 0; SC.scene.traverse(() => n++); return n; };
const KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyR", "Space", "KeyX", "KeyG", "KeyC", "KeyF", "Digit1", "ShiftLeft", "KeyQ"];
for (let i = 0; i < 60; i++) step();
const A = WR.arena;
for (let r = 0; r < N; r++) {
  W.law.stars = 0; W.law.heat = 0; LL.clearPolice(); C.pl.hp = 100;
  P.session.mode = "foot"; P.player.down = 0; P.player.air = null; P.player.tumble = null;
  const wi = Math.floor(rnd() * WR.wrestlers.length), w = WR.wrestlers[wi];
  const style = STYLE_KEYS[Math.floor(rnd() * STYLE_KEYS.length)];
  const extra = ["none", "boom", "stars", "tod", "none", "walk-away"][Math.floor(rnd() * 6)];
  desc = `match ${r} vs ${w.S.name} as ${style}, ${extra}`;
  const wi0 = C.pl.wi;
  P.player.pos.set(w.x + 1.1, 0, w.z); P.player.heading = -Math.PI / 2;
  for (let i = 0; i < 5; i++) step();
  global.gc && global.gc();
  const sc0 = countScene();
  down("KeyE"); up("KeyE"); step();
  down("Digit" + (STYLE_KEYS.indexOf(style) + 1)); up("Digit" + (STYLE_KEYS.indexOf(style) + 1));
  let k = 0;
  for (; k < 60 * 3 && !(WR.match && WR.match.phase === "fight"); k++) step();
  if (!WR.match) { note("no-match", "E by a wrestler didn't start a match"); continue; }
  const held = new Set();
  let f = 0;
  for (; f < 60 * 300 && WR.match; f++) {
    if (f % 8 === 0) {
      for (const h of [...held]) if (rnd() < 0.4) { up(h); held.delete(h); }
      const c = KEYS[Math.floor(rnd() * KEYS.length)];
      if (rnd() < 0.5) { down(c); held.add(c); } else { down(c); up(c); }
      C.mouse.l = rnd() < 0.3; C.mouse.r = rnd() < 0.15;
    }
    if (f === 600 && extra === "boom") D.explodeAt(A.cx + 4, A.cz + 4, 1, null, true);
    if (f === 600 && extra === "stars") { W.law.stars = 2; W.law.heat = W.STAR_HEAT[2]; W.law.lastSeen = D.simNow; }
    if (f === 600 && extra === "tod") ui.gameApi.current.setTod(rnd() * 24);
    if (f === 900 && extra === "walk-away") { for (const h of [...held]) up(h); held.clear(); down("KeyS"); held.add("KeyS"); }
    step();
    const mt = WR.match;
    if (mt) for (const fg of [mt.a, mt.b]) if (fg && !fin(fg.x, fg.z, fg.h, fg.hp)) { note("nan", `wrestler ${fg === mt.a ? "you" : "them"} NaN (st ${fg.st})`); WR.endMatch(); break; }
  }
  for (const h of [...held]) up(h);
  C.mouse.l = C.mouse.r = false;
  if (WR.match) { note("never-ended", `match still going after 5 min (phase ${WR.match.phase}, hp ${WR.match.a.hp.toFixed(0)}/${WR.match.b.hp.toFixed(0)})`); WR.endMatch(); }
  for (let i = 0; i < 60 * 4; i++) step();
  global.gc && global.gc();
  const p = P.player.pos;
  if (P.session.mode !== "foot") note("mode-after", `mode ${P.session.mode} after the match`);
  if (!fin(p.x, p.y, p.z)) note("nan-after", "player NaN after the match");
  if (P.player.rig && P.player.rig.g && !P.player.rig.g.visible) note("invisible", "your body is hidden after the match");
  if (WR.inMatch()) note("in-match", "inMatch() still true");
  const sc = countScene();
  if (sc > sc0 + 5) note("scene-grew", `scene ${sc0} -> ${sc} after a match`);
  if (C.pl.wi !== wi0) note("weapon-changed", `weapon ${wi0} -> ${C.pl.wi} after the match`);
  console.log(`${desc}: ${(f / 60).toFixed(0)} s, scene ${sc0} -> ${sc}`);
  P.player.pos.set(A.cx, 0, A.cz - 25);
  for (let i = 0; i < 120; i++) step();
}
console.log(`seed ${SEED}: ${N} matches; issues ${issues.size}`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n}: ${v.msg} [${v.desc}]`);
process.exit(0);
