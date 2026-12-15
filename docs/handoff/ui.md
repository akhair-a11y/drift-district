# UI (B-ui, R25: minimal UI and big minimap)

Sir's ask (2026-12-15 09:08Z): "refine the UI a bit. make the minimap much larger with other online players always
being visible no matter how far in the general direction. re do the settings menu and ui to be more minimalistic and
less neon robloxy".

## What changed
- `src/ui/hudTheme.js`: the theme. `T` tokens (panel, panelSolid, scrim, line, lineStrong, text, dim, faint, hover,
  sel, accent, onAccent, radius, radiusSm, blur, friend), muted `HC`, `glass`, `menuHead`, `btnStyle(kind)`
  ("primary" = the one light button, default = outline, "danger"), `RANGE_ACCENT`, responsive menu CSS in `HUD_CSS`.
  Minimap `MM_SIZE = min(340px, 40vh, 46vw)`, `MM_PX = 336` (was 214 / 210).
- `src/game/minimap-peers.js`: friends on the minimap in screen space after the rotated map. On the map: dot + name.
  Off the map: arrow on the rim pointing at them + "name · distance". Called from `35e-step-hud.js`.
- Settings menu (`SettingsMenu.jsx`, `menuParts.jsx`, Audio/Controls/Online panels): dark glass, Lucide tab icons,
  light pill for the chosen option, plain switches, outline buttons, Inter. On narrow or short screens the tab rail
  becomes a top bar (CSS in `HUD_CSS`, classes `ddmenu`, `ddrail`, `ddtabs`, `ddrail-btns`, `ddcontent`).
- HUD bits in `DriftDistrict.jsx` (minimap frame, meters, drift/air text, zone name, loading screen, invite card) and
  `hud-dom.js` (N marker, stars, weapon card colours) moved to the same palette. The SWEENEY JEANS shop panel was left
  to B-chars (StyleMenu).
- Gates: `check:mmpeers` (every friend inside the minimap, far ones on the rim pointing the right way, in the real
  frame loop), `check:uistyle` (no neon in the restyled files, muted palette, Inter, tab icons, credits),
  `check:hud` minimap size guard updated to the new size.
- Credits: `assets/CREDITS-ui.md` (Inter OFL, Lucide ISC).

## Next / ideas
- Other menus (GunShopMenu, GarageMenu, StyleMenu, CharacterPanel) can adopt `T` / `btnStyle` / `mSeg` from their
  owners' lanes.
