// Item pictures for the clothing menu: node tools/mh/dump-thumbs.mjs hair,outfit,... then SLOT=<slot> blender -b -P tools/mh/render-thumbs.py, then 112 px webp into public/chars/thumbs
// dump one look per item (that item worn, head items with no hair) as OBJ for Blender thumbnails
import { bootGame } from "../../scripts/headless.mjs";
const m = await bootGame(); const THREE = await import("three"); const P = m["05"];
const BB = await import("../../src/game/base-body.js");
const { MH_TEX, MH_ITEMS } = await import("../../src/game/models/mh-meta.js");
const fs = await import("node:fs");
const SLOTS = process.argv[2].split(",");
const OUT = "/tmp/ddtools/thumbs/";
BB.setBaseBodies(true);
const HEAD = new Set(["hat", "glasses", "ears", "brows"]);
for (const slot of SLOTS) {
  const items = BB.MH_BY_SLOT[slot] || [];
  const out = [];
  for (const [li, it] of items.entries()) {
    const nm = (it.id + " " + it.name).toLowerCase();
    const g = /female|woman|girl|bikini|dress|skirt|heel/.test(nm) ? "f" : /\bmale|\bman\b/.test(nm) ? "m" : (slot === "hair" || slot === "ears" || slot === "neck" || slot === "wrist" || slot === "ankle" || slot === "bag") ? "f" : "m";
    const mh = { [slot]: it.id };
    if (HEAD.has(slot) || slot === "neck") mh.hair = "none";
    const L = { gender: g, skin: 0xd9a878, hair: 0x3a2a20, mh };
    const rig = P.makeHuman({ skin: 0xd9a878, hair: 0x3a2a20, top: 0x002a5c, bottom: 0x2b3a55, shoe: 0xe8e8ea });
    new THREE.Group().add(rig.g); P.applyLook(rig, L); await BB.baseReady(rig);
    rig.g.updateMatrixWorld(true); const st = rig.base; st.skel.update();
    const meshes = [["body", st.mesh, null], ...Object.entries(st.pieces).filter(([, p]) => p.mesh.visible).map(([k, p]) => [k, p.mesh, p.file])];
    for (const [k, mesh, file] of meshes) {
      const g2 = mesh.geometry, p = g2.attributes.position, uv = g2.attributes.uv, v = new THREE.Vector3();
      const lines = [];
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); mesh.boneTransform(i, v); lines.push(`v ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`); }
      for (let i = 0; i < uv.count; i++) lines.push(`vt ${uv.getX(i).toFixed(4)} ${uv.getY(i).toFixed(4)}`);
      const idx = g2.index.array;
      for (let t = 0; t < idx.length; t += 3) lines.push(`f ${idx[t]+1}/${idx[t]+1} ${idx[t+1]+1}/${idx[t+1]+1} ${idx[t+2]+1}/${idx[t+2]+1}`);
      const fn = `${OUT}${slot}_l${li}_${k}.obj`; fs.writeFileSync(fn, lines.join("\n") + "\n");
      let tex = null, col = [1, 1, 1], alpha = "opaque";
      const mat = mesh.material;
      if (k === "body") tex = MH_TEX[st.skinTex].d; else if (k === "eyes") tex = MH_TEX[st.eyeTex].d;
      else { const it2 = MH_ITEMS.find((i) => i.file === file); const T = it2 && MH_TEX[it2.tex]; if (T) { tex = T.d; alpha = T.a; } }
      if (mat.color) col = [mat.color.r, mat.color.g, mat.color.b];
      out.push({ li, id: it.id, k, obj: fn, tex, col, alpha, hl: k === slot });
    }
  }
  fs.writeFileSync(`${OUT}${slot}.json`, JSON.stringify(out));
  console.log(slot, items.length, "items", out.length, "meshes");
}
process.exit(0);
