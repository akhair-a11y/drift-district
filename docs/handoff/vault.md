# Online 34.5: Vault room and vault screen (G-34-5, stub)

Built against `docs/refs/online-ui/4-home-vault-door.png`, `5-vault-room-lockers.png`, and `6-vault-ui-stored-backpack.png` using Drift District's minimal design language (`docs/design-language.md`). All names, items, and styling are original (no outside game brands, currencies, or items).

## What is built
- **`src/game/vault-room.js`**:
  - `VAULT_TIERS` matching `PLAN.md` (`motel`: none / `null`, `apartment`: `$20,000` / 4 locker slots, `house`: `$250,000` / 6 slots, `villa`: `$1,000,000` / 8 slots, `mansion`: unlimited / 12 slots).
  - `buildVaultRoom(tier, { scene, origin, ownerId, guarded })` on `interior-kit.js`: matte concrete shell, cool linear light strips (no extra scene lights), heavy riveted vault door with locking wheel + keypad + interior latch bar, standing safe with dial and 3-spoke handle, modular perforated-back weapon locker bays. Returns `interactions` (`vault-door`, `vault-safe`, `vault-locker`), `colliders`, `isClear(x, z)`, and `dispose()`.
  - `computeRaidLimit(storedCash, spec)`: `0` on safe homes; `10%` (`DEFAULT_RAID_CUT`) on guarded homes (stage 39 default).
  - `applyVaultMoveStub(state, move, spec)`: pure mirror of the server validation contract (cash caps, locker slots, carry limit 6, equipped-in-hand lock, cheat weapon refusal, rejects negative/non-finite/string/unknown moves).
- **`src/ui/VaultScreen.jsx`**:
  - Two-column modal: **Stored** (left: Cash + Take out `$1,000`/`$10,000`/`All` + Raid limit on guarded homes only; collapsible Weapons, Armour, Gear, Loot with `used/cap`) and **On you** (right: Cash + Put in `$1,000`/`$10,000`/`All`; carried Weapons with lock icon for equipped-in-hand and cheat weapons).
  - Server-authoritative: never mutates balances or touches `localStorage`; every action awaits `onMove(move)` and displays any server error.
- **Gate**: `scripts/check-vault.mjs` (`npm run check:vault`, added to `check:all`).

## Wiring needed once 33.3, 34.3, and 36.3 are live
1. Add the server `POST /api/vault/move` route in `worker/property.js` (checking ownership, vault cap, slot caps, equipped/cheat weapon rules, and writing money changes through `worker/money.js` ledger).
2. Place `buildVaultRoom(tier, ...)` behind the vault door in `src/game/home-actions.js` (34.3) and open `<VaultScreen vault={...} onMove={apiMove} onClose={...} />` when interacting with the safe/lockers.
3. Add the Built note under `## 34.5` in `docs/online/stage-34.md` once `C-homes` releases it.

## Mounted in the game (A-mountaudit, Dec 22)

Apartments: E at the vault door in `src/game/safe-homes.js` opens `VaultScreen.jsx` (in `src/ui/SafeHomeHud.jsx`) on `/api/vault`, `/api/vault/move` (cap $20,000). Guarded homes: raid-live.js / RaidHud.jsx. The motel has no vault. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
