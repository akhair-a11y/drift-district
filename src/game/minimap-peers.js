// Friends online on the minimap (R25, Sir Dec 15: "other online players always being visible no matter how far,
// in the general direction"). Every friend is always drawn: a dot with their name when they're on the map, and a
// small arrow pinned to the rim pointing their way, with their name and distance, when they're farther out.
// Drawn in screen space after the rotated map (35e-step-hud.js), so the rim pin works at every zoom.
import { T } from "../ui/hudTheme.js";

// friends -> marks in minimap pixels. fhead is the minimap's rotation, zoom its scale, C its centre (= radius).
export function peerMarks(peers, fpos, fhead, MS, zoom, C, hides) {
  const out = [], cs = Math.cos(fhead), sn = Math.sin(fhead), R = C - 15;
  for (const p of peers) {
    if (!p || !p.st || (hides && hides(p.id))) continue;
    const drive = p.st.m === "d" && p.veh;
    const px = drive ? p.veh.pos.x : p.x, pz = drive ? p.veh.pos.z : p.z;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
    const mx = (fpos.x - px) * MS * zoom, my = (fpos.z - pz) * MS * zoom;
    let x = mx * cs - my * sn, y = mx * sn + my * cs;
    const L = Math.hypot(x, y), edge = L > R;
    if (edge) { x *= R / L; y *= R / L; }
    out.push({ id: p.id, name: String(p.name || "Friend").slice(0, 12), x: C + x, y: C + y, edge,
      ang: Math.atan2(y, x), dist: Math.hypot(fpos.x - px, fpos.z - pz) });
  }
  return out;
}

const fmtDist = (m) => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1) + " km" : Math.round(m / 10) * 10 + " m";

export function drawPeerMarks(g, marks, W) {
  const C = W / 2;
  g.save();
  g.font = "600 11px 'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  for (const m of marks) {
    g.fillStyle = T.friend; g.strokeStyle = "rgba(12,13,16,0.9)"; g.lineWidth = 2;
    if (m.edge) {
      // arrow on the rim pointing out towards them
      g.save(); g.translate(m.x, m.y); g.rotate(m.ang);
      g.beginPath(); g.moveTo(8, 0); g.lineTo(-5, -6.5); g.lineTo(-2, 0); g.lineTo(-5, 6.5); g.closePath();
      g.stroke(); g.fill(); g.restore();
    } else {
      g.beginPath(); g.arc(m.x, m.y, 5, 0, Math.PI * 2); g.stroke(); g.fill();
    }
    // label: name (and distance when pinned), placed towards the centre so it stays inside the circle
    const lx = m.edge ? m.x - Math.cos(m.ang) * 26 : m.x, ly = m.edge ? m.y - Math.sin(m.ang) * 18 : m.y - 13;
    const txt = m.edge ? `${m.name} · ${fmtDist(m.dist)}` : m.name;
    const mt = typeof g.measureText === "function" ? g.measureText(txt) : null, tw = (mt && mt.width) || txt.length * 6.2;
    const bx = Math.max(4 + tw / 2, Math.min(W - 4 - tw / 2, lx)), by = Math.max(9, Math.min(W - 9, ly));
    g.fillStyle = "rgba(12,13,16,0.72)";
    if (g.roundRect) { g.beginPath(); g.roundRect(bx - tw / 2 - 5, by - 8, tw + 10, 16, 5); g.fill(); }
    else g.fillRect(bx - tw / 2 - 5, by - 8, tw + 10, 16);
    g.fillStyle = T.text; g.fillText(txt, bx, by + 0.5);
  }
  g.restore();
  return C;
}
