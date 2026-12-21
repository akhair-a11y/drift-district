// Online plan 33.4: the one price list. Every shop that charges a signed-in player looks its price up here, on the
// server: the browser only names what it buys (a kind, an item and, where it applies, a quantity) and a purchase id;
// the amount always comes from these tables, and wallets().change() takes it (Cash first, then Bank, never below 0).
// A purchase id charges once (the ledger's UNIQUE(user, reason, source), source "<kind>:<item>:<id>").
// Guests never reach this file: their shops stay free and make no request (src/game/shop-buy.js).
// The browser imports the tables only to show the prices; a number it sends is never used.
// Plan ranges (PLAN.md "Money"): ammo $50-$500, armour $1,000, clothes $20-$5,000, respray/repairs/mods $200-$30,000.
// 36.1: guns are bought once (kind "weapon", reason "weapon") and then owned: the server keeps the list
// (table owned_weapons, armory() below) and gives back only those on load. Balance pass in stage 40.

// ammo: one box of a gun's rounds (the box sizes are the gun shop's, src/game/gunshop.js AMMO_BOX); grenades one each
export const AMMO = {
  pistol: 120,     // 48 rounds
  revolver: 150,   // 24 rounds
  smg: 250,        // 120 rounds
  rifle: 300,      // 90 rounds
  shotgun: 180,    // 24 shells
  sniper: 400,     // 15 rounds
  rpg: 500,        // 4 rockets
  grenade: 150,    // one grenade for the Tactical Belt (a refill buys the missing ones)
};
export const ARMOUR = { vest: 1000 };   // body armour, filled to 100

// clothes, by "<slot>:<item id>". BASE bodies (src/game/base-body.js, MakeHuman items): hair, brows, outfit, shoes,
// hat, glasses, ears, neck, wrist, ankle, bag. NEW / CLASSIC bodies (the look's own fields): top, bottom, shoe, cap,
// haircut, facial, shades. Taking something off ("none") is always free. dye:<colour> recolours a piece (top, bot,
// shoe, jacket, hatCol) or the hair; print:back is the back print. Skin, eyes, build and body shape are free.
const tier = (price, ids) => Object.fromEntries(ids.split(/\s+/).filter(Boolean).map((id) => [id, price]));
const slot = (name, ...tiers) => Object.fromEntries(tiers.flatMap((t) => Object.entries(t)).map(([id, p]) => [name + ":" + id, p]));
export const CLOTHES = {
  ...slot("hair",
    tier(120, "bob01 bob02 culturalibre_hair_01 culturalibre_hair_02 culturalibre_hair_05 long01 ponytail01 short01 short02 short03 short04"),
    tier(160, "afro01 rehmanpolanski_hair_bun_brown toigo_blunt_bob toigo_blunt_bob_with_bangs toigo_curled_under_bob toigo_curled_under_bob_with_bangs toigo_inverted_bob toigo_inverted_bob_with_bangs"),
    tier(240, "braid01 elvs_double_mh_braid elvs_french_braid_variation elvs_reverse_french_braid_bun")),
  ...slot("brows", tier(40, "eyebrow001 eyebrow002 eyebrow003 eyebrow004 eyebrow005 eyebrow006 eyebrow007 eyebrow008 eyebrow009 eyebrow010 eyebrow011 eyebrow012")),
  ...slot("outfit",
    tier(250, "male_worksuit01 wdg_mycenaean_tunic"),
    tier(300, "female_sportsuit01 female_sportsuit01_racer"),
    tier(380, "female_casualsuit01 female_casualsuit02 male_casualsuit01 male_casualsuit02 male_casualsuit03 male_casualsuit04 male_casualsuit05 male_casualsuit06"),
    tier(950, "mindfront_kimono toigo_strapless_ruffle_top_dress toigo_cut_out_dress"),
    tier(1200, "toigo_dress_with_tiered_skirt toigo_halter_dress_midi toigo_bodice_dress_with_lace_ruffle_skirt"),
    tier(1600, "aethelraed_flapper_dress"),
    tier(2400, "female_elegantsuit01 male_elegantsuit01 toigo_female_suit"),
    tier(3200, "toigo_female_double-breasted_suit toigo_male_double-breasted_suit toigo_suit_with_jacket_and_bowtie"),
    tier(4200, "toigo_suit_with_dinner_jacket"),
    tier(4800, "toigo_halter_dress_with_fluted_skirt")),
  ...slot("shoes",
    tier(120, "shoes01 shoes02 shoes03 shoes04 shoes05 shoes06"),
    tier(160, "punkduck_running_shoes_01"),
    tier(280, "punkduck_winter_boots toigo_ankle_boots_female toigo_ankle_boots_male"),
    tier(450, "mindfront_shoes_oxford_female mindfront_shoes_oxford_male"),
    tier(650, "culturalibre_hero_boots_1 rehmanpolanski_viking_boots")),
  ...slot("hat",
    tier(45, "punkduck_sun_visor_sports_visor"),
    tier(60, "elvs_slouchy_beanie1 mindfront_knitted_hat_01"),
    tier(80, "mindfront_fishing_hat_01 mindfront_patrol_cap"),
    tier(280, "fedora01 fedora_cocked"),
    tier(400, "culturalibre_cl_bowler_hat"),
    tier(750, "elvs_tophat1")),
  ...slot("glasses",
    tier(150, "punkduck_glasses_modern_form spamrakuen_sagerfrogs_glasses_01 spamrakuen_sagerfrogs_glasses_02 spamrakuen_sagerfrogs_glasses_03 spamrakuen_sagerfrogs_glasses_04 spamrakuen_tbm_glasses_frames_01"),
    tier(220, "punkduck_sport-sunglasses"),
    tier(480, "toigo_round_glasses_leopard")),
  ...slot("ears",
    tier(180, "elvs_double_hoops elvs_twisty_hoops1"),
    tier(300, "punkduck_wireless_headset"),
    tier(850, "toigo_pearl_earrings"),
    tier(950, "punkduck_pearl_chain_earrings")),
  ...slot("neck", tier(250, "punkduck_lace_choker"), tier(600, "punkduck_necklace_native_american_fashion")),
  ...slot("wrist", tier(450, "culturalibre_cl_spiral_bracelets"), tier(1500, "joachip_ring_1")),
  ...slot("ankle", tier(700, "elvs_pearl_anklet_1")),
  ...slot("bag", tier(20, "punkduck_shopping_bag01"), tier(1800, "punkduck_handbag01")),
  // NEW / CLASSIC bodies
  ...slot("top", { tank: 30, tee: 40, long: 60, polo: 70, shirt: 90, hoodie: 120, jacket: 650 }),
  ...slot("bottom", { shorts: 45, joggers: 60, pants: 90 }),
  ...slot("shoe", { sneakers: 120, boots: 250 }),
  ...slot("cap", { headband: 20, beanie: 30, cap: 35, beret: 60 }),
  ...slot("haircut", tier(60, "short buzz sidepart long wavy bob pony bun curly spiky"), tier(90, "braids mohawk afro"), tier(20, "bald")),
  ...slot("facial", tier(30, "stubble mustache goatee beard full")),
  ...slot("shades", { on: 150 }),
  ...slot("dye", { top: 25, bot: 25, shoe: 25, jacket: 25, hatCol: 25, hair: 80 }),
  ...slot("print", { back: 50 }),
};

// car work at Ayan Autos. respray = "paint"; a mod level is "<mod>:<level>" (1-3; STOCK / off is free)
export const MODS = {
  paint: 500, rim: 600, neon: 750, nitro: 10000,
  "finish:1": 800, "finish:2": 1500, "finish:3": 2500,               // gloss, metallic, matte
  "tint:1": 300, "tint:2": 500, "tint:3": 800,                       // light, dark, limo
  "spoiler:1": 1200, "spoiler:2": 2500, "spoiler:3": 4500,           // lip, wing, GT wing
  "engine:1": 2500, "engine:2": 7500, "engine:3": 15000,
  "brakes:1": 1000, "brakes:2": 3000, "brakes:3": 6000,
  "handling:1": 1500, "handling:2": 4500, "handling:3": 9000,
};
// repairs: a call-out fee plus each % of damage; the browser sends the damage % (1-100, capped here).
// Later (a server-side car record, stage 35) the server can check the damage itself.
export const REPAIR = { base: 200, perPct: 20 };

// 36.1 guns (PLAN.md "Weapons and the locker": pistol $800-2,500, SMG $4,000-8,000, shotgun $3,000-6,000, rifle
// $9,000-15,000, sniper $20,000, launchers and heavy $40,000-60,000). Bought once, then yours (owned_weapons).
// Melee (fists, the bat, the axe) is free for everyone and never recorded.
export const GUNS = {
  pistol: 1200,    // the handgun
  revolver: 2200,  // the heavy handgun
  smg: 5500,
  shotgun: 4000,
  rifle: 12000,    // the assault rifle
  sniper: 20000,
  rpg: 50000,      // the rocket launcher (heavy)
};
export const FREE_MELEE = ["fists", "bat", "axe"];

export const MAX_QTY = 10;   // most boxes (or grenades) in one purchase
// kind -> the wallet's reason (worker/money.js: all of these take Cash first)
export const REASON = { ammo: "ammo", armour: "armour", clothes: "clothes", repair: "repair", mod: "mod", weapon: "weapon" };
const own = (o, k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k);

// the price of one purchase, or null when it isn't for sale (unknown kind or item, bad quantity)
export function priceOf(kind, item, qty = 1) {
  if (qty === undefined || qty === null) qty = 1;
  if (!Number.isSafeInteger(qty) || qty < 1) return null;
  if (kind === "ammo") return own(AMMO, item) && qty <= MAX_QTY ? AMMO[item] * qty : null;
  if (qty !== 1 && kind !== "repair") return null;
  if (kind === "armour") return own(ARMOUR, item) ? ARMOUR[item] : null;
  if (kind === "clothes") return own(CLOTHES, item) ? CLOTHES[item] : null;
  if (kind === "mod") return own(MODS, item) ? MODS[item] : null;
  if (kind === "weapon") return own(GUNS, item) ? GUNS[item] : null;
  return null;
}
// repair: qty is the damage % (1-100); anything above 100 is charged as 100
export function repairPrice(pct) {
  if (!Number.isSafeInteger(pct) || pct < 1) return null;
  return REPAIR.base + REPAIR.perPct * Math.min(100, pct);
}
export const priceFor = (kind, item, qty) => (kind === "repair" ? (item === "car" ? repairPrice(qty) : null) : priceOf(kind, item, qty));

const ID = /^[A-Za-z0-9._-]{4,40}$/;
const usd = (n) => "$" + Number(n).toLocaleString("en-US");

/* ---------------- 36.1: owned weapons (table owned_weapons, migration 11 in worker/db.js) ---------------- */
// One row per gun a player owns. `how` says where it came from ("bought" here; later parts may add mission pickups
// or take rows away on arrest / a locker raid: 36.3, 36.4). Melee is never recorded (always free).
export const OWNED_WEAPONS_SCHEMA = `CREATE TABLE IF NOT EXISTS owned_weapons (
     user_id INTEGER NOT NULL,
     weapon TEXT NOT NULL,            -- a gun id from GUNS (src/game/18-combat-core.js WEAPONS)
     at INTEGER NOT NULL,             -- server time it became yours
     how TEXT NOT NULL DEFAULT 'bought',
     PRIMARY KEY (user_id, weapon)
   );`;
export function armory(sql, now = Date.now) {
  return {
    list: (uid) => sql.exec("SELECT weapon FROM owned_weapons WHERE user_id = ? ORDER BY weapon", uid).toArray().map((r) => r.weapon),
    owns: (uid, w) => sql.exec("SELECT 1 AS y FROM owned_weapons WHERE user_id = ? AND weapon = ?", uid, w).toArray().length > 0,
    // true when it was added (false: already owned or not a gun)
    grant(uid, w, how = "bought") {
      if (!own(GUNS, w)) return false;
      if (this.owns(uid, w)) return false;
      sql.exec("INSERT INTO owned_weapons (user_id, weapon, at, how) VALUES (?, ?, ?, ?)", uid, w, now(), String(how).slice(0, 16));
      return true;
    },
    revoke(uid, w) { sql.exec("DELETE FROM owned_weapons WHERE user_id = ? AND weapon = ?", uid, w); },
  };
}
// a loaded save's weapon list, checked against what the server says you own: guns you don't own are left out
// (a faked or old save can't hand them back); melee stays (free). Returns a copy; the stored save is untouched.
export function keepOwned(save, owned) {
  if (!save || typeof save !== "object" || !save.weapons || typeof save.weapons !== "object") return save;
  const have = new Set(owned || []), weapons = {};
  for (const [id, v] of Object.entries(save.weapons)) if (FREE_MELEE.includes(id) || have.has(id)) weapons[id] = v;
  return { ...save, weapons };
}

// wallet: wallets(storage) from money.js; arms: armory(sql) (without it guns aren't for sale).
// { ok, price, cash, bank, guns? } or { ok: false, error, status, price? }.
// No await anywhere: the look-up and the charge run as one piece of the Durable Object's single thread.
export function shop(wallet, arms = null) {
  function buy(uid, b = {}) {
    const kind = b.kind, item = b.item, qty = b.qty === undefined || b.qty === null ? 1 : b.qty;
    if (!own(REASON, kind)) return { ok: false, error: "That isn't for sale.", status: 400 };
    const price = priceFor(kind, item, qty);
    if (price === null || (kind === "weapon" && !arms)) return { ok: false, error: "That isn't for sale.", status: 400 };
    if (typeof b.id !== "string" || !ID.test(b.id)) return { ok: false, error: "Bad purchase id.", status: 400 };
    const source = `${kind}:${item}:${b.id}`;
    if (source.length > 128) return { ok: false, error: "That isn't for sale.", status: 400 };
    if (kind === "weapon" && arms.owns(uid, item)) return { ok: false, error: "You already own that gun.", owned: true, guns: arms.list(uid), status: 409 };
    let have;
    try { have = wallet.balance(uid); } catch (e) { return { ok: false, error: "That didn't go through.", status: 400 }; }
    if (have.cash + have.bank < price)
      return { ok: false, error: `Not enough money. That costs ${usd(price)}; you have ${usd(have.cash + have.bank)}.`, price, status: 402 };
    try {
      const w = wallet.change(uid, price, REASON[kind], source);
      if (kind === "weapon") {   // 36.1: paid, so it's yours (if recording it fails, the money goes back)
        try { arms.grant(uid, item, "bought"); } catch (e) {
          try { wallet.change(uid, price, "refund", source + ":back"); } catch (e2) { /* the ledger shows both */ }
          return { ok: false, error: "That didn't go through.", status: 400 };
        }
        return { ok: true, price, cash: w.cash, bank: w.bank, guns: arms.list(uid) };
      }
      return { ok: true, price, cash: w.cash, bank: w.bank };
    } catch (e) {
      if (/already/i.test(e.message)) return { ok: false, error: "Already paid.", status: 409 };
      if (/insufficient/i.test(e.message)) return { ok: false, error: `Not enough money. That costs ${usd(price)}.`, price, status: 402 };
      return { ok: false, error: "That didn't go through.", status: 400 };
    }
  }
  return { buy };
}
