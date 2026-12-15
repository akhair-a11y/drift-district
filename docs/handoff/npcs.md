# R24 street people: player bodies, holsters, fight or flight (B-npcs)

Sir asked: "give npcs the playable character bodies. male and female randomised and randomised clothing but simple
stuff dont deck them out, npcs with guns should carry visible holster. npcs should have fight or flight response
favouring fight more often. npcs will run faster when shot at and try to run to cover".

## Files
- `src/game/npc-crowd.js`: bodies. The nearest `CROWD.rigs` (10) street people within `CROWD.near` (40 m, kept to
  48 m) are drawn on the player rig (`makeHuman` + `applyLook`), so Settings > Character model (classic, new, BASE)
  applies to them. A fixed pool of rigs is handed from person to person; nobody else changes (box people,
  08-peds.js). Box parts of a rigged person are hidden after `renderPeds`. Looks come from a pool of 24 plain looks
  (tee, polo, shirt, hoodie, jeans, joggers, shorts, trainers; BASE: casual/sport/work suits, plain shoes, at most
  one extra), each person in their own colours. Cops get a uniform look. About 1 in 11 carry a handgun (the game's own roll when a person appears) (pistol, revolver or
  smg) in the right thigh holster (`holsters.js updateCarry`), drawn over 0.32 s when they fight or aim.
- `src/game/npc-fof.js`: fight or flight. `FOF` holds every number (fight 0.66 when shot at, sprint 7.2 m/s, near
  miss 3.2 m...). New ped state `"cover"`: run to a spot a wall, a tall prop or a stopped car hides from the
  shooter, crouch, wait; armed fighters peek and shoot back (npcFire), unarmed fighters charge when you come close.
- Hooks: `18-combat-core.js` provoke() and shotsHeard() ask npc-fof first; `23-online.js` peerState passes a
  friend's shot to `fofNetShot`; `35c-step-world.js` calls `updateCrowd` after `updatePeds` and `renderCrowd`
  after `renderPeds`.
- Check: `npm run check:npccrowd` (scripts/check-npc-crowd.mjs).

## Online
Street people are local to each player (08-peds.js never synced them), so each friend sees their own crowd. A
friend's gunfire still makes your crowd react (fofNetShot).

## Next
- When the mocap gait (B-gait, gait.js) lands it applies to the street bodies with no change here (same exports).
- New ped states (A-qa s20-peds: sit, chat...) stay box people until added to `RIG_STATES` with a pose.

## With stage 20.1 (ped-life.js)
- Street bodies stay on during everyday life: walking to and from a bench or bus stop, sitting (p.sitB eases the
  hips down, thighs forward, shins hanging), standing about (phone, browsing, chatting, gawking, taking in the view,
  the same arm poses the box people use) and scuffles (the brawl guard and punches). check:npccrowd section 6.
- Dressing and posing bodies runs on its own random stream (ownDice in npc-crowd.js), and whether someone is armed is
  the game's own roll from respawnPed, so the crowd changes the shared seeded Math.random as little as it can. Three.js
  object ids still draw from it (THREE.generateUUID), so seed-sensitive checks can shift: see BUGS B18.
