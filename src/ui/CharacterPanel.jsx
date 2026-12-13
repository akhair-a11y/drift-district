import React, { useState, useEffect, useRef } from "react";
import { hexCss, DEFAULT_LOOK, LOOK_SWATCH, inputStyle } from "../config.js";
import { mSeg } from "./menuParts.jsx";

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
      {row("skin", "SKIN TONE")}
      {row("hair", "HAIR COLOUR")}
      <div style={head}>HAIR STYLE</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["short", "SHORT"], ["buzz", "BUZZ"], ["long", "LONG"], ["pony", "PONYTAIL"], ["bun", "BUN"], ["spiky", "SPIKY"], ["mohawk", "MOHAWK"], ["afro", "AFRO"], ["bald", "SHAVED"]].map(([v, t]) => <div key={v} style={mSeg((look.style || "short") === v)} onClick={() => set("style", v)}>{t}</div>)}
      </div>
      <div style={head}>FACIAL HAIR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["none", "CLEAN"], ["stubble", "STUBBLE"], ["mustache", "MUSTACHE"], ["goatee", "GOATEE"], ["beard", "BEARD"], ["full", "BEARD + MUSTACHE"]].map(([v, t]) => <div key={v} style={mSeg((look.facial || "none") === v)} onClick={() => set("facial", v)}>{t}</div>)}
      </div>
      {row("eyes", "EYE COLOUR")}
      <div style={head}>HEADWEAR & EYEWEAR</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {[["none", "NO HAT"], ["cap", "CAP"], ["beanie", "BEANIE"]].map(([v, t]) => <div key={v} style={mSeg((look.hat || "none") === v)} onClick={() => set("hat", v)}>{t}</div>)}
        <div style={{ ...mSeg(look.shades), marginLeft: 10 }} onClick={() => set("shades", !look.shades)}>SUNGLASSES</div>
      </div>
      {(look.hat || "none") !== "none" && row("hatCol", "HAT COLOUR")}
      {row("top", "SHIRT")}
      {row("bot", "PANTS")}
      {row("shoe", "SHOES")}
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
