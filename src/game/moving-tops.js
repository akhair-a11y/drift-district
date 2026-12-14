// Stage 22.4: things you can stand on that move (the obstacle course's sliding platform and lift).
// 05-player.js vehicleTopAt() reads this list like a car roof, so the usual "riding on something" code carries
// you along with them. Each entry: { pos: Vector3 (the top surface), heading, halfW, halfL, vel: Vector3, on }.
// Only entries with on = true count (the course switches them on while you're playing it).
export const MOVING_TOPS = [];
