import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { streetValues, streetValue } from "../src/game/vehicle-values.js";
import { registrationQuote } from "../worker/vehicles.js";

const traffic = readFileSync(new URL("../src/game/07-traffic.js",import.meta.url),"utf8");
const list = traffic.match(/TTYPES\s*=\s*\[([\s\S]*?)\n\s*\];/)[1];
const models = [...list.matchAll(/\bname:\s*["']([^"']+)["']/g)].map(m=>m[1]);
assert.deepEqual(models.sort(),Object.keys(streetValues).sort());
const ranges = {Beater:[4000,10000],Everyday:[12000,35000],Sport:[60000,150000],Exotic:[250000,900000]};
const car = {origin:"street",model:"sedan",stolenWithCheats:false};
const quote = (row,account=1) => registrationQuote(id=>id===7?row:null,7,account);
for (const model of models) {
  const value = streetValue(model);
  const [lo,hi] = ranges[value.tier];
  assert.ok(value.value>=lo && value.value<=hi);
  assert.equal(value.fee,Math.max(1000,Math.round(value.value*.15)));
  assert.deepEqual(quote({...car,model,value:1,fee:1}),{ok:true,...value});
}
for (const flag of ["police","military","emergency","cheatSpawned","stolenWithCheats","mission","minigame","raceEvent"]) {
  const result = quote({...car,[flag]:true});
  assert.ok(!result.ok && result.error.length > 5,flag);
}
for (const record of [null,{model:"sedan"},{...car,origin:"unknown"},{...car,ownerId:1},
  {...car,ownerId:2},{...car,model:"toString"},{...car,model:"helicopter"}])
  assert.equal(quote(record).ok,false);
assert.equal(quote(car,0).ok,false);
console.log(models.length,"street models, authoritative fees and restricted vehicle checks passed");
