// Stage 27 (map redevelopment): the master layout of the whole city, as fixed data in world metres.
// x runs east, z runs south (north is -z, the top of the map). Everything the new city is built from comes from
// here: the land and the coast, the hills, the districts, every road (with its class and width), the lake and the
// sites that keep the game's places (shops, police, heliports, minigames ...). world-layout.js turns it into road
// polylines, ground heights, parcels and buildings; nothing here is random, so every player gets the same city.
// Names are original (no real-world or other-game names).

// ---- road classes: width (kerb to kerb, m), lanes each way, kerb + sidewalk ----
export const ROAD_CLASS = {
  hw: { w: 18, lanes: 2, walk: 0, label: "highway", col: "#3a3d44" },
  av: { w: 16, lanes: 2, walk: 4, label: "avenue", col: "#3f4249" },
  st: { w: 12, lanes: 1, walk: 3.5, label: "street", col: "#44474e" },
  ln: { w: 9, lanes: 1, walk: 2.5, label: "lane", col: "#4a4d54" },
  dirt: { w: 8, lanes: 1, walk: 0, label: "dirt track", col: "#8a7556" },
  walk: { w: 5, lanes: 0, walk: 0, label: "promenade / path", col: "#c9b48e" },
};

// ---- the land: one outline, clockwise from the north-west corner; the sea is outside it (south and east) ----
export const BOUNDS = { x0: -440, x1: 420, z0: -440, z1: 380 };
export const LAND = [
  [-440, -440], [360, -440],
  // the docks' quays (east, north half): straight walls the ships tie up to
  [352, -380], [348, -300], [350, -210],
  // Kessler Point headland and Marina Bay
  [372, -170], [392, -120], [386, -66], [356, -30], [318, -2], [300, 40], [306, 92],
  // the east shore down to Coral Point
  [330, 140], [328, 196], [300, 240],
  // the south beach (sand all along), gently curved
  [252, 282], [180, 306], [100, 322], [20, 330], [-60, 326], [-140, 312],
  // the rocky south-west shore and Lantern Point (a bluff with a lighthouse)
  [-200, 318], [-252, 334], [-300, 322], [-342, 290], [-372, 300], [-410, 286], [-440, 270],
];
// where the shore is sand (beach) or rock; the rest is quay or grass bank
export const SHORE = [
  { kind: "quay", from: [352, -380], to: [350, -210] },
  { kind: "beach", from: [300, 240], to: [-140, 312] },
  { kind: "rock", from: [-200, 318], to: [-440, 270] },
  { kind: "rock", from: [372, -170], to: [386, -66] },
];

// ---- ground heights: smooth hills (an ellipse, height h, flat top inside fraction p of it, turned by rot rad) ----
export const HILLS = [
  { id: "vista", name: "VISTA RIDGE", cx: -70, cz: -360, rx: 250, rz: 110, h: 30, p: 0.2, rot: 0.05 },
  { id: "dry-hills", name: "DRY CREEK HILLS", cx: -390, cz: -230, rx: 100, rz: 170, h: 24, p: 0.2, rot: 0.2 },
  { id: "knoll", cx: -360, cz: 70, rx: 70, rz: 55, h: 9, p: 0.25, rot: 0 },
  { id: "lantern", name: "LANTERN POINT", cx: -330, cz: 262, rx: 75, rz: 45, h: 8, p: 0.3, rot: -0.2 },
  { id: "park-rise", cx: -110, cz: 20, rx: 45, rz: 30, h: 4, p: 0.2, rot: 0.3 },
  { id: "park-rise2", cx: -230, cz: -120, rx: 40, rz: 35, h: 5, p: 0.2, rot: 0 },
  { id: "headland", cx: 356, cz: -110, rx: 34, rz: 50, h: 6, p: 0.3, rot: 0 },
];
// places held flat at street level whatever the hills do (Downtown, the activity sites, the docks, the beach front)
export const FLAT = [
  { x0: 0, x1: 300, z0: -210, z1: 60 },        // Downtown and Midtown east
  { x0: -60, x1: 290, z0: 40, z1: 300 },       // the Neon Mile and the beach front
  { x0: 180, x1: 360, z0: -440, z1: -180 },    // the docks
];
// the beach falls from the promenade to the water; the sea surface is at SEA_Y
export const SEA_Y = -2.2;

// ---- districts (outline, name, kind); kind picks the buildings that fill its parcels ----
export const DISTRICTS = [
  { id: "downtown", name: "DOWNTOWN", kind: "downtown", poly: [[30, -180], [234, -180], [234, 24], [30, 24]] },
  { id: "midtown", name: "MIDTOWN", kind: "midtown", poly: [[-50, -200], [30, -200], [30, 60], [-60, 60], [-62, -60]] },
  { id: "eastridge", name: "EASTRIDGE", kind: "apartments", poly: [[234, -200], [345, -200], [380, -120], [330, -10], [234, 30]] },
  { id: "northgate", name: "NORTHGATE", kind: "midtown", poly: [[30, -222], [210, -232], [234, -180], [30, -180]] },
  { id: "neon", name: "NEON MILE", kind: "entertainment", poly: [[30, 24], [234, 24], [215, 80], [130, 200], [215, 255], [150, 262], [30, 262]] },
  { id: "marina", name: "MARINA BAY", kind: "waterfront", poly: [[234, 24], [300, 40], [306, 100], [330, 140], [300, 230], [215, 255], [130, 200], [215, 80]] },
  { id: "beach", name: "PALMERA BEACH", kind: "beach", poly: [[-150, 262], [270, 262], [300, 240], [252, 282], [20, 330], [-140, 312]] },
  { id: "docks", name: "THE DOCKS", kind: "industrial", poly: [[200, -440], [360, -440], [350, -210], [234, -200], [210, -232]] },
  { id: "vista", name: "VISTA RIDGE", kind: "luxury", poly: [[-300, -440], [200, -440], [210, -240], [-280, -240]] },
  { id: "park", name: "MIRROR LAKE PARK", kind: "park", poly: [[-60, -175], [-130, -192], [-210, -182], [-278, -132], [-298, -50], [-278, 32], [-205, 72], [-120, 78], [-62, 42]] },
  { id: "sunset", name: "SUNSET HEIGHTS", kind: "suburb", poly: [[-300, 60], [-60, 60], [30, 60], [30, 252], [-150, 262], [-260, 250], [-330, 190], [-340, 90]] },
  { id: "drycreek", name: "DRY CREEK", kind: "countryside", poly: [[-440, -440], [-300, -440], [-280, -240], [-300, -60], [-340, 90], [-330, 190], [-440, 250]] },
  { id: "lantern", name: "LANTERN POINT", kind: "coast", poly: [[-440, 250], [-330, 190], [-260, 250], [-200, 318], [-300, 322], [-440, 270]] },
];

// ---- the lake: an irregular outline. Stage 28: its water is the sea's (SEA_Y, joined to it by the channel below), its
// bed a bowl about 4.5 m deep in the middle that shelves up at the shore ----
export const LAKES = [
  { id: "mirror", name: "MIRROR LAKE", poly: [[-205, -112], [-168, -128], [-128, -118], [-98, -92], [-92, -58], [-110, -30], [-104, -4], [-132, 14], [-170, 8], [-196, -16], [-226, -30], [-238, -62], [-228, -94]],
    island: [[-150, -64], [-138, -70], [-128, -58], [-134, -46], [-148, -48]] },
];

// ---- stage 28: the channel from the lake's west end out to the sea (a real waterway: bed DEPTH under the sea level,
// banks shelving up over BANK m each side). Roads that cross water carry bridge: their deck is held CLEAR m over the
// water (walks: WALKCLEAR), with straight approach grades; the water stays under them. ----
export const CHANNELS = [
  { id: "cut", name: "WESTWATER CUT", w: 30, depth: 4.6, bank: 9,
    pts: [[-226, -64], [-246, -60], [-268, -53], [-298, -50], [-334, -58], [-366, -68], [-396, -66], [-426, -56], [-462, -50], [-500, -48]] },
];
export const BRIDGE = { CLEAR: 5.6, WALKCLEAR: 2.8, DECK: 0.55 };   // clearance over SEA_Y to the deck's underside; deck thickness
// the play area reaches this far past the land on every side, all of it sea: boats and swimmers can go round the city
export const SEA_MARGIN = 150;
// online plan 41.1 (the bigger sea): the sea is south (+z) and east (+x) of the land, so that is where it grows: open
// water to about 700 m past BOUNDS there, deeper further out (sea-far.js). West and north keep SEA_MARGIN.
export const SEA_FAR = { e: 700, s: 700 };

// ---- roads: each is a chain of points; a string is a named junction (shared with other roads), an [x, z] pair is a
// shape point (the road bends there). Curves are smoothed through the points. ----
const DX = [40, 86, 132, 178, 224], DZ = [-170, -124, -78, -32, 14];   // the Downtown grid (46 m apart, 12 m streets)
// Downtown's blocks (34 m, the old block size, so the old tower and landmark designs fit unchanged); cut: the blocks
// Harbor Boulevard crosses corner to corner (south-west to north-east), each left as two triangles
export const DOWNTOWN = { xs: DX, zs: DZ, street: 12, block: 34, cut: [[1, 2], [2, 1], [3, 0]] };
export const NODES = {
  // Downtown grid junctions D<i><j>
  ...Object.fromEntries(DX.flatMap((x, i) => DZ.map((z, j) => ["D" + i + j, [x, z]]))),
  // Meridian Avenue and the big junctions
  M0: [-6, -226], M5: [36, 92], M6: [30, 160], RB: [62, 268],             // RB: Palmera roundabout (centre)
  N1: [224, 92], N2: [168, 168],                                           // along Neon Way
  H1: [300, -250],                                                          // Harbor Boulevard at the docks
  R0: [-122, -224], R9W: [-398, -138], R9E: [330, -300], R9N: [112, -232], // Route 9
  L0: [-52, -172], L1: [-130, -190], L2: [-270, -128], L3: [-282, 32], L4: [-200, 74], L5: [-62, 44], L6: [-46, -62], L7: [-91, 62],
  S0: [-148, 160], S1: [-60, 196], S2: [-268, 198],                         // Sunset Heights
  W0: [-344, 214], W1: [-408, 32], C0: [-372, -300], C1: [-400, -400], C2: [-265, -366],     // the west coast and Dry Creek
  V0: [-62, -332], OBS: [-74, -392], V1: [60, -306],                        // Vista Ridge
  Q0: [330, -200], Q1: [324, -400], Q2: [250, -300], Q3: [250, -400],      // the docks
  E1: [350, -120], E2: [316, 16],                                           // Eastridge and the marina
};
export const ROADS = [
  // the Downtown grid: the only regular grid left (with Harbor Boulevard cutting through its north-east corner)
  ...DX.flatMap((_, i) => DZ.slice(0, -1).map((_, j) => ({ name: "", cls: i === 0 ? "av" : "st", pts: ["D" + i + j, "D" + i + (j + 1)] }))),
  ...DZ.flatMap((_, j) => DX.slice(0, -1).map((_, i) => ({ name: "", cls: "st", pts: ["D" + i + j, "D" + (i + 1) + j] }))),
  { name: "MERIDIAN AVENUE", cls: "av", pts: ["M0", [22, -206], "D00"] },
  { name: "MERIDIAN AVENUE", cls: "av", pts: ["D04", [40, 52], "M5", "M6", [36, 222], "RB"] },
  // Harbor Boulevard: a diagonal from Meridian through Downtown's junctions to the docks (the blocks it cuts become triangles)
  { name: "HARBOR BOULEVARD", cls: "av", pts: ["D13", "D22", "D31", "D40", [262, -212], "H1"] },
  { name: "NEON WAY", cls: "av", pts: ["D44", [226, 52], "N1", [204, 130], "N2", [116, 226], "RB"] },
  { name: "CASINO ROW", cls: "st", pts: ["M5", [100, 86], [166, 84], "N1"] },
  { name: "ARENA STREET", cls: "st", pts: ["M6", [90, 166], "N2"] },
  { name: "SHORELINE DRIVE", cls: "st", pts: ["Q0", "E1", [356, -50], "E2", [282, 60], [286, 130], [296, 182], [254, 238], [180, 262], "RB"] },
  { name: "SHORELINE DRIVE", cls: "st", pts: ["RB", [-30, 272], [-120, 262], [-200, 270], "S2", "W0", [-382, 150], [-410, 90], "W1"] },
  { name: "ROUTE 9", cls: "hw", pts: ["R9W", [-330, -190], [-230, -222], "R0", "M0", "R9N", [200, -246], "H1", "R9E"] },
  { name: "EASTRIDGE ROAD", cls: "st", pts: ["D40", [280, -150], "E1"] },
  { name: "MARINA LANE", cls: "st", pts: ["D44", [270, 24], "E2"] },
  { name: "RIDGE ROAD", cls: "ln", pts: ["R0", [-140, -240], [-152, -253], [-157, -267], [-154, -281], [-145, -293], [-130, -303], [-108, -313], "V0", [-58, -350], [-60, -368], [-66, -382], "OBS"] },   // a wide bend, then down off V0 to the summit (R3d: was zigzag kinks)
  { name: "RIDGE ROAD", cls: "ln", pts: ["OBS", [-150, -404], [-230, -380], "C2", [-300, -352], "C0"] },
  { name: "VISTA DRIVE", cls: "ln", pts: ["V0", [-10, -324], "V1", [100, -284], "R9N"] },
  { name: "LAKESHORE DRIVE", cls: "st", bridge: true, pts: ["L0", "L1", [-212, -176], "L2", [-298, -52], "L3", "L4", [-120, 80], "L7", "L5", [-44, -10], "L6", [-40, -120], "L0"] },
  { name: "", cls: "st", pts: ["L1", "R0"] },
  { name: "PARK AVENUE", cls: "st", pts: ["L6", [-2, -76], "D02"] },
  { name: "OLD MILL ROAD", cls: "st", pts: ["L0", [-6, -150], "D01"] },
  { name: "GARDEN STREET", cls: "st", pts: ["L5", [-4, 30], "D04"] },
  { name: "SUNSET BOULEVARD", cls: "st", pts: ["L4", [-180, 120], "S0", [-100, 186], "S1", [-10, 176], "M6"] },
  { name: "", cls: "st", pts: ["S0", [-210, 186], "S2"] },
  { name: "", cls: "st", pts: ["L3", [-318, 120], "W0"] },
  { name: "DRY CREEK ROAD", cls: "st", bridge: true, pts: ["W1", [-392, -40], "R9W"] },
  { name: "DRY CREEK ROAD", cls: "st", pts: ["R9W", [-384, -230], "C0"], tunnel: { from: 40, to: 130 } },   // Creek Tunnel under the hills
  { name: "DRY CREEK ROAD", cls: "st", pts: ["C0", [-392, -350], "C1"] },
  { name: "DOCK ROAD", cls: "st", pts: ["Q0", [334, -250], "R9E", "Q1"] },
  { name: "", cls: "st", pts: ["H1", "Q2", "Q3", "Q1"] },
  { name: "", cls: "st", pts: ["R9N", [158, -206], "D30"] },
  // Sunset Heights' residential streets: loops, a crescent and cul-de-sacs (end: "bulb" makes a turning circle)
  { name: "PINE HOLLOW", cls: "ln", pts: ["S0", [-150, 210], [-188, 232], [-230, 226]], end: "bulb" },
  { name: "WILLOW CRESCENT", cls: "ln", pts: ["S1", [-40, 206], [-36, 220], [-44, 232], [-62, 238], [-90, 237], [-112, 232], [-126, 220], [-134, 202], [-142, 182]], join: "S0" },
  { name: "SUNSET BENDS", cls: "ln", pts: ["L4", [-226, 112], [-262, 132], [-290, 168]], end: "bulb" },
  { name: "ORCHARD COURT", cls: "ln", pts: ["L7", [-80, 80], [-90, 102], [-116, 126]], end: "bulb" },   // leaves Lakeshore square on (R3e: off L5 it was a 143° hairpin)
  { name: "BAYVIEW TERRACE", cls: "ln", pts: ["M6", [6, 210], [-30, 236]], end: "bulb" },
  { name: "BADGE LANE", cls: "ln", pts: ["D42", [258, -78], [292, -78]], end: "bulb" },   // R3f: Police HQ's own street, off Downtown's east edge
  // dirt tracks in Dry Creek
  { name: "", cls: "dirt", pts: ["C2", [-275, -392], [-290, -414], [-308, -428], [-330, -434], [-362, -430], "C1"] },   // leaves Ridge Road square on (R3e: off C0 it was a hairpin)
  // (stage 28: the channel cut this old track: what's left runs from W1 out to the channel's bank and stops there)
  { name: "", cls: "dirt", pts: ["W1", [-374, 8], [-346, -20]] },
  // walks: the promenade along the beach and the paths round the lake (no cars; people and players on foot)
  { name: "PALMERA PROMENADE", cls: "walk", pts: [[-130, 290], [-40, 296], [60, 298], [160, 290], [250, 262]], noCars: true },
  { name: "", cls: "walk", noCars: true, pts: [[-80, -96], [-82, -60], [-92, -20], [-118, 4], [-150, 26], [-196, 12], [-238, -12], [-252, -60], [-244, -100], [-212, -128], [-170, -144], [-126, -136], [-96, -116], [-80, -96]] },
  { name: "", cls: "walk", noCars: true, bridge: true, pts: [[-82, -60], [-92, -60], [-112, -58], [-130, -58], [-138, -58]] },   // footbridge to the island
  { name: "", cls: "walk", noCars: true, pts: [[-150, 26], [-170, 50], [-180, 70]] },
];
// roundabouts: a ring round a junction (radius of the ring's centre line, m)
export const ROUNDABOUTS = [{ node: "RB", r: 17 }, { node: "S0", r: 11 }, { node: "L0", r: 12 }];

// ---- sites: where each place of the game goes (centre, size, the side its door or entry faces: n e s w) ----
// keep: the existing place it hosts (inventory in docs/handoff/stage-27-redev.md); new: added by the redevelopment
export const SITES = [
  // Downtown core (existing block designs, unchanged inside, on the new grid)
  { id: "spire", name: "THE SPIRE", x: 109, z: -101, w: 34, d: 34, face: "s", keep: "spire" },
  { id: "plaza", name: "CENTRAL PLAZA", x: 155, z: -55, w: 34, d: 34, face: "s", keep: "CENTRAL PLAZA (manhunt)" },
  { id: "hotel", name: "HOTEL ALTAIR", x: 63, z: -55, w: 34, d: 34, face: "s", keep: "HOTEL ALTAIR + roof lift" },
  { id: "parking", name: "PARKING", x: 63, z: -9, w: 34, d: 34, face: "s", keep: "drivable parking garage" },
  { id: "construction", name: "CONSTRUCTION SITE", x: 201, z: -9, w: 34, d: 34, face: "w", keep: "construction site" },
  { id: "mechtower", name: "MECH TOWER", x: 155, z: -147, w: 34, d: 34, face: "s", keep: "mech tower roof lift" },
  { id: "helitower1", name: "HELIPAD TOWER", x: 155, z: -9, w: 34, d: 34, face: "w", keep: "helipad tower (108 m)" },
  { id: "helitower2", name: "HELIPAD TOWER", x: 109, z: -9, w: 34, d: 34, face: "s", keep: "helipad tower (69 m)" },
  { id: "bank", name: "MERIDIAN TRUST BANK", x: 63, z: -101, w: 34, d: 34, face: "s", keep: "bank + getaway lot (bank.js builds it; front on the street to the south)" },
  // Midtown: motor row, police, the auto mall
  { id: "garage", name: "AYAN AUTOS", x: 63, z: -147, w: 34, d: 34, face: "e", keep: "Ayan Autos (interior)" },   // R17 (Sir): moved from between two buildings in Midtown to a Downtown cell, door onto the street of towers (the start follows it)
  { id: "racehq", name: "RACE HQ", x: -14, z: -30, w: 34, d: 34, face: "e", keep: "Race HQ (interior)" },
  { id: "pd", name: "POLICE HQ", x: 260, z: -48, w: 34, d: 34, face: "n", keep: "Police HQ + helipads" },   // R3f: its bays open north onto Badge Lane (facing west they stood 25 m from a road)
  { id: "automall", name: "AUTO MALL", x: 86, z: -204, w: 60, d: 30, face: "s", keep: "AUTO MALL" },
  { id: "gas", name: "GAS", x: -4, z: -190, w: 30, d: 24, face: "e", keep: "GAS" },
  { id: "respray", name: "RESPRAY", x: 280, z: -110, w: 34, d: 34, face: "w", keep: "RESPRAY" },
  // the Neon Mile (entertainment)
  { id: "arena", name: "DD ARENA", x: 96, z: 124, w: 46, d: 46, face: "n", keep: "DD ARENA (wrestling)" },
  { id: "casino", name: "CASINO", x: 172, z: 40, w: 48, d: 36, face: "s", new: "casino (stage 21.3)" },
  { id: "mall", name: "SUNDOWN MALL", x: 120, z: 50, w: 56, d: 40, face: "s", keep: "SUNDOWN MALL" },
  { id: "style", name: "SYDNEY SWEENEY JEANS", x: 70, z: 50, w: 34, d: 34, face: "s", keep: "Sweeney Jeans (interior)" },
  { id: "gunshop", name: "3INCH PUNISHER", x: 166, z: 118, w: 34, d: 26, face: "n", keep: "gun shop (+ range, stage 21.4)" },
  { id: "gunshop2", name: "3INCH PUNISHER", x: -149, z: -161, w: 34, d: 26, face: "n", new: "second weapons store, the same as the first (R17, Sir), on Lakeshore Drive by the park" },
  { id: "stadium", name: "STADIUM", x: 226, z: 200, w: 60, d: 48, face: "w", new: "sports complex" },
  { id: "amphi", name: "AMPHITHEATER", x: 70, z: 200, w: 40, d: 36, face: "e", new: "outdoor amphitheater" },
  { id: "hotel2", name: "HOTEL CORALINE", x: 250, z: 150, w: 34, d: 34, face: "w", new: "luxury hotel with a rooftop helipad" },
  // the beach
  { id: "pier", name: "PALMERA PIER", x: 62, z: 360, w: 16, d: 90, face: "n", new: "beachfront pier (deck, rides, café)" },
  { id: "beachcourts", name: "BEACH COURTS", x: -40, z: 306, w: 36, d: 20, face: "n", new: "beach volleyball and decorative beach gear" },
  { id: "beachlot1", name: "BEACH PARKING", x: 150, z: 285, w: 40, d: 16, face: "n", new: "beach parking" },
  { id: "beachlot2", name: "BEACH PARKING", x: -110, z: 284, w: 40, d: 16, face: "n", new: "beach parking" },
  { id: "marina", name: "MARINA", x: 318, z: 66, w: 24, d: 44, face: "w", new: "boat slips and moored boats (decor)" },
  { id: "lighthouse", name: "LANTERN POINT", x: -360, z: 276, w: 20, d: 20, face: "n", new: "lighthouse viewpoint" },
  // the park
  { id: "courts", name: "COURTS", x: -97, z: 34, w: 34, d: 34, face: "w", keep: "COURTS (basketball)" },
  { id: "stunt", name: "STUNT PARK", x: -250, z: 0, w: 34, d: 34, face: "e", keep: "STUNT PARK + obstacle course" },
  { id: "skatepark", name: "SKATEPARK", x: -222, z: -134, w: 30, d: 26, face: "s", new: "small skatepark" },
  // Sunset Heights
  { id: "precinct", name: "SUNSET PRECINCT", x: -30, z: 64, w: 34, d: 34, face: "n", keep: "precinct" },   // R3e: its bays open north onto Garden Street (at z 128 it stood 36 m from any road)
  { id: "donut", name: "DONUT PLAZA", x: -210, z: 136, w: 34, d: 34, face: "s", keep: "donut plaza" },
  { id: "mansion", name: "MANSION", x: 110, z: -340, w: 34, d: 34, face: "s", keep: "MANSION (now on Vista Ridge)" },
  // Vista Ridge
  { id: "observatory", name: "SUMMIT OBSERVATORY", x: -70, z: -420, w: 50, d: 30, face: "s", new: "hilltop observatory, lookout, heli landing" },
  // the docks
  { id: "freight", name: "FREIGHT YARD", x: 290, z: -360, w: 34, d: 34, face: "w", keep: "FREIGHT YARD" },
  { id: "tankyard", name: "TANK YARD", x: 212, z: -374, w: 44, d: 44, face: "s", new: "tank battle ground (stage 25)" },   // R3f: west of the docks street (at x 236 the yard stood across it)
  { id: "warehouse", name: "OLD WAREHOUSE", x: 222, z: -274, w: 40, d: 28, face: "s", new: "abandoned warehouse (zombie survival, stage 23.1)" },
  { id: "slalom", name: "SLALOM YARD", x: 286, z: -296, w: 34, d: 34, face: "w", keep: "slalom yard" },
  { id: "containers", name: "CONTAINER YARD", x: 304, z: -192, w: 28, d: 40, face: "e", new: "container stacks and cranes on the quay" },
  { id: "tanks", name: "", x: 214, z: -218, w: 26, d: 14, face: "s", new: "storage tanks" },
  { id: "terminal", name: "FREIGHT TERMINAL", x: 230, z: -428, w: 110, d: 16, face: "s", new: "decorative train and freight terminal" },
  // Dry Creek
  { id: "dirtbike", name: "DIRT TRACK", x: -335, z: -391, w: 70, d: 50, face: "e", new: "dirt-bike track" },
  { id: "ramp", name: "", x: -314, z: -100, w: 12, d: 30, face: "n", new: "hidden stunt ramp" },
  { id: "diner", name: "ROUTE 9 DINER", x: -300, z: -170, w: 24, d: 16, face: "s", new: "roadside diner and gas pumps" },
  { id: "lookout2", name: "DRY CREEK LOOKOUT", x: -420, z: -300, w: 14, d: 14, face: "e", new: "hilltop viewpoint" },
  { id: "farm", name: "CREEK FARM", x: -420, z: -40, w: 30, d: 30, face: "e", new: "small isolated buildings" },
];
// heliports (the helicopter minigames start from these); a roof pad counts when it says roof
// the pair of helicopter pads a short walk from Ayan Autos (the old map had them in the slalom yard)
export const MAINPADS = { x: -60, z: -110 };
export const HELIPORTS = [
  { id: "hp-pd", x: 260, z: -32, note: "Police HQ pads" },
  { id: "hp-docks", x: 214, z: -310, note: "between the warehouse and the tank yard" },
  { id: "hp-beach", x: 255, z: 187, note: "Marina Bay, above the beach" },
  { id: "hp-obs", x: -40, z: -410, note: "Summit Observatory" },
  { id: "hp-park", x: -180, z: 50 },
  { id: "hp-creek", x: -300, z: -312, note: "Dry Creek, at the foot of the ridge" },
  { id: "hp-hotel", x: 250, z: 150, roof: true, note: "Hotel Coraline roof" },
  { id: "hp-sunset", x: -310, z: 230 },
];
