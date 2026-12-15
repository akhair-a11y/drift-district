# Battle axe (R22, lane B-axe)

Sir asked for "a fun large axe": big swings that hurt and push people back (not too far), a tumble like bailing out of a
running car (and that tumble toned down for both), and a faint glow. Every part comes from free CC0 assets (see
`assets/models/CREDITS-axe.md`).

## Where it lives
- `src/game/axe.js`: tuning (`AXE`, `AXE_ATK`, `AXE_COOL`), the model (`buildAxeModel`), the pose (`poseAxe`, carry on
  the shoulder, swing from the retargeted slash clip, second hand on the handle), glow, sounds (`axeSound`), and the
  shove (`axeShoveVel`).
- `src/game/models/axe.js`, `axe-anim.js`, `axe-sfx.js`: baked data. Rebuild with the scripts in `tools/axe/`.
- `18-combat-core.js`: WEAPONS row `axe` (index 9, melee), `buildWeapon` hands off to `buildAxeModel`, not owned at start.
- `19-melee-npc.js`: `ATK.axe`, axe kind in `startMelee`, knockdown + shove on peds, hit and whoosh sounds, cooldown,
  `rg: 1` in the pvp message.
- `23-online.js`: a `pvp` message with `rg` puts you in the bail tumble (`startTumble`) pushed away from the swinger.
- `31-online-sync.js`: peers holding the axe get the same carry/swing pose.
- `35b-step-people.js`: `poseAxe` for you; interim auto-equip when the axe is taken from the store.
- `16-onfoot-falls.js`: `TUMBLE` values. Bail tumble softer for cars and axe (carry 0.92 to 0.84, shove 2.4 to 2.1,
  more friction, slower spin, less flail, up sooner).
- `handed.js`: axe two-handed, weight 0.975 (OK'd by B-weapons).

## Open
- Hold-only (no slot, drop with B) comes from B-weapons' `HELD_ONLY` list in `holsters.js`; `carryOrder`/`slotKey`
  left to them.
- No HUD icon yet: `config.js weaponIcon` is B-chars' file.
- Deathmatch loadout does not include the axe (B-dm's `mg-deathmatch.js`).

## Checks
- `npm run check:axe` (in check:all): store, auto-equip, model and glow, a swing that floors and shoves a ped, online
  tumble send/receive and peer pose, tumble values.
- `node scripts/axe-shot.mjs` renders `axe-sheet.png` (carry and swing, side/front/top) for a look check.
