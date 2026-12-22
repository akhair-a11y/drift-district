# Home actions & laptop (Online plan 34.3)

`src/game/home-actions.js` and `src/ui/LaptopMenu.jsx` implement the interactive layer inside owned homes.

## Exports
- **`src/game/home-actions.js`**:
  - `HOME_TIER_SPECS`, `GARAGE_BAYS`: single source of truth matching `docs/online/PLAN.md` (`motel`: 0 bays / 1 street spot, `apartment`: 2 bays, `house`: 4 bays, `villa`: 6 bays, `mansion`: 10 bays).
  - `HOME_ACTION_DEFS`: action points `bed`, `wardrobe`, `laptop`, `vault`, `garage`, `exit` matching `34.2` (`home-interior.js`).
  - `createHomeActions({ playerId, home, api })`:
    - `canInteract(actionId, actorId, subAction)` enforces owner-only access for `vault`, `bed`, and `laptop` `security`/`sell` sub-actions. Visitors may `exit`, and may use `wardrobe`/`garage` only when explicitly enabled on `home` (`allowVisitorWardrobe`, `allowVisitorGarage`) and allowed in `home.allowedVisitors`.
    - `runAction(actionId, actorId, payload)` refuses unauthorized visitors with `{ ok: false, error: "Owner only." }`, refuses `vault` on `motel`, and dispatches authorized calls to injected server callbacks (`setSpawn`, `saveLook`, `openVault`, `openGarage`, `openLaptop`, `exitHome`).
  - `buildHomeGarage(tier, { scene, origin })`: builds a lightweight private garage interior on `interior-kit.js` (`motel` returns `null`).
- **`src/ui/LaptopMenu.jsx`**:
  - Minimal Drift District UI (`hudTheme.js` tokens, Lucide icons, no neon/italics/outside brands).
  - Tabs: **Overview**, **Jobs** (placeholder for 37), **Garage** (`used/max` slots, placeholder for 35), **Security** (`"Safe home — no raids"` on safe homes, security tiers placeholder for 39 on guarded homes).
  - `Esc` closes cleanly; every action dispatches via `onAction(actionId, payload)`.

## Wiring notes
- **34.2 (`src/game/home-interior.js`)**: bind each interior action point (`bed`, `wardrobe`, `laptop`, `vault`, `garage`, `exit`) to `createHomeActions(...).runAction(id, actorId, payload)`.
- **34.5 (`src/game/vault-room.js`, `src/ui/VaultScreen.jsx`)**: inject `api.openVault` to enter the room built by `buildVaultRoom(tier, ...)` (both return `null` / refuse on `motel`) and mount `VaultScreen`.
- **33.3 (vault API)**: pass server-backed callbacks into `api` so all money, ownership, spawn, look, security, and garage changes stay server-authoritative.

## Gate
- `npm run check:homeactions` (`scripts/check-home-actions.mjs`)

## Mounted in the game (A-mountaudit, Dec 22)

For the safe homes (motel, apartments): `src/game/safe-homes.js` runs every inside action through `createHomeActions` (bed = spawn after a long break, wardrobe = look studio, laptop, vault, exit; garage says it is at the front door) and `src/ui/SafeHomeHud.jsx` mounts `LaptopMenu` (Jobs tab = `JobBoardPanel`; sell asks twice through `/api/home/sell`). Guarded homes keep raid-live.js (security laptop, vault). Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
