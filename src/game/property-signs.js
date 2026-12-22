// Online plan 34.4: guarded property signs, owner pins and purchases (C-signs built it; A-signs finished it).
// Guarded lots only. The server decides availability, price and ownership; the browser only asks and shows.
//  - A board by each guarded home's door: FOR SALE with the list price, or PRIVATE RESIDENCE with the owner's name
//    (YOUR HOME on your own). E twice within 5 s buys it through /api/home/buy (worker/property.js checks money, the
//    two-house limit and that nobody else got there first).
//  - Map pins (gps.js, use "home"): houses for sale with the price, owned ones with the owner's name, yours marked.
//  - Property lines for stage 39 (guards and raids): propertyLine / guardedLine(id) (the plot's rectangle) and
//    guardArea(id) (the centre and radius house-guards.js createHouseGuardSystem takes). They come from the map's own
//    plots, so they work for guests and before the first server answer too; rights are still checked on the server.
import * as THREE from "three";
import { PROPERTY, doorOf, isGuarded, plotsFrom, resolveDoors } from "./property-data.js";
import { account, sessionToken } from "./account.js";

export function propertyLine({ x, z, face, w, d }) {
  const n = Math.hypot(...face), fx = face[0]/n, fz = face[1]/n;
  return {
    x, z, fx, fz, w, d,
    contains(px, pz) {
      const dx = px-x, dz = pz-z;
      return Math.abs(dx*fz-dz*fx) <= w/2 && Math.abs(dx*fx+dz*fz) <= d/2;
    },
  };
}

async function request(path, body) {
  const res = await fetch("/api/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
  });
  return res.json();
}

const money = price => "$" + price.toLocaleString("en-US");
export function directory(doors, post = request, token = sessionToken) {
  let rows = [], pending = false, confirm = null, version = 0;
  async function refresh() {
    const key = token(), seq = ++version;
    if (!key) { rows = []; return; }
    const data = await post("homes", { token: key });
    if (seq !== version || key !== token()) return;
    if (!data.ok) throw new Error("Unavailable");
    // stage 39: the server's shield / lock / ban times are World-clock ms; turned into this browser's clock with the
    // list's own `now` (a server without them leaves 0 and raid-live.js reads /api/raid/state for the board instead)
    const off = Number.isFinite(data.now) ? Date.now() - data.now : 0, local = (ms) => (Number(ms) > 0 ? Number(ms) + off : 0);
    rows = data.homes.filter(h => isGuarded(PROPERTY[h.id]) && doors.has(h.id)).map(h => {
      const door = doors.get(h.id);
      return { ...door, id: h.id, name: PROPERTY[h.id].name, line: propertyLine(door.plot),
        owner: h.owner, price: h.price, sale: data.open && !h.owner, mine: !!(h.mine && h.owner),
        // stage 39 (raid-live.js): the owner's friend (the server's allowed list), a new owner's 24 h shield, a failed
        // raid's 1 h lock (or my own 2 h ban), a raid on it now, its security level; `cool`: the server sent the times
        friend: !!h.friend, shieldUntil: local(h.shieldUntil), lockUntil: local(h.lockUntil), bannedUntil: local(h.bannedUntil),
        cool: Number.isFinite(data.now) && h.shieldUntil !== undefined, raided: !!h.raid,
        level: Number.isFinite(h.security) ? h.security : null, at: Date.now() };
    });
  }
  function pins() {
    return rows.filter(r => r.sale || r.owner).map(r => ({
      id: "home:" + r.id, name: r.name + " · " + (r.mine ? "Yours" : r.owner || "For sale " + money(r.price)),
      group: "Homes", use: "home", mine: r.mine, at: () => [r.x, r.z],
    }));
  }
  async function use(id, now, say) {
    const r = rows.find(row => row.id === id), key = token();
    if (!key || !r || pending) return;
    if (!r.sale && r.owner && !r.mine && signHooks.owned && signHooks.owned(r, say, now)) return;   // stage 39: a raid starts here
    if (!r.sale) return say(r.mine ? "Your home: " + r.name : r.owner ? "Owned by " + r.owner : "Sales closed");
    if (confirm?.id !== id || confirm.price !== r.price || now >= confirm.until) {
      confirm = { id, price: r.price, until: now + 5000 };
      return say("Press E again to buy " + r.name + " for " + money(r.price));
    }
    confirm = null;
    pending = true;
    ++version;
    try {
      const result = await post("home/buy", { token: key, id });
      if (key === token()) say(result.ok ? "Purchased " + r.name : result.error || "Purchase declined");
    } catch {
      if (key === token()) say("Check ownership before trying again");
    } finally {
      try { await refresh(); } catch { rows = []; }
      pending = false;
    }
  }
  return { refresh, pins, use, rows: () => rows, cancel: () => { confirm = null; } };
}

// stage 39: the board's last line: a raid going on now, a new owner's 24 h shield, a failed raid's 1 h lock, your own
// 2 h ban after you were killed raiding it (all from /api/homes; raid-live.js's /api/raid/state read on E updates them)
export function boardNote(row, now = Date.now()) {
  if (!row || row.sale) return "";
  if (row.raided) return "UNDER RAID";
  if (row.shieldUntil > now) return "PROTECTED " + Math.max(1, Math.ceil((row.shieldUntil - now) / 3600000)) + " H";
  if (!row.mine && row.bannedUntil > now && row.bannedUntil >= row.lockUntil) return "YOU CAN'T RAID IT FOR " + Math.max(1, Math.ceil((row.bannedUntil - now) / 60000)) + " MIN";
  if (row.lockUntil > now) return "NO RAIDS FOR " + Math.max(1, Math.ceil((row.lockUntil - now) / 60000)) + " MIN";
  return "";
}
function makeBoard(row, y) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = "#364351"; g.fillRect(242,256,28,256);
  g.fillStyle = "#101c29"; g.fillRect(0,0,512,256);
  g.strokeStyle = g.fillStyle = row.sale ? "#84edb3" : "#a8dcff";
  g.lineWidth = 5; g.strokeRect(8,8,496,240);
  g.textAlign = "center"; g.font = "bold 34px sans-serif";
  g.fillText(row.sale ? "FOR SALE" : row.mine ? "YOUR HOME" : "PRIVATE RESIDENCE",256,62);
  g.fillStyle = "#ffffff"; g.font = "bold 54px sans-serif";
  g.fillText(row.owner || money(row.price),256,144,462);
  g.font = "bold 24px sans-serif";
  const note = boardNote(row);
  if (note) { g.fillStyle = row.raided ? "#ffb08a" : "#84edb3"; g.font = "bold 22px sans-serif"; g.fillText(note,256,236,462); g.fillStyle = "#ffffff"; g.font = "bold 24px sans-serif"; }
  g.fillText(row.sale ? "[ E ]   VIEW PURCHASE" : row.name,256,note ? 196 : 212,462);
  const texture = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8,1.8),
    new THREE.MeshBasicMaterial({map:texture, alphaTest:0.5, side:THREE.DoubleSide}));
  mesh.rotation.y = row.h;
  // Keep the walk to the doorway clear.
  mesh.position.set(row.x + 1.3*row.line.fz, y+.9, row.z - 1.3*row.line.fx);
  return mesh;
}

let book, world, identity, next = 0, poll = 0, near;
const boards = new Map();
export const homePins = () => book?.pins() || [];
// stage 39 (raid-live.js, house-guards-live.js): the signed-in directory's rows, a hook for E at someone else's board,
// and a way to re-read the list now (after a raid or a takeover)
export const signRows = () => book?.rows() || [];
export const signHooks = { owned: null };
export function refreshSigns() { poll = 0; next = 0; }
export function refreshSignBoards() { next = 0; }
// Stage 39's property lines: from the signed-in directory when it has the home, else from the map's own plots.
function plotOf(id) {
  if (!isGuarded(PROPERTY[id])) return null;
  const row = book?.rows().find(r => r.id === id);
  return row ? row.plot : doorOf(id)?.plot || null;
}
export function guardedLine(id) {
  const plot = plotOf(id);
  return plot ? propertyLine(plot) : undefined;
}
// { center: { x, z }, propertyRadius } for house-guards.js createHouseGuardSystem: the circle round the plot's corners
export function guardArea(id) {
  const plot = plotOf(id);
  return plot ? { center: { x: plot.x, z: plot.z }, propertyRadius: Math.round((Math.hypot(plot.w, plot.d) / 2 + 1) * 10) / 10 } : null;
}
export function useSign(say) {
  if (!near || identity !== sessionToken()) return false;
  void book.use(near, performance.now(), say);
  return true;
}
function remove(id) {
  const mesh = boards.get(id).mesh;
  world.remove(mesh);
  mesh.geometry.dispose(); mesh.material.map.dispose(); mesh.material.dispose();
  boards.delete(id);
}
export function updateSigns(scene, res, pos, canUse, ground, now = performance.now()) {
  if (!identity && account.guest) return;
  if (now < next) return;
  next = now + 200;
  const key = account.guest ? null : sessionToken();
  if (world !== scene || identity !== key) {
    for (const id of boards.keys()) remove(id);
    world = scene; identity = key; near = book = null; poll = 0;
  }
  if (!key || !res.stats) return;
  book ??= directory(resolveDoors(plotsFrom(res)));
  if (now >= poll) {
    poll = now + 60000;
    const current = book;
    current.refresh().catch(() => { if (current === book) poll = now + 15000; });
  }
  const visible = new Set();
  let closest, distance = 3.5;
  for (const r of book.rows()) {
    if (!r.owner && !r.sale) continue;
    const d = Math.hypot(pos.x-r.x,pos.z-r.z);
    if (d > 55) continue;
    visible.add(r.id);
    const label = (r.mine ? "*" : "") + (r.owner || r.price) + "|" + boardNote(r);
    if (boards.has(r.id) && boards.get(r.id).label !== label) remove(r.id);
    if (!boards.has(r.id)) {
      const mesh = makeBoard(r,ground(r.x,r.z));
      scene.add(mesh);
      boards.set(r.id,{ mesh, label });
    }
    if (canUse && d < distance && Math.abs(pos.y-boards.get(r.id).mesh.position.y+.9) < 2) {
      closest = r.id; distance = d;
    }
  }
  for (const id of boards.keys()) if (!visible.has(id)) remove(id);
  if (near !== closest) book.cancel();
  near = closest;
}
