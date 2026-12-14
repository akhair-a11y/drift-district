// Stage 27 redevelopment: which city to build. The new city (world-plan.js) is behind a test switch until it is
// finished: add ?map=new to the page address (or set globalThis.DD_NEWMAP = true before load, as the checks do).
// Everyone in an online room must use the same map.
export const NEWMAP = (typeof location !== "undefined" && /[?&]map=new\b/.test(location.search || "")) || globalThis.DD_NEWMAP === true;
