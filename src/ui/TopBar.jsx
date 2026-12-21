import React from "react";
import { Banknote, Landmark } from "lucide-react";

const dollars = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
export function TopBar({account,wallet,level,xp,next,events=[],compact}) {
  return <div className="dd33-top">
    {account}
    {wallet && <div className="dd33-wallet">
      <span aria-label="Cash"><Banknote size={15}/>{dollars.format(wallet.cash)}</span>
      <span aria-label="Bank"><Landmark size={15}/>{dollars.format(wallet.bank)}</span>
    </div>}
    {wallet && wallet.noEarn && <div className="dd33-noearn" role="status" style={{color:"#ffd38a",fontSize:11,lineHeight:"13px",textTransform:"uppercase",letterSpacing:".05em"}}>
      Cheats on:{compact ? " " : <br/>}no earnings</div>}
    {level != null && <div className="dd33-level">
      Level {level}
      <progress aria-label="Level progress" value={xp} max={next}/>
    </div>}
    {!compact && events.slice(0,2).map(e=>
      <button key={e.id} onClick={e.open}>{e.label}</button>)}
  </div>;
}
