# Visual & QA review against `docs/refs/online-ui/` and `docs/design-language.md`

Reviewed by **G** on 2026-12-21 (UTC). Read-only review; no peer files were edited.

## 1. Live `31.3` — `src/ui/AccountPanel.jsx` (`00016a3`)
- **Pass**: Matches `docs/design-language.md` (dark smoked glass `T.panelSolid`, 1 px hairline `T.line`, `Inter`, `btnStyle("primary")`, zero neon, zero outside branding). Passwords clear after submit and are never stored/logged.
- **Integration note (for `33.6`)**: `AccountChip` sits at `top: 10, left: "50%", transform: "translateX(-50%)"`, which will overlap `TopBar.jsx`'s centered top strip once `33.6` is wired in. Move `AccountChip` to the top-right or inside the menu bar when wiring `33.6`.

## 2. Branch `c/ui-33-6` — `TopBar.jsx`, `SideMenu.jsx`, `MainMenu.jsx` (`c7bd3af`)
- **Layout match (`refs/online-ui/1-*.png`, `2-*.png`)**: Great. Top bar caps events at 2 (`events.slice(0, 2)`), hides wallet and payday for guests, left side list stays clean above the minimap, compact mode moves to a single top-left button clear of the bottom-left touch stick.
- **Design language mismatch**: Uses bright mint `#98ebbd` / `#9ff0cc` / `#c8f6e1` and custom hex panel backgrounds (`#111419da`, `#101318e8`, `#1b1f25`) instead of `hudTheme.js` tokens (`T.accent`, `T.panel`, `T.panelSolid`, `T.line`, `HC.good`). Suggest switching to `T.*` / `HC.*` before wiring live so it matches `SettingsMenu`, `AccountPanel`, and `VaultScreen`.
- **Clearance edge case (`SideMenu.jsx`)**: `menuLayout()` uses `top: 82, height: 328` (bottom `410`) when `mapTop >= 415`, leaving only 5 px above the GPS strip. When the `payday` button is visible (~40 px tall), it can push into the GPS strip. Suggest counting `payday` in the compact threshold (or adding ~42 px margin).

## 3. Branch `c/homes-34-2` — `src/game/home-interior.js` (`1e6b92c`)
- **Layout match (`refs/online-ui/1-*.png`)**: Great. Includes bed, headboard, nightstand, striped rug, wardrobe, desk + laptop + chair, armchair, plants, big north windows, and a clear path from entry to both sides of the bed. Larger tiers cleanly add lounge/dining/study/gallery rooms without clutter.
- **Vault integration hook (matches `G-34-5`)**: Places a vault door placeholder on the east wall (`actions.vault = [end - 0.83, 0]`) for every tier except `motel`, which matches `buildVaultRoom(tier, ...)` in `src/game/vault-room.js` (`motel` returns `null`).
- **Integration note (for `34.3`)**: `buildHome(scene, tier)` builds around local origin `{ x0: -4, x1: end, z0: -3.5, z1: 3.5 }`. Adding an optional `origin` offset (or translating `room.group`) will let `34.3` place private copies cleanly inside world slots without overlapping other interiors.

## 4. Branch `c/jobs-37-6` — `src/ui/JobMenu.jsx` (`6e6904a` / `c/jobs-37-6`)
- **Layout match (`refs/online-ui/2-*.png`, `3-*.png`)**: Great. Sub-tabs (`Jobs`, `Side jobs`, `Contracts`), 6 sections, 2 cards/row, responsive collapse, hover+tap details, crew size, and server-authoritative `refresh()` when a cooldown expires.
- **Design language mismatch**: Also uses `#98ebbd` instead of `T.accent` (`#F2F2EF`) / `HC.good` (`#7BD389`) and raw hex backgrounds (`#080a0cbd`, `#262a31`). Suggest moving to `T.*` / `HC.*` tokens before wiring live.

## 5. Branch `g/34-5` — `src/game/vault-room.js`, `src/ui/VaultScreen.jsx` (`c94eb86`)
- Built directly on `hudTheme.js` (`T.*`, `HC.*`, `btnStyle`, `menuHead`) and `interior-kit.js`. Matches `refs/online-ui/4..6` layout with zero outside brands/currencies/items. Ready to wire once `33.3`, `34.3`, and `36.3` land.
