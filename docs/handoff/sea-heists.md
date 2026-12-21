# Stage 41.8 · Sea heists data handoff

`G-41-8` (`g/41-8`) delivers the first sea heist data batch and shared schema validator, aligned directly with the live modules on `main`:

- `src/game/missions/data/sea-1.js` — exports `SEA_HEISTS_1` (`gull-rock-cache`, `deep-ledger`), `GULL_ROCK_CACHE`, `DEEP_LEDGER`, `SEA_HEIST_DEFAULTS`, `validateSeaHeistDef(def)`, `seaHeistById(id)`, and `toSeaChainConfig(def, opts)`.
- `scripts/check-seaheists.mjs` — `npm run check:seaheists` gate checking schema validity, negative validator cases, live `contacts.js` (`smuggler` — Iko Brandt), live `41.2` island specs (`GULL_ROCK_SPEC`, `WRECK_SPEC`), live `41.6` guard AI (`createIsleGuardSystem`, night/crouch detection, radio-desk alarm delay), live `41.7` sea-chain flow and two-person actions (`createSeaHeistChain` -> `tagIntel` -> `completePrep` -> `choosePlan` -> `computeFinalPayout` -> `recordCooldowns`, `createTwoPersonAction` + disconnect fallback), live `37.8` crew rules (`validateMissionStart`, `computePayoutSplit`, `scaleForCrew`), `41.9`-`41.11` schema compatibility, and original-name hygiene.
- Pure JS only (zero browser, Three.js, or DOM imports) so both client code and `worker/missions.js` can import `sea-1.js` safely.

## Batch 1 summary (`sea-1.js`)

| ID | Name | Island | Contact | Payout range | Max extra loot | Two-person action | Primary roles |
|---|---|---|---|---|---|---|---|
| `gull-rock-cache` | Gull Rock Cache | `gull-rock` | `smuggler` | $20,000-$35,000 | $6,000 | `drive_shoot` (cave-mouth cover) | `swimmer`, `boat_overwatch` (+ `deck_gunner`, `ridge_spotter`) |
| `deep-ledger` | Deep Ledger | `wreck` | `smuggler` | $30,000-$50,000 | $8,000 | `hack_defend` (air-line support) | `diver`, `tender` (+ `escort_diver`, `winch_spotter`) |

## Shared constants (`SEA_HEIST_DEFAULTS`, derived from live modules)

- `cooldownMs`: `SEA_COOLDOWN_MS` (`7200000`, 2 hours per player)
- `scoutBonusPct`: `SCOUT_BONUS_RATE` (`0.1`, +10% for binocular scouting)
- `minSplitPct`: `CREW_MISSION_RULES.minSharePct` (`15`, minimum custom split share)
- `extraPlayerBonusPct`: `CREW_MISSION_RULES.extraPlayerPayoutBonus` (`0.25`, +25% per extra crew member, capped at 4)
- `soloFallbackSpeedMult`: `SOLO_FALLBACK_SPEED_MULT` (`0.55`, pace after teammate disconnect)
- `approaches`: `[...SEA_APPROACHES]` (`["stealth_swim", "boat_assault", "heli_drop"]`)
- `escapes`: `[...SEA_ESCAPES, "jet_ski", "tender"]`
- `twoPersonKinds`: `[...TWO_PERSON_KINDS, "dual_keycard", "simultaneous_switch"]`

## World anchors (`41.2` + `41.6`)

- **Gull Rock Cache (`gull-rock`)**: references `GULL_ROCK_SPEC` points (`lighthouse`, `lampSwitch`, `caveMouth`, `caveCenter`, `dock`, `mooringPoint`), crate spots (`cave-west`, `cave-north`, `cave-east`), guards (`lamp-lookout` as `radioDeskGuardId`, `dock-sentry`, `bluff-patrol`), boat (`smuggler-skiff`), `hasHeli: false`.
- **Deep Ledger (`wreck`)**: references `WRECK_SPEC` points (`strongroomCenter`, `strongroomDoor`, `strongroomApproach`, `airTankDrop`, `surfaceBuoy`, `winchPoint`), loot spots (`ledger-safe-port`, `bullion-rack-port`), divers (`rival-diver-a`, `rival-diver-b`), boat (`rival-salvage-boat`), `hasHeli: false`.

## Reusing `validateSeaHeistDef` in 41.9, 41.10, and 41.11

1. Import `{ SEA_HEIST_DEFAULTS, toSeaChainConfig, validateSeaHeistDef } from "./sea-1.js";`
2. Ensure every definition sets:
   - `id`, `island` (kebab-case), `name`, `description`
   - `payoutRange: [min, max]` with `min < max` positive integers
   - `crewOnly: true`, `minPlayers: 2`, `maxPlayers: 4`, `cooldownMs: SEA_HEIST_DEFAULTS.cooldownMs`, `scoutBonusPct: SEA_HEIST_DEFAULTS.scoutBonusPct`
   - `roles`: at least 2 `"primary"` roles and `maxPlayers - 2` `"support"` roles, unique snake_case `id` and unique `label`, non-empty `summary` and `duties`
   - `preps`: 1-3 objects (`id`, `name`, `summary`, `durationMin`, `required`)
   - `approaches` (at least 2) and `escapes` (at least 2) using IDs from `SEA_HEIST_DEFAULTS`
   - `twoPersonAction`: `{ kind, label, description, roles: [roleA, roleB], disconnectFallback: { enabled: true, slowFactor: >1, summary } }`
   - `mainPrizePool`, `extraLootPool` (each item includes `label` matching `name`, and `sum(value * maxCount) === maxExtraLootValue`), sized so `Math.round((maxMain + maxExtraLootValue) * 1.1) <= payoutRange[1]` and `minMain >= payoutRange[0]`
   - `scoutTargets`: unique `id`, `label`, `kind`, `revealsInFinale: true`
3. Note: `41.9`-`41.11` (`C-anchorage`) currently keep separate checks (`check:anchorage`, `check:offshore`, `check:kingfisherjob`) to avoid merge overlap; stage gate `41.12` can fold all four batches together.

## Wiring status

Data definitions and schema/integration checks are complete and verified against live `41.2`, `41.6`, `41.7`, `37.8`, and `contacts.js`. `catalogue.js` (`A-robbery`) and `worker/missions.js` (`A-missions`) are untouched while those lanes hold them; runtime island placement and mission registry wiring happen together under `41.12`.
