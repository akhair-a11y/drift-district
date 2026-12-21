import assert from "node:assert/strict";
import { Scene } from "three";
import { buildHome, homeView } from "../src/game/home-interior.js";
import { INTERIORS } from "../src/game/interior-kit.js";

const baseline = INTERIORS.length;
const scene = new Scene();
for (const tier of ["motel","apartment","house","villa","mansion"]) {
  const {room,actions,dispose} = buildHome(scene,tier);
  assert.ok(room.meshes.length <= 12 && room.tris < 7000);
  for (const tag of ["headboard","bed","wardrobe","desk","laptop","seat","rug","plant","window"])
    assert.ok(room.pieces.some(p => p.tag === tag),tag);
  assert.equal(!!actions.vault,tier !== "motel");
  const obstacles = room.pieces.filter(p => p.y1 > .1 && p.y0 < 1.85);
  // Flood-fill player clearance, including partition doorways and the vault approach.
  const grid = (x,z) => [Math.round(x*10),Math.round(z*10)];
  const queue = [grid(...actions.exit)], visited = new Set();
  for (let i=0; i<queue.length; i++) {
    const [a,b] = queue[i], key = a + "," + b;
    if (visited.has(key)) continue;
    const x=a/10,z=b/10;
    if (x < -4 || x > room.bounds.x1 || Math.abs(z)>3.5) continue;
    if (obstacles.some(p => x>p.x0-.33 && x<p.x1+.33 && z>p.z0-.33 && z<p.z1+.33)) continue;
    visited.add(key);
    queue.push([a+1,b],[a-1,b],[a,b+1],[a,b-1]);
  }
  for (const [action,point] of Object.entries(actions))
    assert.ok(visited.has(grid(...point).join(",")),tier+" unreachable "+action);
  console.log(tier,room.meshes.length,"meshes",room.tris,"triangles, all actions reachable");
  dispose();
  dispose();
  assert.equal(scene.children.length,0);
}

// Stub until 34.1. A membership belongs to one player and one private instance.
const members = new Map(), invites = new Map();
const service = {
  enter(id, property, invite) {
    if (members.has(id) || property !== "flat") return null;
    let instance;
    if (invite) {
      const offer = invites.get(invite);
      if (!offer || offer.friend !== id || members.get(offer.owner) !== offer.instance) return null;
      invites.delete(invite);
      instance = offer.instance;
    } else {
      if (id < 1 || id > 10) return null;
      instance = { owner:id };
    }
    members.set(id, instance);
    return { tier:"apartment", instance };
  },
  inside: (id, instance) => members.get(id) === instance,
  leave(id, instance) {
    members.delete(id);
    if (instance.owner === id)
      for (const [peer, room] of members) if (room === instance) members.delete(peer);
  },
  invite(id, instance, friend) {
    if (instance.owner !== id) return null;
    const key = Symbol();
    invites.set(key,{ owner:id, friend, instance });
    return key;
  }
};
const owners = Array.from({length:10}, (_,i) => homeView(new Scene(),service,i+1));
for (const owner of owners) assert.ok(owner.enter("flat"));
assert.equal(new Set(owners.map(o => o.room.group)).size,10);
owners.forEach((o,i) => owners.forEach((_,j) => assert.equal(o.visible(j+1),i===j)));
const guest = homeView(scene,service,11);
assert.equal(guest.enter("flat"),false);
const invite = owners[0].invite(11);
assert.equal(homeView(scene,service,12).enter("flat",invite),false);
assert.ok(guest.enter("flat",invite));
assert.ok(guest.safe && guest.visible(1) && owners[0].visible(11));
assert.equal(guest.invite(12),null);
assert.equal(owners[1].visible(11),false);
owners.forEach(o=>o.leave());
assert.equal(guest.room,null);
assert.equal(guest.enter("flat",invite),false);
assert.equal(INTERIORS.length,baseline);
console.log("10 owners isolated, invite scoped, owner departure closes guest view");
