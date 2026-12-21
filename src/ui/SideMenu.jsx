import React from "react";
import { BriefcaseBusiness, ShoppingBag, Car, House, Users, Badge, Settings, Menu } from "lucide-react";

export const sections = [
  ["jobs","Jobs",BriefcaseBusiness], ["shop","Shop",ShoppingBag], ["garage","Garage",Car],
  ["home","Home",House], ["crew","Crew",Users], ["police","Police record",Badge],
  ["settings","Settings",Settings]
];

export function menuLayout(width,height,touch=false,payday=false) {
  // Reserve the GPS strip above the circular map, plus vitals below it.
  const mapTop = height - Math.min(340,height*.4,width*.46) - 122;
  const railHeight = (sections.length + Number(payday)) * 41 - 5;
  const compact = touch || width < 920 || mapTop < 82 + railHeight + 18;
  return {compact,mapTop,top:compact ? 12 : 82, height:compact ? 44 : railHeight};
}

export function SideMenu({layout, open, payday}) {
  return <nav aria-label="District" className="dd33-rail" style={{top:layout.top}}>
    {layout.compact ? <button aria-label="Open menu" onClick={()=>open("jobs")}><Menu size={21}/></button>
      : <>
        {payday && <button className="dd33-pay" onClick={()=>open("home")}>{payday}</button>}
        {sections.map(([id,label,Icon])=><button key={id} onClick={()=>open(id)}>
          <Icon size={17} aria-hidden="true"/>{label}</button>)}
      </>}
  </nav>;
}
