# Shared guards online (lane A-guardsnet)

Owner's ask (Dec 22): island guards and house guards the same for everyone in an online world. Before this, Kingfisher's
free-roam guards (`isles/guard-live.js`) and an owned guarded home's guards (`house-guards-live.js`) ran separately in
each player's game: two players at the same place each met their own guards, and the island's boats and helicopter were
local too. Sea-job guards were already the job leader's (unchanged).

Branch `a/guards-net`. Gate `npm run check:guardsnet` (in `check:all`).

## What players see

- **Kingfisher Island.** The first player near the island runs its guards; everyone else near sees the same ten
  guards walking the same rounds, the same searchlights sweeping, the same bodies. "PRIVATE ISLAND · LEAVE NOW (5)"
  shows on the screen of whoever was spotted ("THEY LET YOU GO" / "THEY'RE SHOOTING" likewise), not on everyone's.
  Anyone's shot or punch counts: a kill is a kill in every game, a wound makes the guard shout and radio it in. The
  alarm, the two boats and the helicopter are the same for everyone (anyone can shoot them), and the guards, boats and
  helicopter fire at whoever is nearest. "A GUARD FOUND A BODY", "RADIO MAST CUT" and "KINGFISHER ALARM" show for all.
- **A guarded home.** The home's owner, when they're there, runs its guards; otherwise the first player to arrive.
  Each player's own standing applies: friendly to the owner and the owner's friends, a 5 s "PRIVATE PROPERTY · LEAVE
  NOW" to each stranger on the property (on their own screen), fire at whoever stayed or shot, a raider shot on sight.
  Everyone sees the same guards (outside, and inside the home's room), the same dead, and their shots count.
- **Hand-over.** The player running a group leaving (out of range, leaving the world or going quiet 2.5 s) or the
  home's owner arriving: the next player carries on from the last state they were sent. Guards stay where they were
  with their health, the dead stay dead, the alarm and its countdown carry on, the boats and the helicopter carry on
  from where they were. The old owner keeps their guards until the new owner's first state arrives, so there's no gap
  and never two sets.
- Offline, or alone in the world: exactly as before (`solo`).

## How it works

| Part | What |
|---|---|
| `guards-net.js` | The shared layer. `gnRole(group, near, { prio, flags })` every frame from a group's code → `solo` / `own` / `view` / `wait` / `off`. `gnAdopt` (the state to start from after taking over), `gnSnap` (a viewer's latest state from the owner), `gnPeers` (the other players near, as targets: position, foot, crouched, alive, their flags), `gnPublish` (owner → each player near, `GN.hz` a second, only while someone is), `gnHit` (a guard's hit on another player), `gnShow` / `gnShowVehicles` (a viewer's rigs and drawn vehicles), `gnAnnounce` (my "I'm near" list into my state), row helpers (`guardRow`, `viewRows`, `lookCode` / `lookOf`). |
| Who runs it | Each player near a group puts `gd: [[group, flags, seconds near]]` in their state (`31-online-sync.js` netTick's gate, before the 32.4 diet; flags bit 0 "I run it", bits 1-2 priority, bits 3+ the group's own). Everyone ranks the players near the same way: priority (a home's owner 1), then "runs it now" (sticky), then who came first (seconds near; within 1.5 s counts as equal), then the lower id. First runs it. A player who just came near waits `GN.grace` (0.5 s) to hear who's already there. Two who started at once: the lower id keeps it, the other hands over. |
| Messages | `gs` (direct, owner → each player near): `{ k: "gs", g: group, s: state }`. `gdh` (direct, owner → a player): a guard's hit `{ d, x, z }`, applied with `mgHurt` in their game. Viewers' hits on guards are the existing `cophit` (to the owner, by ped index) and on the boats / helicopter the existing `copcar` (by `netId`). Handlers: `23-online.js` `DIRECT_HANDLERS` (registered on first use). |
| Rows | A guard: `[post, ped, x dm, z dm, y dm, heading cs, speed dm/s, flags, hp, look, waypoint]`; flags 1 down, 2 hostile, 4 aiming, 8 dead and gone, 16-112 shot counter, 128 heavy (house). |
| Kingfisher (`isles/guard-live.js`) | Group `kf`. The state: `p` rows, `a` alarm (0 idle, 1 radio call, 2 alarm), `c` the call's tenths left, `m` meter %, `mc` mast cut, `b` bodies found (a counter), `w` each other player's warning `[pid, st, seq]` (st 1-5 seconds left, 6 let go, 7 shooting), `r` the boats and helicopter `[netId, kind, x, y, z, heading, wreck, rotor]`, `rl` leaving, `th` the searchlights' headings. The owner's watch targets me and `gnPeers("kf")`; each target has its own warning (`FR.tw`; mine stays in FR's own fields). The response (`RESP.peers`) chases and shoots the nearest of them. `adoptKf`: positions, waypoints, health, deaths (released peds: gone), hostility, mast, alarm (`setAlarmRemaining`), warnings; the response from `r` (`startIsleResponse(..., { at })`). A viewer: `viewKf` (rigs, vehicles, lights, flashes). |
| Guarded homes (`house-guards-live.js`) | Group `h:<home id>`, priority 1 for the home's owner (`row.mine`), flags friendly 1, raider 2, inside 4 (each player's own view: `friendlyTo`, `LV.raid`, `LV.inside`). `runGuards`: targets me + `gnPeers`; outside guards while anyone's outside, inside guards while anyone's inside; `stepHouseGuards` gets each stranger as an actor (each gets its own warning; `LV.tw` for the others); a hit's author from `p.mgBy` (a viewer's `cophit`); `t.hostile` per target; `guardStep` fights the nearest hostile target on its side of the door. The state: `lv`, `p` rows, `t` trespassers `[pid, st, seq, engaged, warned ds, camera]`, `ho`. `adoptHouse`: guards' health / deaths / alerted, trespassers, positions (`LV.adoptRows`, used by `spawnGroup`). A viewer: `viewHouse` (rigs, flashes, and its own `LV.onEvent` camera / alarm calls so raid-live reports its own trespass). |
| Rendering | `mg-npc.js` `enemyView(opts)`: the activities' host-enemy view made into a factory (the default instance keeps `showHostEnemies` etc. as before). Shared guards use their own instance per group: `shots` (flash + tracer per shot), `hostileBit` (a stand-in counts as a threat only once hostile), `proxy: { noCrime, guardNet }`. `18-combat-core.js` / `19-melee-npc.js`: hitting a `noCrime` stand-in isn't "attacking an officer" (no stars). |

Tuning: `GN` in guards-net.js (`hz` 5, `stale` 2.5 s, `grace` 0.5 s, `keep` 10 s, `viewR` 600 m).

## Network (check:guardsnet, 50 ms + 30 ms jitter)

- Nobody else near: nothing sent. The "I'm near" note: 17 bytes in the state, only while near a group.
- Kingfisher, one other player near: 5.0 states a second, ~515 bytes each (bound 1,400): ~2.5 KB/s to that player.
- A home (2-8 guards): smaller.

## Frame cost

- Real-time headless clients: Kingfisher's step ~123 µs a frame running it alone and ~125 µs running it for two (the
  sharing costs ~2 µs; the 15 µs in check:isleguards is a hot loop). Drawing another player's guards ~33-47 µs a frame.
- Far from every group: one `gnRole` call a frame per kind (a map lookup), nothing else.

## Checks (`check:guardsnet`)

Two real clients (`scripts/guards-net-client.mjs`) on the real room server (worker/index.js) over WebSockets with lag:
Kingfisher alone (nothing sent); the second near (same 10 guards, within 3 m; stand-ins; rate and size); a warning on
the second player's screen and "let go"; their kill counts in both games; their wound → the radio call → the alarm,
boats and helicopter for both; guards' hits land in the second player's game; the first sails off → hand-over with the
same guards where they were (≤ 6 m), dead still dead, the alarm and the boats where they were; nothing left in the
first game; nothing sent with nobody near; the first back sees the second's; the second leaves the world → back to the
first. A guarded home: the first out front runs it; the second sees the same two door guards; the second on the lawn is
warned on their screen (not the first), then fired on and hit; their shot kills a door guard in both games; the home's
owner arriving takes it over (dead still dead, none doubled); the owner leaving hands it back.

## Not done / next

- A guard's hit on another player lands as a plain bullet hit in their game (`mgHurt`); no knock-back or blood on the
  owner's screen beyond the tracer.
- Sea-job guards stay the job leader's (as before). A player in a Kingfisher job and another free-roaming near the
  island still run separate guards (the job holds the island in the job's game only).
- A viewer's grenades don't hurt shared guards (grenades skip non-player stand-ins, like the activities' enemies).
- Inside guards run by someone outside the home walk the room's walls only once that player's game has built the room
  (it's built when anyone near is inside).
- check:guardsnet runs in real time (~50 s, two processes); its waits are generous for GitHub's machines.
