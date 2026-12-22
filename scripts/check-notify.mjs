// The card lane (npm run check:notify): one place for every pop-up card (docs/handoff/notify-lane.md).
//  1. Several cards at once: they stack by priority (a raid alert first, then invites, contact calls, the crew strip,
//     tips; the same kind in the order they came), at most 2 show on a desktop and 1 on a phone, the rest wait
//     hidden and come up as the cards above them go.
//  2. Keys: only the top shown card that takes keys gets ENTER / BACKSPACE (the real game key handler,
//     33-input-handlers.js, on the booted headless game); a queued card never gets a key; with no card the old order
//     (invite, then raid) is unchanged.
//  3. Each card source draws in the lane (server-side render through Vite and the sources): the crew job cards
//     (InviteHud.jsx), contact calls (job-board.jsx, whose time waits while queued), raid alerts / status / end cards
//     (RaidHud.jsx), first-time tips (tutorial.js, which wait while the lane has no room); key hints only on the card
//     that has the keys.
//  4. Where: at 1280x720, 1366x768, 1920x1080, 2560x1440 and phones 390x844, 844x390, 412x915, 915x412 (with and
//     without a card up) the lane never overlaps the corners (minimap, GPS, vitals, the top-left column with money on
//     small screens, the top-right column with stars and the objective tracker, the speed column), the money bar or
//     the key prompt; the lane's CSS puts it exactly where the model says (the CSS is worked out at each size);
//     phones in landscape: the key prompt clears the speed display (and the minimap and the lane).
//  5. The lane element: slots shown and hidden in order, data-shown while a card is up (a small stand-in DOM).
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

let n = 0, fails = 0;
const expect = (ok, what, extra) => { n++; if (ok) console.log("ok   " + what); else { fails++; console.log("FAIL " + what + (extra !== undefined ? " " + JSON.stringify(extra).slice(0, 300) : "")); } };
async function guard(name, fn) { try { await fn(); } catch (e) { n++; fails++; console.log(`FAIL ${name}: ${e.stack || e.message}`); } }
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

const mods = await bootGame();
const NL = await import("../src/ui/notify-lane-core.js");
const L = await import("../src/ui/hud-layout.js");

/* 1. queue and priority */
await guard("queue", async () => {
  let max = 2;
  const lane = NL.createLane({ max: () => max });
  const ids = (list) => list.map((c) => c.id).join(",");
  lane.post("tip", "tip");
  lane.post("call:a", "call");
  lane.post("invite:1", "invite");
  lane.post("call:b", "call");
  expect(ids(lane.order()) === "invite:1,call:a,call:b,tip", "invites before calls before tips; two calls in the order they came", ids(lane.order()));
  lane.post("raid:alert:h1", "raidAlert");
  expect(ids(lane.order())[0] === "r" && ids(lane.shown()) === "raid:alert:h1,invite:1", "a raid alert that comes last goes first; 2 show on a desktop", ids(lane.shown()));
  expect(ids(lane.queued()) === "call:a,call:b,tip" && !lane.isShown("tip") && !lane.isShown("call:a"), "the rest wait in the queue, hidden");
  expect(!lane.fits("tip", "tip") && !lane.fits("call") && lane.fits("raidAlert") && lane.fits("invite") === false, "fits(): a tip (or a new call) has no room now; a new raid alert would");
  lane.post("invite:1", "invite");   // the same card again (a re-render): keeps its place
  expect(ids(lane.order()).startsWith("raid:alert:h1,invite:1,call:a"), "posting a card again keeps its place in line");
  lane.drop("raid:alert:h1");
  expect(ids(lane.shown()) === "invite:1,call:a", "the alert goes: the next one comes up (the first call)");
  lane.drop("invite:1"); lane.drop("call:a");
  expect(ids(lane.shown()) === "call:b,tip" && lane.fits("tip", "tip"), "then the second call and the tip (the tip has room now)");
  max = 1;
  expect(ids(lane.shown()) === "call:b" && ids(lane.queued()) === "tip", "a phone shows 1 card at a time");
  lane.post("crew", "crew");
  expect(ids(lane.order()) === "call:b,crew,tip", "the crew strip sits after calls, before tips");
  lane.clear();
  expect(lane.order().length === 0 && lane.key("Enter") === undefined, "clear(): nothing up, no card takes keys");
  expect(NL.MAX_SHOWN.desktop === 2 && NL.MAX_SHOWN.phone === 1 && NL.PRIORITY.raidAlert < NL.PRIORITY.invite && NL.PRIORITY.invite < NL.PRIORITY.call
    && NL.PRIORITY.call < NL.PRIORITY.tip, "the rules: 2 on a desktop, 1 on a phone; raid alert < invite < call < tip");
  let ch = 0;
  const off = lane.onChange(() => ch++);
  lane.post("x", "call"); lane.setKeys("x", null); lane.setKeys("x", () => true); lane.drop("x"); off(); lane.post("y", "call");
  expect(ch === 3, "listeners hear a card come and go and a change in who takes keys (and nothing after they stop)", ch);
});

/* 2. keys */
await guard("keys", async () => {
  const lane = NL.createLane({ max: () => 2 });
  const got = [];
  const raid = (code) => { got.push("raid:" + code); return code === "Enter"; };
  const inv = (code) => { got.push("invite:" + code); return true; };
  lane.post("invite:1", "invite", { keys: inv });
  lane.post("raid:alert:h1", "raidAlert", { keys: raid });
  expect(lane.key("Enter") === true && got.join() === "raid:Enter", "a raid alert on top: ENTER is its Defend, the invite under it hears nothing");
  got.length = 0;
  expect(lane.key("Backspace") === false && got.join() === "raid:Backspace", "BACKSPACE is the alert's too (it doesn't use it), never the invite's under it");
  got.length = 0;
  lane.setKeys("raid:alert:h1", null);   // Defend used: the alert takes no keys
  expect(lane.key("Backspace") === true && got.join() === "invite:Backspace", "Defend used: the invite is the top card with keys and gets them");
  got.length = 0;
  lane.drop("raid:alert:h1");
  lane.post("raid:status:r", "raidStatus");
  lane.post("call:a", "call");
  const one = NL.createLane({ max: () => 1 });
  one.post("raid:status:r", "raidStatus"); one.post("invite:1", "invite", { keys: inv });
  expect(one.key("Enter") === false && got.length === 0, "a phone: the invite waits behind your raid's status and gets no key while it's hidden (not the old order either)");
  one.drop("invite:1");
  expect(one.key("Enter") === undefined, "no card takes keys: undefined (the game's old order applies)");
  expect(lane.keyCard().id === "invite:1", "keyCard(): the top shown card that takes keys");

  // the real game: 33-input-handlers.js onKeyDown routes ENTER / BACKSPACE through the singleton lane
  const IH = mods["33"], MI = await import("../src/game/mission-invites.js"), RL = await import("../src/game/raid-live.js"), { ui } = await import("../src/game/ctx.js");
  const realCtl = ui.menuCtl.current;
  ui.menuCtl.current = { isOpen: false, close() {}, open() {} };
  const ev = (code) => ({ code, key: code, repeat: false, target: null, preventDefault() { this.dp = true; } });
  try {
    const calls = [];
    NL.lane.clear();
    NL.lane.post("raid:alert:t", "raidAlert", { keys: (c) => { calls.push("alert:" + c); return c === "Enter"; } });
    NL.lane.post("invite:card:t", "invite", { keys: (c) => { calls.push("invite:" + c); return true; } });
    const a = ev("Enter"); IH.onKeyDown(a);
    const b = ev("Backspace"); IH.onKeyDown(b);
    expect(calls.join() === "alert:Enter,alert:Backspace" && a.dp, "in the game: ENTER goes to the alert on top (taken), BACKSPACE too (not taken: the game's own BACKSPACE goes on), the invite gets neither", calls);
    NL.lane.drop("raid:alert:t"); calls.length = 0;
    const c = ev("Backspace"); IH.onKeyDown(c);
    expect(calls.join() === "invite:Backspace" && c.dp, "in the game: with the alert gone the invite card gets BACKSPACE");
    NL.lane.clear();
    // no card: the old order, inviteKey then raidKey (both have nothing up: the key isn't taken)
    const d = ev("Enter"); IH.onKeyDown(d);
    expect(!d.dp && !MI.MI.card && !(RL.raidState().alerts || []).length, "in the game: no card up, ENTER isn't taken (inviteKey and raidKey had nothing)");
  } finally { ui.menuCtl.current = realCtl; NL.lane.clear(); }
  const ih = read("src/game/33-input-handlers.js");
  expect(/import \{ laneKey \} from "\.\.\/ui\/notify-lane-core\.js"/.test(ih) && /laneKey\(e\.code\) \?\? \(inviteKey\(e\.code\) \|\| raidKey\(e\.code\)\)/.test(ih)
    && !/&& inviteKey\(e\.code\)\) \{/.test(ih) && !/&& raidKey\(e\.code\)\) \{/.test(ih), "33-input-handlers.js: the lane first, the old invite / raid order only with no card taking keys");
});

/* 3. every card source draws in the lane */
const { createServer } = await import("vite");
const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const h = React.createElement;
  await guard("sources", async () => {
    const VL = await vite.ssrLoadModule("/src/ui/notify-lane.jsx");
    const MIv = await vite.ssrLoadModule("/src/game/mission-invites.js");
    const IH = await vite.ssrLoadModule("/src/ui/InviteHud.jsx");
    const now = Date.now();
    MIv.MI.card = { ref: "r1", id: "holdup", name: "Corner Store Holdup", leader: "Ayo", players: 2, maxPlayers: 4, sharePct: 40, payout: 9000, until: now + 30000 };
    VL.lane.clear();
    let html = renderToStaticMarkup(h(IH.InviteHud));
    expect(/data-notify-slot="invite:card:holdup"/.test(html) && /data-notify-kind="invite"/.test(html) && /data-invite-card="holdup"/.test(html) && /Corner Store Holdup/.test(html),
      "InviteHud: the invite card draws in a lane slot (kind invite)", html.slice(0, 200));
    expect(!/data-invite-keys/.test(html), "  its ENTER / BACKSPACE hint is off while it doesn't have the keys");
    VL.lane.post("invite:card:holdup", "invite", { keys: () => true });
    html = renderToStaticMarkup(h(IH.InviteHud));
    expect(/data-invite-keys/.test(html) && /ENTER accept · BACKSPACE decline/.test(html), "  and on while it's the top card with keys");
    VL.lane.post("raid:alert:x", "raidAlert", { keys: () => true });
    html = renderToStaticMarkup(h(IH.InviteHud));
    expect(!/data-invite-keys/.test(html), "  a raid alert with Defend above it: the invite's hint goes (the alert has ENTER)");
    VL.lane.clear(); MIv.MI.card = null;
    const ih = read("src/ui/InviteHud.jsx");
    expect((ih.match(/<Card id=/g) || []).length === 5 && /kind="crew" takeKeys=\{false\}/.test(ih) && /const keys = \(code\) => inviteKey\(code\)/.test(ih) && !/right: 16/.test(ih),
      "InviteHud: the picker, invite, late join, gather and crew strip are all lane cards (the strip takes no keys); keys = inviteKey; no fixed spot");

    const RH = await vite.ssrLoadModule("/src/ui/RaidHud.jsx");
    const al = { propertyId: "h1", name: "Orchard Lane house", defendAvailable: true };
    const on = renderToStaticMarkup(h(RH.RaidAlert, { a: al, busy: false, onDefend() {}, keyHint: true }));
    const off = renderToStaticMarkup(h(RH.RaidAlert, { a: al, busy: false, onDefend() {}, keyHint: false }));
    expect(/Defend · ENTER/.test(on) && /data-defend="h1"/.test(off) && !/ENTER/.test(off), "RaidHud: an alert shows Defend · ENTER only while it has the keys");
    const rh = read("src/ui/RaidHud.jsx");
    expect(/kind="raidAlert" keys=\{a\.defendAvailable \? defendKey : null\}/.test(rh) && /const defendKey = \(code\) => code === "Enter" && raidKey\("Enter"\)/.test(rh)
      && /kind="raidStatus"/.test(rh) && /kind="raidCard"/.test(rh) && !/left: 16, top: 120/.test(rh) && !/top: "22%"/.test(rh) && !/top: 74,/.test(rh),
      "RaidHud: alerts (ENTER: Defend while it's there), your raid's status and the end cards are lane cards, none in a fixed spot");
    const st = renderToStaticMarkup(h(RH.RaidStatus, { raid: { name: "X", phase: "in", captureMs: 0, outT: 0 }, task: null }));
    const cd = renderToStaticMarkup(h(RH.RaidCard, { card: { kind: "capture", title: "HOUSE TAKEN", lines: [], tone: "good" } }));
    expect(!/position:absolute/.test(st + cd + on), "  the raid cards carry no position of their own (the lane places them)");

    const JB = await vite.ssrLoadModule("/src/ui/job-board.jsx");
    let t = 1000, held = true;
    const board = JB.createJobBoard({ mods: null, now: () => t, held: () => held });
    board.showCalls([{ contact: "broker", level: 2, name: "Elliot Crane", role: "Broker", text: "hi" }]);
    t += 20000; board.tick();
    expect(board.state().calls.length === 1, "contact calls: a call waiting in the lane's queue keeps its time");
    held = false; t += 7000; board.tick();
    expect(board.state().calls.length === 1, "  once it shows it stays its 8 s");
    t += 1500; board.tick();
    expect(board.state().calls.length === 0, "  then goes");
    const jb = read("src/ui/job-board.jsx");
    expect(/<LaneCard key=\{callId\(c\)\} id=\{callId\(c\)\} kind="call">/.test(jb) && /held: \(c\) => lane\.has\(callId\(c\)\) && !lane\.isShown\(callId\(c\)\)/.test(jb) && !/top: "calc\(64px/.test(jb),
      "job-board: each call is a lane card (kind call), its time held while it waits; no fixed spot at the top right");
    const cc = renderToStaticMarkup(h(JB.CallCard, { call: { contact: "broker", level: 2, name: "Elliot Crane", role: "Broker", text: "hi" }, onOpen() {} }));
    expect(/data-call="broker"/.test(cc) && !/position:fixed/.test(cc), "  the call card itself has no position (the lane places it)");

    const tu = read("src/game/tutorial.js");
    expect(/nl\.laneSlot\("tip", "tip"\)/.test(tu) && /nl\.laneShow\("tip", "tip", !!s\.cur\)/.test(tu) && /!nl\.lane\.fits\("tip", "tip"\)/.test(tu) && !/top:38%/.test(tu) && !/position:fixed/.test(tu)
      && /import\("\.\.\/ui\/notify-lane-core\.js"\)/.test(tu), "tutorial.js: the tip draws in the lane (kind tip), waits while the lane has no room, no fixed spot on the left");
  });
} finally { await new Promise((r) => setTimeout(r, 300)); await vite.close(); }

/* 4. where */
// the lane's CSS (hud-layout.js edgeCss), worked out at a size: px, vw, vh, calc, min, max, clamp, env() = 0
function cssRules(css) {
  const out = [];
  let media = "", i = 0;
  const re = /([^{}]+)\{([^{}]*)\}|(@media[^{]+)\{|\}/g;
  let m;
  while ((m = re.exec(css))) {
    if (m[3]) media = m[3].trim();
    else if (m[0] === "}") media = "";
    else out.push({ media, sel: m[1].trim(), decl: Object.fromEntries(m[2].split(/;(?![^(]*\))/).map((d) => d.trim()).filter(Boolean).map((d) => { const k = d.indexOf(":"); return [d.slice(0, k).trim(), d.slice(k + 1).replace(/!important/, "").trim()]; })) });
    i++;
  }
  return out;
}
function cssVal(expr, W, H) {
  let js = expr.replace(/env\([^)]*\)/g, "0").replace(/(-?[\d.]+)px/g, "$1").replace(/(-?[\d.]+)vw/g, `($1*${W}/100)`).replace(/(-?[\d.]+)vh/g, `($1*${H}/100)`)
    .replace(/calc\(/g, "(").replace(/\bmin\(/g, "Math.min(").replace(/\bmax\(/g, "Math.max(").replace(/\bclamp\(/g, "clamp(");
  if (/[a-z%]/i.test(js.replace(/Math\.(min|max)|clamp/g, ""))) throw new Error("can't work out " + expr);
  return Function("clamp", `return (${js});`)((a, b, c) => Math.max(a, Math.min(b, c)));
}
await guard("layout", async () => {
  const rules = cssRules(L.edgeCss());
  const rule = (sel, media = "") => Object.assign({}, ...rules.filter((r) => r.sel === sel && r.media === media).map((r) => r.decl));
  const base = rule("#dd-notify-lane"), touchTop = rule("body:has(#touch-controls) #dd-notify-lane");
  const land = rule("body:has(#touch-controls) #dd-notify-lane", "@media (orientation: landscape)"), port = rule("body:has(#touch-controls) #dd-notify-lane", "@media (orientation: portrait)");
  const promptLand = rule("body:has(#touch-controls) .ddprompt", "@media (orientation: landscape)"), tlLand = rule("body:has(#touch-controls) .ddtl", "@media (orientation: landscape)");
  const tlPort = rule("body:has(#touch-controls):has(#dd-notify-lane[data-shown]) .ddtl", "@media (orientation: portrait)");
  const trPort = rule("body:has(#touch-controls):has(#dd-notify-lane[data-shown]) .ddtr", "@media (orientation: portrait)");
  expect(base.position === "fixed" && /column/.test(base["flex-direction"]) && base["overflow-y"] === "auto" && rule("#dd-notify-lane:not([data-shown])").display === "none",
    "the lane: fixed, a column of cards, scrolls if a card is taller than its room, hidden while empty");
  const near = (a, b) => Math.abs(a - b) <= 1;
  const sizes = [[1280, 720, false], [1366, 768, false], [1920, 1080, false], [2560, 1440, false], [390, 844, true], [844, 390, true], [412, 915, true], [915, 412, true]];
  const NEVER = ["minimap", "gps", "vitals", "topLeft", "topRight", "bottomRight", "moneyBar", "prompt", "touchStick", "touchPad", "touchButtons"];
  for (const [W, H, touch] of sizes) {
    const portrait = touch && H > W;
    for (const card of [false, true]) {
      const b = L.edgeBoxes(W, H, touch, { card }), lb = b.notify;
      if (portrait && !card) { expect(!lb && b.topRight.h > 300, `${W}x${H} phone, no card: the lane takes no room (the top columns keep their full height)`); continue; }
      const hit = NEVER.filter((k) => b[k] && lb.x < b[k].x + b[k].w && b[k].x < lb.x + lb.w && lb.y < b[k].y + b[k].h && b[k].y < lb.y + lb.h);
      const bad = L.overlaps(b);
      expect(!hit.length && !bad.length && lb.w >= 240 && lb.h >= 140 && lb.x >= 0 && lb.x + lb.w <= W && lb.y + lb.h <= H,
        `${W}x${H}${touch ? " phone" : ""}${card ? ", a card up" : ""}: the lane (${Math.round(lb.w)}x${Math.round(lb.h)} at ${Math.round(lb.x)},${Math.round(lb.y)}) clears the corners, money, stars, objective tracker and prompt`,
        { hit, bad });
    }
    // the CSS puts it where the model says
    const lb = L.laneBox(W, H, touch, true);
    let x, y, w, hmax;
    if (!touch) { w = cssVal(base.width, W, H); x = W / 2 - w / 2; y = cssVal(base.top, W, H); hmax = cssVal(base["max-height"], W, H); }
    else if (!portrait) { x = cssVal(land.left, W, H); w = W - x - cssVal(land.right, W, H); y = cssVal(touchTop.top, W, H); hmax = cssVal(land["max-height"], W, H); }
    else { x = cssVal(port.left, W, H); w = W - x - cssVal(port.right, W, H); y = cssVal(port.top, W, H); hmax = cssVal(port["max-height"], W, H); }
    expect(near(x, lb.x) && near(y, lb.y) && near(w, lb.w) && near(hmax, lb.h), `${W}x${H}${touch ? " phone" : ""}: the lane's CSS matches the model`, { css: [x, y, w, hmax].map(Math.round), model: [lb.x, lb.y, lb.w, lb.h].map(Math.round) });
    if (touch && !portrait) {
      const b = L.edgeBoxes(W, H, true), p = b.prompt, sp = b.bottomRight;
      const pl = cssVal(promptLand.left, W, H), pw = cssVal(promptLand["max-width"], W, H), pb = cssVal(promptLand.bottom, W, H);
      const clear = (a, o) => !(a.x < o.x + o.w && o.x < a.x + a.w && a.y < o.y + o.h && o.y < a.y + a.h);
      expect(p && clear(p, sp) && clear(p, b.minimap) && clear(p, b.gps) && clear(p, b.notify) && clear(p, b.topRight) && near(pl, p.x + p.w / 2) && near(Math.min(460, pw), p.w) && near(H - pb - 34, p.y),
        `${W}x${H} phone: the key prompt (${Math.round(p.w)} px at ${Math.round(p.x)},${Math.round(p.y)}) clears the speed display, the minimap and the lane; its CSS matches`);
      expect(near(cssVal(tlLand["max-width"], W, H), b.topLeft.w), `${W}x${H} phone: the top-left column stops short of the lane (CSS ${Math.round(cssVal(tlLand["max-width"], W, H))} px)`);
    }
    if (portrait) {
      const b = L.edgeBoxes(W, H, true, { card: true });
      expect(near(cssVal(tlPort["max-height"], W, H), b.topLeft.h) && near(cssVal(trPort["max-height"], W, H), b.topRight.h),
        `${W}x${H} phone: while a card shows the top columns give the lane their lower part (CSS ${tlPort["max-height"]}, ${trPort["max-height"]})`);
    }
  }
  const shell = read("src/DriftDistrict.jsx");
  expect(/ref=\{promptViewRef\}\s*className="ddprompt"/.test(shell) && /\$\{edgeCss\(\)\}/.test(shell), "the key prompt carries ddprompt and edgeCss() (with the lane's CSS) is in the page");
});

/* 5. the lane element (a small stand-in DOM) */
await guard("dom", async () => {
  const saved = { d: globalThis.document, h: globalThis.__DD_HEADLESS };
  const mk = (tag) => {
    const e = { tagName: tag, nodeType: 1, style: {}, attrs: {}, kids: [], parent: null,
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; }, removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) { c.parent = this; this.kids.push(c); return c; }, remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; } };
    return e;
  };
  const body = mk("BODY");
  globalThis.document = { body, createElement: mk, getElementById: () => null };
  globalThis.__DD_HEADLESS = false;
  try {
    NL.lane.clear();
    const s1 = NL.laneSlot("tip", "tip"), s2 = NL.laneSlot("call:z", "call"), s3 = NL.laneSlot("invite:z", "invite");
    const laneEl = body.kids.find((k) => k.attrs.id === "dd-notify-lane" || k.id === "dd-notify-lane");
    expect(laneEl && laneEl.kids.length === 3 && s1.attrs["data-notify-slot"] === "tip" && s1.style.display === "none", "one #dd-notify-lane on the page, one hidden slot per card");
    expect(NL.laneShow("tip", "tip", true) === true && s1.style.display === "" && laneEl.attrs["data-shown"] === "1", "a tip shows: its slot shows, the lane says data-shown");
    NL.lane.post("call:z", "call"); NL.lane.post("invite:z", "invite");
    expect(s3.style.order === "0" && s2.style.order === "1" && s1.style.display === "none" && s2.style.display === "" && laneEl.attrs["data-shown"] === "2",
      "an invite and a call come: invite first, the call second, the tip hidden (queued)");
    NL.releaseSlot("invite:z");
    await new Promise((r) => setTimeout(r, 5));
    expect(s1.style.display === "" && s2.style.order === "0" && !laneEl.kids.includes(s3), "the invite goes (its slot too): the tip comes back");
    NL.laneShow("tip", "tip", false); NL.releaseSlot("call:z");
    await new Promise((r) => setTimeout(r, 5));
    expect(!("data-shown" in laneEl.attrs), "all gone: the lane hides (no data-shown)");
    globalThis.document.getElementById = (id) => (id === "touch-controls" ? mk("DIV") : null);
    expect(NL.lane.max() === 1, "on a phone (touch controls on the page) the lane shows 1 card");
  } finally { globalThis.document = saved.d; globalThis.__DD_HEADLESS = saved.h; NL.lane.clear(); }
});

console.log(`\n${n - fails}/${n} passed`);
console.log(fails ? `check:notify FAILED (${fails})` : "check:notify passed");
process.exit(fails ? 1 : 0);
