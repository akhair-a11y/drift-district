# Bike crash handoff (Dec 14)

Owner: the vehicle thread. Abdallah (Dec 14, 00:38): "dont make the bike fly away on shooting, give it real physics for
crash or shooting someone driving it". (The explosion-sync part of that message is the police thread's.)

## What changed
- `bike-fall.js` (new): `bikeSlide(t, dt)` for a traffic bike whose rider is gone. It rolls on its wheels while
  upright (0.6 m/s²), then scrapes on its side with Coulomb friction (mu 0.55, about 5.4 m/s²). It keeps its travel
  direction while it slews round, and the spin dies away with the scrape. From 54 km/h it stops in about 2.7 s and 20 m.
  Before, it used a free car's slow exponential roll and slid much further. `riderThrow` sends the rider off at about
  1.2 times the bike's speed, low (`knockPed` with spd 3).
- `07-traffic.js`: `updateTrafficFree` hands riderless bikes to `bikeSlide` (wall push, sparks while scraping).
  A car hitting a ridden traffic bike at over 5 m/s knocks the rider off; over 12 m/s the rider is knocked out.
- `10-damage-explosions.js`: `killRider` keeps 95% of the bike's speed and adds a little spin; `kill = false` knocks
  the rider off without killing them. Explosions push bikes, traffic or rideable, as if they weighed at least
  `BIKE_PUSH_MASS` (1.2). They used to weigh 0.35, which threw them at up to 40 m/s; now it's about 10 m/s at 2 m.
- Online: traffic runs on the host and guests draw it, so friends see the same slide. The tip-over lean is drawn
  from `riderGone`, which is already synced.

## Check
`npm run check:bikecrash` (in check:all and deploy.yml): rider shot off at 54 km/h (rider speed and height, bike never
speeds up, on its side within 1 s, stops in 12 to 30 m within 5 s); explosion at 2 m slides a parked bike (≤ 13 m/s,
≤ 20 m, stops) and a rideable bike (≤ 13 m/s); a car at 79 km/h into a bike knocks the rider off.
