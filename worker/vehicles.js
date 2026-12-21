// Server-side 35.1 quote. Only a trusted vehicle lookup supplies provenance.
// No registration, ownership transfer, spending or browser route at this stage.
import { streetValue } from "../src/game/vehicle-values.js";

const blocked = [
  ["cheatSpawned", "Cheat vehicles cannot be registered."],
  ["stolenWithCheats", "You took this vehicle while cheats were active."],
  ["police", "Police vehicles are restricted."],
  ["emergency", "Emergency vehicles are restricted."],
  ["military", "Military vehicles are restricted."],
  ["raceEvent", "Return this vehicle to the race organizer."],
  ["mission", "This vehicle belongs to a mission."],
  ["minigame", "This vehicle belongs to a minigame."]
];

export function registrationQuote(lookup, vehicleId, accountId) {
  if (!Number.isSafeInteger(accountId) || accountId <= 0)
    return {ok:false, error:"Sign in to register a vehicle."};
  const vehicle = lookup(vehicleId);
  if (!vehicle) return {ok:false, error:"Vehicle not found."};
  if (vehicle.ownerId != null)
    return {ok:false, error:vehicle.ownerId === accountId ?
      "You already own this vehicle." : "Another player owns this vehicle."};
  for (const [flag,error] of blocked) if (vehicle[flag]) return {ok:false,error};
  const quote = streetValue(vehicle.model);
  if (!quote || vehicle.origin !== "street" || vehicle.stolenWithCheats !== false)
    return {ok:false, error:"Only verified street vehicles can be registered."};
  return {ok:true, ...quote};
}
