# Stage 39.1 · House guards and security levels handoff

`G-39-1` (`g/39-1`) delivers the pure guard AI, 5-second warning, security-level definitions, and upkeep switch-off logic in zero-DOM JS so both the client (`mg-npc.js` adapter) and server (`worker/property.js`, `worker/raids.js`) share one source of truth:

- `src/game/house-guards.js` — exports `STREET_GUNMAN_BASELINE`, `HOUSE_GUARD_TUNING`, `SECURITY_LEVELS`, `securityCosts`, `effectiveSecurityLevel`, `computeUpkeepDue`, `buildGuardRoster`, `houseGuardNpcKinds`, `createHouseGuardSystem`, `isFriendly`, `isInsideProperty`, `stepHouseGuards`, `applyGuardDamage`, `resetHouseGuards`.
- `scripts/check-houseguards.mjs` — `npm run check:houseguards` gate verifying:
  - Tier counts from `property-data.js`: house `4`, villa `6`, mansion `8`, motel/apartment `0`.
  - Combat stats: armoured, accurate (`0.72`), **2×** street `gunman` damage (`18` vs `9`).
  - Level 2 **Patrol**: `+4` outside guards, `10%` install, `0.25%/day` upkeep.
  - Level 3 **Fortress**: keeps `+4` outside patrol guards, adds heavy gunner (`260 hp`, `22 dmg`), cameras, owner alarm, armoured doors (`15%` install, `0.5%/day` upkeep).
  - Unpaid upkeep switches paid levels off (`effectiveSecurityLevel` / `computeUpkeepDue`).
  - Owner and allowed friends ignored; strangers get a `5000 ms` `"Private property — leave now."` warning (cleared on exit before expiry), then guards engage, call nearby guards (`alertRadius: 28 m`), and Level 3 fires `owner_alarm`.
  - Outside explosives deal `25%` damage (`outsideExplosiveMult: 0.25`, for `39.3`), and `resetHouseGuards` restores health and clears alerts.

## Server part (A-raidserver, `a/raids-server`, Dec 22)

`worker/property.js` imports `SECURITY_LEVELS` and `securityCosts` from `src/game/house-guards.js` (pure, so the
server and the game use the same numbers):
- `home_security` (migration 18): `prop_id`, `user_id` (the buyer), `level` (2 / 3; 1 = off), `bought`, `paid_until`,
  `lapsed`.
- `/api/security { id }` (owner only) lists the three levels with install cost, daily upkeep and features;
  `/api/security/buy { id, level }` pays the level's install price (reason `security`, Bank first), which covers the
  first day; the level you already have costs nothing (a retry), level 1 switches off (nothing back).
- Upkeep (`settleSecurity`) is worked out on every read (`/api/security`, `/api/homes`, a raid's start or state): each
  whole day started since `paid_until` is charged in one ledger row (`security_upkeep`, source `sec:<home>:<from>`);
  a day the wallet can't cover sets the level back to 1 from the end of the last paid day (`lapsed`).
- `/api/homes` gives every owned guarded home `security` (1-3): the game spawns that level's guards
  (`createHouseGuardSystem({ securityLevel })`). A raid records the level it started at.
- Selling, or losing the house in a raid, resets it to Level 1. No changes during a raid; nothing bought with cheats on.
- Gate: `check:raids`; `check:houseguards` stays the pure module's gate.

## Client `mg-npc.js` adapter notes

Use `houseGuardNpcKinds()` to register `house_guard` and `house_heavy` stats when spawning guards for an active property or `39.3` raid without altering existing street enemy or minigame kinds.
