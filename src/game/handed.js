// Stage 14.6: one-handed and two-handed weapons.
//  - One-handed guns (pistol, revolver, SMG) can be fired with one hand: they come up faster, swap faster and let you
//    move almost at full pace while aiming. Fired with one hand (the other on a parachute toggle) they kick harder and
//    spread wider.
//  - Two-handed weapons (assault rifle, shotgun, sniper rifle, rocket launcher, baseball bat) need both hands: slower to
//    raise and to swap, slower to walk with while aiming, a touch slower at a sprint, but steadier.
//  - Under an open canopy only one-handed guns work: a two-handed one is swapped for your best one-handed gun when the
//    canopy opens (and handed back when you land), and can't be picked while you hang there.
export const HANDS = { fists: 0, bat: 2, pistol: 1, revolver: 1, smg: 1, rifle: 2, shotgun: 2, sniper: 2, rpg: 2, axe: 2 };
export const handsOf = (w) => (w ? HANDS[w.id] ?? (w.long ? 2 : 1) : 0);
export const isOneHanded = (w) => !!w && !w.melee && handsOf(w) === 1;

// aimIn: how fast the gun comes up (per second); aimWalk: walking pace while aiming; sprint: sprint pace; swap: seconds
// before a freshly picked weapon can fire; sway: how much the aim drifts with your steps
const NONE = { aimIn: 14, aimWalk: 1, sprint: 1, swap: 0.2, sway: 1 };
export const HANDLING = {
  1: { aimIn: 17, aimWalk: 0.92, sprint: 1, swap: 0.2, sway: 1.15 },
  2: { aimIn: 10, aimWalk: 0.78, sprint: 0.98, swap: 0.42, sway: 0.8 },
};
export const handling = (w) => (w && !w.melee ? HANDLING[handsOf(w)] : NONE);
// stage 14.8: what you carry weighs you down a tiny bit, walking and running (the rocket launcher most)
export const WEIGHT = { fists: 1, pistol: 1, revolver: 0.995, smg: 0.985, bat: 0.99, rifle: 0.97, shotgun: 0.97, sniper: 0.96, rpg: 0.94, axe: 0.975 };
export const carry = (w) => (w ? WEIGHT[w.id] ?? (w.long ? 0.97 : 1) : 1);

// a one-handed gun fired with one hand
export const ONE_HAND = { spread: 1.7, kick: 1.35 };

// under the canopy: shooting starts once it has fully opened. The gun is in the right hand, so you can shoot round to
// about 115° on your right but only about 95° across your body to the left (the shoulders turn further that way so the
// arm stays clear of the chest). Steering with one hand on the toggles is gentler.
export const CANOPY = { ready: 0.6, arcR: 2.0, arcL: 1.65, steer: 0.6 };
export const underCanopy = (air) => !!(air && air.chute);
export const canopyGun = (air) => !!(air && air.chute && air.openT >= CANOPY.ready);

// stage 14.8: shooting in the air.
//  - a hop: a jump, or a short drop off a ledge or a roof. Every gun works, both hands on it, and while you aim you
//    stay upright and turn to the aim like on the ground. Shots spread a bit more and the kick is a bit bigger.
//  - a skydive: freefall from up high (or after cutting away a canopy), then the canopy. One hand only, as under the
//    canopy: a two-handed gun is swapped for your best one-handed one as you leave, and handed back when you land.
//    In freefall you can shoot once you've settled (half a second in), anywhere ahead and below.
export const AIR = { spread: 1.6, kick: 1.15, freeReady: 0.5 };
export const airHop = (air) => !!(air && !air.chute && !air.cut && (air.jump || air.noChute));
export const skydive = (air) => !!air && !airHop(air);
export const freefallGun = (air) => !!(air && !air.chute && skydive(air) && air.t >= AIR.freeReady);
// one hand free and ready to shoot while skydiving (freefall or canopy)
export const skyGun = (air) => canopyGun(air) || freefallGun(air);
// can this weapon be fired in this air state (null = on the ground)
export const airFire = (air, w) => !air || (!!w && !w.melee && (airHop(air) || (skyGun(air) && isOneHanded(w))));

const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
// the aim point's angle from where you face (0 ahead, + to your left), for the arm and for friends
export function aimYaw(pos, heading, at) { return wrap(Math.atan2(at.x - pos.x, at.z - pos.z) - heading); }
export const inArc = (yaw) => yaw >= -CANOPY.arcR && yaw <= CANOPY.arcL;   // + is to your left
export const clampArc = (yaw) => Math.max(-CANOPY.arcR, Math.min(CANOPY.arcL, yaw));
// how far the shoulders turn toward the aim (the arm does the rest)
export const canopyTurn = (yaw) => (yaw > 0 ? Math.min(1.0, yaw * 0.62) : Math.max(-0.7, yaw * 0.45));

// the best one-handed gun you own: the last one you used, else the SMG, revolver, pistol (ones with ammo first); -1 if none
export function bestOneHanded(pl, WEAPONS, WI) {
  const own = (id) => pl.inv[id] && pl.inv[id].owned, ammo = (id) => pl.inv[id].mag + pl.inv[id].res > 0;
  const order = [pl.oneLast, "smg", "revolver", "pistol"].filter((id, i, a) => id && a.indexOf(id) === i && WI[id] != null && isOneHanded(WEAPONS[WI[id]]));
  for (const id of order) if (own(id) && ammo(id)) return WI[id];
  for (const id of order) if (own(id)) return WI[id];
  return -1;
}
