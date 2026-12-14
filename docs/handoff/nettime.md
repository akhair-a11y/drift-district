# Online world time fix (Dec 14, 2026)

Owner's report: "when someone joins my world, that player's time is weird, it jumps back and forth".

## Cause
1. **Main cause.** The host's world snapshot (`t: "w"`) sent its fast-forward flag as the field `f`. The game server
   (`worker/index.js`, `m.f = me.id`) overwrites `f` on every message with the sender's id. So every guest read
   "fast-forward on" all the time (`set_guestFast(!!m.f)` was always true), and its clock ran 30x fast. It got
   ahead of the host, then snapped back when it was more than 0.3 h off. That repeated every few seconds.
2. Each game counted the time of day with its own frame time, which the main loop caps at 0.05 s. A slow or hidden
   host tab fell behind real time (no frames means no clock), so joiners snapped back when it came back.
3. The shared sim clock (`netClockOff`, used for traffic lights and timers) could step backwards. It snapped on
   gaps over 1.5 s and eased toward a jittery target, and it was set back to 0 when you left or the host dropped.

## Fix
- `31-online-sync.js` `sendWorld`: the fast flag is now `ff`. The snapshot also carries `rt` (the host's clock rate,
  hours per real second) and `te` (a counter the host bumps when the time is set on purpose).
- `03-time-weather.js` `advanceTod`: the host runs the time of day on real time (`performance.now`), and catches a
  long gap up in 1 s steps. Guests follow the host's last sample, predicted forward at `rt` (`net.tw`). When behind,
  a guest speeds up to 3x, or jumps forward if far behind or back from a hidden tab. When ahead, it slows down or
  stands still. It never steps back, except when `te` changes (the host set the time). `todRateAt(h, flow)` is the
  rate.
- `applyWorld`: a guest takes the time once on joining, after that only through `net.tw`. While a guest's own time
  change travels to the host (`net.todHold`, 2.5 s), the guest isn't pulled back. When a new host takes over
  (`23-online.js` "leave"), the guest carries on from the new host's clock with no jump (`net.tw.adopt`).
- Sim clock: `applyWorld` sets `net.clockTarget`. `followFrameClock(dt)` (called in `35a-step-drive.js` in place of
  `now += netClockOff`) eases toward it at half to double speed, so it never runs backwards. `resetWorldFollow()`
  (`23-online.js`) clears the follow state on join, leave and taking over. It no longer zeroes `netClockOff`.
- `22-game-api.js` `setTod` and the host's "tod" event bump `todEpoch`.

## Shared core files touched (small edits)
`31-online-sync.js`, `23-online.js`, `35a-step-drive.js` (one line), `22-game-api.js` (one line), `03-time-weather.js`.

## Gate
`npm run check:nettime` (`scripts/check-nettime.mjs`, in `check:all` and `deploy.yml`) uses a fake wall clock. The host
runs 60 fps, then 12 fps, is hidden 20 s, then stutters, then sets 06:00. A late joiner at another time of day replays
those snapshots with 40 to 400 ms delay on its own frame rate (60, 15, hidden 10 s, stutters). The gate checks that
the joiner's time never goes back, stays within about 2.5 game minutes of the ideal world clock, takes the 06:00 set,
and that the sim clock never runs back. It also covers a guest's own time change and a new host taking over. On the
old code it fails: 143 steps back, worst 6 game hours.

## If it comes back
- Never add a world snapshot field named `f` (the server owns it). Check other messages the same way.
- Tuning is in `advanceTod`: catch-up gain 0.8, max 3x, jump-forward threshold max(0.4 h, 12 s of rate).
