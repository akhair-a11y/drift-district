# Reworked heists with prep jobs and crew payouts (online plan 38.7, co-op R63)

Branch `a/online-38-7`. Gate `check:heists` (in `check:all` after `check:missions2`).

## Files
- `src/game/missions/data/heists.js` (pure, shared with the server, no imports): `HEIST_RULES`, `HEISTS` (each with its
  `preps`), `PREPS`, `heistById`, `prepById`, `finaleLoot`, `prepStatus`, and the seven jobs `HEISTS_MISSIONS`
  (registered at the bottom of `catalogue.js`). A finale's `requires` is checked at load.
- `src/game/missions/heist-prep.js` (`registerHeists`): the five prep activities, the two finale places (`BANK_SITE`, the
  bank with two keycard readers; `DOCK_SITE`, a shipping container built in the container yard), the finale's prep gate
  for signed-in players (`finaleGate`, `prepRow`) and the safe-spot finder. `minigames.js` loads it last in its chain of
  dynamic imports (a static import would shift the seeded headless runs).
- `src/game/mg-heist.js`: `registerHeistFinale(H, site, deps)` (the finale run, generic over a site) added under the plain
  Meridian Job, which is untouched (same id, data, code path and checks).
- `worker/missions.js`: `preps(def, userId)`; `start` refuses a finale whose preps aren't done ("Do the prep jobs first:
  ..."); `status` adds `prep: { done, missing, of, until }` to a finale's row. No new table.
- `scripts/check-heists.mjs`; `check-contacts.mjs` counts the seven as real jobs.

## The jobs
| Job (id) | Contact, Rep | Crew | Pay (before +25%/player) | Notes |
| --- | --- | --- | --- | --- |
| The Meridian Vault (`vault-meridian`) | fixer, 3 | 2-4, crew only | $50,000 + $8,000 a bag: $50,000-$114,000 | 8 bags, 3 a player; preps below |
| Vault prep: the getaway van (`prep-vault-van`) | fixer, 3 | 1-4 | $2,000 flat | steal: gas station to the lockup by Race HQ |
| Vault prep: the time-lock keycard (`prep-vault-card`) | fixer, 3 | 1-4 | $2,000 flat | grab: 2 minders at the central plaza, to the car park |
| Vault prep: case the bank (`prep-vault-scout`) | fixer, 3 | 1-4 | $2,000 flat | scout: 3 lookout points round the bank, 4 s each |
| The Dockside Consignment (`dock-consignment`) | broker, 4 | 2-4, crew only | $60,000 + $11,250 a crate: $60,000-$150,000 | 8 crates, 2 a player |
| Dock prep: the box truck (`prep-dock-truck`) | broker, 4 | 1-4 | $2,000 flat | steal: the warehouse to the lockup by the respray |
| Dock prep: the shipping manifest (`prep-dock-manifest`) | broker, 4 | 1-4 | $2,000 flat | grab: 3 minders at the ferry terminal, to the freight yard |

Finales: min 240 s, max 25 min (the run's own limit 15-16 min), cooldown 60 min, one crew at a time, restock 30 min.
Preps: cooldown 20 min, max 15 min (the run 10 min), min 30-45 s.

## Prep tracking (server)
- A prep counts for the finale's leader when they finished it (state `done`) as the leader or an accepted crew member,
  with no cheats, in the last `HEIST_RULES.prepWindow` (120) real minutes, and after their own last finished finale of
  that heist (any finished finale uses the preps up; a failed one doesn't). `prepStatus` in the data file does the
  sums; `Missions.preps` reads the rows. Only the leader's preps count (a crew member needs none).
- Order of `start`'s refusals: busy, cooldown, held by another crew, restock, Rep, preps, then the crew checks (crew
  only, the split's 15%).
- Pay: the usual finish: base = fee + loot (whole bags, capped), +25% per extra accepted player (`scaleForCrew`), split
  evenly or by the leader's split from the start (`computeEligiblePayoutSplit`), each share to its own wallet once.

## The prep runs (heist-prep.js)
- One activity per prep, crew 1-4, the leader's game owns the state (`hostNet` = the small `S`), friends follow it and
  report their stars as their extra (`ctx.setExtra([stars])`). Police on (the preps don't switch them off).
- steal: the vehicle (`p.vehicle` traffic type) waits at the curb 12 m along the road from the start circle (only in
  the leader's game). The leader getting in calls it in (`p.stars`). Stopped at the lockup (`curbNear` of `p.to`, the
  beacon) with no stars: done. Wrecked: lost.
- grab: the case on open ground 10-22 m off the start circle, `p.guards` minders (+1 per extra crew member, at most 5,
  the street gunmen's AI). Any member standing over it 1.5 s carries it (the alarm: `p.stars` for whoever is within
  150 m). A carrier who goes down drops it where they fell. The carrier at the lockup with no stars: done.
- scout: `p.points` lookout points 28-55 m round the place (`p.from` puts the start circle away from it); any member
  standing within 3 m with nobody there wanted fills its photos (`p.hold` s). All of them: done.
- `missionLoot` is 0 (the prep pays its flat fee). Guests: for fun, no API call, no pay.

## The finales (mg-heist.js registerHeistFinale)
- Start circle: the vault's 17 m west of the plain job's in the bank's lot; the consignment's in front of the container.
  Each player gets a getaway vehicle of the steal prep's type in their bay (mods: engine 2, brakes 2, handling 1) and
  guns (pistol, SMG, rifle).
- The way in: the vault's time lock needs two members at the two keycard readers on the partition wall at the same
  moment (`two-person.js` keycards, sync 1 s). With one player alive it falls back: both readers within 15 s, and the
  drill then runs at 55%. Then the drill: someone at the door for `H.drill` seconds. The container: its lock only.
- Open: the alarm (`H.stars` for whoever is within 160 m), the guards (`H.guards` +1 per extra member, at most
  `guardsMax`; host-owned, friends see the host's copies), the bags (walk over one; `H.carry` each).
- Out: the safe spot (`H.safeD` m off, open dry ground by a road, from the run's seed). Done when every bag is in, or the
  whole crew waits there 5 s with some in. Lost: everyone out, the loot gone, time up. Loot = `finaleLoot(H, delivered)`.
- The prep gate (signed in): the circle refuses with "PREP FIRST · n/m DONE (JOB BOARD)" from the server's last status
  row; the server refuses the start anyway. Guests can play the finale for fun with no preps (no API call, no pay); a
  signed-in player alone gets "NO PAY THIS RUN" from the bridge (crew only).
- The container (`DOCK_SITE`): a 12.2 m box with swinging doors, built once on first use, hidden and its colliders off
  except while its finale runs; its door collider goes off once the doors open.

## Not done / later
- The job board shows a finale as "ready" even with preps missing (the engine's rows don't carry `prep` yet; the circle
  and the server refuse it with the count). A "Preps 1/3" label on JobMenu would read `status().missions[].prep`.
- The keycards with two real players are checked through `two-person.js`'s own rules (the headless check plays solo,
  the fallback path); no second live browser in the check.
- Prep perks are fixed (the preps unlock the finale; they don't change it, e.g. a skipped scout doesn't add guards).
