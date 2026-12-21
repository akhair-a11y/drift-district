# 34.4 Guarded property signs, owner pins and purchases (finished)

Built by C-signs (Codex, `c/online-34-4` b71711a: the sign boards, the two-press purchase, the map pins, the property
line, check:homes' sign tests) and finished by A-signs (Claude A, `a/takeover-34-4`, Dec 21: merged onto the online
main, own-home marking, stage 39 property lines that work without the server, job map icons in `gps.js`).

## What players see
- **Signed in, new map:** a board by the door of each of the 11 guarded homes (6 houses, 3 villas, 2 mansions), drawn
  only within 55 m. `FOR SALE` with the list price and `[ E ] VIEW PURCHASE`, or `PRIVATE RESIDENCE` with the owner's
  name, or `YOUR HOME` on your own.
- **Buying:** on foot within 3.5 m of a FOR SALE board, E shows "Press E again to buy <home> for $<price>"; a second E
  within 5 s sends `/api/home/buy`. Walking away cancels. The Worker decides everything (price, Bank then Cash, the
  2-guarded-homes limit, first come first served through the unique index); the board shows "Purchased <home>" or
  the server's refusal and re-reads the list. E at your own board says "Your home: <home>" and asks nothing.
- **Map and GPS:** pins under Homes: "For sale $X", the owner's name, or "Yours". Search "guarded property", the name
  or an owner. The list refreshes on purchase or refusal, else once a minute (reopen the map to see it).
- **Guests and the old map:** no boards, no pins, no requests (guest play unchanged).

## For other stages
- `guardedLine(id)` -> `{ contains(x, z) }` (the plot's rectangle) and `guardArea(id)` -> `{ center, propertyRadius }`
  (the circle round the plot's corners, what `house-guards.js` `createHouseGuardSystem` takes). Both come from the map's
  own plots (`property-data.js` `doorOf`), so they work for guests and before the first server answer; null / undefined
  for safe homes. Stage 39's guards and raids still check rights on the server.
- `homePins()` (gps.js reads it), `useSign(say)` (E handler, `33-input-handlers.js`), `updateSigns(...)` (per frame,
  `35c-step-world.js`, throttled to 5 times a second).
- Interior entry (34.2/34.3), raids (39.3) and income (39.2, `house-income.md`) are separate work.

## Checks
`check:homes` (directory with a mock server: confirmation, a competing buyer, double presses, owner pins, own home,
sign-out; then the real city with a mock signed-in catalogue: all 11 boards reachable, GPS search, guest cleanup),
`check:property` (the real Worker), `check:jobmap` (guardArea / guardedLine for all 11), `check:gps`, `check:mapuses`
(knows the `home` use: a guarded home's door).
