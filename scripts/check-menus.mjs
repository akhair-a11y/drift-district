// Online plan 33.6 gate: the one-press menu (N) and the clean edge layout (docs/handoff/menus.md).
//  1. N opens and closes the menu, Esc closes it, and N stays with the game while something else has the screen.
//  2. Every tab renders the game's own panel (rendered for real through Vite, after the headless game boots).
//  3. Guests (signed out) see the right tabs and no money; signed-in players see Garage, Homes and Cash / Bank.
//  4. The old shortcuts still open the right thing: Esc pauses (Settings), M opens the map, O the job board (not over
//     the menu), the room chip and MENU open the menu, the radio moved from N to . and ,.
//  5. The HUD edges: no two parts overlap at 1280x720, 1366x768, 1920x1080 and on phones (portrait and landscape),
//     with the numbers read from the real components, with and without a pop-up card in the card lane; the pop-up
//     cards (invites, contact calls, raid alerts, tips) draw in that lane (notify-lane.jsx, check:notify).
//  6. Nothing runs while the menu is shut: one key listener, no timers, nothing drawn.
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

let n = 0, fails = 0;
const expect = (ok, what) => { n++; if (ok) console.log("ok   " + what); else { fails++; console.log("FAIL " + what); } };
async function guard(name, fn) { try { await fn(); } catch (e) { n++; fails++; console.log(`FAIL ${name}: ${e.stack || e.message}`); } }
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

const mods = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const shell = read("src/DriftDistrict.jsx");

const { createServer } = await import("vite");
const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const h = React.createElement;
  const MM = await vite.ssrLoadModule("/src/ui/MainMenu.jsx");
  const MP = await vite.ssrLoadModule("/src/ui/menu-panels.jsx");

  /* 1. the keys */
  await guard("keys", async () => {
    const k = (code, more = {}) => ({ code, key: code === "Escape" ? "Escape" : code.slice(3).toLowerCase(), ...more });
    expect(MM.menuKey(k("KeyN"), false) === "open" && MM.menuKey(k("KeyN"), true) === "close", "N opens the menu, N again closes it");
    expect(MM.menuKey(k("Escape"), true) === "close" && MM.menuKey(k("Escape"), false) === undefined, "Esc closes it (and is left to the pause menu when it's shut)");
    expect(MM.menuKey(k("KeyN"), false, true) === undefined && MM.menuKey(k("KeyN"), true, true) === "close", "N stays with the game while something else has the screen (it still closes the menu)");
    expect([{ repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { defaultPrevented: true }, { target: { closest: () => true } }]
      .every((m) => MM.menuKey(k("KeyN", m), false) === undefined), "held keys, modifiers and typing in a box never open it");
    expect(["KeyM", "KeyO", "KeyE", "Period"].every((c) => MM.menuKey(k(c), false) === undefined), "other keys pass through");
    // what has the screen (menu-panels.jsx gameBusy, on Vite's copy of the game modules)
    const inp = await vite.ssrLoadModule("/src/game/06-skids-input.js");
    const SHm = await vite.ssrLoadModule("/src/game/safe-homes.js");
    const OC = await vite.ssrLoadModule("/src/game/owned-cars.js");
    const was = inp.startedFlag;
    inp.set_startedFlag(false);
    expect(MP.gameBusy() === "start", "not before play starts");
    inp.set_startedFlag(true);
    expect(MP.gameBusy() === "", "free roam: N opens the menu");
    SHm.SH.menu = { kind: "laptop", id: "motel" };
    expect(MP.gameBusy() === "home", "not over a home's laptop / vault / building list");
    SHm.SH.menu = null; OC.own.menu = { at: "motel" };
    expect(MP.gameBusy() === "home", "not over a garage door's menu");
    OC.own.menu = null; inp.set_startedFlag(was);
    // the shell: the listener is added before the game's own keys, blocks on the pause menu, sign-in and custom N binds
    const keyAt = shell.indexOf('window.addEventListener("keydown", onKey)'), gameAt = shell.indexOf("for (const init of GAME_INITS)");
    expect(keyAt > 0 && gameAt > keyAt, "the N listener is added before the game's keys (effects run in order)");
    expect(/menuKey\(ev, !!D\.dmenu, !!D\.menu \|\| D\.acctOpen \|\| taken \|\| !!gameBusy\(\)\)/.test(shell) && /id !== "radio" && binds\[id\] === "KeyN"/.test(shell),
      "N is held back over the pause menu, the sign-in screen, and when a custom key binding uses N");
    expect(/ev\.stopImmediatePropagation\(\)/.test(shell) && /menuOpenRef\.current = !!menu \|\| !!dmenu/.test(shell) && /isOpen: !!menu \|\| !!dmenu/.test(shell),
      "while it's open the game takes no input (menuOpenRef) and its own Esc closes the menu too");
    // the game's own key handler (33-input-handlers.js): Esc with the menu open closes it, other keys do nothing
    const IH = mods["33"];
    let closed = 0, opened = 0;
    const realCtl = ui.menuCtl.current;
    ui.menuCtl.current = { isOpen: true, close: () => closed++, open: () => opened++ };
    const ev = (code) => ({ code, key: code, repeat: false, target: null, preventDefault() {} });
    const before = mods["06"].keys ? { ...mods["06"].keys } : {};
    IH.onKeyDown(ev("Escape")); IH.onKeyDown(ev("KeyW"));
    expect(closed === 1 && opened === 0 && !(mods["06"].keys || {}).f, "with the menu open the game's Esc closes it and W doesn't move you");
    ui.menuCtl.current = realCtl;
    Object.assign(mods["06"].keys || {}, before);
  });

  /* 2 + 3. every tab renders its panel; guests */
  await guard("tabs", async () => {
    const look = { ...(await import("../src/config.js")).DEFAULT_LOOK };
    const cfgMod = await import("../src/config.js");
    const ctx = (signed) => ({ net: { state: "off", room: "", id: null, host: null, err: "", name: "", peers: [] }, api: { current: null }, name: "Tester", setName: () => {},
      cfg: { ...cfgMod.DEFAULT_CFG }, setCfg: () => {}, look, setLook: () => {}, info: { tod: 18, rain: false, ultraOk: true, items: [], cur: 0 }, setInfo: () => {},
      account: signed ? { state: "signed", name: "tester" } : { state: "guest" }, settingsTab: "graphics", setSettingsTab: () => {}, glass: {}, kbd: {}, close: () => {}, openMap: () => {} });
    const want = {
      map: [/data-gps-panel/, /data-menu-fullmap/],
      jobs: [/data-contact|data-job|data-section/],
      online: [/data-rooms|data-join|data-passive/],
      garage: [/data-menu-garage-list/, /Cars/, /Boats/, /Helicopters/],
      homes: [/data-menu-homes/, /data-menu-home="motel"/, /Starlite Motor Inn/],
      stats: [/data-menu-stats/, /data-stats/, /data-boards/],
      style: [/data-menu-style/, /BODY/],
      settings: [/ddrail/, /RESUME/, /Graphics/],
    };
    const signedTabs = MM.tabsFor(false).map((t) => t[0]);
    expect(signedTabs.join(",") === "map,jobs,online,garage,homes,stats,style,settings", "signed in: 8 tabs (Map, Jobs, Online, Garage, Homes, Stats, Style, Settings)");
    for (const id of signedTabs) {
      const p = MP.menuPanels(ctx(true));
      const html = renderToString(h(MM.MainMenu, { tab: id, setTab: () => {}, onClose: () => {}, guest: false, wallet: { cash: 1860, bank: 21311 }, ...p }));
      const miss = want[id].filter((re) => !re.test(html));
      expect(!miss.length && new RegExp(`data-menu-body="${id}"`).test(html) && (html.match(/data-menu-tab=/g) || []).length === 8 && /aria-label="Close menu"/.test(html),
        `the ${id} tab renders its panel${miss.length ? " (missing " + miss.join(", ") + ")" : ""}`);
    }
    const p = MP.menuPanels(ctx(true));
    const signedHtml = renderToString(h(MM.MainMenu, { tab: "map", setTab: () => {}, onClose: () => {}, guest: false, wallet: { cash: 1860, bank: 21311 }, ...p }));
    expect(/\$1,860/.test(signedHtml) && /\$21,311/.test(signedHtml), "signed in: Cash and Bank in the menu's header");
    const g = MP.menuPanels(ctx(false));
    const guestTabs = MM.tabsFor(true).map((t) => t[0]);
    const guestHtml = renderToString(h(MM.MainMenu, { tab: "garage", setTab: () => {}, onClose: () => {}, guest: true, wallet: { cash: 5, bank: 5 }, ...g }));
    expect(guestTabs.join(",") === "map,jobs,online,stats,style,settings" && !/data-menu-tab="garage"|data-menu-tab="homes"/.test(guestHtml)
      && /data-menu-body="map"/.test(guestHtml) && !/\$|aria-label="Cash"/.test(guestHtml.replace(/\$\{/g, "")),
      "guests: Map, Jobs, Online, Stats, Style, Settings; no Garage or Homes, no money (a Garage tab asked for falls back to Map)");
    const gStats = renderToString(h(MM.MainMenu, { tab: "stats", setTab: () => {}, onClose: () => {}, guest: true, ...g }));
    expect(/data-stats="guest"/.test(gStats), "a guest's Stats tab says to sign in (no request made)");
    // the shell mounts it, with the real panels, only while open
    expect(/\{dmenu && \(\s*<MainMenu /.test(shell) && /\{\.\.\.menuPanels\(\{/.test(shell) && /guest=\{acct\.state !== "signed"\}/.test(shell), "DriftDistrict mounts <MainMenu> with menuPanels() only while it's open");
  });

  /* 4. old shortcuts */
  await guard("shortcuts", async () => {
    const ih = read("src/game/33-input-handlers.js");
    expect(/if \(e\.code === "Escape" \|\| e\.code === "KeyP"\)[\s\S]{0,400}ui\.menuCtl\.current\.open\(\)/.test(ih) && /const openMenu = \(\) => \{\s*holdGame\(\);\s*setDmenu\(null\);\s*setMenu\(lastTab\.current\);/.test(shell),
      "Esc / P still pause into the settings menu (and close the N menu first if it's open)");
    expect(/mapOpen && \(e\.code === "Escape" \|\| e\.code === "KeyM"\)/.test(ih) && /case "KeyM"/.test(ih), "M still opens and closes the full map");
    expect(/openMap: \(\) => \{ closeDist\(\); toggleMap\(true\); \}/.test(shell), "the Map tab's button opens the full map");
    const JB = await vite.ssrLoadModule("/src/ui/job-board.jsx");
    const fake = (open) => ({ ui: { menuOpenRef: { current: open } }, inp: { startedFlag: true }, maps: {}, gs: {}, gst: {}, carry: {}, pl: { session: { mode: "foot" } }, cc: {}, acct: { account: { state: "signed" } } });
    expect(JB.BOARD_KEY === "KeyO" && JB.canOpenBoard(fake(false), null) && !JB.canOpenBoard(fake(true), null), "O still opens the job board in free roam, never over the menu (its Jobs tab is the same board)");
    expect(/data-menu-button onClick=\{\(\) => openDist\(\)\}/.test(shell) && /MENU <span style=\{\{ \.\.\.kbd, marginRight: 0, fontSize: 10 \}\}>N<\/span>/.test(shell), "the MENU button (top left) opens the menu and shows N");
    expect(/onClick=\{\(\) => openDist\("online"\)\}/.test(shell), "the room chip opens the menu on Online");
    const tc = read("src/ui/touch-controls.js");
    expect(/tap\(ui\.menuOpenRef && ui\.menuOpenRef\.current \? "Escape" : "KeyN"\)/.test(tc), "phones: the Menu button opens the menu (and closes whatever menu is open)");
    const au = read("src/game/37-audio.js");
    expect(/\(e\.code === "Period" \|\| e\.code === "Comma"\) && code === e\.code\) nextStation/.test(au) && /code === "KeyN" && e\.code !== "KeyN"/.test(au),
      "the radio moved to . (next) and , (previous); a custom radio key still works; a bare N never changes the station");
    const cp = read("src/ui/ControlsPanel.jsx");
    expect(/data-controls-menu/.test(cp) && /id === "radio" && binds\.radio === "KeyN" \? "\. ,"/.test(cp), "Settings > Controls lists N (menu) and shows the radio on . ,");
  });

  /* 5. the edges */
  await guard("layout", async () => {
    const L = await vite.ssrLoadModule("/src/ui/hud-layout.js");
    const sizes = [[1280, 720, false], [1366, 768, false], [1920, 1080, false], [2560, 1440, false], [390, 844, true], [844, 390, true], [412, 915, true], [915, 412, true]];
    for (const [W, H, touch] of sizes) for (const card of [false, true]) {   // card: a pop-up card in the lane (portrait phones make room then)
      const b = L.edgeBoxes(W, H, touch, { card }), bad = L.overlaps(b);
      const tiny = Object.values(b).filter((x) => x.h < 0 || x.w <= 0).map((x) => x.id);
      const room = b.topRight.h >= (touch ? 100 : 250) && b.topLeft.h >= (touch ? 90 : 220) && (!b.notify || b.notify.h >= (touch ? 140 : 300));
      expect(!bad.length && !tiny.length && room && (!card || b.notify), `${W}x${H}${touch ? " phone" : ""}${card ? " with a card up" : ""}: no overlaps (${Object.keys(b).length} parts)${bad.length ? " · " + bad.join(", ") : ""}${tiny.length ? " · empty " + tiny : ""}${room ? "" : " · a corner or the lane has no room"}`);
    }
    // the numbers the model uses are the real ones
    const E = L.EDGE, op = read("src/ui/ObjectivePanel.jsx"), mm = read("src/ui/MainMenu.jsx"), th = read("src/ui/hudTheme.js"), rh = read("src/ui/RadioHud.jsx");
    const real = [
      [/maxWidth: 380,/.test(shell) && E.tl.width === 380, "top-left hints 380 px"],
      [/width: "clamp\(190px, 21vw, 260px\)"/.test(op) && /\.ddobj \{ width: min\(200px, 40vw\)/.test(th), "objective panel clamp(190px, 21vw, 260px), phones min(200px, 40vw)"],
      [/maxWidth: 260,/.test(rh) && E.br.width === 260 && (shell.match(/width: 200[,\s}]/g) || []).length >= 2, "radio 260 px, race dash and speed cluster 200 px"],
      [/TOP_BAR = \{ top: 8, height: 46, maxWidth: 360 \}/.test(mm) && E.money.width === 360, "money bar 360 px at the top"],
      [/bottom: 100, left: "50%",[\s\S]{0,400}maxWidth: 460/.test(shell), "key prompt at most 460 px"],
      [/minWidth: 220, maxWidth: 460/.test(shell) && /minWidth: 240, maxWidth: 460/.test(shell) && /textTransform: "uppercase", maxWidth: 460/.test(shell), "race card, minigame card and district name at most 460 px"],
      [/left: 20, bottom: `calc\(\$\{MM_SIZE\} \+ 68px\)`/.test(shell) && /left: 20, bottom: 60, width: MM_SIZE/.test(shell) && /left: 20, bottom: 14, width: 162/.test(shell), "GPS strip, minimap and vitals where the model has them"],
      [/\.ddtr \{[^}]*max-width: max\(200px, min\(260px, max\(190px, 21vw\)\)\)/.test(L.edgeCss()) && /#touch-controls\) \.ddtr \{[^}]*max-width: max\(160px, min\(200px, 40vw\)\)/.test(L.edgeCss())
        && /\.ddtl \{[^}]*max-width: min\(380px, calc\(100vw - 32px\)\)/.test(L.edgeCss()), "the columns' widths are held to the model's (top right 190-260 px, phones 160-200 px; top left 380 px)"],
      [/className="ddtl"/.test(shell) && /className="ddtr"/.test(shell) && /className="ddbr"/.test(shell) && /className="ddcam"/.test(shell) && /\$\{edgeCss\(\)\}/.test(shell), "the corner columns carry their budget classes and edgeCss() is in the page"],
      [!/position: "absolute", left: 16, top: 120/.test(shell), "the race controls moved into the top-left column (no fixed spot over the chips)"],
    ];
    for (const [ok, what] of real) expect(ok, "real numbers: " + what);
    // the pop-up cards other lanes own all draw in the card lane now (notify-lane.jsx; deep checks in check:notify):
    // no fixed spot of their own over a corner, and the lane's box clears every corner at every size (above)
    const src = { invite: read("src/ui/InviteHud.jsx"), calls: read("src/ui/job-board.jsx"), raid: read("src/ui/RaidHud.jsx"), tips: read("src/game/tutorial.js") };
    const cards = [
      ["invite card (InviteHud.jsx)", /<LaneCard /.test(src.invite) && !/right: 16, top: (96|150)/.test(src.invite) && !/position: "absolute"/.test(src.invite)],
      ["contact call cards (job-board.jsx)", /<LaneCard key=\{callId\(c\)\} id=\{callId\(c\)\} kind="call">/.test(src.calls) && !/top: "calc\(64px/.test(src.calls)],
      ["raid alerts and cards (RaidHud.jsx)", /kind="raidAlert"/.test(src.raid) && /kind="raidCard"/.test(src.raid) && /kind="raidStatus"/.test(src.raid) && !/left: 16, top: 120/.test(src.raid) && !/top: "22%"/.test(src.raid) && !/top: 74,/.test(src.raid)],
      ["first-time tips (tutorial.js)", /laneSlot\("tip", "tip"\)/.test(src.tips) && !/top:38%/.test(src.tips) && !/position:fixed/.test(src.tips)],
    ];
    for (const [name, ok] of cards) expect(ok, `${name} draws in the card lane, never over a corner`);
    expect(/className="ddprompt"/.test(shell) && /\.ddprompt \{ bottom: calc\(176px/.test(L.edgeCss()) && L.edgeBoxes(844, 390, true).prompt, "phones in landscape: the key prompt sits under the lane, clear of the speed display (ddprompt)");
  });

  /* 6. nothing runs while shut */
  await guard("perf", async () => {
    const mp = read("src/ui/menu-panels.jsx"), mm = read("src/ui/MainMenu.jsx");
    expect(!/setInterval|requestAnimationFrame|new THREE|addEventListener/.test(mp + mm), "the menu and its panels start no timers, frames, meshes or listeners of their own");
    expect((shell.match(/<MainMenu /g) || []).length === 1 && /\{dmenu && \(/.test(shell), "shut, the menu isn't rendered at all (one key listener is all that runs)");
    expect(/panels\[cur\]/.test(mm) && /typeof body === "function" \? body\(\)/.test(mm), "only the open tab's panel is built");
  });
} finally { await new Promise((r) => setTimeout(r, 400)); await vite.close(); }   // let the game modules' lazy imports settle first

console.log(`\n${n - fails}/${n} passed`);
console.log(fails ? `check:menus FAILED (${fails})` : "check:menus passed");
process.exit(fails ? 1 : 0);
