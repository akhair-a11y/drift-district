# Stage 41.8 · Sea heists data handoff

`G-41-8` (`g/41-8`) delivers the first sea heist data batch and shared schema validator, aligned directly with the live modules on `main`:

- `src/game/missions/data/sea-1.js` — exports `SEA_HEISTS_1` (`gull-rock-cache`, `deep-ledger`), `GULL_ROCK_CACHE`, `DEEP_LEDGER`, `SEA_HEIST_DEFAULTS`, `validateSeaHeistDef(def)`, `seaHeistById(id)`, and `toSeaChainConfig(def, opts)`.
- `scripts/check-seaheists.mjs` — `npm run check:seaheists` gate checking schema validity, negative validator cases, live `contacts.js` (`smuggler` — Iko Brandt), live `41.2` island specs (`GULL_ROCK_SPEC`, `WRECK_SPEC`), live `41.6` guard AI (`createIsleGuardSystem`, night/crouch detection, radio-desk alarm delay), live `41.7` sea-chain flow and two-person actions (`createSeaHeistChain` -> `tagIntel` -> `completePrep` -> `choosePlan` -> `computeFinalPayout` -> `recordCooldowns`, `createTwoPersonAction` + disconnect fallback), live `37.8` crew rules (`validateMissionStart`, `computePayoutSplit`, `scaleForCrew`), `41.9`-`41.11` schema compatibility, and original-name hygiene.
- Pure JS only (zero browser, Three.js, or DOM imports) so both client code and `worker/missions.js` can import `sea-1.js` safely.

## Live (41.8 on the job board, lane A-seagate, branch `a/sea-gate`)

`sea-1.js` stays the reference data (and its pure gate). The two are real jobs through the same path as 41.9-41.11:
an entry each in `src/game/missions/data/sea-jobs.js` (pure, shared with the server: `catalogue.js` registers
`SEA_JOBS_MISSIONS`, `worker/missions.js` pays it; neither file needed a change) and a script each in
`src/game/missions/sea-jobs.js` (`cacheScript`, `diveScript`). `check:seaheists` checks the live data matches
`sea-1.js` (the range, the smuggler, the two primary roles, the island, crew 2-4).

What players see:

| Job (id) | Contact, Rep | Pay (server, before the crew bonus) | Roles | Start |
| --- | --- | --- | --- | --- |
| Gull Rock Cache (`gull-rock-cache`) | smuggler (Iko Brandt), 3 | $20,000 + loot to $31,500; x1.1 scouted: up to $34,650 | Cave swimmer / Boat overwatch | the shore at Lantern Point (-400, 280) |
| Deep Ledger (`deep-ledger`) | smuggler, 3 | $30,000 + loot to $45,000; scouted up to $49,500 | Strongroom diver / Surface tender | the shore east of it (-308, 296) |

Crew 2-4 for pay (crew only; guests play for fun, no API call), then +25% per extra member and the crew split (37.8).
Loot = the run's main prize (its seed, whole $500s) + the extra ($2,000: the brass compass case on the smugglers' dock,
any time; the sealed deck chronometer in the strongroom once it's cut). Cooldown 60 min (the job format's cap).

- **Gull Rock Cache.** Scout the rock from the water 60-200 m out for 4 s (optional, +10%). The boat comes round to the
  cave mouth (role B). The swimmer swims into the cave; B takes out the lookout at the lamp switch (the lookout
  works the lighthouse beam too: with them down, it stops spotting). Then the haul: the swimmer picks a crate up in the cave (2 s) and
  hands it into the boat held at the mouth (within 6 m of it; the boat within 14 m of the mouth, B at the helm): three
  crates. The first pickup is the alarm: the smugglers' skiff leaves their mooring by the dock with two gunmen and
  comes round to the mouth; fight it off; everyone 250 m clear. Lookouts before that (41.6 `createWatch`): the lamp
  lookout (the radio: down, their alarm is slower), the dock sentry, the bluff patrol on the top; nobody up top sees
  into the cave; seen: the alarm early and the skiff with it.
- **Deep Ledger.** Scout the wreck's buoy from a boat 45-200 m out (optional, +10%). B moors over the buoy. The diver
  dives to the strongroom door (20 m down) while B rigs the air line (3 s). The cut (14 s) runs only while the tender's
  on the line (in the boat by the buoy); every 6 s of it a fresh tank comes down: the diver near the drop gets full
  breath back (`SWIM.o2`). A third of the way in, the rival salvage crew's divers come down to the wreck and their boat
  comes over from its mooring 60 m off; fight them off. The tender winches the cage up (6 s) while the diver hooks it in
  the strongroom; everyone 250 m clear. The rival boat's two lookouts watch before that (a diver deep down is out of
  their sight); seen: the rivals come early.
- **Alone** (a guest, or the partner gone): one player does A's steps, then B's; the haul's pickups and the holds at
  0.55 pace (two-person.js); your own ride moored at the cave mouth counts as the boat; the tanks come down by
  themselves. Members 3-4 back the crew up.
- Nothing calls the police (smugglers and a rival crew): no stars. The skiff and the rival boat are drawn on every
  game from the run's state (`S.fb`), not driven; their crews ride them.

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

Data definitions and schema/integration checks are complete and verified against live `41.2`, `41.6`, `41.7`, `37.8`, and `contacts.js`. Live since 41.12 (see "Live" above): registered through `data/sea-jobs.js`, so `catalogue.js` and `worker/missions.js` needed no edit. The 41.12 stage gate over all eight sea heists is in `check:seaheists`; how to run it: `docs/handoff/sea.md`.
