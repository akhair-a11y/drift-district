# Crew rules inside the jobs (A-crewmg, Dec 22)

Follow-up to 37.7 / 37.8 (`mission-join.md`, `crew-rules.md`): the crew rules now hold inside the jobs' own runs, not
only around them. Branch `a/crew-mg`. Gate: `npm run check:crewmg` (`scripts/check-crewmg.mjs`).

## What players see

- **The tracker's crew line.** During a crew job's run (a job's minigame with 2+ players), under the job's own title:
  `CREW 2/3 · YOU LEAD · SAM DOWN 22s · KAI OUT · JO GONE` (who leads the run, who is in, downed and waiting for a
  revive with their clock, out for good, gone). The job's own steps stay as they were.
- **The leader goes down for good:** the job carries on for the rest. It fails only when every member is out (or
  time runs out, or the job's own loss: the loot gone, the target escaped, ...). If the crew finishes it, the run ends
  as won for everyone in it, a member who went down for good included (they share the pay).
- **The leader's game leaves the run** (quits, crashes, loses the connection): after 2.5 s the next member still in the
  run (in the run's order, one not out for good first) hosts it: "THE LEADER LEFT · YOU LEAD THE JOB NOW" (the others:
  "... <NAME> LEADS THE JOB NOW"). The run goes on from the last state the old host sent: what's taken, the alarm, the
  bags, the wave, the client, the enemies where they stood. Signed in, the new host also takes the lead on the server
  and its finish pays the players still in, once. If the old host's game comes back, it sees the run moved on and gives
  way ("YOUR GAME WENT QUIET · <NAME> LEADS THE JOB NOW").
- **A partner drops or is down for good on a two-role job:** the one left does both halves at the solo pace (the sea
  jobs: "YOUR PARTNER'S OUT · YOU DO BOTH JOBS NOW (SLOWER)", the tracker shows both roles' steps; the heist finales:
  both keycards within 15 s, the drill at 55%).
- **Revive across the crew line:** players picked from nearby on the crew picker (not in the R60 crew) revive and are
  revived like crew during the job (hold J, 30 s window on a crew job). A downed player in any crew job's run stays in
  it while they wait (before: only on crew-flow jobs).

## The server (worker/missions.js; no new table, no migration)

- `/api/mission/fail { token, mtoken, handover: true }`: the leader leaves a launched job that a member is still in:
  the leader is out (`left`, no share), the job keeps running, the lead is open. Without `handover`, while gathering,
  or with nobody else in: the job fails as before. The last one in leaving a job whose leader left fails it.
- `/api/mission/lead { token }`: a member still in takes the lead when it is open: nobody holds it, or the leader's
  game hasn't been heard for `CREW_MISSION_RULES.leadHandoverMs` (45 s; the leader's pings and status calls keep it
  fresh, any job). Answer: a new mission token (shown once, to the new leader), the same ref, clock, roster and split.
  The old token's hash is gone, so it can't finish, launch, invite or set the split; a quiet old leader is `dropped`
  (no share). Refused while gathering, when someone holds the lead ("<name> still leads the job"), or for the leader.
- Every leader call checks the member row too (`status = 'leader'`), not just `leader_id`.
- `status` / `ping`: `active.leadOpen`. Log kinds `lead_left`, `lead_handover` (no token in the log).
- Money: unchanged rules. Finish pays the players still in (leader + accepted) once; a member who left or was dropped
  gets nothing; the crew bonus counts the players still in.

## The game

- `src/game/missions/crew-run.js` (new): `crewDown(ctx)`, `soloNow(ctx)`, `successorOf`, `crewLineOf`, `adoptSquad`
  (the new host's enemies from the old host's squadNet rows), `hostCopy`, `CREW_RUN` (`handoverS` 2.5, `lineEvery`).
- `activity.js`: `ctx.crewJob`, `ctx.crewIn`, `ctx.crewOut()`, `ctx.soloNow`; on a crew job a member who left the run
  counts as gone; the host hand-over (`def.adoptHost(ctx, lastHostState)`, `params.hv` so a returning host gives way,
  `def.yieldHost` if a job wants to tidy then); `def.hostWhileOut` (the host out for good keeps stepping a job whose
  host side is in `step`); the crew's win (`crewWon`: someone finished it and the job's `result` says won);
  `jobEnd(..., { left, crewOn })` so a leader leaving a job that can change hosts hands the lead over; the crew line.
- `missions/engine.js`: `stepDown()`, `claimLead()`; the bridge's `takeLead(def, ctx)` (asks every 3 s until the server
  opens the lead) and `end(..., how)` (waits for the claim; a leader leaving with the crew on steps down).
- `crew-rescue.js`: job mates (`jobMates()`: my crew job's run members not in my crew) on `jobHp` direct messages
  (registered on `23-online.js` `DIRECT_HANDLERS`, sent at the crew health pace); a helper or casualty in my own run
  counts (before, anyone in an activity was skipped, so revives inside a run never matched).
- `23-online.js`: the crew health message takes a downed clock up to 60 s (the crew job window is 30 s; it stopped
  at 20).
- `objectives.js`: `objCrew(line)` (state `crew`, the panel's line under the title). `job-steps.js`: `jobRetrack(ctx)`.
- `mission-invites.js`: the 30 s window and "stay in the run while downed" for any crew job's run; the background tab
  heartbeat also while leading any job (every 20 s).

## Which rule each crew job follows

Columns: **Down** = how the job ends when people go down; **Host** = when the leader's game leaves mid-run;
**Halves** = two-role parts with a partner gone.

| Jobs (activity file) | Down | Host | Halves |
| --- | --- | --- | --- |
| House robberies, 25 houses `rob-*` (robbery.js) | whole crew (crewDown) | hand-over: state + guards | none (anyone does any step) |
| Sea heists: Gull Rock, Deep Ledger, Anchorage, Iron Tide, Lucky Current, Saltpan Rig, Westwater Cut, Kingfisher (sea-jobs.js) | whole crew (the host counts active members; runs while the host is out: hostWhileOut) | hand-over: state + guards (Kingfisher's island watch and the 41.8 foe boat crews come back as plain guards) | one does both roles, solo pace, tracker shows both |
| The Meridian Job `heist` (mg-heist.js) | whole crew ("EVERYONE'S OUT", host tick runs while out) | hand-over: state | none (roles are perks) |
| Heist finales `vault-meridian`, `dock-consignment` (mg-heist.js) | whole crew | hand-over: state + guards (half-turned keycards start again) | keycards: one turns both within 15 s, drill at 55% |
| Prison break (rescue.js) | whole crew (crewDown) | hand-over: state + officers | none |
| Last Stand `holdout` / endless (mg-holdout.js) | whole crew (living targets) | hand-over: wave, clock, hold bar, enemies | none |
| Armored trucks `truck-*` (armored-truck.js) | whole crew (crewDown) | old rule: HOST LEFT for the others | none |
| Jewelry shop, bank branch (jewelry-bank.js) | whole crew (crewDown) | old rule | none |
| Contracts `hit-*` (assassination.js) | whole crew (crewDown) | old rule | none |
| Exports `export-*` (export.js) | whole crew (crewDown) | old rule | none |
| Store holdups `hold-*` (holdup.js) | whole crew (crewDown) | old rule | none |
| Hostage rescues (hostage.js), convoy ambush (convoy.js), base raid (base-raid.js) | whole crew (crewDown) | old rule | none |
| Lab raids `lab-*` (lab-raid.js) | whole crew (crewDown) | old rule | none |
| Turf wars `turf-*` (turf.js) | whole crew (living targets) | old rule | none |
| Bounty board (mg-bounty.js) | each player's own run; the host's tick keeps going | old rule | none |
| Heist preps `prep-*` (heist-prep.js) | whole crew (alive members) | old rule | none |
| Boat smuggling `smuggle-*`, cargo drops `cargo-*` (smuggle.js, cargo-drop.js) | leader-carried: the cargo is in the leader's boat / helicopter, so the leader out ends it | old rule | none |
| Courier, getaway (courier.js, side-jobs.js) | solo jobs (crew 1) | - | - |

"Old rule": the job has no `adoptHost` yet; when the leader's game leaves, the others' runs end ("HOST LEFT"), the
leader's leaving fails the job (no pay, no cooldown), as before. Every crew job (any row) gets the crew line, the
revive for job mates, the 30 s window and the crew's win for a member who went down.

## Adding the hand-over to another job

Give the activity `adoptHost(ctx, last)`: rebuild `ctx.data`'s host side from `last` (what its `hostNet` sent; drop
the enemies' rows and respawn them with `adoptSquad`), as robbery.js `adoptRobbery`, rescue.js prison break or
mg-holdout.js do. Use `crewDown(ctx)` (not `ctx.done === 2`) for "the job is lost when we're all down". If its host side
lives in `step`, set `hostWhileOut: true`. Add the job to `check:crewmg`'s hand-over list.

## Not done

- Hand-over (`adoptHost`) for the "old rule" rows above; smuggling and cargo drops stay leader-carried.
- A run's host that went quiet and came back gives way, but its own enemies (if any) stand still until the run ends
  (no job has `yieldHost` yet).
- Carried loot (heist bags, robbery valuables) of a player who leaves or is out is lost, as before.
- The leader's lead on the server and the run's host can differ for up to 45 s when the leader's game goes quiet
  without leaving the run (the new host keeps asking; the server opens the lead after 45 s).
