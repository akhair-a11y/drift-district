// Rendering with injected panel content. 33.2 mounts the money top bar (MoneyHud) on the live HUD; 33.6 mounts the
// N menu (docs/handoff/menus.md, full gate check:menus). The side list (SideMenu.jsx) was retired for the MENU button.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({ configFile:false, logLevel:"silent", appType:"custom",
  server:{middlewareMode:true,hmr:false,ws:false}, optimizeDeps:{noDiscovery:true,include:[]} });
try {
  // 33.6: the N menu (full gate: check:menus). Tabs, keys and the guest view in the small.
  const {MainMenu,menuKey,tabsFor,MENU_TABS} = await vite.ssrLoadModule("/src/ui/MainMenu.jsx");
  const panels = Object.fromEntries(MENU_TABS.map(([id])=>[id,()=>"panel-"+id]));
  const render = options => renderToStaticMarkup(React.createElement(MainMenu,{panels,setTab(){},onClose(){},wallet:{cash:1860,bank:21311},...options}));
  for (const [id,label] of tabsFor(false)) {
    const markup = render({tab:id});
    assert.ok(markup.includes("panel-"+id) && markup.includes(">"+label+"<"),id);
    assert.match(markup,/aria-label="Close menu"/);
    assert.ok(markup.includes("$1,860") && markup.includes("$21,311"));
  }
  const guest = render({tab:"garage",guest:true});
  assert.doesNotMatch(guest,/\$|panel-garage|data-menu-tab="homes"/);
  assert.equal(tabsFor(true).length,6);
  assert.equal(menuKey({code:"KeyN"},false),"open");
  assert.equal(menuKey({code:"KeyN"},true),"close");
  assert.equal(menuKey({key:"Escape",code:"Escape"},true),"close");
  assert.equal(menuKey({code:"KeyN",repeat:true},false),undefined);
  assert.equal(menuKey({code:"KeyN",target:{closest:()=>true}},false),undefined);
  assert.equal(menuKey({code:"KeyN"},false,true),undefined);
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
  assert.match(shell,/<MainMenu tab=\{dmenu\}/);   // 33.6: mounted (N, the MENU button), hosting the game's panels
  assert.doesNotMatch(shell,/<SideMenu[\s>]/);
  console.log("Eight tabs, N and Escape, input focus, guest menu OK; money top bar and the N menu mounted");
} finally { await vite.close(); }
