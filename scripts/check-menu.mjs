// Layout and rendering with injected panel content. 33.2 mounts the money top bar (MoneyHud) on the live HUD; the side
// list and the N menu stay unmounted until their panels are wired (docs/handoff/money.md), checked at the end.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({ configFile:false, logLevel:"silent", appType:"custom",
  server:{middlewareMode:true,hmr:false,ws:false}, optimizeDeps:{noDiscovery:true,include:[]} });
try {
  const {MainMenu,menuLayout,menuKey,sections} = await vite.ssrLoadModule("/src/ui/MainMenu.jsx");
  const panels = Object.fromEntries([...sections.map(([id])=>id),"gunshop","style"].map(id=>[id,"panel-"+id]));
  const props = { panels, width:1920,height:1080,wallet:{cash:1860,bank:21311},level:8,xp:25,next:100,
    payday:"Collect income",events:[1,2,3].map(id=>({id,label:"Event "+id})),suggestion:{name:"Night run"} };
  const render = options => renderToStaticMarkup(React.createElement(MainMenu,{...props,...options}));
  for (let h=390; h<=1150; h++) for (const payday of [false,true]) {
    const l=menuLayout(1366,h,false,payday);
    if (!l.compact) assert.ok(l.top+l.height+18<=l.mapTop);
  }
  const hud = render({account:"Player chip"});
  assert.match(hud,/Player chip/);
  for (const text of ["$1,860","$21,311","Collect income","Event 1","Event 2","Night run","Ignore"])
    assert.ok(hud.includes(text),text);
  assert.ok(!hud.includes("Event 3"));
  assert.doesNotMatch(render({guest:true}),/\$|Collect income|aria-label="Cash"|aria-label="Bank"/);
  for (const [initial,label] of sections) {
    assert.ok(hud.includes(label));
    const markup = render({initial});
    assert.ok(markup.includes("panel-"+(initial==="shop"?"gunshop":initial)));
    assert.match(markup,/aria-label="Close menu"/);
    assert.equal(menuKey({key:"Escape"},initial),null);
    assert.equal(menuKey({code:"KeyN"},initial),null);
  }
  assert.equal(menuKey({code:"KeyN"},null),"jobs");
  assert.equal(menuKey({code:"KeyN",repeat:true},null),undefined);
  assert.equal(menuKey({code:"KeyN",target:{closest:()=>true}},null),undefined);
  for (const [width,height,touch] of [[1920,1080,false],[1366,768,false],[844,390,true],[390,844,true]]) {
    const layout=menuLayout(width,height,touch);
    assert.ok(layout.top+layout.height < layout.mapTop);
    if (touch) {
      assert.ok(layout.compact && layout.top+layout.height < height/2);
      assert.match(render({width,height,touch}),/aria-label="Open menu"/);
    }
  }
  // 33.2: what the live HUD mounts
  const {MoneyHud,moneyPlace,TOP_BAR} = await vite.ssrLoadModule("/src/ui/MainMenu.jsx");
  const money = place => renderToStaticMarkup(React.createElement(MoneyHud,{wallet:{cash:1860,bank:21311},place,level:1,xp:0,next:100}));
  assert.ok(money("top").includes("$1,860") && money("top").includes("$21,311") && money("top").includes("Level 1"));
  assert.ok(money("stack").includes("$21,311") && !money("stack").includes("Level"));
  assert.equal(renderToStaticMarkup(React.createElement(MoneyHud,{wallet:null,place:"top"})),"");
  for (const [width,height,touch,want] of [[1920,1080,false,"top"],[1366,768,false,"top"],[844,390,true,"stack"],[390,844,true,"stack"]])
    assert.equal(moneyPlace(width,height,touch),want);
  assert.ok(TOP_BAR.top+TOP_BAR.height<=56);
  const shell = readFileSync("src/DriftDistrict.jsx","utf8");
  assert.match(shell,/<MoneyHud wallet=\{money\} place="top"/);
  assert.match(shell,/<MoneyHud wallet=\{money\} place="stack"/);
  assert.doesNotMatch(shell,/<MainMenu[\s>]|<SideMenu[\s>]/);   // not mounted yet: N is the radio key and the panels are place-bound
  console.log("Seven sections, N and Escape, input focus, guest HUD and four layout bounds OK; money top bar mounted, menu not yet");
} finally { await vite.close(); }
