// Online plan 35.6 (A-owncraft): what boats and helicopters are worth, for the server (worker/vehicles.js) and the
// game (owned-craft.js). Pure data, no imports (the Worker imports it too). Whole dollars. The registration fee is the
// cars' rule: 15% of the value, at least $1,000. The Coast Patrol launch is restricted (like a police car) and has no
// entry. Model ids: "boat:<kind>" for the four boat.js kinds (patrol left out), "heli" for the helicopter.
function entry(kind, name, value) {
  return Object.freeze({ kind, name, value, fee: Math.max(1000, Math.round(value * 15 / 100)) });
}

export const craftValues = Object.freeze({
  "boat:motor": entry("boat", "Bayrunner", 45000),
  "boat:speed": entry("boat", "Sea Viper", 120000),
  "boat:cruiser": entry("boat", "Harbor Queen", 240000),
  heli: entry("heli", "Helicopter", 300000),
});

// where they're kept: one shared marina and one shared helipad (the row's `home`), up to CRAFT_MAX of each per player
export const CRAFT_HOMES = Object.freeze({ boat: "marina", heli: "helipad" });
export const CRAFT_MAX = 3;

export function craftValue(model) {
  return typeof model === "string" && Object.hasOwn(craftValues, model) ? craftValues[model] : null;
}
export const craftKindOfHome = (home) => (home === "marina" ? "boat" : home === "helipad" ? "heli" : null);
