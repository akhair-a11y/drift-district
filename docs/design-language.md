# Drift District design language

Set by Sir on 2026-12-15 (09:08Z to 09:21Z): the UI is **clean and minimal**, less neon, less Roblox. Places share
looks in families: **Race HQ + Ayan Autos** share one, **3 Inch Punisher + the deathmatch (Cinder Yard)** share one,
and **Sydney Sweeney Jeans uses the general game language** (the base), like every other menu.

Code tokens: `src/ui/hudTheme.js` (`T`, `HC`, `glass`, `btnStyle`, `menuHead`, `FAMILY`, `PLACE_FAMILY`, `familyFor`).
Menu parts: `src/ui/menuParts.jsx` (`MRow`, `MToggle`, `MSeg`, `mSeg`). Icons: `src/ui/ui-icons.jsx` (Lucide).

## 1. Base (everything, Sydney Sweeney Jeans included)
References: the GTA V / GTA Online pause menu (one light highlight, dark smoked panels), Forza Horizon 5 settings,
Apple's visionOS glass. Rules:
- **Surfaces:** dark neutral glass. HUD `rgba(14,15,18,0.64)` with a 16 px blur; menus `rgba(15,16,19,0.92)`.
  Corners 10 px (panels), 7 px (controls). One plain black shadow, never a coloured glow.
- **Lines:** 1 px hairlines `rgba(255,255,255,0.09)` (stronger `0.18` for outlines). No thick borders.
- **Colour:** text `#F2F2EF`, dim 58%, faint 34%. The one accent is light: the chosen item is a `#F2F2EF` fill with
  dark text `#121316`. Status colours are muted (good `#7BD389`, warn `#E2A365`, bad `#EF6461`, gold `#E9C46A`).
  Nothing above 60% saturation, no pink/violet gradients, no gradient text, no italics.
- **Type:** Inter (OFL), 500 for body, 600 for titles and chosen items. Small labels uppercase with 1.6 px
  tracking (`menuHead`). Sentence case for titles ("Paused", "Camera & HUD"). Numbers in the mono stack.
- **Icons:** Lucide line icons, 16 px, stroke 1.75, one per tab or action, never decorative clusters.
- **Controls:** option pills (`mSeg`), plain switch (`MToggle`), outline buttons; exactly one primary (light)
  button per screen (`btnStyle("primary")`).
- **Layout:** left rail of tabs with icons, content on hairline rows (`MRow`), 11 px row padding. On screens under
  640 px wide or 420 px tall the rail becomes a top bar.

## 2. Motorsport family: Race HQ and Ayan Autos
References: Porsche Motorsport and Porsche Design (graphite, white, one red), Formula 1 TV graphics (tabular
timing, thin red rules), Forza Motorsport's garage. Same base layout and type; changes:
- Panels graphite `rgba(22,23,26,0.94)`; signal red `#E5484D` used only as a 2 px rule under the active tab, the
  key number (lap time, price, stat bar fill) and the start lights. Never as a fill for whole buttons.
- Numbers tabular and large (lap times, km/h, stats); labels uppercase, wide tracking.
- Icons: Lucide `Gauge`, `Flag`, `Wrench`, `Timer`, `PaintBucket`, `Car`.
- **Places (interiors and signs):** white epoxy floors, graphite walls, brushed aluminium (`#B9BCC2`) trim, one red
  stripe at waist height, white light boxes overhead, signs white on graphite `#1C1D21` with a thin red underline.
  No neon tubes.

## 3. Tactical family: 3 Inch Punisher and the deathmatch (Cinder Yard)
References: the store's army makeover (olive, camo netting, crates), Magpul and Arc'teryx LEAF product pages (bone
text on olive, coyote accents, stencil-like uppercase), Battlefield's loadout screens. Same base layout and type;
changes:
- Panels olive drab `rgba(30,33,25,0.94)`, text bone `#ECE8DC`, accent coyote tan `#C8B48A` (the chosen item is a
  tan fill with dark olive text `#1D2017`). Hairlines `rgba(236,232,220,0.12)`.
- Labels uppercase, tight and spaced like stencils (Inter 600, 1.6 px tracking); counts and ammo in the mono stack.
- Icons: Lucide `Crosshair`, `Shield`, `Target`, `Package`, `Swords`, `Skull` (scoreboard only).
- **Places:** olive `#4A5139` and coyote `#A8895C` surfaces, camo netting, crates, sandbags, warm work lights
  (no coloured neon); signs bone on olive `#3B4030` with a tan rule. The deathmatch HUD (round, timer, kills) uses
  this family's panel and accent.

## How to apply
- Menus: `import { T, btnStyle, familyFor } from "../ui/hudTheme.js"`; `const F = familyFor("gunshop")` and use
  `F.panel`, `F.accent`, `F.onAccent`, `F.text`, `F.line` where the base uses `T.*`. Keep `MRow` / `mSeg` layout.
- 3D signs and interiors: take `F.sign` and the family's material colours.
- New places pick a family in `PLACE_FAMILY`; anything not listed is base.
