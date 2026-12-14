// One look for the whole HUD (stage 18.3): the same glass panels, fonts, label style and colours
// everywhere. The game-side HUD code (src/game/hud-dom.js) uses the same colours.
export const HUD_FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const HUD_MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
export const HC = {
  text: "rgba(255,255,255,0.94)", dim: "rgba(255,255,255,0.6)", track: "rgba(255,255,255,0.13)",
  gold: "#ffd166", cream: "#ffe9c9", good: "#6ee38a", warn: "#f2c14e", bad: "#ff5a4a", blue: "#5aa8ff", cyan: "#9fe8ff", pink: "#ff4fd8",
};
export const glass = {
  background: "rgba(16, 14, 34, 0.5)",
  backdropFilter: "blur(12px)",
  WebkitBackdropFilter: "blur(12px)",
  border: "1px solid rgba(255,255,255,0.14)",
  borderRadius: 14,
  boxShadow: "0 6px 22px rgba(0,0,0,0.28)",
  color: HC.text,
  pointerEvents: "none",
};
// small caps label used on every panel ("GEAR", "NITRO", "KM/H")
export const capLabel = { fontSize: 10, fontWeight: 700, letterSpacing: 2, color: HC.dim };
// shared CSS for HUD pieces drawn by the game code (key caps in prompts and hints)
export const HUD_CSS = `
  .ddcap { display: inline-block; min-width: 14px; padding: 0 6px; margin-right: 8px; border-radius: 6px; font-size: 12px; line-height: 20px;
    text-align: center; font-weight: 800; font-family: ${HUD_MONO}; color: #15131f; background: ${HC.cream};
    box-shadow: 0 2px 0 rgba(0,0,0,0.35); }
`;

// minimap size (made ~17% bigger on request, Dec 14): 214 px on normal screens, shrinking with short windows
// so it never runs into the panels above it. The canvas keeps a 210 px drawing buffer and is scaled by CSS;
// the minimap drawing (35e-step-hud.js, hud-dom.js) works from canvas.width, so nothing else needs to know.
export const MM_PX = 210;
export const MM_SIZE = "min(214px, 34vh)";
