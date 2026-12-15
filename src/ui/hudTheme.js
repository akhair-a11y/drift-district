// One look for the whole HUD and every menu. R25 (Sir, Dec 15): minimal and calm instead of neon.
// Dark smoked glass, one light accent, thin lines, no coloured glows, Inter (OFL, @fontsource-variable/inter).
// The game-side HUD code (src/game/hud-dom.js, 35e-step-hud.js) uses the same values; other menus can import T.
export const HUD_FONT = "'Inter Variable', Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const HUD_MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

// theme tokens (shared with other lanes through docs/collab/LOG.md, R25)
export const T = {
  panel: "rgba(14,15,18,0.64)",      // HUD glass
  panelSolid: "rgba(15,16,19,0.92)", // menus
  scrim: "rgba(6,7,9,0.42)",         // behind a menu
  line: "rgba(255,255,255,0.09)",    // hairlines
  lineStrong: "rgba(255,255,255,0.18)",
  text: "#F2F2EF", dim: "rgba(242,242,239,0.58)", faint: "rgba(242,242,239,0.34)",
  hover: "rgba(255,255,255,0.05)", sel: "rgba(255,255,255,0.09)",
  accent: "#F2F2EF", onAccent: "#121316",   // selected control: light fill, dark text
  radius: 10, radiusSm: 7, blur: "blur(16px) saturate(115%)",
  friend: "#F28CB1",                 // friends online (muted rose, was neon pink) (minimap, full map, name tags)
};
export const HC = {
  text: T.text, dim: T.dim, track: "rgba(255,255,255,0.12)",
  gold: "#E9C46A", cream: "#F2F2EF", good: "#7BD389", warn: "#E2A365", bad: "#EF6461", blue: "#7AA7E0", cyan: "#9CC9E8", pink: T.friend,
};
export const glass = {
  background: T.panel,
  backdropFilter: T.blur,
  WebkitBackdropFilter: T.blur,
  border: `1px solid ${T.line}`,
  borderRadius: T.radius,
  boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
  color: HC.text,
  pointerEvents: "none",
};
// small caps label used on every panel ("GEAR", "NITRO", "KM/H")
export const capLabel = { fontSize: 10, fontWeight: 600, letterSpacing: 1.6, color: HC.dim };
// section heading inside menus
export const menuHead = { fontSize: 10.5, letterSpacing: 1.6, color: T.faint, fontWeight: 600, marginTop: 18, marginBottom: 2, textTransform: "uppercase" };
// buttons: "primary" is the one light button on a screen, the rest are quiet outlines
export const btnStyle = (kind) => ({
  padding: "9px 14px", borderRadius: T.radiusSm, fontWeight: 600, fontSize: 12.5, letterSpacing: 0.3, cursor: "pointer", fontFamily: HUD_FONT,
  color: kind === "primary" ? T.onAccent : kind === "danger" ? "#F6B4B1" : T.text,
  background: kind === "primary" ? T.accent : kind === "danger" ? "rgba(239,100,97,0.12)" : "transparent",
  border: `1px solid ${kind === "primary" ? T.accent : kind === "danger" ? "rgba(239,100,97,0.35)" : T.lineStrong}`,
});
export const RANGE_ACCENT = "#D9D9D4";
// shared CSS for HUD pieces drawn by the game code (key caps in prompts and hints) and menu bits
export const HUD_CSS = `
  .ddcap { display: inline-block; min-width: 14px; padding: 0 6px; margin-right: 8px; border-radius: 5px; font-size: 11.5px; line-height: 19px;
    text-align: center; font-weight: 600; font-family: ${HUD_MONO}; color: ${T.text}; background: rgba(255,255,255,0.06);
    border: 1px solid ${T.lineStrong}; }
  .ddmenu ::-webkit-scrollbar { width: 6px; } .ddmenu ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 3px; }
  .ddmenu input[type=range] { accent-color: ${RANGE_ACCENT}; }
  .ddtab:hover { background: ${T.hover}; color: ${T.text}; }
  .ddmenu button:hover { filter: brightness(1.08); }
  @media (max-width: 640px), (max-height: 420px) {
    .ddmenu { flex-direction: column; }
    .ddmenu .ddrail { width: auto !important; flex-direction: row !important; align-items: center; gap: 8px !important; padding: 10px !important;
      border-right: none !important; border-bottom: 1px solid ${T.line}; overflow-x: auto; }
    .ddmenu .ddrail-title { display: none; }
    .ddmenu .ddtabs { flex-direction: row !important; }
    .ddmenu .ddrail-btns { flex-direction: row !important; }
    .ddmenu .ddrail > div[style*="flex: 1"] { display: none; }
    .ddmenu .ddcontent { padding: 10px 16px 16px !important; }
  }
`;

// minimap size. R25 (Sir, Dec 15: "much larger"): 340 px (was 214), shrinking on short or narrow windows so it
// never runs into the panels above it or off a phone screen. The canvas buffer matches the box; the minimap
// drawing (35e-step-hud.js, hud-dom.js, minimap-peers.js) works from canvas.width, so nothing else needs to know.
export const MM_PX = 336;
export const MM_SIZE = "min(340px, 40vh, 46vw)";
