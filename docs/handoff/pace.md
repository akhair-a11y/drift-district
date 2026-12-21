# Online 40.5: balance (pace), the tutorial and the stats screen (A-balance, a/online-40-5, Dec 21 2026)

Gate: `check:pace` (`scripts/check-pace.mjs`, in `check:all` after `check:boards`). `node scripts/check-pace.mjs --report`
prints every simulated account (and seed 1's whole first hour, line by line).

## The pace simulation
A fresh signed-in account (sign-up, $1,000) plays through the **real server code** (`worker-harness.mjs` makeWorld: the
World Durable Object; `/api/mission/start` + `/finish`, `/api/prize`, `/api/buy`, `/api/loss`, `/api/car/chop`,
`/api/bank`, `/api/mission/daily`, `/api/home/buy`) on a fake clock. Nothing pays unless the server pays it, every
finish waits out the job's minimum time and reports loot inside its limit (35-85% of the most it holds, whole steps),
and the apartment is bought through `/api/home/buy` (the server says it's affordable).

What the player does (seeded, `CATS` in the script): picks the next thing from what's ready, weighted like a real mix
(side jobs 14, holdups 14, houses 16, courier 8, turf/labs 8, getaway 5, Bounty Board / Last Stand / Meridian 6, exports 5,
contracts 6, the bigger Rep 2+ jobs 6, minigames 6 (won 65%), AI races 4 (won 55%), the chop shop 2), and three times as
likely when it moves one of the day's open challenges (the board's "Today"). Mostly the best-paying ready job of that
kind. Only solo-able jobs (a solo player: the slowest case). Times are play time including travel: a holdup 70-140 s
+ 40-100 s to get there, a house 200-330 s + 60-120 s, side jobs 120-220 s, minigames 150-270 s and so on (the map's job
places are all within ~500 m). 10% of combat jobs and 7% of the others go wrong (part played, no pay). Spending: a
pistol and two boxes ($1,440) once it has $2,000, a box every second combat job, armour (half the players), clothes
(half), repairs after 40% of driving jobs and races. **One loss** in minutes 15-40: a death (10% of Cash, the gun in hand
dropped and bought again) or an arrest (20% of Cash, the guns carried taken). Half the time it banks spare Cash at an ATM.
A street event 12% of the time between jobs. 60 s at the start for the tutorial. Long runs: 3 hours a day, the rest
of the day passes (house income), the guarded house's vault emptied each day.

## Targets (PACE in the script) and results
| What | Target | Before (Dec 21 data) | After |
| --- | --- | --- | --- |
| Starter apartment, median of 24 fresh accounts | 40-60 min (PLAN "a new player buys a starter apartment in about 1-2 hours"; stage 40.5 "within 1 simulated hour") | 77.8 min ($40,000), 1 of 24 within the hour, 60-100 min | **52.2 min** ($25,000), 20 of 24 within the hour, 30-69 min |
| Fastest / slowest account | not under 25 min, not over 90 | 60 / 99.7 | 30.4 / 69 |
| First guarded house ($150,000), seeds 1-2 | 3-8 hours of play | 3.6 / 3.6 h | 3.5 / 3.2 h |
| Landmark mansion ($1,500,000) after the apartment and a house, seeds 1-2 | 18-32 hours (PLAN: about 20-30) | 23 / 23.5 h | 21.7 / 22.6 h |

The higher tiers already sat inside the plan's 20-30 hours, so they weren't touched (Rep 2+ pay, raid numbers, house
income 1% a day: unchanged). Only the first hour was slow: with the plan's $40,000 starter and the first-pass Rep 1 pay
a new account needed about 78 minutes.

## Every number changed (old -> new, why)
| Where | What | Old -> new | Why |
| --- | --- | --- | --- |
| `src/game/property-data.js` | Eastridge Court 1A (the starter apartment, `apt-ridge-1`) | $40,000 -> **$25,000** | The biggest lever: the first rung a new account can reach in its first session. The other five apartments stay $48,000-$90,000 (plan range). **A decision for Abdallah:** the plan says $40,000; back at $40,000 the median first hour isn't enough (about 72 min with the pay below). |
| `src/game/missions/data/houses-1.js` | `ROBBERY_TIERS.low` (8 Rep 1 houses) | $3,000-$6,000 -> **$5,500-$8,500** | The main Rep 1 job. Only the fee moved: the loot in the house (max - min = $3,000) is the same, so the game's valuables and safes are unchanged. Still inside the plan's $3,000-$25,000 by tier (mid $6,000-$12,000, high $12,000-$19,000 unchanged). |
| `src/game/missions/data/jobs.js` | `SIDE_JOBS` tiers (taxi, ambulance, fire, vigilante) | taxi $250/$500/$800, ambulance $300/$600/$1,000, fire $350/$650/$900, vigilante $300/$600/$1,000 -> **$500 / $750 / $1,000 for all four** | The new player's first money; the top of the plan's $200-$1,000 a run. Gaps (25-70 s) unchanged. |

Tried and dropped (each broke a check that pins the plan's exact range, or did almost nothing): courier Uptown
$2,000-$3,500 (courier runs must span exactly $1,000-$4,000), turf corners +$1,000 (turf spans exactly $4,000-$12,000),
the casino getaway +$1,000 (getaways span exactly $2,000-$6,000), Last Stand +$1,000, the pistol $800. Holdups and the
Bounty Board already sit at the top of their plan ranges.

Checks whose exact amounts moved with the numbers (updated to the new numbers, none loosened):
- `check:robbery`: everything taken, scouted, at night = ($5,500 + $3,000) x 1.3 = **$11,050** (was $7,800).
- `check:property`: the starter apartment is exactly $25,000 and the other five stay inside $40,000-$90,000; a $25,000
  purchase and its $12,500 sell-back through the real wallet (was $40,000 / $20,000).
- `check:boards`: Rich_A's net worth counts the apartment at its list price, $25,000: **$213,000** (was $228,000).

## Known fast paths
- **Fixed Dec 21 (a/online-chopfix):** the chop shop (`worker/vehicles.js`, Rustbucket Salvage) paid 20-25% of a street
  car's value (an SUV $5,600) up to 8 times a real day, 2 minutes apart, with reason `sale`: the cheat flag (33.5)
  didn't stop it and the Earners board and the stats didn't count it ($30,000-$45,000 in ~25 minutes). Now: reason
  `carsale` (an earning: the cheat flag pays $0, the Earners board and stats count it), 10-20% of the value (Beater 20%,
  Everyday 16%, Sport 12%, Exotic 10%, minus up to 5 points for damage), one sale every 4 minutes, at most 4 a real day.
  An SUV-only chopper gets 4 sales, $17,920, in a day (`check:pace` "the chop shop fast path" pins at most 4 sales and
  <= $22,400, the ledger reason and the stats). The first-hour and long-run results above are unchanged (the
  simulation chops rarely, weight 2; long seed 2's mansion 22.6 -> 22.9 h).
- Still open: a street supercar ($360,000, Exotic) chops for $36,000 at 10%, 4 a day = $144,000 if a player finds four
  (half carry a tracker). A bigger one: a registered car sold back at Clean Plates pays 50% of its value
  (`sellBack`, 35.3), so a supercar registered for $54,000 sells back for $180,000 (each car once; it needs a garage
  slot). Both for A-register's lane: an absolute cap per sale or a lower share for the Exotic tier.
- A drag-race grinder (prize $1,000, gap 30 s) is faster than the mix; the day cap ($75,000) holds it.

## The tutorial (`src/game/tutorial.js`)
- A signed-in account's first time in this browser, if the server says it's new (fewer than 3 paid jobs, `/api/stats`):
  a phone message from Nadia Voss, the fixer ("how to make money": the job board, side jobs, races, street events, save
  up for a place), then five tips: **Cash and Bank** (what death and arrest cost, bank at an ATM), **the job board · O**
  (contacts, reputation, today's challenges), **your objectives** (the checklist top right, the yellow marker and route),
  **Clean Plates** (register a car you took; Rustbucket buys the rest), **homes** (For sale signs, apartments from
  $25,000, guarded houses earn 1% a day but can be raided). Each card shows 9-13 s with a time bar and moves on by itself;
  NEXT / SKIP work when the pointer is free.
- One small card on the left (left 16 px, top 38%), away from the objective cards (centre, 15% and 58%), the checklist
  and the contact calls (top right). It **queues behind the objective title and pass/fail cards**: while either is up
  nothing shows, and a card that comes up while a tip shows puts that tip back at the front. Also held while the pause
  menu is open and before the game has started.
- Once per account: localStorage `dd_tutorial_v1` `{ <lower-case name>: cards shown }`; a reload carries on, another
  account in the same browser gets its own, an account with jobs done is just marked as seen. Guests: nothing, no call.
- Mounted from `src/main.jsx` (one import, like the job board); plain DOM, the HUD's colours (hudTheme.js).

## The stats screen (MENU > ONLINE > STATS)
- `worker/stats.js` (`Stats.read`), route `/api/stats { token }` in `worker/world.js` (401 without a session). Every number
  is a query on what the server already records; nothing new is stored and no migration:
  jobs done (`mission_xp.jobs`, cheated jobs don't count), earned this week (from Monday 00:00 Arizona, the boards' week)
  and in all (ledger reasons `prize`, `mission`, `carsale`: the Earners board's rule), the biggest single payout (with
  the job's name or the prize), homes owned, registered cars (and boats/helicopters), guns owned, reputation with each
  contact (the job board's sums), deaths and arrests (each reported event once, a free one included). Play time isn't
  recorded by the server, so it isn't shown.
- `src/ui/StatsScreen.jsx`: a grid of the numbers and a reputation row per contact; guests see "Sign in to keep stats";
  REFRESH asks again. `OnlinePanel.jsx` has a STATS row (SHOW / HIDE), closed until opened like the leaderboards, so the
  menu costs the server nothing by itself.

## The 4-player hour (in check:pace)
One booted game (signed in, the economy and the tutorial running, the real objective cards) and three more accounts on
the same World, one simulated hour: crew jobs through the mission engine every 8 minutes (an API player accepts the
invite), solo jobs, side-job prizes, a death or an arrest each, stats and boards reads. No console errors or unhandled
rejections; every player's ledger adds up to their Cash + Bank; their stats match the database; the tutorial got through
every card, held back by an objective card, never over one.

## Owner's decision (Dec 21 22:27Z)
Abdallah: "Go back to $40,000" for the starter apartment. `property-data.js` is back at $40,000; the pay changes (low-tier houses, side jobs) and the chop shop fix stay. `check:pace` targets now: median 55-90 min (measured 68.9), at least half within 90 min (23 of 24 within the hour's old target list), fastest at least 40, slowest at most 120 (53.2-99.7). `check:property` expects $40,000 (buy $40,000, sell back $20,000); `check:boards` Rich_A $228,000 again. The tutorial reads the price from the data, so it says $40,000.
