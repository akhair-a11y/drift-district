# FPS and ping counter (his ask, Dec 14)

"add a ping and fps counter". Live on the HUD.

- A small glass pill at the top of the top-right stack (above the camera chip): `60 FPS · 42 MS`.
- FPS: from real frame times (`performance.now`, not the game's capped or hit-stop-slowed dt), averaged over about
  half a second and rewritten at most 4 times a second, so it doesn't flicker. Green 50+, amber 30 to 49, red under 30.
- Ping: only while online. Every 2 s the game sends `{t:"ping", c}`; the game server (`worker/index.js`) already
  answered that with `{t:"pong", c}`, so no server change. Round trip in ms, smoothed (big changes come through fast).
  Green up to 80, amber up to 160, red above. No answer for 6 s shows `—`. Leaving the room hides it.
- Setting: Settings > Camera & HUD > FPS & ping (`cfg.perfHud`, on by default).
- Cost: about 0.3 µs per frame headless; the pill's HTML is only rewritten when the text changes.

Files: new `src/game/perf-hud.js`; one call in `hud-dom.js` (`stepPerfHud()`), one case in `23-online.js`
(`"pong"`), the pill in `DriftDistrict.jsx` (`perfRef`), `perfHud` in `config.js`, the toggle in `ui/SettingsMenu.jsx`.
Kept clear of the minimap, GPS strip and the other panels.

Test: `npm run check:perf` (`scripts/check-perf-hud.mjs`, in `check:all` and `deploy.yml`): on by default, FPS reads
60 / 40 / 22 in green / amber / red from wall time, steady under jittery frames with at most 4 rewrites a second, no
ping offline, one ping per 2 s online, 45 / 120 / 250 ms in green / amber / red, `—` with no answers, hidden after
leaving, the setting hides and shows it, the server still answers pings, the pill and toggle are in the UI, cost.
