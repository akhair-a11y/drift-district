/*
  Online plan 40.1 leaderboards on the client: reading /api/boards, the crown on the minimap, and the big screen in
  the downtown plaza (CENTRAL PLAZA) showing the top 3 of each live board.

  The browser never works out a rank or a number: it shows what the server answers (worker/leaderboards.js).
  Who asks: a signed-in player, or anyone in an online room or the shared world (the crown is for everyone there).
  An offline guest asks nothing and sees nothing new (guest play unchanged). Every BOARDS_CLIENT.everyMs (2 minutes;
  the server's own copy changes at most every 5) and when the Leaderboards menu opens (fetchBoards(true)).

  updateBoards(pos) runs every frame (14-law-loop.js, next to updateCash): the poll, and the plaza screen. The screen
  is built lazily the first time the player comes within BOARDS_CLIENT.near of the plaza with an answer in hand
  (two posts, a frame and a 1024 x 512 canvas texture, unlit), and repainted only when a new answer arrives.
*/
import * as THREE from "three";
import { scene, net } from "./00-scene.js";
import { account, sessionToken } from "./account.js";
import { setCrown } from "./minimap-peers.js";
import { site } from "./world-sites.js";
import { terrainAt } from "./terrain.js";

export const BOARDS_CLIENT = { everyMs: 120000, timeoutMs: 8000, near: 220, top: 3 };
export const boards = { data: null, at: 0, loading: false, error: "" };

const env = { fetch: (...a) => globalThis.fetch(...a), now: () => Date.now(), canvas: null };
// the checks swap the fetch, the clock and the canvas maker
export function configureBoards(o = {}) { for (const k of Object.keys(o)) if (o[k] !== undefined) env[k] = o[k]; }

const subs = new Set();
// onBoards(fn): fn(boards) on every change; returns the unsubscribe
export function onBoards(fn) { subs.add(fn); return () => subs.delete(fn); }
function set(next) {
  Object.assign(boards, next);
  for (const fn of subs) { try { fn({ ...boards }); } catch (e) { /* a listener's problem stays its own */ } }
}

// may this game ask the server for the boards now
export const boardsWanted = () => account.state === "signed" || !!(net && net.state === "on");

let lastAsk = -Infinity, seq = 0;
// ask the server; resolves the answer or { ok: false }. force: the menu just opened (still at most every 5 s)
export async function fetchBoards(force = false) {
  const t = env.now();
  if (!boardsWanted()) return { ok: false, skipped: true };
  if (boards.loading || t - lastAsk < (force ? 5000 : BOARDS_CLIENT.everyMs)) return boards.data || { ok: false, skipped: true };
  lastAsk = t;
  const my = ++seq;
  set({ loading: true });
  let timer;
  try {
    const token = sessionToken();
    const res = await Promise.race([
      env.fetch("/api/boards", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(token ? { token } : {}) }),
      new Promise((_, no) => { timer = setTimeout(() => no(new Error("timeout")), BOARDS_CLIENT.timeoutMs); }),
    ]);
    const j = await res.json();
    if (my !== seq) return j;
    if (j && j.ok && Array.isArray(j.boards)) {
      setCrown(j.crown || "");
      set({ data: j, at: env.now(), loading: false, error: "" });
      if (screen) paint();
      return j;
    }
    set({ loading: false, error: "Can't load the boards right now." });
    return { ok: false };
  } catch (e) {
    if (my === seq) set({ loading: false, error: "Can't load the boards right now." });
    return { ok: false };
  } finally { clearTimeout(timer); }
}

/* ---------------- the plaza screen ---------------- */
export let screen = null;   // { group, mesh, tex, cv, lines, paints } once built
let lastPos = null;

// where it stands: the plaza's north edge, facing south into the plaza (turned with the block on the new map)
export function screenSpot() {
  const s = site("plaza"), r = ((s.rot || 0) % 4 + 4) % 4;
  const turn = ([x, z]) => [[x, z], [z, -x], [-x, -z], [-z, x]][r];
  const [ox, oz] = turn([0, -13]), [fx, fz] = turn([0, 1]);
  const x = s.x + ox, z = s.z + oz;
  return { x, z, y: terrainAt(x, z), yaw: Math.atan2(fx, fz) };
}

const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
export const fmtValue = (b, v) => (b.unit === "$" ? money(v) : b.unit === "heat" ? Math.round(v) + " heat" : String(Math.round(v)));

// the lines the screen shows (the checks read them too): a header, then each board's top 3
export function screenLines(d = boards.data) {
  const out = [{ k: "head", text: "DRIFT DISTRICT · LEADERBOARDS" }];
  if (!d || !Array.isArray(d.boards)) { out.push({ k: "note", text: "Loading…" }); return out; }
  for (const b of d.boards) {
    out.push({ k: "board", text: (b.name + (b.weekly ? " · this week" : "")).toUpperCase() });
    if (!b.live) { out.push({ k: "note", text: b.note || "Coming soon" }); continue; }
    if (!b.top.length) { out.push({ k: "note", text: "Nobody yet" }); continue; }
    for (const r of b.top.slice(0, BOARDS_CLIENT.top)) out.push({ k: "row", text: `${r.rank}. ${r.name}`, value: fmtValue(b, r.value), title: r.title || "" });
  }
  return out;
}

function makeCanvas() {
  if (env.canvas) return env.canvas(1024, 512);
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  return c;
}

function paint() {
  if (!screen) return;
  const lines = screenLines();
  screen.lines = lines; screen.paints++;
  const g = screen.cv && screen.cv.getContext ? screen.cv.getContext("2d") : null;
  if (g) {
    g.fillStyle = "#0c0d10"; g.fillRect(0, 0, 1024, 512);
    g.textBaseline = "middle"; g.textAlign = "left";
    g.fillStyle = "#e8e8ea"; g.font = "600 34px Inter, ui-sans-serif, system-ui, sans-serif";
    g.fillText(lines[0].text, 32, 34);
    // the boards in columns (three across, the rest under them)
    const cols = [];
    for (const l of lines.slice(1)) { if (l.k === "board") cols.push([l]); else if (cols.length) cols[cols.length - 1].push(l); }
    cols.forEach((col, i) => {
      const cx = 32 + (i % 3) * 330, cy = 90 + Math.floor(i / 3) * 200;
      col.forEach((l, j) => {
        const y = cy + j * 38;
        if (l.k === "board") { g.fillStyle = "#E9C46A"; g.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif"; g.fillText(l.text, cx, y); return; }
        g.fillStyle = l.k === "note" ? "#8b8f98" : "#e8e8ea"; g.font = "500 24px Inter, ui-sans-serif, system-ui, sans-serif";
        g.fillText(String(l.text).slice(0, 18), cx, y);
        if (l.value) { g.textAlign = "right"; g.fillText(l.value, cx + 300, y); g.textAlign = "left"; }
      });
    });
  }
  if (screen.tex) screen.tex.needsUpdate = true;
}

// build the screen (once); null when there's no canvas (no DOM)
export function buildScreen() {
  if (screen) return screen;
  const cv = makeCanvas();
  if (!cv) return null;
  const sp = screenSpot();
  const group = new THREE.Group();
  group.name = "plaza-screen";
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.6, metalness: 0.4 });
  const W = 12, H = 6, LIFT = 4;
  for (const sx of [-W / 2 + 0.6, W / 2 - 0.6]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, LIFT + H / 2, 0.45), dark);
    post.position.set(sx, (LIFT + H / 2) / 2, -0.35);
    group.add(post);
  }
  const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.45), dark);
  frame.position.set(0, LIFT + H / 2, -0.3);
  group.add(frame);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  mesh.name = "plaza-screen-face";
  mesh.position.set(0, LIFT + H / 2, -0.06);
  group.add(mesh);
  group.position.set(sp.x, sp.y, sp.z);
  group.rotation.y = sp.yaw;
  group.updateMatrixWorld(true);
  if (scene) scene.add(group);
  screen = { group, mesh, tex, cv, lines: [], paints: 0, spot: sp };
  paint();
  return screen;
}

// every frame (14-law-loop.js): poll while wanted; build the screen when near the plaza with an answer in hand
export function updateBoards(pos) {
  if (boardsWanted() && !boards.loading && env.now() - lastAsk >= BOARDS_CLIENT.everyMs) fetchBoards();
  if (!boardsWanted() && boards.data) { set({ data: null }); setCrown(""); paint(); }   // signed out and left the room
  if (screen) screen.group.visible = !!boards.data;
  if (screen || !boards.data || !pos) return;
  if (lastPos && Math.abs(pos.x - lastPos.x) + Math.abs(pos.z - lastPos.z) < 4) return;   // checks only on moving
  lastPos = { x: pos.x, z: pos.z };
  let sp;
  try { sp = screenSpot(); } catch (e) { return; }
  if (Math.hypot(pos.x - sp.x, pos.z - sp.z) < BOARDS_CLIENT.near) buildScreen();
}

// the checks start from scratch
export function resetBoardsClient() {
  if (screen && screen.group.parent) screen.group.parent.remove(screen.group);
  screen = null; lastPos = null; lastAsk = -Infinity; seq++;
  set({ data: null, at: 0, loading: false, error: "" });
  setCrown("");
}
