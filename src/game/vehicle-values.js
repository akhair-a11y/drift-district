// Stage 35.1. Model keys match the street fleet. Shared immutable catalogue,
// no imports from the renderer. Registration quotes are whole dollars.
function entry(tier, value) {
  return Object.freeze({tier, value, fee: Math.max(1000, Math.round(value * 15 / 100))});
}

export const streetValues = Object.freeze({
  van:    entry("Beater",    6000),
  taxi:   entry("Beater",    9000),
  sedan:  entry("Everyday", 16000),
  bike:   entry("Everyday", 12000),
  suv:    entry("Everyday", 28000),
  pickup: entry("Everyday", 24000),
  truck:  entry("Everyday", 31000),
  bus:    entry("Everyday", 35000),
  luxury: entry("Sport",    72000),
  trail:  entry("Everyday", 34000),
  muscle: entry("Sport",    85000),
  super:  entry("Exotic",  360000)
});

export function streetValue(model) {
  return typeof model === "string" && Object.hasOwn(streetValues,model) ? streetValues[model] : null;
}
