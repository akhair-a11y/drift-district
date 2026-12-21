import React, {useEffect, useRef, useState} from "react";
import {T,HC} from "./hudTheme.js";
import {Vault, Store, Package, Flag, Crosshair, MapPin, Users} from "lucide-react";

const tabs = ["Jobs","Side jobs","Contracts"];
const groups = [
  ["Heists",Vault], ["Robberies",Store], ["Street jobs",Package],
  ["Racing",Flag], ["Bounties",Crosshair], ["Turf",MapPin]
];
const riskColors = {Low:HC.good,Medium:HC.gold,High:HC.warn,Extreme:HC.bad};
const number = new Intl.NumberFormat("en-US");

// Status comes from the server. Reaching zero requests a fresh listing,
// never local permission to start or award XP.
export function jobStatus(job,now) {
  switch (job.status) {
    case "ready": return "Ready";
    case "active": return "In progress";
    case "locked": return job.unlock || "Locked";
    case "cooldown":
    case "scheduled": {
      const seconds = Math.ceil((job.until-now)/1000);
      if (!Number.isFinite(seconds) || seconds <= 0) return "Checking availability";
      const prefix = job.status === "cooldown" ? "Opens in " : "Next in ";
      return prefix+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
    }
    default: return "Unavailable";
  }
}

export function requestJob(job,reserve) {
  if (job.status !== "ready") return false;
  return reserve(job.id);
}

const css = `
.dd37-tabs{display:flex;gap:14px;border-bottom:1px solid ${T.lineStrong};margin-bottom:22px}
.dd37-tabs button,.dd37-card button{color:inherit;font:inherit;cursor:pointer}
.dd37-tabs button{background:none;border:0;border-bottom:3px solid transparent;border-radius:0;min-height:44px;padding:0 8px}
.dd37-tabs [aria-current]{border-color:${T.accent}}
.dd37-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:24px}
@media(max-width:1000px){.dd37-list{grid-template-columns:minmax(0,1fr)}}
.dd37-card{border:1px solid ${T.line};background:${T.panel};border-radius:10px;overflow:hidden}
.dd37-card:hover,.dd37-card:focus-within{background:${T.sel}}
.dd37-card .dd37-summary{display:grid;width:100%;align-items:center;grid-template-columns:auto minmax(0,1fr) auto;text-align:left;gap:14px;padding:18px;border:none;background:transparent}
.dd37-summary strong{display:block;font-size:16px;overflow-wrap:anywhere}
.dd37-summary small{display:block;margin-top:6px;color:${T.dim};line-height:1.5}
.dd37-status{text-align:right;font-variant-numeric:tabular-nums;max-width:170px}
.dd37-details{padding:0 18px 16px;line-height:1.5}
.dd37-details span{display:inline-flex;gap:6px;align-items:center}
.dd37-details button{margin-top:12px;min-height:44px;padding:0 20px;border:0;border-radius:8px;background:${T.accent};color:${T.onAccent}}
.dd37-details button:disabled{opacity:.5;cursor:default}
.dd37-contacts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:22px}
@media(max-width:1000px){.dd37-contacts{grid-template-columns:repeat(2,minmax(0,1fr))}}
.dd37-contact{border:1px solid ${T.line};border-radius:10px;padding:12px 14px;background:${T.panel}}
.dd37-contact strong{display:block;font-size:14px}
.dd37-contact small{display:block;color:${T.dim};margin-top:3px;font-size:12px;line-height:1.4}
.dd37-rep{display:flex;align-items:center;gap:10px;margin-top:9px;font-size:12px;font-variant-numeric:tabular-nums}
.dd37-bar{flex:1;height:4px;border-radius:2px;background:${HC.track};overflow:hidden}
.dd37-bar i{display:block;height:100%;background:${T.accent}}
.dd37-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.dd37-head small{color:${T.dim};font-size:12.5px;font-weight:400}
.dd37-note{border:1px solid ${T.line};border-radius:10px;padding:10px 14px;margin-bottom:18px;color:${T.dim};line-height:1.5}
@media(max-width:600px){.dd37-contacts{grid-template-columns:minmax(0,1fr)}.dd37-card .dd37-summary{grid-template-columns:auto 1fr;padding:12px;gap:10px}.dd37-status{grid-column:2;text-align:left;max-width:none}.dd37-tabs{gap:4px}}
`;

// 37.2: one contact's reputation (contacts.js repProgress fields: level, xp, floor, next)
export function repLabel(c) {
  if (!c) return "";
  if (c.next == null) return `Rep ${c.level} · max`;
  return `Rep ${c.level} · ${number.format(Math.max(0,c.next-c.xp))} XP to ${c.level+1}`;
}
function RepBar({c}) {
  const span = c.next == null ? 1 : Math.max(1,c.next-c.floor);
  const pct = c.next == null ? 100 : Math.round(100*Math.min(1,Math.max(0,(c.xp-c.floor)/span)));
  return <div className="dd37-rep"><span>{repLabel(c)}</span>
    <span className="dd37-bar" role="progressbar" aria-label={`Reputation with ${c.name}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{width:pct+"%"}}/></span></div>;
}

// groupBy "group" (37.6: Heists, Robberies, ... sections) or "contact" (37.2 job board: a section per contact, with
// everyone's reputation on top; `contacts` = [{ id, name, role, area, work, level, xp, floor, next }]).
// onStarted(job) runs after the server reserved a job (the board closes so you can play it).
export function JobMenu({jobs,reserve,refresh,serverNow,initial="Jobs",groupBy="group",contacts=[],note="",onStarted}) {
  const [tab,setTab] = useState(initial);
  const [expanded,setExpanded] = useState(null);
  const [hover,setHover] = useState(null);
  const [pending,setPending] = useState(null);
  const [error,setError] = useState("");
  const busy = useRef(false);
  const [now,setNow] = useState(serverNow);
  useEffect(()=>{
    setNow(serverNow);
    const deadlines = jobs.filter(j=>j.status==="cooldown" || j.status==="scheduled")
      .map(j=>j.until).filter(t=>t>serverNow);
    if (!deadlines.length) return;
    const start = performance.now();
    let last = serverNow;
    const tick = setInterval(()=>{
      const time = serverNow + performance.now()-start;
      setNow(time);
      if (deadlines.some(t=>t>last && t<=time)) refresh();
      last = time;
      if (time>=Math.max(...deadlines)) clearInterval(tick);
    },500);
    return ()=>clearInterval(tick);
  },[jobs,serverNow,refresh]);

  async function start(job) {
    if (busy.current || job.status !== "ready") return;
    busy.current = true;
    setPending(job.id);
    setError("");
    try {
      const reply = await requestJob(job,reserve);
      if (!reply?.ok) setError(reply?.error || "Job unavailable");
      if (refresh) await refresh();
      if (reply?.ok && onStarted) onStarted(job);
    } catch {
      setError("Couldn’t confirm the job. Check your connection.");
    } finally {
      setPending(null);
      busy.current = false;
    }
  }
  const list = jobs.filter(j=>j.tab===tab);
  const card = (j,Icon) => {
    const shown = j.id===expanded || j.id===hover;
    return <article className="dd37-card" key={j.id} data-job={j.id} data-status={j.status}
      onPointerEnter={e=>{ if (e.pointerType==="mouse") setHover(j.id); }}
      onPointerLeave={()=>setHover(null)}>
      <button className="dd37-summary" aria-expanded={shown}
        onClick={()=>{setHover(null);setExpanded(j.id===expanded?null:j.id);}}>
        <Icon size={26} aria-hidden="true"/>
        <span><strong>{j.name}</strong>
          <small><b style={{color:riskColors[j.risk]}}>{j.risk} risk</b>
            {j.tags?.map(tag=><span key={tag}> · {tag}</span>)}</small></span>
        <span className="dd37-status">{jobStatus(j,now)}
          <small>{j.payout!=null && "$"+number.format(j.payout)+" · "}{number.format(j.xp)} XP</small>
        </span>
      </button>
      {shown && <div className="dd37-details">
        <p>{j.description}</p>
        <span><Users size={15}/>Crew {j.crew}</span>
        {j.status==="ready" && <button disabled={pending!==null} onClick={()=>start(j)}>
          {pending===j.id?"Reserving…":"Start job"}</button>}
      </div>}
    </article>;
  };
  const iconOf = j => (groups.find(([g])=>g===j.group) || groups[2])[1];
  if (groupBy==="contact") return <div>
    <style>{css}</style>
    {note && <p className="dd37-note">{note}</p>}
    <div className="dd37-contacts" aria-label="Your contacts">{contacts.map(c=><div className="dd37-contact" key={c.id} data-contact={c.id}>
      <strong>{c.name}</strong><small>{c.role} · {c.area}</small><RepBar c={c}/></div>)}</div>
    <nav className="dd37-tabs" aria-label="Job type">
      {tabs.map(t=><button key={t} aria-current={tab===t?"page":undefined} onClick={()=>{
        setTab(t); setExpanded(null); setHover(null); setError("");
      }}>{t}</button>)}
    </nav>
    {error && <p role="alert">{error}</p>}
    {!list.length && <p>No jobs here yet. Your contacts call you when they have work.</p>}
    {contacts.map(c=>{
      const cards=list.filter(j=>j.contact===c.id);
      if (!cards.length) return null;
      return <section key={c.id} data-section={c.id}>
        <h3 className="dd37-head">{c.name}<small>{c.role} · Rep {c.level}</small></h3>
        <div className="dd37-list">{cards.map(j=>card(j,iconOf(j)))}</div>
      </section>;
    })}
  </div>;
  return <div>
    <style>{css}</style>
    <nav className="dd37-tabs" aria-label="Job type">
      {tabs.map(t=><button key={t} aria-current={tab===t?"page":undefined} onClick={()=>{
        setTab(t); setExpanded(null); setHover(null); setError("");
      }}>{t}</button>)}
    </nav>
    {error && <p role="alert">{error}</p>}
    {!list.length && <p>No jobs listed right now.</p>}
    {groups.map(([title,Icon])=>{
      const cards=list.filter(j=>j.group===title);
      if (!cards.length) return null;
      return <section key={title}>
        <h3>{title}</h3>
        <div className="dd37-list">{cards.map(j=>card(j,Icon))}</div>
      </section>;
    })}
  </div>;
}
