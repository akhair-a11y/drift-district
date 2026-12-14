// Stage 27 redevelopment: which city to build. Since R4 the redeveloped city (world-plan.js) is the game's map; the
// old 14 x 14 grid city stays as a restore point: add ?map=old to the page address (or set globalThis.DD_NEWMAP =
// false before load; headless checks: DD_NEWMAP=0 node scripts/check-*.mjs). Everyone in an online room must use the
// same map.
const OLD = (typeof location !== "undefined" && /[?&]map=old\b/.test(location.search || "")) || globalThis.DD_NEWMAP === false ||
  (typeof process !== "undefined" && !!process.env && process.env.DD_NEWMAP === "0");
export const NEWMAP = !OLD;
