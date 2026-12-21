# Sea heist chain & two-person actions (online plan 41.7, stub)

Pure, immutable state machines built against a mock mission token so sea heist data packs can be developed before stage 37 is merged live.

## Files
- `src/game/missions/two-person.js`
  - `TWO_PERSON_KINDS`: `["keycards", "hack_defend", "drive_shoot"]`
  - `SUPPORT_ROLES`: `["lookout", "heavy_support"]` (`supportRoleFor(2)` → `"lookout"`, `supportRoleFor(3)` → `"heavy_support"`, players `0`/`1` → `null`)
  - `SYNC_WINDOW_MS`: `1000` (connected keycard window); `SOLO_FALLBACK_SPEED_MULT`: `0.55`; `SOLO_FALLBACK_SYNC_WINDOW_MS`: `15000`
  - `createTwoPersonAction(kind, { roleA, roleB })`, `triggerHalf(action, playerId, side, nowMs, { disconnectedFallback })`, `resetTwoPersonAction(action)`
  - Refuses the same player triggering both halves while both roles are connected (`"Needs a second player."`); allows slower single-player completion when `disconnectedFallback: true`.
- `src/game/missions/sea-chain.js`
  - `SEA_APPROACHES`: `["stealth_swim", "boat_assault", "heli_drop"]`
  - `SEA_ESCAPES`: `["escape_boat", "escape_heli", "sub_dock"]`
  - `SEA_COOLDOWN_MS`: `2 * 60 * 60 * 1000` (2 hours per player)
  - `SCOUT_BONUS_RATE`: `0.10` (+10% payout when scouted with binoculars)
  - `createSeaHeistChain(...)`: validates token presence, enforces per-player cooldown expiry map (`playerId -> cooldownUntilMs`), validates plan options and crew cap (1–4), rolls deterministic `mainPrize` inside `mainPrizeRange` and optional `extraLootPool` entries.
  - `tagIntel(chain, targetId)`, `completePrep(chain, prepId)`, `choosePlan(chain, { approach, escape })`, `computeFinalPayout(chain, { extraLootValue })`, `recordCooldowns(chain, finishedAtMs)`.
  - Preps gate `choosePlan` and `computeFinalPayout`; negative/`NaN`/infinite/non-numeric loot clamps to `0` and excess loot clamps to `maxExtraLootValue`.
- `scripts/check-seachain.mjs` (`npm run check:seachain`, added to `check:all`).

## Integration points
- **37.1 (`worker/missions.js`, `src/game/missions/engine.js`)**: replace the mock `token` with real server-issued reservation tokens, persist `recordCooldowns` in the `missions` table, and run `computeFinalPayout` on the server so the browser never decides payouts.
- **37.7 (mission invites & joining)**: pass the accepted roster into `crewIds` and enforce ready-circle launch.
- **37.8 (crew rules)**: feed `computeFinalPayout().total` into the server crew split (default even, minimum 15% per player, +25% per extra player capped at 4), enforce Crew-only (2+) starts for heists, and toggle `disconnectedFallback: true` after the 2-minute disconnect timer removes a teammate.
- **41.8–41.11 (sea heist packs)**:
  - 41.8: Gull Rock Cache & Deep Ledger (`src/game/missions/data/sea-1.js`)
  - 41.9: The Anchorage Job, Iron Tide & The Lucky Current (`src/game/missions/data/sea-2.js`)
  - 41.10: Saltpan Rig & Westwater Cut barge (`src/game/missions/data/sea-3.js`)
  - 41.11: Kingfisher Island (`src/game/missions/data/sea-kingfisher.js`)

## Next step
Wait for 37.1, 37.7, and 37.8 to merge live, then wire `sea-chain.js` and `two-person.js` into `worker/missions.js` and the 41.8–41.11 heist data files.
