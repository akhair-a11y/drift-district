// Every parked car in the city, in one list (src/game/24-parked.js draws and wakes them).
// To move, add or remove parked cars (the stage 27 map makeover), change where addParkSpot() is called:
//   curb cars  - 24-parked.js init(), from the curbside props of 02-city-build.js (they keep the prop's collider)
//   lot cars   - city-designs.js lotCar() (car parks, garages, the dealership, decks; their own collider)
// A spot: { id, x, z, y (deck height, 0 on the street), heading (radians: 0 faces +z, like a vehicle's heading),
//           col (paint), kind ("curb" | "lot"), c (its static collider, switched off while a real car stands there),
//           type (traffic type name, picked in 24-parked.js when not given) }
// Spot ids are their order in this list: the city is built the same way in every game, so ids match online.
export const PARK_SPOTS = [];
export function addParkSpot(s) {
  s.id = PARK_SPOTS.length;
  PARK_SPOTS.push(s);
  return s;
}
// an explosion or a hard hit nearby turns the parked cars around it into real ones first (24-parked.js sets this,
// 10-damage-explosions.js calls it), so they can be blown up, pushed and set off in a chain
export const parkHooks = { wake: null };
