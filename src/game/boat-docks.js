// Stage 28.2: where boats live. The docks are built by world-places.js (buildDocks, with the same kit as the other
// places); this file is their data and what the building leaves behind for the rest of the game:
//   DOCKS       the new docks (each in its own frame like a site: x, z the centre, w across, d from the shore end to
//               the far end, face the side the shore is on)
//   BOAT_SPOTS  where each drivable boat waits (world x, z, heading, kind), filled while the docks, the pier and the
//               marina are built; boat.js puts a boat on each one and sends it back there when it's left far away
//   LADDERS     ladders up out of the water (world x, z of the ladder's foot on the water side, h the way you face
//               climbing it, top the deck height): swim.js climbs them on SPACE
// Old map: none of it is built.
export const DOCKS = [
  // Mirror Lake's marina: a jetty out from the lake path on the south shore, a T head with two boats
  { id: "lakemarina", name: "MIRROR LAKE MARINA", x: -160, z: 8, w: 26, d: 26, face: "s", walk: 3.2, head: 5, boats: [["motor", -6.2, -1], ["speed", 6.4, 1]] },
  // the western landing, on the open coast a little north of the channel's mouth
  { id: "westdock", name: "WESTWATER LANDING", x: -449, z: 10, w: 10, d: 26, face: "e", walk: 3, head: 6, boats: [["motor", 0, 1]] },
  // the Coast Patrol station on the eastern quay, south of the docks' ships: a platform with the station house
  { id: "coastpatrol", name: "COAST PATROL", x: 358, z: -260, w: 34, d: 22, face: "w", walk: 0, head: 22, boats: [["patrol", -7.5, 0], ["patrol", 7.5, 0]] },
  // Continue west from the island crossing to a single runabout.
  { id: "islandlanding", name: "MIRROR ISLAND LANDING", x: -150, z: -58, w: 10, d: 20, face: "e", walk: 3, head: 4, boats: [["motor", 0, 1]] },
];
export const BOAT_SPOTS = [];
export const LADDERS = [];
export function clearBoatSpots() { BOAT_SPOTS.length = 0; LADDERS.length = 0; }
