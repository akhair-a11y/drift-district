# Mission data format (online plan 37.1)

A mission is data, not code. One engine (`src/game/missions/engine.js`) runs every mission from its definition,
and the server (`worker/missions.js`) checks and pays it from the same definition. Definitions are registered in
`src/game/missions/catalogue.js` with `registerMissions(list)`, which runs `checkMission()` on each and throws on a
broken one (so a bad data file fails `check:missions` instead of shipping). Put new missions in a data file under
`src/game/missions/data/` and import it at the bottom of `catalogue.js`, so the game and the Worker see the same list.

## Fields

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Unique, 2-40 of `a-z 0-9 -`. Used by the server, the cooldowns and the job menu. |
| `name` | string | Shown on the job card and the HUD (1-40 characters). |
| `contact` | string | The contact who gives the job (37.2): `fixer`, `broker`, `exporter`, `boss`, `smuggler`, `bondsman`. |
| `minRep` | number | Reputation level 1-5 the leader needs with the contact (default 1; 37.2). The board shows the job locked one level early ("Rep 3 with ..."). |
| `repXp` | number | Reputation XP with the contact a finished, paid job gives each player in it (default: `xp`; 37.2). |
| `start` | string or `{ at: [x, z], r }` | Where the job starts: a place id from `activity-places.js` (preferred), or a point. |
| `crew` | `{ min, max }` | Players, 1-4. |
| `crewOnly` | boolean | `true`: 2 or more players only ("Crew only" on the card). Default `false` ("Solo or crew"). |
| `heist` | boolean | A heist; always crew only (PLAN.md "Rules during a mission"). |
| `steps` | list | The objectives in order (below). At least one. |
| `payout` | `{ min, max }` | Whole dollars per crew, before the crew bonus and the split. |
| `limits` | `{ minTime, maxTime, maxLoot }` | Seconds (a finish sooner than `minTime` is refused; the job fails after `maxTime`) and the most loot ($) the job can hold. |
| `bonuses` | `{ flag: rate }` | Optional extra pay for flags the game reports (`scouted: 0.10`, `night: 0.20`). Rates 0-1; unknown flags are ignored. |
| `cooldown` | number | Real minutes, 5-60, per player, before the same job can be taken again. |
| `risk` | `Low` / `Medium` / `High` / `Extreme` | The risk tag on the job card (37.6). |
| `tags` | list of strings | Card tags, e.g. `Armed`, `On the move`, `Stealth`. |
| `xp` | number | XP each crew member gets when the job pays (not split). |
| `tab` | `Jobs` / `Side jobs` / `Contracts` | Job menu tab (default `Jobs`). |
| `group` | `Heists` / `Robberies` / `Street jobs` / `Racing` / `Bounties` / `Turf` | Job menu section (default `Street jobs`). |
| `description` | string | The card's longer text. |
| `test` | boolean | A test job: the live server never starts it (so it can't make money); dev worlds and the checks do. |
| `minigame` | string | 37.5: the activity id this job runs (BOUNTY BOARD `bounty`, LAST STAND `holdout`, the Meridian Job `heist`). Starting that minigame reserves the job for a signed-in player; its win pays (see `docs/handoff/missions.md`). |
| `lootStep` | number | 37.5: loot comes in whole numbers of this many dollars (a mark, a wave, a bag); the server refuses anything else. |
| `respawn` | number | 37.3: real minutes, 5-180. One crew at a time (others get "Another crew is on this job", board status `taken`), and after it pays nobody can take it again for this long (a robbed house's loot comes back). |
| `objectives` | `{ title?, steps: [{ text, place? \| at?, kind?, count? }] }` | 40.6: what the objective tracker shows for a job taken on the board (default: the steps' texts and places). Every job needs at least one step text (`checkMission`); see `docs/handoff/objectives.md`. |
| `flagEvery` | `{ flag: minutes }` | 37.3: a bonus flag the server can't check (`night`: the game clock is the browser's) counts at most once in this many real minutes per leader; a repeat is dropped (logged `flag_capped`). |

## Steps

Each step is `{ kind, text, ... }`; `text` is shown when the step begins. Kinds the engine knows:

- `goto`: reach a place: `{ kind: "goto", place: "<place id>" }` or `{ kind: "goto", at: [x, z], r: 6 }`. Done when
  the player (on foot or in a vehicle) is inside the place's radius.
- `hold`: wait `{ seconds }` (a timed hack, holding a spot).
- `signal`: done when game code calls `missions.signal(name)`: `{ kind: "signal", name: "safe-open" }`.
- `minigame` (37.5): a whole minigame, `{ kind: "minigame", name: "<activity id>", place: "<its place id>" }`. Taken
  on the job board, the GPS shows the way to `place`; done when the minigame bridge (engine.js) signals the win.

Later parts add kinds with `registerStepKind(kind, { begin(ctx), tick(ctx, dt) })` (`tick` returns `true` when the
step is done; `ctx` has `step`, `mission`, `t` seconds in the step, `state`). A kind the build doesn't know is skipped.
Loot is reported with `missions.addLoot(dollars)` and bonus flags with `missions.setFlag(flag)`. A minigame job's activity can give its
bonus flags as `missionFlags(ctx) -> [flag, ...]` (37.3), read by the bridge with the loot when the run is won.

## What the server pays

`base = min(payout.max, payout.min + loot)` (loot over `limits.maxLoot` is refused and logged), times
`1 + the rates of the reported flags`, then `+25%` for each extra player who accepted (capped at 4 players), split
evenly or by the leader's split (at least 15% each, summing to 100%). Each share goes to its player's own wallet,
once. Cheats on: no pay, no XP. Fail or time out: no pay, no cooldown.

## Example

```js
{
  id: "courier-test",
  name: "Test Courier",
  contact: "fixer",
  start: "bank",
  crew: { min: 1, max: 4 },
  steps: [
    { kind: "goto", place: "bank", text: "Pick up the package at the bank" },
    { kind: "goto", place: "manhunt", text: "Drop it at Central Plaza" },
  ],
  payout: { min: 1000, max: 4000 },
  limits: { minTime: 10, maxTime: 600, maxLoot: 3000 },
  bonuses: { onTime: 0.1 },
  cooldown: 5,
  risk: "Low",
  tags: ["On the move"],
  xp: 100,
  tab: "Side jobs",
  group: "Street jobs",
  description: "Carry a package from the bank to Central Plaza.",
  test: true,
}
```
