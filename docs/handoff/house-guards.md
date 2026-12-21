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

## Server integration pending (`A-income`)

`worker/property.js` and `scripts/check-raids.mjs` are currently claimed by `A-income`. Once released (asked via `LOG.md` `HEADS-UP` at `2026-12-21 18:12Z`):
1. Import `securityCosts`, `effectiveSecurityLevel`, and `computeUpkeepDue` from `../src/game/house-guards.js`.
2. Add security level + upkeep timestamp fields in a new migration and route (buy Level 2/3, pay upkeep from bank/vault, auto-switch off when unpaid).
3. Fold `check:houseguards` checks into `scripts/check-raids.mjs` (or keep both in `check:all`).

## Client `mg-npc.js` adapter notes

Use `houseGuardNpcKinds()` to register `house_guard` and `house_heavy` stats when spawning guards for an active property or `39.3` raid without altering existing street enemy or minigame kinds.
