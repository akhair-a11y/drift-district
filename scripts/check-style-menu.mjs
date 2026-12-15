// check:stylemenu — the SWEENEY JEANS clothing menu (src/ui/StyleMenu.jsx, src/ui/style-cats.js)
//  1. BASE model: categories down the side (body, hair, brows, outfits, shoes, hats, glasses, jewelry, bags); every
//     free item is in exactly one list and has its picture (public/chars/thumbs); body sliders sit in BODY
//  2. NEW / CLASSIC model: hair, tops, bottoms, shoes, hats & glasses, back print
//  3. keys: moving through a list tries each item on, ENTER keeps it, ESC puts back what you had and goes back to the
//     categories; colours, sliders and options change with LEFT / RIGHT and are kept; ESC on the categories is the
//     game's (it leaves the shop)
//  4. the camera goes to what you dress: close to the head for hair, down at the feet for shoes, behind you for the
//     back print, and the whole body for outfits
//  5. the shop shows this menu
// Exit code 1 on any failure.   npm run check:stylemenu
import { bootGame } from "./headless.mjs";
import fs from "node:fs";
const m = await bootGame();
const G = m["21"], P = m["05"], Z = m["00"];
const C = await import("../src/game/ctx.js");
const SC = await import("../src/ui/style-cats.js");
const { MH_ITEMS } = await import("../src/game/models/mh-meta.js");
const BB = await import("../src/game/base-body.js");
const { DEFAULT_LOOK } = await import("../src/config.js");

let fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

// 1: BASE
const look0 = { ...DEFAULT_LOOK, gender: "f" };
const base = SC.buildCats(look0, { charModel: "base" });
const ids = base.map((c) => c.id);
for (const want of ["body", "hair", "brows", "outfit", "shoes", "hat", "glasses", "jewel", "bag"]) if (!ids.includes(want)) fail(`BASE menu has no ${want} category`);
const seen = new Map();
for (const c of base) for (const r of c.rows) if (r.kind === "choice" && r.id !== "none") { const k = r.slot + ":" + r.id; seen.set(k, (seen.get(k) || 0) + 1); }
let missing = 0, thumbs = 0;
for (const it of MH_ITEMS) {
  if (it.slot === "lashes" || it.slot === "eyes") continue;
  const n = seen.get(it.slot + ":" + it.id) || 0;
  if (n !== 1) { missing++; fail(`${it.slot} ${it.id} is in ${n} lists (should be 1)`); }
  const f = new URL("../public/" + SC.thumbOf(it.slot, it.id), import.meta.url);
  if (!fs.existsSync(f)) fail(`no picture for ${it.slot} ${it.id}`); else thumbs++;
}
if (!missing) ok(`every free item is in one list (${seen.size}), ${thumbs} with pictures`);
const body = base.find((c) => c.id === "body");
const sl = body.rows.filter((r) => r.kind === "slider").map((r) => r.label);
for (const s of ["MUSCLE", "FAT", "CHEST", "HIPS", "BUTT"]) if (!sl.includes(s)) fail(`BODY has no ${s} slider (her)`);
if (SC.buildCats({ ...look0, gender: "m" }, { charModel: "base" }).find((c) => c.id === "body").rows.some((r) => r.label === "CHEST")) fail("his BODY shows the chest slider");
else ok("BODY has the muscle, fat, chest (her), hips and butt sliders");

// 2: NEW / CLASSIC
const cl = SC.buildCats({ ...DEFAULT_LOOK }, { charModel: "new" }).map((c) => c.id);
for (const want of ["body", "hair", "tops", "bottoms", "shoes", "hats", "print"]) if (!cl.includes(want)) fail(`NEW menu has no ${want} category`);
if (cl.length >= 7) ok(`NEW / CLASSIC menu: ${cl.join(", ")}`);

// 3: keys
{
  let L = { ...look0, mh: { ...BB.mhLook(look0), hair: "afro01" } };
  const cats = SC.buildCats(L, { charModel: "base" });
  const hairI = cats.findIndex((c) => c.id === "hair");
  let st = { col: "cats", cat: 0, row: 0, kept: L };
  const key = (k) => { const r = SC.navKey(st, k, L, SC.buildCats(L, { charModel: "base" })); st = r.st; L = r.look; return r; };
  for (let i = 0; i < hairI; i++) key("ArrowDown");
  if (st.cat !== hairI) fail("ArrowDown doesn't move down the categories");
  key("Enter");
  const onRow = cats[hairI].rows[st.row];
  if (st.col !== "items" || !onRow || onRow.id !== "afro01") fail(`opening HAIR doesn't land on the hair you wear (${onRow && onRow.id})`); else ok("ENTER opens a list on what you wear");
  key("ArrowDown");
  const tried = BB.mhLook(L).hair;
  if (tried === "afro01") fail("moving down the hair list doesn't try the next hair on"); else ok(`moving through the list tries each one on (${tried})`);
  key("Escape");
  if (BB.mhLook(L).hair !== "afro01" || st.col !== "cats") fail("ESC doesn't put the old hair back"); else ok("ESC puts back what you had and goes back to the categories");
  key("Enter"); key("ArrowDown"); key("ArrowDown"); const kept = BB.mhLook(L).hair; key("Enter"); key("Escape");
  if (BB.mhLook(L).hair !== kept) fail("ENTER didn't keep the hair"); else ok("ENTER keeps what you tried on");
  // colour row: LEFT / RIGHT, kept
  key("Enter"); while (cats[hairI].rows[st.row].kind !== "swatch") key("ArrowUp");
  const c0 = L.hair; key("ArrowRight"); const c1 = L.hair; key("Escape");
  if (c0 === c1) fail("RIGHT on the hair colour doesn't change it"); else if (L.hair !== c1) fail("ESC took back the hair colour"); else ok("colours change with LEFT / RIGHT and stay");
  // body slider
  while (st.cat !== 0) key("ArrowUp");
  key("Enter"); const rows = SC.buildCats(L, { charModel: "base" })[0].rows;
  while (rows[st.row].label !== "MUSCLE") key("ArrowDown");
  const m0 = BB.mhLook(L).mus; key("ArrowRight"); const m1 = BB.mhLook(L).mus;
  if (Math.abs(m1 - m0 - 0.05) > 0.011 && m0 < 0.95) fail(`RIGHT on MUSCLE moved it ${(m1 - m0).toFixed(2)}`); else ok("sliders move by 5 % with LEFT / RIGHT");
  key("Escape");
  const r = SC.navKey(st, "Escape", L, SC.buildCats(L, { charModel: "base" }));
  if (r.handled) fail("ESC on the categories is kept by the menu (it should leave the shop)"); else ok("ESC on the categories leaves the shop");
}

// 4: the camera
P.setCharModel("new");
C.ui.menuTabRef.current = "character";
const frame = () => G.renderFrame(1 / 60);
const cam = Z.camera, pp = P.player.pos;
const shot = (f) => { G.setPreviewFocus(f); for (let i = 0; i < 90; i++) frame(); return { d: Math.hypot(cam.position.x - pp.x, cam.position.z - pp.z), y: cam.position.y - pp.y,
  front: Math.sin(P.player.heading) * (cam.position.x - pp.x) + Math.cos(P.player.heading) * (cam.position.z - pp.z) }; };
const full = shot("full"), headS = shot("head"), feet = shot("feet"), back = shot("back"), full2 = shot("full");
if (headS.d > 1.6 || headS.y < 1.45) fail(`hair: the camera isn't at the head (${headS.d.toFixed(2)} m away, ${headS.y.toFixed(2)} m up)`); else ok(`hair: the camera comes in to the head (${headS.d.toFixed(2)} m, ${headS.y.toFixed(2)} m up)`);
if (feet.y > 0.8 || feet.d > 2) fail(`shoes: the camera isn't at the feet (${feet.y.toFixed(2)} m up)`); else ok(`shoes: the camera goes down to the feet (${feet.y.toFixed(2)} m up)`);
if (back.front > -1) fail("back print: the camera isn't behind you"); else ok("back print: the camera goes behind you");
if (full.d < 3 || full2.d < 3) fail("outfits: the camera doesn't show the whole body"); else ok(`outfits: the whole body (${full2.d.toFixed(2)} m)`);
G.setPreviewFocus("full"); C.ui.menuTabRef.current = null; frame();

// 5: wired in
const dd = fs.readFileSync(new URL("../src/DriftDistrict.jsx", import.meta.url), "utf8");
if (!/<StyleMenu\b/.test(dd)) fail("the shop doesn't show the StyleMenu"); else ok("SWEENEY JEANS shows the clothing menu");
const sm = fs.readFileSync(new URL("../src/ui/StyleMenu.jsx", import.meta.url), "utf8");
if (!/addEventListener\("keydown", onKey, true\)/.test(sm)) fail("the menu doesn't take the keys first");

if (fails) { console.log(`stylemenu: ${fails} problem(s)`); process.exit(1); }
console.log("style menu checks passed");
process.exit(0);
