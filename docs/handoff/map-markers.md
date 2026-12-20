# Map markers (R82, A-map)

Owner ask (Dec 20): the full map and GPS search show only places where you can do something.

- `src/game/gps.js`: every named place has a `use` (see `USES`) or none. `gpsPlaces()` is still the full list
  (routes, checks, `scripts/world-inventory.mjs`); `mapPlaces()` is what the full map pins, labels and searches.
- Uses come from game data: minigames (`actGpsPlaces`), gun shops (`GUNSHOPS`), helicopters on pads (`HELIPADS[].v`),
  roof lifts (`LIFTS`), boats (`BOAT_SPOTS`, one place per dock in `DOCKS` plus the pier and the marina), tank yard
  bays (`YARD.bays`), stunt ramps (`JUMP_SITES` with 3+ ramps, `jumpsAt`). Race HQ, Ayan Autos, the clothes store,
  the respray and the arena are core systems.
- No use (kept in the world, off the map): police stations, waterfront food counters, old landmarks, plain sites
  (stadium, spire, observatory ...), lake shores, duplicates of a minigame's own marker (casino site, bank site).
- A new playable thing at a site gets its marker back by adding its rule to `siteUse` (or an activity's own place).
- Gate: `npm run check:mapuses` checks each marker against the game itself and prints the kept and left-off lists.
- The minimap only ever drew minigame starts and the race ring; it is unchanged.
