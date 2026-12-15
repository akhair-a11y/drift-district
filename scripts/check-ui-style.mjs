// R25 gate (Sir, Dec 15: settings menu and UI "more minimalistic and less neon robloxy").
// Keeps the restyled menus and HUD pieces minimal: no neon pink/violet gradients or glows, Inter loaded,
// an icon on every settings tab, and the free assets credited.
import { readFileSync, existsSync } from "node:fs";
import { T, glass, HC } from "../src/ui/hudTheme.js";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

const FILES = ["src/ui/hudTheme.js", "src/ui/menuParts.jsx", "src/ui/SettingsMenu.jsx", "src/ui/AudioPanel.jsx", "src/ui/ControlsPanel.jsx",
  "src/ui/OnlinePanel.jsx", "src/game/minimap-peers.js", "src/game/hud-dom.js"];
const NEON = [/#ff4fd8/i, /#7a5cff/i, /#ff7be6/i, /255,\s*79,\s*216/, /122,\s*92,\s*255/, /WebkitBackgroundClip/, /fontStyle:\s*"italic"/, /0 0 \d+px #[0-9a-f]{3,6}/i];
const bad = [];
for (const f of FILES) { const s = read(f); for (const re of NEON) if (re.test(s)) bad.push(`${f} (${re})`); }
if (bad.length) fail(`neon back in the minimal UI: ${bad.join(", ")}`);
else ok(`${FILES.length} UI files: no neon pink or violet, gradient text, italics or coloured glows`);

// panels: smoked dark glass, thin hairline, no coloured shadow
const dark = (c) => { const m = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return m && Math.max(+m[1], +m[2], +m[3]) < 40; };
if (!dark(glass.background) || !dark(T.panelSolid)) fail(`panels aren't dark neutral glass (${glass.background}, ${T.panelSolid})`);
else if (!/1px solid rgba\(255,\s*255,\s*255,\s*0\.\d+\)/.test(glass.border)) fail(`panel border isn't a thin white hairline: ${glass.border}`);
else if (/rgba\((?!0,0,0)/.test(glass.boxShadow.replace(/\s/g, ""))) fail(`panel shadow is coloured: ${glass.boxShadow}`);
else ok("panels: dark neutral glass, 1 px hairline, plain shadow");

// one accent, and every HUD colour muted (no fully saturated neon channel mixes)
const sat = (hex) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
const loud = Object.entries(HC).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v) && sat(v) > 0.6);
if (loud.length) fail(`HUD colours too saturated: ${loud.map(([k, v]) => k + " " + v).join(", ")}`);
else ok("HUD palette muted (no colour above 60% saturation)");

// font and icons
if (!/@fontsource-variable\/inter/.test(read("src/main.jsx"))) fail("Inter isn't loaded in main.jsx");
else ok("Inter (OFL) loaded, self-hosted");
const sm = read("src/ui/SettingsMenu.jsx");
const iconSrc = read("src/ui/ui-icons.jsx").match(/TAB_ICONS = \{([^}]*)\}/);
const TAB_ICONS = Object.fromEntries(((iconSrc && iconSrc[1]) || "").split(",").map((x) => x.split(":").map((y) => y.trim())).filter((x) => x[0] && x[1]));
const tabs = [...sm.matchAll(/\["(\w+)", "[^"]+"\]/g)].map((x) => x[1]).filter((id) => ["online", "loadout", "graphics", "audio", "display", "world", "controls"].includes(id));
const noIcon = tabs.filter((id) => !TAB_ICONS[id]);
if (tabs.length < 7 || noIcon.length) fail(`settings tabs without an icon: ${noIcon.join(", ") || "tabs not found"}`);
else if (!/TAB_ICONS\[id\]/.test(sm)) fail("the tab rail doesn't draw the icons");
else ok(`all ${tabs.length} settings tabs have a Lucide icon`);

// credits for the free assets
const cr = existsSync(new URL("../assets/CREDITS-ui.md", import.meta.url)) ? read("assets/CREDITS-ui.md") : "";
if (!/Inter/.test(cr) || !/OFL/.test(cr) || !/Lucide/.test(cr) || !/ISC/.test(cr)) fail("assets/CREDITS-ui.md doesn't credit Inter (OFL) and Lucide (ISC)");
else ok("Inter and Lucide credited in assets/CREDITS-ui.md");

// phones: the minimap stack moves clear of the touch move stick (stick: left 28, width 112)
{
  const th = await import("../src/ui/hudTheme.js");
  const m = th.HUD_CSS.match(/body:has\(#touch-controls\) \.ddmmstack \{ left: calc\((\d+)px/);
  if (!m || +m[1] < 28 + 112 + 12) { console.error("FAIL minimap stack not moved clear of the touch stick"); process.exit(1); }
  const dd = (await import("node:fs")).readFileSync(new URL("../src/DriftDistrict.jsx", import.meta.url), "utf8");
  const n = (dd.match(/className="ddmmstack"/g) || []).length;
  if (n !== 3) { console.error("FAIL expected GPS, minimap and vitals tagged ddmmstack, got " + n); process.exit(1); }
  if (/0 0 8px #5be37d/.test(dd)) { console.error("FAIL neon online dot is back"); process.exit(1); }
  console.log("ok   phone layout: minimap, GPS and vitals sit right of the touch stick");
}

if (fails) { console.log(`\n${fails} UI style check(s) failed`); process.exit(1); }
console.log("\nall UI style checks passed");
