# Crew rules for every job (A-crewmg2, Dec 22)

Follow-up to `crew-mg.md`: the host hand-over, carried loot and the guards' roles for the jobs that still had the old
rule ("HOST LEFT", the job fails). Branch `a/crew-mg2`. Gate: `npm run check:crewmg2` (`scripts/check-crewmg2.mjs`).
The per-job table is in `crew-mg.md` ("Which rule each crew job follows").

## What players see

- **The leader's game leaves mid-run, any job** (armored trucks, the jewelry shop, the bank, contracts, exports, store
  holdups, hostage rescues, the convoy ambush, the base raid, lab raids, turf wars, heist preps, smuggling, cargo
  drops): after 2.5 s the next member still in hosts it ("THE LEADER LEFT · YOU LEAD THE JOB NOW") and the job goes on
  from the last state the old host sent. The enemies stand where they stood (guards at their posts stay posted, a
  stopped truck's guards, the contract's target goes on with its walk, or its run), vehicles the old host drove for the
  job become this game's (the truck, the convoy's van and escorts: the copies everyone sees become the real ones), the
  clocks carry on (the truck's drop, the convoy's lockup, the police timer, the execution clock, the breather).
  Signed in, the new host takes the lead on the server and its finish pays the players still in, once.
- **Smuggling and cargo drops** (the cargo was in the leader's boat or helicopter): the cargo passes on. At the helm
  of a boat of your own (flying a helicopter of your own): the crates are in yours (the crate on the hook hangs under
  yours). Otherwise the old leader's boat stays where it was with the cargo aboard (the helicopter is set down below
  where it was, the crate still on its hook) as a job vehicle of yours: you're seated if you were right there (riding
  along), else you have 60 s more to get to it. The patrol boats start again on their rings.
- **Heist preps**: steal, the vehicle stays where it was (the old leader's ride is left for the crew); grab, the case a
  leaver carried drops where they were (as before), the minders stand where they stood; scout, the photos so far.
- **Exports**: the order's car goes with whoever had it when they leave: "THE CAR WENT WITH THEM · FIND ANOTHER".
- **Base raid**: a tank that left with its driver: the usual 45 s to take another from the yard.
- **Carried loot isn't lost**: a member who leaves (or whose game drops), or is out for good, with something on them
  drops it where they were last seen: "<NAME> IS DOWN · 2 BAGS DROPPED · PICK THEM UP". It shows as a bag on the ground
  and on the tracker ("Dropped bags", "Dropped product", "Dropped valuables", "Dropped loot"); any crew member takes it
  with E (0.6 s; all of it, within what one player can carry: "TOO HEAVY" otherwise). Armored trucks (bags), the
  jewelry shop and the bank (cash and weight), lab raids (product), house robberies (valuables), the Meridian Job and
  the heist finales (a bag drops where its carrier was; walk over it, as in the vault). While something lies dropped the
  job waits for it: the robbery and the truck aren't won (and the truck isn't lost with no bags left in it), the shop
  or lab isn't "empty"; the leader can still call it (ENTER) and leave it, and the shop still ends when the police
  get there. Where nobody knows where they were: the truck's bags go
  back in the truck, the robbery's valuables back where they were taken, the shop's and lab's loot at the door.
- **Sea jobs**: after a hand-over the guards keep their roles. The watch (Kingfisher's posts, towers and searchlights,
  the ships' deck patrols, Gull Rock's lookouts, the rival boat's lookouts) goes back on the same posts, hostile or not
  as they were; the ones down there are down here too (their bodies where they fell, for the patrols to find); a cut
  radio mast stays cut; the smugglers' skiff crew ride the foe boat again; the rival divers stay divers.
- **A returning old host** (its game went quiet, the crew moved on: "YOUR GAME WENT QUIET · <NAME> LEADS THE JOB NOW"):
  its enemies go (the new host's game runs them; it now sees the new host's), the vehicles it drove for the job become
  copies (the truck, the convoy), its patrols and job boat / helicopter go (smuggling, cargo), its watch ends (sea jobs).

## The server

No change. Money is as before: the server pays a run once, splits it among the players still in, caps the loot; the
dropped loot only moves between players inside the run (the host's state), never past the job's caps.

## The game

- `activity.js`: `ctx.spotOf(id)`: where each member was last seen in the run (`trackSpots`, every frame of a crew
  job's run; their car's place if driving), kept after they leave.
- `missions/crew-run.js`: `DROP`, `spotOf`, `dropLoot` (into the shared state's `S.dr`), `dropNear`, `sweepCarried`
  (every member gone or out for good who still carries something; the host too when out for good), `dropMarks`,
  `dropKey`, `showDrops` / `hideDrops` (a bag mesh per drop), `yieldSquads`.
- `missions/rescue.js`: `adoptPosts(ctx, rows, y0, opts)`: guards at their posts back at the old host's rows.
- Each job: `adoptHost(ctx, last)` and `yieldHost(ctx)` (armored-truck.js, jewelry-bank.js, assassination.js,
  export.js, holdup.js, hostage.js, convoy.js, base-raid.js, lab-raid.js, turf.js, heist-prep.js, smuggle.js,
  cargo-drop.js; `yieldHost` also on robbery.js, rescue.js (prison break), sea-jobs.js, mg-heist.js finales,
  mg-holdout.js). Their `hostNet` sends what a new host needs that it didn't before: the truck's `dr`; the shop's and
  lab's `wrap`, `dr` (and the lab's first gunmen count `n0`); the holdup's `fa` (the clerk's shotgun moment); the
  prep's vehicle `vp`; the smuggling boat `b` (place, heading, health) and `dmg`; the cargo helicopter `b`; the sea
  job's `er` (each guard's role: `["w", post, hostile]`, `["b", x, z]` on the foe boat, `["d"]` diver, `["r"]` rival,
  `0`), `wx` (the watch is out), `wm` (the mast is cut).
- `mg-heist.js`: a dropped bag is `[x, y, z]` in its slot of `S.bags` (`dropped`, `loose`, `carried`, `bagAt`,
  `dropBags`).
- `sea-jobs.js`: `adoptWatch` (a new `createWatch` with the old posts' guards placed, hostile, killed; uses
  `isles/isle-guards.js` `placeGuard` / `killGuard`), `rolesNet`.

## Checks

`npm run check:crewmg2`: for every job above, the leader's state to a friend, the leader's game leaves, the friend's
game hosts it from that state (enemies where they stood) and plays it to a win with its loot measured once (the preps:
no loot, a flat fee); smuggling and cargo drops after loading / hooking (the cargo in the old leader's boat /
helicopter, left for the new host); dropped loot for the truck, the shop, a lab, a house and the Meridian Job (dropped
where the leaver was, picked up by me); Gull Rock and Kingfisher before and after the alarm (the same watch posts,
hostile or not; the skiff's crew on the boat); a returning old host gives way (the truck, a hostage rescue); signed in,
a holdup taken over pays once (and the old leader's token or a repeat can't finish).

## Not done

- The bounty board keeps its own rule (each player runs their own target; no shared host side to hand over).
- A dropped pickup is a plain bag mesh for every job (no per-job model).
- The smuggling patrols start again on their rings after a hand-over (their chase isn't carried over).
- The leader's lead on the server and the run's host can still differ for up to 45 s when the leader's game goes quiet
  without leaving the run (crew-mg).
