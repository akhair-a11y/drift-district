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

import { directory } from "../src/game/property-signs.js";
const house = "house-orchard", door = { x: 4, z: 8, plot: { x:0,z:8,face:[1,0],w:10,d:6 } };
let seller = null, signed = true, open = true;
const calls = [], notices = [];
const signs = directory(new Map([[house,door],["motel",door]]), async (route, payload) => {
  if (route === "homes") return {ok:true,open,homes:[{id:house,price:150000,owner:seller},{id:"motel"}]};
  assert.equal(route,"home/buy");
  assert.deepEqual(Object.keys(payload).sort(),["id","token"]);
  assert.equal(payload.id,house);
  calls.push(payload.id);
  if (seller) return {ok:false,error:"Already sold"};
  seller = "New owner";
  return {ok:true};
}, () => signed ? "mock" : null);
const press = t => signs.use(house,t,text=>notices.push(text));
await signs.refresh();
assert.equal(signs.pins().length,1);
assert.deepEqual(signs.pins()[0].at(),[4,8]);
assert.match(signs.pins()[0].name,/150,000/);
const line = signs.rows()[0].line;
assert.ok(line.contains(2,12) && !line.contains(4,8));
await press(0);
await press(6000);
signs.cancel();
await press(7000);
assert.equal(calls.length,0);
seller = "Earlier buyer";
await press(7200);
assert.equal(notices.at(-1),"Already sold");
assert.match(signs.pins()[0].name,/Earlier buyer/);
await press(7400);
assert.equal(calls.length,1);
seller = null;
await signs.refresh();
await press(8000);
await Promise.all([press(8300),press(8400)]);
assert.equal(calls.length,2);
assert.match(signs.pins()[0].name,/New owner/);
signed = false;
await signs.refresh();
assert.deepEqual(signs.pins(),[]);
console.log("Guarded lots, confirmation, competing buyer, duplicate input, owner pins and logout OK");

// A-signs: your own house is marked as yours on the pin and the board; pressing E there buys nothing
{
  const own = [], mineCalls = [];
  const signs2 = directory(new Map([[house,door]]), async (route) => {
    if (route === "homes") return {ok:true,open:true,homes:[{id:house,price:150000,owner:"Me",mine:true}]};
    mineCalls.push(route); return {ok:false};
  }, () => "mock");
  await signs2.refresh();
  assert.match(signs2.pins()[0].name,/Yours/);
  assert.equal(signs2.pins()[0].mine,true);
  await signs2.use(house,0,t=>own.push(t)); await signs2.use(house,100,t=>own.push(t));
  assert.deepEqual(mineCalls,[]);
  assert.match(own[0],/Your home/);
  console.log("Own house pin and board say yours; no purchase request");
}

// Check the signed-in path in the actual city, including elevated villa plots.
const { bootGame } = await import("./headless.mjs");
await bootGame();
const { RES } = await import("../src/game/dense-residential.js");
const { plotsFrom, resolveDoors, PROPERTIES, isGuarded } = await import("../src/game/property-data.js");
const { updateSigns, homePins, useSign } = await import("../src/game/property-signs.js");
const { account, configure } = await import("../src/game/account.js");
const { groundHeightAt } = await import("../src/game/02-city-build.js");
const { mapPlaces, filterPlaces } = await import("../src/game/gps.js");
const houses = PROPERTIES.filter(isGuarded), doors = resolveDoors(plotsFrom(RES));
const view = new Scene(), realFetch = globalThis.fetch;
configure({storage:{getItem:()=>JSON.stringify({token:"mock"})}});
Object.assign(account,{state:"signed",guest:false});
globalThis.fetch = async url => {
  assert.equal(url,"/api/homes");
  return {json:async()=>({ok:true,open:true,homes:houses})};
};
let tick = 0;
updateSigns(view,RES,{},false,groundHeightAt,tick);
await new Promise(resolve => setImmediate(resolve));
for (const h of houses) {
  const { x,z } = doors.get(h.id);
  updateSigns(view,RES,{x,z,y:groundHeightAt(x,z)},true,groundHeightAt,tick+=250);
  let msg;
  assert.ok(useSign(t=>msg=t));
  assert.ok(msg.includes(h.name),msg);
}
assert.equal(filterPlaces(mapPlaces(),"guarded property","Homes").length,12);   // (41.3: the Coral Key villa makes 12)
Object.assign(account,{state:"guest",guest:true});
updateSigns(view,RES,{},false,groundHeightAt,tick+=250);
assert.equal(view.children.length,0);
assert.deepEqual(homePins(),[]);
globalThis.fetch = realFetch;
console.log("12 guarded signs (the Coral Key villa too), GPS and guest cleanup OK");
process.exit(0);
