import React, { useState, useEffect, useRef } from "react";
import { hexCss, DEFAULT_LOOK, LOOK_SWATCH, inputStyle } from "../config.js";
import { mSeg } from "./menuParts.jsx";
import { mhLook, MH_BY_SLOT, MH_OPTIONAL } from "../game/base-body.js";

// BASE character model: body sliders and the free fitted hair, outfits, shoes and accessories (Settings > Graphics > Character model > BASE)
const MH_SLIDERS = [["mus", "MUSCLE"], ["fat", "FAT"], ["chest", "CHEST", "f"], ["hips", "HIPS"], ["butt", "BUTT"]];
const MH_LISTS = [["hair", "HAIRSTYLE"], ["outfit", "OUTFIT"], ["shoes", "SHOES"], ["hat", "HAT"], ["glasses", "GLASSES"], ["ears", "EARRINGS & EARWEAR"],
  ["neck", "NECKLACE"], ["wrist", "BRACELET & RING"], ["ankle", "ANKLET"], ["bag", "BAG"], ["brows", "BROWS"]];
const MH_PRESETS = [["LEAN", { mus: 0.3, fat: 0.2 }], ["AVERAGE", { mus: 0.5, fat: 0.5 }], ["ATHLETIC", { mus: 0.85, fat: 0.3 }], ["CURVY", { mus: 0.4, fat: 0.75, chest: 0.85, hips: 0.8, butt: 0.85 }],
  ["HEAVY", { mus: 0.4, fat: 1 }], ["STRONGMAN", { mus: 1, fat: 0.85 }]];
function BaseModel({ look, setLook, head }) {
  const o = mhLook(look);
  const setMh = (patch) => setLook((l) => ({ ...l, mh: { ...mhLook(l), ...patch } }));
  const g = o.g;
  const slider = { width: 220, accentColor: "#ffd34d", cursor: "pointer" };
  const randomize = () => {
    const r = Math.random, pick = (slot, opt) => { const a = (MH_BY_SLOT[slot] || []).map((it) => it.id); return opt && r() < 0.6 ? "none" : a[Math.floor(r() * a.length)] || "none"; };
    const p = { mus: r(), fat: r() * 0.9, chest: 0.4 + r() * 0.6, hips: 0.3 + r() * 0.7, butt: 0.3 + r() * 0.7 };
    for (const [slot] of MH_LISTS) p[slot] = pick(slot, MH_OPTIONAL.has(slot));
    setMh(p);
  };
  return (
    <>
      <div style={head}>BASE MODEL BODY <span style={{ opacity: 0.6, letterSpacing: 1 }}>· DRAG TO SHAPE</span></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {MH_PRESETS.map(([t, p]) => <div key={t} style={mSeg(false)} onClick={() => setMh(p)}>{t}</div>)}
        <div style={mSeg(false)} onClick={randomize}>RANDOMIZE</div>
      </div>
      {MH_SLIDERS.filter(([, , only]) => !only || only === g).map(([k, t]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
          <div style={{ width: 70, fontSize: 11.5, letterSpacing: 1, opacity: 0.8 }}>{t}</div>
          <input type="range" min={0} max={100} value={Math.round(o[k] * 100)} style={slider}
            onChange={(e) => setMh({ [k]: +e.target.value / 100 })} />
        </div>
      ))}
      {MH_LISTS.map(([slot, t]) => (
        <div key={slot}>
          <div style={head}>{t}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8, maxHeight: 132, overflowY: "auto" }}>
            {(MH_OPTIONAL.has(slot) || slot === "hair") && <div style={mSeg(o[slot] === "none")} onClick={() => setMh({ [slot]: "none" })}>{slot === "hair" ? "SHAVED" : "NONE"}</div>}
            {(MH_BY_SLOT[slot] || []).map((it) => <div key={it.id} style={mSeg(o[slot] === it.id)} onClick={() => setMh({ [slot]: it.id })}>{it.name.toUpperCase()}</div>)}
          </div>
        </div>
      ))}
    </>
  );
}

export function CharacterPanel({ look, setLook, head, btn }) {
  const set = (k, v) => setLook((l) => ({ ...l, [k]: v }));
  const sw = (hex, on) => ({
    width: 28, height: 28, borderRadius: 8, cursor: "pointer", background: hexCss(hex),
    border: on ? "2px solid #fff" : "1px solid rgba(255,255,255,0.25)", boxShadow: on ? "0 0 10px rgba(255,255,255,0.5)" : "none",
  });
  const row = (k, label) => (
    <>
      <div style={head}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 8 }}>
        {LOOK_SWATCH[k].map((h) => <div key={h} style={sw(h, look[k] === h)} onClick={() => set(k, h)} />)}
      </div>
    </>
  );
  return (
    <>
      <div style={head}>BODY</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["m", "MALE"], ["f", "FEMALE"]].map(([v, t]) => <div key={v} style={mSeg((look.gender || "m") === v)} onClick={() => set("gender", v)}>{t}</div>)}
      </div>
      <div style={head}>BUILD <span style={{ opacity: 0.6, letterSpacing: 1 }}>· BASE CHARACTER MODEL</span></div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["skinny", "SKINNY"], ["fat", "FAT"], ["muscular", "MUSCULAR"], ["fatmus", "FAT + MUSCULAR"]].map(([v, t]) => <div key={v} style={mSeg((look.build || "skinny") === v)} onClick={() => set("build", v)}>{t}</div>)}
      </div>
      <BaseModel look={look} setLook={setLook} head={head} />
      {row("skin", "SKIN TONE")}
      {row("hair", "HAIR COLOUR")}
      <div style={head}>HAIR STYLE</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["short", "SHORT"], ["buzz", "BUZZ"], ["sidepart", "SIDE PART"], ["long", "LONG"], ["wavy", "LONG WAVY"], ["bob", "BOB"], ["pony", "PONYTAIL"], ["bun", "BUN"], ["braids", "BRAIDS"], ["curly", "CURLY"], ["spiky", "SPIKY"], ["mohawk", "MOHAWK"], ["afro", "AFRO"], ["bald", "SHAVED"]].map(([v, t]) => <div key={v} style={mSeg((look.style || "short") === v)} onClick={() => set("style", v)}>{t}</div>)}
      </div>
      <div style={head}>FACIAL HAIR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["none", "CLEAN"], ["stubble", "STUBBLE"], ["mustache", "MUSTACHE"], ["goatee", "GOATEE"], ["beard", "BEARD"], ["full", "BEARD + MUSTACHE"]].map(([v, t]) => <div key={v} style={mSeg((look.facial || "none") === v)} onClick={() => set("facial", v)}>{t}</div>)}
      </div>
      {row("eyes", "EYE COLOUR")}
      <div style={head}>HEADWEAR & EYEWEAR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["none", "NO HAT"], ["cap", "CAP"], ["beanie", "BEANIE"], ["beret", "BERET"], ["headband", "HEADBAND"]].map(([v, t]) => <div key={v} style={mSeg((look.hat || "none") === v)} onClick={() => set("hat", v)}>{t}</div>)}
        <div style={{ ...mSeg(look.shades), marginLeft: 10 }} onClick={() => set("shades", !look.shades)}>SUNGLASSES</div>
      </div>
      {(look.hat || "none") !== "none" && row("hatCol", "HAT COLOUR")}
      <div style={head}>TOP</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["tee", "T-SHIRT"], ["polo", "POLO"], ["shirt", "BUTTON SHIRT"], ["long", "LONG SLEEVE"], ["tank", "TANK TOP"], ["hoodie", "HOODIE"], ["jacket", "JACKET OVER TEE"]].map(([v, t]) => <div key={v} style={mSeg((look.topType || "tee") === v)} onClick={() => set("topType", v)}>{t}</div>)}
      </div>
      {row("top", (look.topType || "tee") === "jacket" ? "T-SHIRT UNDER THE JACKET" : (look.topType || "tee") === "hoodie" ? "HOODIE COLOUR" : "SHIRT COLOUR")}
      {(look.topType || "tee") === "jacket" && row("jacket", "JACKET COLOUR")}
      <div style={head}>BOTTOMS</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["pants", "JEANS"], ["joggers", "JOGGERS"], ["shorts", "SHORTS"]].map(([v, t]) => <div key={v} style={mSeg((look.botType || "pants") === v)} onClick={() => set("botType", v)}>{t}</div>)}
      </div>
      {row("bot", "BOTTOMS COLOUR")}
      <div style={head}>SHOES</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["sneakers", "SNEAKERS"], ["boots", "BOOTS"]].map(([v, t]) => <div key={v} style={mSeg((look.shoeType || "sneakers") === v)} onClick={() => set("shoeType", v)}>{t}</div>)}
      </div>
      {row("shoe", "SHOE COLOUR")}
      <div style={head}>PRINT ON YOUR BACK (2 LINES MAX)</div>
      <textarea value={look.back} rows={2} maxLength={29} onChange={(e) => set("back", e.target.value.toUpperCase().split("\n").slice(0, 2).join("\n"))}
        style={{ ...inputStyle, width: 240, marginTop: 8, resize: "none", letterSpacing: 1, lineHeight: 1.4 }} />
      <div>
        <button style={{ ...btn(), marginTop: 14 }} onClick={() => setLook({ ...DEFAULT_LOOK })}>RESET LOOK</button>
      </div>
      <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 10 }}>Friends online see your look too.</div>
    </>
  );
}
