// 34.2. Build only the local occupant's room. Layout in metres, entry on +Z.
// No scene changes at import time. Stage 34.1 provides the property record.
import * as THREE from "three";
import { INTERIORS, makeRoom, std, glow, M } from "./interior-kit.js";

const tiers = new Map([
  ["motel",     { accent: 0xb17a48, extra: [] }],
  ["apartment", { accent: 0x397571, extra: ["lounge"] }],
  ["house",     { accent: 0xa04e3a, extra: ["lounge", "dining"] }],
  ["villa",     { accent: 0x42688c, extra: ["lounge", "dining", "study"] }],
  ["mansion",   { accent: 0x68517b, extra: ["lounge", "dining", "study", "gallery"] }]
]);

export function buildHome(scene, tier) {
  const layout = tiers.get(tier);
  if (!layout) throw new Error("Unknown home tier");
  const end = 4 + 4 * layout.extra.length;
  const room = makeRoom("home-" + tier, { x0:-4, x1:end, z0:-3.5, z1:3.5 });
  const paint = color => std("home-" + color, { color, roughness: .82 });
  const plaster = paint(0xe6ded1), oak = paint(0x976143), walnut = paint(0x53382e);
  const linen = paint(0xfff4dc), ink = paint(0x253139), plush = paint(layout.accent);
  const leaf = paint(0x467957), clay = paint(0xc06f50), light = glow(0xffdda0, 1.15);
  const box = (tag, mat, x,y,z, w,h,d) => room.box(mat,w,h,d,x,y,z,0,tag);
  const cylinder = (tag, mat, x,y,z, top,base,h) =>
    room.geo(mat, new THREE.CylinderGeometry(top,base,h,12), x,y,z,0,tag);
  function plant(x,z) {
    cylinder("pot", clay,x,.21,z,.23,.16,.42);
    for (let i=0; i<7; i++) {
      const angle = i * Math.PI * 2/7;
      const g = new THREE.IcosahedronGeometry(.16, 1).scale(.55,2.3,1);
      room.put(leaf,g,x+.16*Math.cos(angle),.64+.07*(i%3),z+.16*Math.sin(angle),
        0,-angle,-.55,"plant");
    }
  }
  function seat(x,z,width,dir) {
    box("seat",walnut,x,.22,z,width,.30,.76);
    box("cushion",plush,x,.43,z,width,.15,.76);
    box("back",plush,x,.76,z+dir*.33,width,.68,.14);
    for (const s of [-1,1]) box("arm",oak,x+s*(width/2-.05),.56,z,.1,.27,.76);
  }
  function desk(x,z,dir) {
    box("desk",oak,x,.76,z,1.9,.08,.76);
    for (const s of [-1,1]) box("legs",walnut,x+s*.83,.36,z,.09,.72,.67);
    box("laptop",ink,x,.82,z,.5,.04,.34);
    box("screen",ink,x,1,z+dir*.15,.5,.34,.03);
    box("display",light,x,1,z+dir*.13,.46,.29,.008);
    seat(x,z-dir*1.04,.55,-dir);
  }
  function windowBay(x,w) {
    box("sill",oak,x,.48,-3.46,w,.08,.32);
    box("lintel",plaster,x,2.91,-3.55,w,.38,.1);
    box("wall",plaster,x,.22,-3.55,w,.44,.1);
    box("window",M.glass(),x,1.62,-3.55,w,2.2,.018);
    for (const k of [-1,0,1]) box("frame",ink,x+k*(w/2-.03),1.62,-3.55,.06,2.2,.07);
    box("frame",ink,x,2.19,-3.55,w,.055,.07);
    cylinder("pendant",ink,x,2.9,0,.28,.38,.24);
    cylinder("bulb",light,x,2.77,0,.35,.35,.02);
  }
  const width = end+4, center = end/2-2;
  box("floor",walnut,center,-.06,0,width,.12,7);
  box("ceiling",plaster,center,3.16,0,width,.12,7);
  for (const x of [-4.05,end+.05]) box("wall",plaster,x,1.55,0,.1,3.1,7);
  box("wall",plaster,center,1.55,3.55,width,3.1,.1);
  box("entry",oak,0,1.14,3.46,1.24,2.28,.08);
  box("handle",ink,.45,1,3.38,.17,.045,.09);
  windowBay(-2,4);
  windowBay(2,4);
  // Bedroom with a clear route from the front door to both sides of the bed.
  box("headboard",plush,-1.9,.71,-3.22,2.04,1.32,.15);
  box("bed",oak,-1.9,.23,-2.05,1.92,.42,2.2);
  box("mattress",linen,-1.9,.56,-2.05,1.92,.24,2.2);
  box("quilt",plush,-1.9,.7,-1.74,1.94,.08,1.62);
  for (const x of [-2.36,-1.44]) box("pillow",linen,x,.77,-2.82,.82,.18,.49);
  box("nightstand",oak,-.47,.32,-2.77,.63,.64,.6);
  cylinder("lamp",light,-.47,.89,-2.77,.13,.2,.33);
  for (let i=0; i<9; i++) box("rug",i%2 ? clay : plush,-3.1+i*.30,.008,0,.30,.016,1.55);
  box("wardrobe",oak,-3.53,1.1,2.22,.78,2.2,1.75);
  for (const z of [2.14,2.3]) box("pull",ink,-3.1,1.1,z,.08,.34,.04);
  desk(2.23,2.98,1);
  seat(2.34,-1.84,1,-1);
  plant(3.42,-2.87);
  plant(-3.46,-2.77);
  const actions = { exit:[0,2.72], bed:[-1.9,-.34], wardrobe:[-2.45,2.22], laptop:[1.22,2.24] };
  for (const [i,type] of layout.extra.entries()) {
    const x = 6+i*4;
    windowBay(x,4);
    for (const s of [-1,1]) box("partition",plaster,x-2,1.55,s*2.25,.12,3.1,2.5);
    box("header",plaster,x-2,2.79,0,.12,.62,2);
    if (type === "lounge") {
      seat(x,-2.31,2.55,-1);
      box("coffee",oak,x,.22,-1.32,1.42,.44,.52);
      box("console",walnut,x,.33,3.08,2.38,.66,.62);
      box("tv",ink,x,1.45,3.39,2.2,1.25,.08);
    } else if (type === "dining") {
      cylinder("table",oak,x, .8,-2,.77,.77,.08);
      cylinder("base",walnut,x,.38,-2,.12,.34,.76);
      for (const s of [-1,1]) seat(x+s*1.15,-2,.56,-1);
    } else if (type === "study") desk(x,-2.98,-1);
    else {
      for (const s of [-1,1]) {
        box("plinth",plaster,x+s,.49,-2,.72,.98,.72);
        room.geo(plush,new THREE.TorusKnotGeometry(.32,.09,64,8),x+s,1.50,-2,s*.42,"sculpture");
      }
    }
  }
  if (tier !== "motel") {
    box("vault",ink,end-.05,1.16,0,.1,2.32,1.48);
    box("plate",M.brushed(),end-.13,1.22,.49,.06,.35,.23);
    actions.vault = [end-.83,0];
  }
  room.finish(scene);
  return { room, actions, dispose() {
    room.group.parent?.remove(room.group);
    const i = INTERIORS.indexOf(room);
    if (i >= 0) {
      INTERIORS.splice(i,1);
      for (const mesh of room.meshes) mesh.geometry.dispose();
    }
  }};
}

// Local presentation only. The trusted property service supplies admission and
// the membership list. The client cannot grant entry or change ownership.
export function homeView(scene, service, playerId) {
  let view = null, session = null;
  function leave() {
    if (!session) return;
    const old = session;
    session = null;
    view.dispose();
    view = null;
    service.leave(playerId, old.instance);
  }
  function current() {
    if (!session) return null;
    if (!service.inside(playerId, session.instance)) leave();
    return session;
  }
  return {
    enter(property, invitation) {
      if (current()) return false;
      const admission = service.enter(playerId, property, invitation);
      if (!admission) return false;
      const { instance, tier } = admission;
      if (!instance || !tiers.has(tier) || !service.inside(playerId, instance)) {
        service.leave(playerId, instance);
        return false;
      }
      session = { instance, tier };
      view = buildHome(scene, tier);
      return true;
    },
    leave,
    invite(friendId) {
      const active = current();
      return active && service.invite(playerId, active.instance, friendId);
    },
    visible(peerId) {
      const active = current();
      return !!active && service.inside(peerId, active.instance);
    },
    get room() { return current() && view.room; },
    get actions() { return current() && view.actions; },
    get safe() {
      const tier = current()?.tier;
      return tier === "motel" || tier === "apartment";
    }
  };
}
