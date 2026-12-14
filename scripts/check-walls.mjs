// Nothing goes through walls (headless, real game code): the QA wall hunter (scripts/qa/wall-hunt.mjs) throws cars,
// bikes, police cars, helicopters and you (running, sprinting, knocked flying, skydiving) at walls of every kind,
// thin rails and posts, building walls, corners of two walls, at many speeds and angles, at 60, 30 and 20 frames a
// second (a slow frame, like the first seconds of a game, is when things used to slip through). Fails if anything
// crosses into or through a wall in a frame, ends up with its centre inside one, or a car body sinks more than 0.3 m
// into one. Helicopters count too (QA round 2): two extra heli-only runs on the seeds that found a heli sinking down
// beside a low wall or between two rails, and wedging into a gap narrower than its rotor circle.
// Exit code 1 on any failure.   npm run check:walls
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const hunt = fileURLToPath(new URL("./qa/wall-hunt.mjs", import.meta.url));
let bad = 0;
for (const [seed, n, what] of [[1, 20], [7, 15], [10, 40, "heli"], [1, 40, "heli"], [31, 20, "knock"]]) {
  const r = spawnSync(process.execPath, [hunt, String(seed), String(n), ...(what ? [what] : [])], { encoding: "utf8", env: { ...process.env, HELICLIP: "1" }, maxBuffer: 64 << 20 });
  const out = (r.stdout || "") + (r.stderr || "");
  const lines = out.split("\n").filter((l) => !l.startsWith("["));
  const sum = lines.find((l) => l.startsWith("seed "));
  if (r.status !== 0) { bad++; console.log("FAIL wall hunt seed " + seed + ":\n" + lines.filter((l) => l.trim()).slice(-14).join("\n")); }
  else console.log("ok   " + (sum || `seed ${seed} clean`).replace(/; deepest/, ": nothing through or into a wall; deepest"));
}
console.log(bad ? `\n${bad} wall check(s) FAILED` : "\nall wall checks passed");
process.exit(bad ? 1 : 0);
