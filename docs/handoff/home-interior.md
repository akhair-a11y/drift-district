# 34.2 private interiors, branch preparation

C-homes, c/homes-34-2. No import into gameplay until 34.1. No client ownership decisions.
Home geometry uses the shared interior kit in local coordinates. Add the active group
to the private scene only. The action points are in metres from the room origin.
Dispose on exit. The materials are shared and only the meshes belong to this room.

Run npm run check:homes. Five rooms, 10-11 merged meshes each. Headless player
clearance from exit to every action, ten private apartment copies, scoped invitations,
owner disconnect and resource cleanup tested with an in-memory mock. No visual pass.

Before release, adapt the synchronous admission interface to confirmed network events
and the real property IDs. Keep owner checks, invitation grants and revocations on
the Worker. Hook visibility, entry/exit, collision, police and PvP into the city and
test with multiple clients. The safe flag alone cannot enforce safety. Combine the
34.1 property tests into check:homes before the stage gate. Hold on branch until ready.

## Mounted in the game (A-mountaudit, Dec 22)

`src/game/safe-homes.js` builds the motel room and each apartment with `buildHome` the first time you go in, 1000 m + 14 m per home above its door (the guarded homes use 700 m +), with colliders and decks; the room is hidden when you leave. Gate `check:mounts`; the whole audit is `docs/handoff/mount-audit.md`.
