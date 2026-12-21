import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const vite = await createServer({configFile:false,logLevel:"silent",appType:"custom",
  server:{middlewareMode:true,hmr:false,ws:false}, optimizeDeps:{noDiscovery:true,include:[]}});
try {
  const {JobMenu,jobStatus,requestJob} = await vite.ssrLoadModule("/src/ui/JobMenu.jsx");
  const serverNow=10000;
  const jobs=["Heists","Robberies","Street jobs","Racing","Bounties","Turf"].map((group,i)=>({
    group,id:"event"+i,tab:"Jobs",name:"Route "+i,description:"Recover the cargo",crew:"1–4",
    status:["ready","cooldown","scheduled","active","locked","unknown"][i],
    until:serverNow+232000,unlock:"Level 5",risk:"High",tags:["Armed"],payout:12000,xp:320
  }));
  const render = initial=>renderToStaticMarkup(React.createElement(JobMenu,{jobs,initial,serverNow}));
  const html=render("Jobs");
  for (const word of ["Ready","High risk","Armed","$12,000","320 XP","Opens in 3:52","Next in 3:52",
    "In progress","Level 5","Unavailable",...jobs.map(j=>j.group)]) assert.ok(html.includes(word),word);
  assert.equal(jobStatus(jobs[1],jobs[1].until),"Checking availability");
  const calls=[];
  for (const j of jobs) requestJob(j,(...args)=>calls.push(args));
  assert.deepEqual(calls,[["event0"]]);
  for (const tab of ["Contracts","Side jobs"]) {
    jobs[1].tab=tab;
    assert.match(render(tab),/Route 1/);
    assert.doesNotMatch(render(tab),/Route 0/);
  }
  console.log("Job groups, reward display, server countdowns and ready-only ID requests OK");
} finally {await vite.close();}
