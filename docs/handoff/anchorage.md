# Stage 41.9 ship jobs

C-anchorage on c/online-41-9. Run check:anchorage, check:seachain, check:saltpan.
These are staged definitions and headless gameplay logic, outside the live registry.

- Use prepareShip with trusted roster, time, random source, token and cooldowns.
  Apply tagIntel, completePrep and choosePlan in sea-chain.js. Start shipFinale
  with the snapshot returned by the anchorage manager's setHeistActive.
- View is per player. Do not send the entire run or manifest to the crew.
  Interact uses validated positions and time. The manifest row index is the
  first letter of its code (A, B or C). The yacht relay and casino cards allow
  one second between presses. The barge requires a bridge defender and crane operator.
- For disconnects call departed after the crew reconnect grace period. Support
  takes over first, with slower solo operation if only one person remains.
- Before activation connect authoritative mission state, registered prep events,
  guard waves and alarms, moving casino coordinates, real escape craft checks and
  one-time server settlement. Result is a preview, never use it from a client.
  Ranges apply to the base prize. Optional loot adds 2000 before scouting.
  No economy, spawn or frame-loop changes on this branch.

## 41.10

Run check:offshore. Saltpan uses the built rig points. Westwater follows
CHANNELS.cut at 2.5 m/s. Both consume server-observed crew snapshots. The
host must verify who boarded, defended, blocked patrols or landed a craft.
Both use the scene-specific entry and escape types from the stage file.
Connect these to real vehicle/guard events, role handovers, crew settlement,
and the 41.12 performance pass before activating. No live route is registered.

## 41.11

Kingfisher has all three prep transitions, night-only blackout, tower overwatch,
paired vault switches and two crew exits. See check:kingfisherjob. Timed inputs
come from host observations. The heist scripts in 41.9-11 are unregistered.
All three isolated scenario checks passed locally. Entry exceeded 45 ms in
the smoke suite and passed separately (35.3 ms worst). Check latest CI, sync
main, then integrate behind the mission gate. 41.12 still needs 41.8 and live
actor, server, vessel and mission integration for meaningful frame measurements.
