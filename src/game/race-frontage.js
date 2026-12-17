// R33. The drive-through apron is on the west. Fit the two counters into
// the unused strips north and south of the garage, facing the same sidewalk.
import { addCollider, buildings, lastCollider } from "./01-city-layout.js";
import { SIGN_ID, box, cbox, cyl, frameAt, kitLift, noFrame, setChunkAt, sign } from "./city-kit.js";

export const counters = [];
export function buildFrontage(sites) {
  counters.length = 0;
  const hq = sites.find(s => s.id === "racehq");
  if (!hq) return;
  for (const coffee of [true, false]) {
    const x = hq.x - 10, z = hq.z + (coffee ? -14 : 14), y = hq.y || 0;
    const accent = coffee ? 0xd58046 : 0x83ccbd;
    const name = coffee ? "APEX COFFEE" : "SPLIT TIME TIRES";
    const first = x - 4, half = 2.25;
    setChunkAt(x, z);
    frameAt(x, z, Math.PI / 2);
    kitLift(y);
    // Low shell, raised fascia, weather cap and two strips along each side.
    box("trim", -half, 0, -4, half, 3.55, 4, coffee ? 0x634637 : 0x344151);
    cbox("metal", 0, 3.55, 0, 4.6, 0.16, 8.1, 0x222936);
    for (const side of [-1, 1]) {
      cbox("trim", side * 2.28, 2.74, 0, 0.06, 0.19, 7.8, accent);
      cbox("metal", side * 2.28, 0.12, 0, 0.06, 0.37, 7.8, 0x242636);
      cbox("metal", side * 2.05, 0, 4.05, 0.16, 3.49, 0.1, 0x141923);
    }
    sign("sign", SIGN_ID[name], 0, 2.83, 4.05, 3.78, 0.55);
    cbox("trim", 0, 2.58, 4.47, 4.43, 0.15, 1.04, accent);
    cbox("metal", 0, 0.92, 4.2, 3.78, 0.11, 0.47, 0x232637);
    if (coffee) {
      // Warm night window, striped canopy, menu board and takeaway cups.
      cbox("glass", 0, 1.03, 4.04, 3.7, 1.5, 0.08, 0x654737);
      for (let i = -4; i <= 4; i++) cbox("trim", i * 0.49, 2.5, 4.99, 0.46, 0.18, 0.08, i % 2 ? 0xffe5bb : accent);
      cbox("trim", -1.21, 1.22, 4.12, 0.95, 1.14, 0.08, 0x182d2a);
      for (let i = 0; i < 5; i++) cbox("trim", -1.26, 1.39 + 0.19 * i, 4.18, i % 2 ? 0.53 : 0.67, 0.035, 0.04, 0xf9e4c8);
      for (const u of [0.58, 0.89, 1.33]) {
        cyl("trim", u, 1.03, 4.29, 0.06, 0.18, 0xffe5be, 8, true, 0.09);
        cyl("metal", u, 1.21, 4.29, 0.1, 0.03, 0x2d2933);
      }
      for (const u of [-0.47, 0.47, 1.4]) cyl("glow", u, 2.37, 4.31, 0.13, 0.16, 0xffdb98);
    } else {
      // Recessed slats and stacks of stock inside the service window.
      for (let i = 0; i < 9; i++) cbox("metal", 0, 1.04 + i * 0.165, 4.05, 3.75, 0.145, 0.1, 0x222832);
      for (const u of [-1.07, 0, 1.07]) for (let k = 0; k < (u ? 3 : 4); k++) {
        cyl("trim", u, 1.03 + k * 0.29, 4.16, 0.44, 0.25, 0x13151c, 12);
        cbox("trim", u, 1.08 + k * 0.29, 4.61, 0.14, 0.14, 0.04, k % 2 ? accent : 0xeee3cf);
      }
    }
    addCollider(first, x + 4, z - half, z + half, y + 3.71);
    lastCollider.city = true;
    buildings.push({ x, z, w: 8, d: 4.5, h: 3.71, zone: "midtown", kit: true });
    counters.push({ x: first - 1.38, z, coffee, name, wall: lastCollider, by: null });
    noFrame();
  }
}
