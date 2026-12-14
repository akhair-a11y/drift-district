// Links from the React shell into the game: DOM refs for the HUD, React state setters and
// the settings refs (cfgRef.current, lookRef.current ...). Filled in by DriftDistrict.jsx before init().
export const ui = {};

// start-up: the loading screen stays up (and clicks / keys don't start the game) until the warm-up in
// 39-warmup.js has done the slow first-time work. progress 0..1 drives the loading bar.
export const boot = { ready: false, progress: 0 };
