# Smooth start (roadmap P9, owner's report Dec 14, 2026)

His words: "when you first start the game, for a few seconds the game is slow, laggy and glitchy, fix this so it
always runs smooth".

## What was wrong (measured headless with `scripts/tmp/first10.mjs`-style runs)
- The start-up warm-up (`39-warmup.js`: raceway 380-420 ms, a throwaway of each vehicle design for seat fitting,
  60-570 ms each, shader compile) ran one job per frame while the city was already playable behind "Click to play":
  about 1.5 s of CPU in 16 frames of 30-500 ms each, right as you start.
- Things seen for the first time after start were built then: about 45 buffers were first sent to the GPU in the
  first 10 s of play (walking, getting into the car, driving); on a real GPU each new shader or upload is a stutter.
- Those slow frames fed the Ultra dynamic resolution (`gfx.ema > 21 ms` for 2 s lowers the scale), so the picture
  could drop to a blurry resolution and take a long time to climb back.

## What it does now
- **Loading screen** (`DriftDistrict.jsx`, `load` state, set through `ui.setLoad`): "DRIFT DISTRICT", a bar and a
  percentage, over the whole screen while the warm-up runs. "Click to play" shows only after it.
- **Gate:** `boot` in `ctx.js` (`ready`, `progress`). `33-input-handlers.js` ignores the starting click / key until
  `boot.ready`.
- **Warm-up** (`39-warmup.js`): jobs run up to 12 ms per frame (`BUDGET`, at least one job each frame). After the old
  jobs: `textures` (every texture of every material and shader uniform, `renderer.initTexture`) and `full frame`
  (`fullFrame()`: every hidden object shown, nothing culled, one `renderFrame(0)` through the real path, so shaders are
  built for the targets they're really drawn to, shadows and post effects included, and every buffer is sent; lights
  keep their visibility, because the number of lights is part of every shader). Then `finish()`: `boot.ready`, the
  loading screen goes, and the dynamic-resolution history is reset (scale back to the max).
- Headless: `__DD_HEADLESS` (set by `scripts/headless.mjs`) leaves the jobs to the checks and opens the gate, so the
  other checks start as before; `check:start` closes it again and plays the real sequence.

## Adding things later
Anything built, decoded or first shown mid-play (a model set, an effect, a room) should get a warm job in
`makeJobs()` before `shaders`, or be built in `init()`. `check:start` will catch new shaders or uploads in the first
10 s of its walk / get-in / drive.

## Gate
`npm run check:start` (`scripts/check-start.mjs`, in `check:all` and `deploy.yml`): a click or key does nothing while
loading; the warm-up finishes and the bar counts up to 100%; enough textures are sent ahead; the loading frames
don't lower the resolution; after loading a click starts; in the first 10 s of play no shader is built, at most 4
textures and 40 buffers are first sent; CPU frame times (step + render) stay close to steady play (95th percentile
and slowest frame). Real GPU time can't be measured in this sandbox.
