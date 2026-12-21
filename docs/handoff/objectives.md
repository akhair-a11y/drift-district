# Mission objective tracker (online plan 40.6, A-objectives)

One shared tracker for every mission, job, heist, minigame and activity, online and offline, guests too. Code:
`src/game/objectives.js`. Gate: `npm run check:objectives`.

## What players see

- **Checklist panel**, top-right, last in the stack under the clock, wanted stars and weapon card (so it never
  overlaps them): a small caps line (`JOB`, `ACTIVITY` or your subtitle), the title, the last finished step ticked
  (older ones counted: "2 done"), the current step highlighted with its progress (`2/4`) and the distance to its
  target, the next two steps dimmed, and a `TIME` line when the job has a timer (amber under 30 s, red under 10 s).
  Phones: a narrower panel with the current step only (short screens drop the ticked row too).
- **Title card** low in the middle for ~3 s when it starts (subtitle, title, the first step).
- **Pass / fail card** high in the middle for ~4 s at the end: `JOB DONE · $12,500`, `COMPLETE`, `FINISHED`, or
  `FAILED · the target got away`, with up to three extra lines (`2nd of 4`).
- **Map**: a yellow route (the GPS road route, `waypoint.js`'s planner) and a yellow pin to the current step's
  target on the minimap (pinned to the rim when it's off the map) and the full map (with the step's name and the
  distance). The player's own purple waypoint is separate and stays as it is.
- **World**: a yellow light column with a spinning gem over the current target, and small spinning diamonds over
  the markers (red: targets, green: pickups, yellow: drop-offs, blue: escape points). Built the first time they're
  needed, one instanced mesh for all markers.

## API (`import { ... } from "./objectives.js"`, or `"../objectives.js"` from `missions/`)

```js
objBegin({ id, title, subtitle?, steps: [{ id?, text, at?, kind?, count? }], timer?, payout?, markers?, card? })
objStep(i | id)               // go to step i (or the step with that id); earlier steps tick; objStep() = next
objProgress(i | null, have, need)   // "2/4" on step i (null: the current one)
objTarget(posOrFn | null)     // point the current step somewhere else (cleared by objStep)
objMarkers([{ at, kind, label }])   // world + map markers (replaces the list; up to 24)
objTimer(sec | { until } | () => secondsLeft | null)
objEnd({ pass, headline?, reason?, payout?, lines?, tone? })   // the pass / fail card
objPaid(id, amount)           // the server paid: put the amount on the end card if it's still up
objClear()                    // nothing shown
objState()                    // snapshot for checks: { on, title, cur, steps, target, route, left, timer, markers, end, ... }
objAudit()                    // which activities and jobs still have only a made-up step
```

- `at` is `[x, z]`, `{ x, z }`, a function returning either (a moving target, read every frame: a car, a ped), or
  `null` (no marker, no route). The route re-plans only when the target moves more than 6 m or you leave the route.
- **Height (optional)**: `[x, z, y]` or `{ x, y, z }`. The jobs' insides are built high above their lots (robbery
  280 m+, holdup 400 m+, jewelry and bank 440 m+, labs 500 m+, rescues 520 m+). A `y` more than `SKY_Y` (150 m) over
  the ground is such a floor: the light column (short, under the ceiling) and the diamonds stand on it while you're on
  foot on that floor (within 6 m), on the street otherwise. A target with no height within 40 m of you while you're
  up on such a floor uses your floor too (a fallback for an inside nobody marked). The maps and the route use only x
  and z. Job files: `xzy(point, H.origin.y)` from `missions/job-steps.js`. `objState()`: `beaconY`, `indoor`,
  `markerYs` (checks).
- `kind`: `go` (default), `kill`, `collect`, `hold`, `escape`, `deliver`, `defend`, `talk`, `drive`, `steal`,
  `hack`, `survive`, `win` (a label for now; marker colours come from the marker's `kind`: `kill`/`target`,
  `collect`/`pickup`, `deliver`/`dropoff`, `escape`, `defend`, else yellow).
- One tracker at a time: `objBegin` replaces whatever was showing. `objBegin` throws on a list with no title or no
  step text. Each player's own; nothing goes online (a crew member running the same activity gets the same steps
  from the activity's own `objectives`, see "Crews" below).
- `objPaid(id, amount)` also reaches the last run's card after it went (up to 90 s, even if another tracker began
  since): the card comes back for ~2.6 s with the amount. Only a passed run's card takes a payout. Wired: activity
  prizes (`runPrize`), minigame jobs (`missions/engine.js` `end`), board jobs (the end card waits for the server),
  the street race (an AI grid's prize, a won pot), the DD Arena prize.

## Crews (a friend in the leader's run)

The leader's game runs the job and sends its shared state (`hostNet`, read with `ctx.host()`); every activity works
out its current step, progress and targets from that state each frame (`shared(ctx)` / `hostState(ctx)` in each
file), on the leader's game and on each friend's alike, so the checklists match. No extra netcode. What stays
per-player on purpose: the nearest drawer / crate / case *I* can still carry (each one's own load), each one's own way
in ("Go into the store" while you're still outside and the leader is in), the courier (everyone runs their own
package), PvP roles (pvr, manhunt, tank battle: each side's own list). Wave sizes use the run's member count, the same
list on every game. `check:objectivescrew` plays a leader's run (with the friend in the crew) at checkpoints and the
same shared state back on a friend's game for six kinds: house robbery, store holdup, armored truck, turf war, the
Meridian finale, Last Stand. The DD Arena: the challenger's game runs the match; the friend's mirrored match shows its
own tracker from their side (`WRESTLING · VS <name>`, their style ticked, the pin and count from the snapshots).

## Automatic (nothing to do for it to show)

- **Activities** (`activity.js`): every run gets a tracker when its countdown starts (after `setup`, so steps can
  point at what setup placed): the activity's `objectives`, else one default step (its `objText`, else the first
  sentence of its `blurb`). The timer is its `duration` while it runs. Results end it: won → `JOB DONE` (a job) or
  `COMPLETE` (or the activity's `winText`); finished but not first → `FINISHED`; out → `FAILED · <msg>` (`TIME UP`,
  `WASTED` ...). Leaving or cancelling mid-run → `FAILED · You left` / `Cancelled`. A won prize's amount lands on the
  card when the server answers. Tables (`privatePlay`, the casino) get no title or end card.
- **Jobs from the board** (`missions/engine.js`): a job taken on the board gets its title, its steps (the data's
  `objectives`, else its steps' texts), a route to each step's place, a timer (`limits.maxTime`), ticks as steps
  finish and the end card (`JOB DONE · $total`, `No pay as a guest`, `FAILED · Time ran out` / `You quit the job`).
  When the job is a minigame, starting it swaps to the minigame's own tracker; the job's pay lands on its end card.
- **Required**: `registerActivity` throws without a `name` or with an empty / text-less `objectives` list;
  `checkMission` (shared with the server) refuses a job whose steps have no text and checks the `objectives` field.
  A job registered with no step texts at all gets made-up ones (`defaultStepText`) and is listed by the audit.

## Giving an activity real steps (the next workers)

```js
registerActivity({
  id: "lab-drycreek", name: "DRY CREEK LAB", ...,
  // a list, or (ctx) => a list or { title?, subtitle?, steps, markers? } (read when the run starts)
  objectives: (ctx) => ({
    steps: [
      { id: "in", text: "Get inside the lab", at: [lab.x, lab.z] },
      { id: "guards", text: "Take out the guards", kind: "kill", count: 6 },
      { id: "stash", text: "Grab the product", kind: "collect", at: () => stashSpot(ctx) },
      { id: "out", text: "Lose the cops", kind: "escape" },
    ],
  }),
  step(dt, ctx) {
    if (insideNow && ctx.data.st === 0) { ctx.data.st = 1; objStep("guards"); }
    objProgress(null, guardsDown, 6);
    objMarkers(guardsAlive.map((g) => ({ at: () => [g.pos.x, g.pos.z], kind: "target" })));
    ...
  },
});
```

No mission, job or minigame file sets or clears the player's own purple waypoint any more (the guide is the step's
`at` or `objTarget(...)`, the yellow route); `check:objectivescrew` greps them all. The only callers left are the
player's own picks: the map (`32-maps.js`), the GPS places (`gps.js`), the game API (`22-game-api.js`) and a
passenger's route the driver accepts (`getaway.js`). A new job: give its step an `at`, never `setWaypoint`. `objEnd` is called for you at results; call it yourself only for an end
the activity manager doesn't see.

For a mission's data (board guidance before the run starts):

```js
{ id: "courier-test", ..., steps: [{ kind: "goto", place: "bank", text: "Pick up the package at the bank" }, ...],
  objectives: { title: "Test Courier", steps: [{ text: "Pick up the package", place: "bank" }, { text: "Drop it at the plaza", place: "manhunt" }] } }
```

With `objectives` the tracker shows those steps; the engine still ticks them when they match the data's steps one
to one (else the mission's code calls `objStep`).

## The audit

`objAudit()` → `{ total, defaults, ids, byFile: { "missions/robbery.js": ["rob-linden", ...], ... } }`: every
registered activity without `objectives`, and every job whose step texts were made up. `npm run check:objectives`
prints it grouped by file (the activity's file comes from the stack when it registers). On 2026-12-21: 93 of 159
(every activity: the 16 minigames, the 37.x-38.x job activities, side jobs, street events); no job needed made-up
texts. Give an activity `objectives` and it drops off the list.

## Steps per activity (the minigames, side jobs, street events, heist preps and finales, the race, the arena)

Wired with `src/game/obj-run.js` (`objRun(ctx, id)`: `step`, `progress`, `marks`, `target`, `timer`, each reaching the
tracker only when its value changed and only while the tracker shows that run; `foeMarks` marks the hostile enemies
still up, the host's own squad or the host's rows as a friend sees them). Gate: `npm run check:objectivesmg`
(`scripts/check-objectives-mg.mjs`: no made-up steps, and each one started for real shows its first step and target,
ticks on, and ends with a pass or fail card). `→` = the next step; `(n/m)` = its progress; `[...]` = markers.

| id | steps |
| --- | --- |
| `bounty` | Find the mark in the circle (bounty 1/3; the circle's middle) → Wound them until they give up (the mark) → Hold E next to them to cuff them → Bring them to the bondsman (the drop-off; the delivery clock) → Clear all three bounties. Loops for each bounty. [the mark once spotted, the bondsman] |
| `casino` | Blackjack: Deal a hand → E to hit, ENTER to stand → Deal again, or leave. Slots: Spin the reels → Watch the reels → Spin again, or leave (a table: no title or end card) |
| `deathmatch` | Round 1..N: be the last one standing (or: wipe out the other team) (foes out / foes) → Win the most rounds [the live pickups; fighters aren't marked] |
| `heist` | Get to the vault door → Hold the door while it drills (%) → Grab the loot bags (taken/6) → Get the bags to the safe spot (in/6) → Wait there with the crew [bags still in the vault, the safe spot] |
| `vault-meridian` | Turn both keycards at once (0-2/2) [the two readers] → Hold the door while it drills (%) → Grab the bags → Get the bags to the safe spot → Wait there with the crew [bags, safe spot, the guards] |
| `dock-consignment` | Get to the container's doors → Hold the doors while you cut (%) → Grab the crates → Get the crates to the safe spot → Wait there with the crew [crates, safe spot, the guards] |
| `heli-skyline`, `heli-hop`, `heli-ringroad` | Fly through the rings in order (ring k/n; the next ring) → Fly through the finish ring |
| `holdout` | Get ready at the mast → Wave 1..8: hold the mast (enemies down / wave size) [the pickups still up] |
| `holdout-endless` | Get ready at the mast → Hold the mast: stop the wave ↔ Breather: grab health and ammo |
| `manhunt` | solo: Get away: the police are coming → Hold out at 3 stars → Hold out at 4 stars. Fugitive: Head start: get away → Stay free until time runs out. Hunter: Wait while the fugitive runs → Search where they were last seen (the last sighting) → Get within 4 m to catch them |
| `sumo` | Push the others off the edge (off / rivals) → Be the last car on the platform |
| `drag` | Launch on green: floor it → Reach the chequered line (the line) → Wait for the other car |
| `obstacle` | Checkpoint 1: over the stones → Checkpoint 2: past the barriers → Checkpoint 3: climb the wall → Ride the lift to the finish (each the target) |
| `pvr` | Robber: the seeded goods (Pick up the marked package / Grab the loot at Quik-Stop Mart / Take the marked car) → Reach the escape point (or drive it there). Cop: Wait: the robbers get a head start → Arrest every robber (down / robbers) [the goods, the escape point] |
| `range` | Hit the lit target (aim for orange) [the lit board] → Score 150 points (or 300 as a team) (points / goal) → Keep scoring until time runs out |
| `royale` | Loot the crates and gear up [the crates left] → Get inside the circle (whenever you're out; its middle) → Be the last one standing (out / rivals) |
| `tankbattle` | Find the AI tank / a rival tank (the nearest) → Knock it out (k/3) / Knock out 5 tanks first (k/5); outside the green wall the zone's middle is the target |
| `vip` | Get in position by the VIP → Wave 1..4: keep the VIP alive (enemies down / wave size) [the VIP, the pickups] |
| `zombies` | Get ready in the yard → Wave 1..5: kill the zombies (down / wave size) [the pickups] |
| `zombies-endless` | Get ready in the yard → Survive the wave ↔ Breather: grab health and ammo |
| `sj-taxi` | Pick up the fare at the curb → Drive the fare to their stop |
| `sj-ambulance` | Get to the patient and stop → Hold still while they load → Bring them back to the clinic |
| `sj-fire` | Drive the engine to the fire → Park within 18 m and hose it (out / fires) [the fires] |
| `sj-vigilante` | Find the suspect's car → Ram or shoot it until it stops (damage) [the suspect] |
| `getaway-casino`, `getaway-bank` | Wait outside the job, stopped → Pull up and let the crew in (in/3; the 25 s window as the timer) → Lose the cops → Drop the crew at the safehouse |
| `sev-mugging` / `sev-shootout` | Get to the mugging / shootout → Take the mugger down / Take out both crews (down / enemies) [the enemies] |
| `sev-van` | Get to the crashed van → Take out the guards [the guards] → Grab the cash from the back doors (%) |
| `sev-carjack` / `sev-chase` | Find the stolen car / the suspect's car → Ram or shoot it until it stops (damage) [the car] |
| `sev-rare` | Get in the rare car → Deliver it to the buyer [the buyer] (out of the car: the car is the target) |
| `prep-vault-van`, `prep-dock-truck` | Take the van / truck at the curb → Lose the police → Bring it to the lockup |
| `prep-vault-card`, `prep-dock-manifest` | Take the case: stand over it [the case, the minders] → Lose the police → Get the case to the lockup |
| `prep-vault-scout` | Photos from lookout point 1..3 (% held) [the points left] |
| street race (28-race-flow.js, not an activity) | Lap 1 of 3 → Lap 2 of 3 → Final lap: lap 3 of 3 (checkpoints k/n each; the next checkpoint is the target), or a sprint: Hit every checkpoint → Cross the finish line. End card: YOU WIN / FINISHED with the place and time; leaving: FAILED · You left the race |
| DD Arena (38-wrestling.js, not an activity) | Pick your style (1-4) → Wear your opponent down → Pin them (X) for the 3-count (the count). End card: YOU WIN, or FAILED · Pinned / No contest / You left the ring |

The side jobs, the bounty board and the heist preps no longer set the player's purple waypoint as their guide: the
job's current spot is the tracker step's target (side-jobs.js and heist-prep.js keep it on `D.gpsAt`).
## Steps per job (A, the job files)

Each job works out its current step from its own state every frame (the host's shared state: the crew sees the same
steps) and calls `jobStep` / `jobMarks` / `jobTimer` (`src/game/missions/job-steps.js`). The lists read with no run
too (`actObjectives(def, null)`). Gate `check:objectivesjobs`.

| Job (activity ids) | Steps (target · markers) |
| --- | --- |
| Robbery, all 24 houses (`rob-*`) | Look in the side window (optional) (the window) → Pick the lock or kick the door in (the door) → Cut the alarm panel (the panel; while it counts) → Search the house n/m (the nearest drawer or valuable I can still carry) → Open the safe → Get out of the house (the door or window inside) → Lose the cops → Sell the valuables at the fence (the fence). Markers: window and door out front; inside what's left, the safe, the panel; the fence |
| Store holdup (`hold-pike`, `hold-arcade`, `hold-eastgate`) | Go into the store → Hold up the clerk: keep them covered ($ in the bag / the till; the clerk) → Grab the cash at the counter (the clerk down) → Get out of the store → Lose the cops. Markers: the clerk, the bag |
| Contract (`hit-ledger`, `hit-courier`, `hit-harbour`) | Take out the target (method bonus) (the target, moving) → Grab the briefcase (optional) (the body) → Get 60 m clear of the body → Lose the cops. Markers: the target, the briefcase |
| Export order (`export-sedan`, `-suv`, `-muscle`) | Find a sedan (parked or in traffic) (the nearest parked one, every 4 s) → Drive it to export bay N → Stop in bay N. Markers: the parked car, the bay |
| Armored truck (`truck-midtown`, `truck-harbour`) | Stop the armored truck (the truck, moving) → Blow the back doors (the back) → Grab the cash bags n/m → Get 150 m clear of the truck → Lose the cops. Markers: the truck, the doors, the bags |
| Jewelry shop (`jewel-marina`) | Go into the shop → Smash the display cases n/m → Get out with the loot → Get to the getaway spot → Go back for more, or call it (ENTER). Markers: the cases, the getaway spot |
| Bank branch (`bank-branch`) | Go into the bank → Empty the tellers' drawers n/m → Open the vault: keycard or drill (the desk, then the reader) → Take the vault's cash bags n/m → Get out with the loot → Get to the getaway spot → Go back for more, or call it. Markers: drawers, the keycard, the vault door, the bags, the getaway spot |
| Courier (`courier-uptown`, `courier-docks`) | Drive the package to the drop → Stop at the drop. The job's own timer; markers: the drop, the rivals (moving) |
| Smuggling (`smuggle-east`, `smuggle-south`) | Head out to the cargo at sea → Stop beside the crates to load → Run the cargo to the cove (crates left n/m) → Stop at the cove with no stars. Markers: the crates or the cove, patrol boats chasing you |
| Cargo drop (`cargo-towers`, `cargo-harbour`) | For each crate: Hook crate i on the pickup roof → Set crate i down on its roof. Markers: the pickup or the drop roof |
| Lab raid (`lab-drycreek`, `lab-docks`) | Go into the lab → Take out the gunmen n/m → Take the crates off the tables n/m → Get out with the product → Get 140 m away, no stars → Go back for more, or call it. Markers: the crates |
| Turf war (`turf-eastridge`, `turf-midtown`, `turf-neon`) | (take corners: Take the corner: stand in the ring, the bar as %) → Hold the corner: wave i of N, one a wave, all at the ring |
| Prison break (`prison-break`) | Go in by the precinct's back door → Take the keys, or cut the lock → Unlock the cell → Get the client out → Get them in a car (the client, moving) → Lose the cops → Drive to the safehouse. Markers: the keys, the cell, the client, the safehouse |
| Convoy ambush (`convoy-ambush`) | Stop the prisoner convoy (the van, moving) → Break open the van's back doors → Get him in a car → Lose the cops → Drive to the safehouse. Markers: the van and its escorts, the doors, the prisoner, the safehouse |
| Hostage rescue (`hostage-walkup`, `hostage-offices`) | Go into the building → Cut the hostages loose n/m (the nearest) → Get the hostages out → Get them to the safe zone (saved n/m). Markers: the hostages, the safe zone |
| Base raid (`base-raid`) | Get into the tank yard → Take a tank (the nearest in the bays) → Drive the tank to the drop-off → The whole crew to the drop-off. Markers: the tanks, the drop-off |
| A minigame job taken on the board (`missions/engine.js` `guide`) | The tracker's step points at the minigame's start (a step of the job's own `objectives` with no target is pointed there); the player's purple waypoint is never set or moved |
