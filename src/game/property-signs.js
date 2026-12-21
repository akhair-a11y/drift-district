// Guarded lots only. The server decides availability, price and ownership.
import * as THREE from "three";
import { PROPERTY, isGuarded, plotsFrom, resolveDoors } from "./property-data.js";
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
    rows = data.homes.filter(h => isGuarded(PROPERTY[h.id]) && doors.has(h.id)).map(h => {
      const door = doors.get(h.id);
      return { ...door, id: h.id, name: PROPERTY[h.id].name, line: propertyLine(door.plot),
        owner: h.owner, price: h.price, sale: data.open && !h.owner };
    });
  }
  function pins() {
    return rows.filter(r => r.sale || r.owner).map(r => ({
      id: "home:" + r.id, name: r.name + " · " + (r.owner || "For sale " + money(r.price)),
      group: "Homes", use: "home", at: () => [r.x, r.z],
    }));
  }
  async function use(id, now, say) {
    const r = rows.find(row => row.id === id), key = token();
    if (!key || !r || pending) return;
    if (!r.sale) return say(r.owner ? "Owned by " + r.owner : "Sales closed");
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

function makeBoard(row, y) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = 512;
  const g = canvas.getContext("2d");
  g.fillStyle = "#364351"; g.fillRect(242,256,28,256);
  g.fillStyle = "#101c29"; g.fillRect(0,0,512,256);
  g.strokeStyle = g.fillStyle = row.sale ? "#84edb3" : "#a8dcff";
  g.lineWidth = 5; g.strokeRect(8,8,496,240);
  g.textAlign = "center"; g.font = "bold 34px sans-serif";
  g.fillText(row.sale ? "FOR SALE" : "PRIVATE RESIDENCE",256,62);
  g.fillStyle = "#ffffff"; g.font = "bold 54px sans-serif";
  g.fillText(row.owner || money(row.price),256,144,462);
  g.font = "bold 24px sans-serif";
  g.fillText(row.sale ? "[ E ]   VIEW PURCHASE" : row.name,256,212,462);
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
export const guardedLine = id => book?.rows().find(r => r.id === id)?.line;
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
    const label = r.owner || r.price;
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
