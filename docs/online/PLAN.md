# Drift District Online plan

Owner's plan, Dec 20, 2026. Added to the repo Dec 21, 2026 (A-online-plan). Stage-by-stage parts: [stage files](README.md).

Drift District becomes one always-on online world: every player signs
in, joins the same city, and keeps their money, cars, houses and guns
between sessions. Missions around the map are how you earn; houses,
registered cars and gear are what you spend on; dying and getting
arrested cost you.

## The goal

- **One world, no room codes.** Press Play, sign in, and you are in the
  shared city with whoever else is online. Like a Minecraft server: the
  world keeps its state when everyone leaves, and you pick up where you
  left off.

- **Accounts.** Username and password only. Your save lives on the
  server, so it follows you to any computer.

- **An economy that matters.** Cash and a bank balance, earned through
  missions, stolen-car sales and side jobs, spent on houses, car
  registration, guns, ammo and upgrades.

- **Houses you own.** Buyable homes with full interiors, a garage for
  your registered cars and a locker for your guns.

- **Cars you own.** Steal a car, take it to a registration shop, pay a
  fee based on its value, and it becomes yours: stored in your garage,
  recoverable after a crash, and able to drive itself to you when you
  call it.

- **Lots of missions.** House robberies with guards and safes,
  assassinations, car theft orders, armored trucks, bounties, races for
  cash, smuggling and more, placed all over the map.

- **Risk.** You lose part of your cash and gear when you die or get
  arrested, so banking money and storing guns at home matter.

Everything already in the game (driving, combat, police, minigames,
interiors, the activity manager, the shared-world wanted system) is
reused. This plan adds the online, saving and economy layer on top.

## How other games do it

We borrow the persistent world from Minecraft servers, the economy and
property model from GTA Online, and the stolen-car registration from GTA
6. Names and places stay original (no GTA or Rockstar names).

| Game                           | How the world works                                                                                                                                                                                                                                                                                                                                                         | What we borrow                                                                                                                                        |
|--------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|
| Minecraft (a private server)   | One world file on one server. Everyone who joins plays in it; it is saved continuously and keeps running between sessions.                                                                                                                                                                                                                                                  | One shared world for the friend group, saved on the server, that you rejoin where you left off.                                                       |
| GTA Online                     | Your character, money, cars and properties are saved to your account. The world itself is temporary: you join a session of up to ~30 players; traffic, peds and loose cars reset. Everyone can own the same apartment because the interior is a private copy per owner.                                                                                                     | Account-based saves, cash vs bank, private interior copies, personal vehicles with insurance, a “call my car” service, passive mode against griefing. |
| GTA 6 (Nov 2026)               | A stolen car only becomes yours once you register it at a shop; the fee scales with the car’s value (a few thousand for a cheap car, 20,000+ for an exotic), and you need a free garage slot. Registered cars survive wrecks, impounds and getting busted, and a delivery service brings them to you. ([source](https://beatcopgame.com/how-to-keep-stolen-cars-in-gta-6/)) | The whole steal → register → garage → deliver loop, including value-based fees and a garage-slot limit.                                               |
| Roleplay servers (FiveM-style) | A persistent server with a database: players’ money, inventory, houses and cars are stored per account, while the city simulation runs live.                                                                                                                                                                                                                                | A small server database as the single source of truth for money and ownership.                                                                        |

The common lesson: **save the player, not the whole world**. Money,
ownership, gear and progress are saved forever. Traffic, pedestrians,
police and loose stolen cars are recreated each time, as every one of
these games does. That keeps the save small and the world fresh.

## Key design decisions

The original idea has six rough spots; each gets a firm rule so every AI
worker builds the same thing.

1.  **“One world” means one shared save and one live city, with a player
    cap.** The server holds one world (world:main). Up to 8 players are
    in the live city at once (today’s tested limit). If a 9th joins,
    they go into a second live copy that shares the same save, accounts
    and economy, like GTA Online sessions. With a friend group, the
    second copy will rarely be needed.

2.  **The world doesn’t simulate when nobody is online.** Time of day,
    weather and timers are worked out from the real clock when the first
    player arrives, so it feels continuous without a server running all
    night. This keeps it on Cloudflare’s free or \$5 plan.

3.  **The server decides money and ownership; browsers can only ask.** A
    browser sends “I finished mission X” or “buy house Y”; the server
    checks it, changes the balance and saves it. Driving, physics,
    traffic and fights stay in the browsers exactly as today (the host
    player still runs traffic). This stops bugs and cheats from creating
    money and keeps the server cheap.

4.  **Safe homes for everyone, guarded houses to fight over.**
    Apartments are private copies anyone can own and nobody can attack.
    Guarded houses, villas and landmark mansions have one owner each
    (first come first served), defended by the owner’s guards, and can
    be raided and bought out by other players, only while the owner is
    online. Robbery-mission houses are separate NPC homes.

5.  **Only real street cars can be registered.** Cheat cars (buzzer,
    iamgod), mission and minigame vehicles, police and emergency
    vehicles, tanks and other players’ registered cars are flagged
    “can’t register”.

6.  **Cheats and the economy don’t mix.** With iamgod on, mission
    payouts and car sales pay nothing and registration is blocked, and
    the HUD says so. Cheats still work for fun, but they can’t buy
    anything.

## Can Cloudflare handle it

Yes for a friend group, with one thing to check first: the daily request
limit. Storage, database writes and server time are far below the free
limits; request count is the only number that could run out, and the
\$5/month Workers Paid plan removes that worry.

| Free plan limit (per day, resets 00:00 UTC)       | Limit       | Our estimate for 4 players × 3 hours                                       | Verdict                     |
|---------------------------------------------------|-------------|----------------------------------------------------------------------------|-----------------------------|
| Requests (each incoming WebSocket message counts) | 100,000     | ~605,000 messages; ~30,000 if Cloudflare’s 20:1 WebSocket discount applies | Check the dashboard (below) |
| Database rows written                             | 100,000     | ~1,500 (money changes, purchases, a position save every 30 s)              | Fine                        |
| Server time (duration)                            | 13,000 GB-s | ~1,350 GB-s (one world awake 3 hours)                                      | Fine                        |
| Stored data                                       | 5 GB total  | A few MB, even with 100 accounts                                           | Fine                        |

How the message estimate works: each player sends its state 12 times a
second (43,200 messages an hour) and the host sends the shared world 8
times a second (28,800 an hour). Cloudflare’s pricing page says “a 20:1
ratio is applied to incoming WebSocket messages” but marks it
“billing-only”, so it is unclear whether the free daily limit counts
that way. ([Cloudflare Durable Objects
pricing](https://developers.cloudflare.com/durable-objects/platform/pricing))

What to do, in order:

1.  **Check real usage now.** Cloudflare dashboard → Workers & Pages →
    the drift-district worker → Durable Objects metrics, the day after a
    long session with friends. Today’s game already sends these
    messages, so this shows whether you are near 100,000.

2.  **Cut messages where it is free to do so.** Send player state at 10
    Hz instead of 12 and skip messages when nothing moved (parked, in
    menus, inside interiors). This alone saves roughly a third.

3.  **If usage is over ~60,000 a day, move to Workers Paid (\$5/month
    minimum).** It includes 1 million requests a month, then \$0.15 per
    extra million; even the worst case (no discount, 18 million messages
    a month) adds about \$2.55.

4.  **Build a usage meter.** The world server counts messages and
    database writes per day and shows them on an admin page, and warns
    at 80% of the free limit.

## How it fits together

![online world architecture · browsers, server, database](architecture.png)

online world architecture · browsers, server, database

The browsers keep doing what they do today (the host player still runs
traffic and police); the new world server sits between them and the
database, and only it can change money, houses, cars or lockers.

## Accounts, sign-in and resuming

The title screen gets Sign in and Create account (username + password);
after that you stay signed in on that browser, and joining drops you
back where you left off.

**Sign-up and sign-in**

- Username: 3–16 letters, digits or underscore, unique, not
  case-sensitive, with a short blocklist for slurs. It is also your
  in-game name (the Style Studio look is saved to the account).

- Password: at least 8 characters. The sign-up screen says “Don’t reuse
  a password from another site.”

- The server stores only a salted PBKDF2 hash (WebCrypto, 100,000
  rounds), never the password. Wrong password 5 times in 10 minutes
  locks that username for 10 minutes.

- On success the server returns a random session token, kept in the
  browser’s localStorage. Next visit skips the sign-in screen. A Sign
  out button clears it.

- **Forgotten passwords:** at sign-up the player is shown a one-time
  recovery code to write down. Abdallah also gets an admin “reset
  password” command (see Fairness). No email is collected, so no
  personal data is stored.

- **Guest play** stays available (“Play as guest”): it plays exactly
  like today’s game: everything free (guns, clothes, cars), cheats
  allowed, nothing saved, no money or property. Guests and signed-in
  players can’t damage each other, and guests can’t enter guarded
  property.

- **Existing local saves** are not imported. Every account starts from
  the bottom: \$1,000, a basic outfit, no guns, the motel room. Only
  control settings carry over, and localStorage keeps working for guest
  play.

**What gets saved per account**

| Saved                                                            | When                         |
|------------------------------------------------------------------|------------------------------|
| Cash, bank, ledger of every change                               | Instantly, on the server     |
| Owned houses, garage contents, locker contents                   | Instantly                    |
| Registered cars (model, colour, mods, damage state, where it is) | On every change              |
| Last position, health, armour, weapons on you, wanted level      | Every 30 s and on disconnect |
| Mission progress, cooldowns, contact reputation, stats           | On mission start and end     |
| Settings, look, controls                                         | When changed                 |

**Resuming when you join**

1.  If you left less than 30 minutes ago, outdoors, with no wanted level
    and not mid-mission, you spawn exactly where you were, on foot.

2.  Otherwise you spawn at your chosen home (your house, or the starter
    motel room if you own nothing).

3.  Logging out with stars to dodge police counts as an arrest (bail
    charged), unless you were in a safe place (inside your house).

4.  A mission in progress is held for 2 minutes after a disconnect (to
    survive a dropped connection), then fails with no payout and no
    penalty.

5.  A car you were driving that is registered goes back to your garage;
    a stolen unregistered one is lost.

## Money

Two balances: **Cash** you carry (earned instantly, partly lost on death
or arrest) and **Bank** (safe, spent on big purchases). New accounts
start with \$1,000 cash, a basic outfit and no weapons. Nothing in the
economy is free: clothes, guns, ammo, armour, repairs and food all cost
money. The currency is plain dollars, shown as \$.

**Rules**

- Every money change goes through the server and is written to a ledger
  row (who, amount, reason, time). Balances can’t go below zero. The
  ledger is the audit trail if something looks wrong.

- Deposit and withdraw at the bank or any of about 8 ATMs around the
  map. The bank charges 0.5% per real day on the balance above \$25,000,
  so small savings are free and big fortunes slowly cost money. The free
  alternative is a home vault: capped in safe homes, larger but raidable
  in guarded houses (see Houses).

- Big purchases (houses, registration, insurance claims) take from Bank
  first, then Cash. Small ones (guns, ammo, food, respray) take Cash
  first.

- Players can give each other cash face to face (an interaction menu),
  capped at \$10,000 a day per player to limit account-farming.

- The existing DD Arena wallet and minigame prizes are merged into Cash.

**Where money comes from and where it goes** (first-pass numbers;
balance in stage 40)

| Earn                                            | Typical payout                              |
|-------------------------------------------------|---------------------------------------------|
| Small jobs (courier, taxi, store holdup)        | \$500 – \$2,500                             |
| House robbery (by house tier)                   | \$3,000 – \$25,000                          |
| Assassination contract                          | \$5,000 – \$15,000                          |
| Car export order / chop shop sale               | 10% – 25% of the car’s value                |
| Armored truck, smuggling, bigger jobs           | \$10,000 – \$40,000                         |
| Bank heist and other existing heists (reworked) | \$50,000 – \$150,000, split across the crew |
| Street race win, minigame win                   | \$1,000 – \$5,000                           |

| Spend                                      | Typical cost                                               |
|--------------------------------------------|------------------------------------------------------------|
| Starter apartment → mansion                | \$40,000 → \$1,500,000                                     |
| Car registration                           | 15% of the car’s value, min \$1,000                        |
| Insurance claim (destroyed registered car) | \$500 – \$5,000 by value                                   |
| Guns / ammo / armour / clothes             | \$800 – \$60,000 / \$50 – \$500 / \$1,000 / \$20 – \$5,000 |
| Respray, repairs, car mods                 | \$200 – \$30,000                                           |
| Hospital bill (death) / bail (arrest)      | see Death, arrest and fairness                             |

The target pace: a new player buys a starter apartment in about 1–2
hours of play and a mansion in about 20–30 hours. Cheat mode earns
nothing (see Key design decisions).

## Houses and properties

Homes come in two kinds. **Safe homes** (the motel room and apartments)
are private copies anyone can buy and nobody can attack. **Guarded
houses** have one owner at a time, first come first served, protected by
the owner’s own guards, and other players can raid and take them over.
Robbery-mission houses stay separate NPC homes.

| Kind                 | Price                 | Owners                 | Garage slots  | Locker slots | Home vault holds  | Can be raided |
|----------------------|-----------------------|------------------------|---------------|--------------|-------------------|---------------|
| Starter motel room   | free                  | everyone, private copy | 1 street spot | 2            | nothing           | no            |
| Apartment (6)        | \$40,000 – \$90,000   | anyone, private copy   | 2             | 4            | up to \$20,000    | no            |
| Guarded house (6)    | \$150,000 – \$350,000 | one player             | 4             | 6            | up to \$250,000   | yes           |
| Guarded villa (3)    | \$500,000 – \$900,000 | one player             | 6             | 8            | up to \$1,000,000 | yes           |
| Landmark mansion (2) | \$1,500,000           | one player             | 10            | 12           | no limit          | yes           |

**Safe homes**

- Walking through the door takes you into your own copy of the interior,
  like GTA Online apartments; ten players can own the same apartment and
  each sees only their own.

- The owner can invite friends in. Inside, PvP is off and police can’t
  follow.

- Inside every home (safe or guarded): a bed (spawn point and save), a
  wardrobe, a weapon locker, a vault, a laptop (jobs, garage list,
  security) and a door to the garage.

- Interiors reuse interior-kit.js and interiors.js: one template per
  tier with furniture swaps.

**Guarded houses**

- Bought from the For sale sign at list price. A player can hold at most
  2 guarded houses at once, so one player can’t own the whole map. The
  owner’s name shows on the map and the door.

- **Income:** each guarded house adds 1% of its price per real day to
  its vault (a \$150,000 house earns \$1,500 a day, a mansion \$15,000).
  This is the reason to hold one, and the prize for taking one.

- **Guards (included):** 4 inside a house, 6 in a villa, 8 in a mansion.
  They are friendly to the owner and friends the owner allows. Anyone
  else crossing the property line gets a 5-second “private property”
  warning, then the guards attack. They are armoured, accurate, call
  each other, and hit twice as hard as street enemies.

- **Security upgrades** (paid by the owner; daily upkeep comes out of
  the bank, and an unpaid level switches off):

  - Level 2, Patrol: 4 more guards walking the grounds outside. 10% of
    the house price, then 0.25% a day.

  - Level 3, Fortress: cameras and an alarm that warns the owner the
    moment someone steps on the property, a heavy gunner inside, and
    armoured doors that need a breach charge. Another 15%, then 0.5% a
    day.

- Each house also has a garage and a vault; only the owner can open the
  vault.

**Target houses (for robberies)**

- 20–30 NPC houses placed in different areas: suburban homes, gated
  villas, a drug lord’s estate, a jeweller’s flat, etc. Each has a full
  interior with guards (by tier), cameras, alarms, lockers and a safe.

- When a crew starts a robbery there, the house is reserved for them
  until it ends; other players see it locked. Loot respawns after a
  cooldown (e.g. 1 real hour per house).

## Raids and takeovers

A guarded house can only be taken by fighting through its guards,
holding its office, and paying its full price. The old owner keeps 80%
of the price and 90% of the vault, so losing hurts but never wipes
anyone out.

1.  **Start.** A raid can only start while the owner is online (no
    offline raids). The raider must have the house’s full price in bank
    and cash, and buys a breach kit from the fixer for 2% of the price.
    The owner gets an alert and a one-time Defend button that puts them
    inside the house.

2.  **Fight in.** Outside patrols first, then the guards inside. Inside
    guards can only be reached by going in. Explosives fired from
    outside the property line do 25% damage to guards, and outside
    guards rush attackers instead of standing in the open, so rocketing
    from a distance doesn’t work. If every raider leaves the property
    for 2 minutes, all guards reset.

3.  **Take the office.** Hold the deed terminal in the office for 60
    seconds with no defender in the room.

4.  **Buy it out.** The raider pays the list price at once: 80% goes to
    the old owner’s bank, and 20% is removed from the game. Security
    upgrades reset to the included guards.

5.  **Crack the vault.** As the new owner, the raider can open the vault
    and take 10% of what is in it. The old owner gets the other 90% as
    cash in hand when they next spawn, and is at risk until they bank
    it.

6.  **Everything else.** The raider gets 2 random weapons from the
    locker. The rest go to the old owner’s motel locker, and anything
    that doesn’t fit is sold back at 50%. Cars in the garage are never
    lost: they move to the impound lot, free to collect.

| Event                                 | Cooldown                                                       |
|---------------------------------------|----------------------------------------------------------------|
| Raider killed during a raid           | That player can’t attack that house again for 2 real hours     |
| Raid fails (all raiders dead or gone) | Nobody can raid that house for 1 hour                          |
| House taken over                      | The new owner is protected for 24 hours                        |
| House under attack                    | The owner can’t sell it or empty the vault until the raid ends |

## Cars you own

A stolen car is only temporary until you take it to a registration shop
and pay a fee based on its value; then it is yours forever, lives in
your garage, comes back after a crash, and drives itself to you when you
call it. This follows GTA 6’s loop, under our own names.

**Car values** — every street model gets a value in one data file
(vehicle-values.js), grouped in tiers:

| Tier     | Example kinds          | Value                 | Registration fee (15%) |
|----------|------------------------|-----------------------|------------------------|
| Beater   | old hatchbacks, vans   | \$4,000 – \$10,000    | \$1,000 – \$1,500      |
| Everyday | sedans, pickups, bikes | \$12,000 – \$35,000   | \$1,800 – \$5,250      |
| Sport    | muscle, sports coupes  | \$60,000 – \$150,000  | \$9,000 – \$22,500     |
| Exotic   | supercars              | \$250,000 – \$900,000 | \$37,500 – \$135,000   |

**From stolen to owned**

1.  Steal any street car (parked or from traffic). Better cars sit in
    richer areas, parked rather than driving, and some carry a
    **tracker**: stealing those adds a wanted star after 30 s unless you
    lose the cops.

2.  Drive it to a **registration shop**, an original-named garage (e.g.
    “Clean Plates”, 2–3 around the map). The shop needs: the car below
    50% damage, no wanted level, a free garage slot, and enough money.

3.  Pay the fee. The car gets new plates with your username, keeps its
    colour and mods, and is added to your garage list.

4.  No free slot or not enough money? You can still **park it in your
    garage temporarily** for 24 real hours, or sell it at a **chop
    shop** for 10–25% of its value.

**Can’t register:** cheat-spawned cars, mission and minigame vehicles,
police/emergency/military vehicles, race cars from events, cars
registered to another player, and anything stolen while cheats are on.
The shop says why.

**Owning it**

- **One personal car out at a time.** Taking another out sends the first
  home. Your car is locked to you (and to friends you allow); other
  players can’t drive or register it, but they can shoot it.

- **Always returns home.** If it is destroyed, abandoned for 10 minutes,
  or you log off, it goes back to its garage slot. Destroyed cars need
  an **insurance claim** (\$500–\$5,000 by value) before they can be
  used again; it is paid from the laptop or phone.

- **Call your car (key: K).** The car appears out of sight about 150–300
  m away on a road and drives itself to you through traffic, using the
  existing traffic pathing, then parks beside you with its lights
  flashing. A map blip shows it coming. If no road route exists (you’re
  in a field or on a roof), it parks at the nearest road and the blip
  shows where. Cooldown: 60 s.

- **Mods and paint** done at the existing customization shop are saved
  to the car.

- **Sell** a registered car back at a registration shop for 50% of its
  value (frees the slot).

## Weapons and the locker

Guns are bought (the gunshop stops being free), carried on you, and can
be lost; anything in your home locker is always safe.

- **Gunshop prices** by class: pistol \$800–\$2,500, SMG
  \$4,000–\$8,000, shotgun \$3,000–\$6,000, rifle \$9,000–\$15,000,
  sniper \$20,000, launchers and heavy weapons \$40,000–\$60,000. Ammo
  is bought separately; body armour \$1,000.

- **Carry limit:** 6 weapons on you (one per slot: melee, pistol, SMG,
  shotgun, rifle, heavy). Grenades and throwables count separately.

- **Locker:** in every home, 2–12 slots by tier (see Houses). Each slot
  holds one weapon with its ammo. Owning several homes gives several
  lockers, each at its own address. A locker in a guarded house can lose
  2 weapons to a takeover (see Raids and takeovers).

- **On death:** you drop the weapon in your hand (others can pick it up
  for 60 s) and lose 50% of carried ammo. Everything else stays with
  you.

- **On arrest:** police confiscate all weapons you carry except your
  melee weapon.

- **Weapons from missions and pickups** are yours once picked up, and
  can be stored. Cheat weapons (iamgod loadout) vanish when cheats are
  turned off and can’t go in the locker.

- **Stored on the server**, not in localStorage; guests keep today’s
  free gunshop.

## Missions

One mission framework powers everything: a mission is a data file (where
it starts, the steps, enemies, loot, payout) run by a shared engine, so
new missions are mostly data, not new code. Players find them through
contacts on the map and a job board on the phone/laptop.

**How a mission works**

- **Start:** a map icon (contact, phone call, job board, or a marker
  like a target house). Starting asks the server to reserve it; the
  server returns a mission token.

- **Solo or crew:** up to 4 players. Invite nearby players or crew;
  payout splits evenly (or by a leader-set split, at least 15% each).

- **Finish:** the browser sends the token with what happened (loot
  taken, time). The server checks the token and sane limits (time not
  impossibly short, loot within that house’s max) and pays.

- **Fail:** death of the whole crew, arrest, time running out, or the
  target escaping. No payout; no extra penalty beyond normal
  death/arrest.

- **Cooldowns:** each mission has a per-player cooldown (5–60 real
  minutes) so the best one can’t be farmed.

- **Reputation:** each contact has a level 1–5. Higher levels unlock
  bigger jobs from that contact (e.g. gated villas only at level 3).

- **Reuse:** the existing activity manager (minigames), heist code,
  police and AI enemies are the building blocks.

**House robbery, in detail** (the flagship mission)

1.  **Scout (optional):** look through windows or hack a camera to
    reveal guards, the alarm panel and the safe. Scouting adds 10% to
    the payout.

2.  **Choose stealth or loud.** Stealth: pick a lock or open window,
    avoid guards’ view cones, cut the alarm panel within 30 s. Loud:
    break in; the alarm calls police in 60–90 s (2 stars).

3.  **Inside:** guards patrol (0 in a cheap house, 2–6 in villas).
    Lockers and drawers hold cash and small loot; the safe needs a timed
    minigame (keypad or drill). Valuables (paintings, gold, electronics)
    have weight; carrying more slows you down.

4.  **Get out** and lose any wanted level. Cash is paid at once;
    valuables go to a **fence** for their value (a reason to drive
    somewhere, and to protect them on the way).

5.  Night robberies pay 20% more, and fewer people are home.

**Mission ideas** (first pass; payouts are per crew before split)

| Mission                | What you do                                                                   | Payout                  | Players |
|------------------------|-------------------------------------------------------------------------------|-------------------------|---------|
| House robbery          | Break in, beat guards or sneak, crack the safe, fence the loot                | \$3,000 – \$25,000      | 1–4     |
| Store holdup           | Rob a shop till; the clerk may fight back; escape the cops                    | \$500 – \$2,500         | 1–2     |
| Assassination contract | Kill a named target; bonus for a specific method (sniper, car bomb, melee)    | \$5,000 – \$15,000      | 1–4     |
| Car export order       | Steal a specific listed model undamaged and deliver it to the docks           | 10% – 25% of value      | 1–2     |
| Armored truck          | Stop a moving armored truck, blow the doors, grab cash bags                   | \$10,000 – \$30,000     | 2–4     |
| Bounty hunting         | Bring in a wanted NPC alive (bonus) or dead                                   | \$3,000 – \$10,000      | 1–4     |
| Courier run            | Deliver a package across the map before the timer; rivals chase you           | \$1,000 – \$4,000       | 1       |
| Drug-lab raid          | Clear a gang hideout and take the product                                     | \$8,000 – \$20,000      | 2–4     |
| Turf war               | Defend or take a gang corner against waves                                    | \$4,000 – \$12,000      | 1–4     |
| Boat smuggling         | Pick up cargo at sea and bring it ashore past coast patrol (after boats ship) | \$10,000 – \$25,000     | 1–2     |
| Helicopter cargo drop  | Fly crates between rooftops; enemies on the ground                            | \$6,000 – \$15,000      | 1–2     |
| Rescue / prison break  | Break a contact out of a police convoy or the station                         | \$15,000 – \$35,000     | 2–4     |
| Getaway driver         | Wait outside an NPC robbery, then lose the cops                               | \$2,000 – \$6,000       | 1       |
| Street race for cash   | Buy-in races; the winner takes the pot (players) or a set prize (NPCs)        | \$1,000 – \$10,000      | 2–8     |
| Side jobs              | Taxi, ambulance, firefighter, vigilante (police scanner)                      | \$200 – \$1,000 per run | 1       |
| Big heists             | Existing bank heist and others, reworked with prep missions and crew split    | \$50,000 – \$150,000    | 2–4     |
| Daily challenges       | 3 a day (e.g. “rob 2 houses”, “register a sports car”)                        | \$2,000 – \$5,000       | any     |
| Random street events   | A mugging, a crashed armored van, a car being stolen; help or join in         | \$200 – \$3,000         | any     |

**Contacts** (original characters, one per type of job): a fixer for
robberies, a broker for contracts, a car exporter at the docks, a gang
boss for turf and labs, a smuggler at the marina, and a bail bondsman
for bounties. Each has a map icon and calls you when a new job unlocks.

**Content pace:** stage 37 ships the framework with house robbery, store
holdup, assassination and car export. Stage 38 adds the rest. Each later
stage can add missions as data files only.

## Playing missions with friends (added by Abdallah, Dec 20, 11:18 PM)

Any mission can be played with friends: the leader starts it, everyone in their crew gets an invite to accept or decline, and the mission doesn't launch until everyone who accepted is there. This builds on the crew system already in the game (crew.js, request R60: invites, party membership, crew HUD, shared GPS).

(Abdallah's plan doc has a drawing of the whole join flow.)

### Forming a crew (already live, kept as is)
- Invite a player from the interaction menu, the phone's player list, or by walking up to them. They get an Accept / Decline card; it expires after 45 seconds.
- A crew lasts until you leave it or sign out, across missions. Crew members see each other's health and position on the map, and can't hurt each other.

### Starting a mission together
1. The leader starts a mission (contact, job board or map marker) and picks who to invite: the whole crew or chosen members, or nearby players not in the crew.
2. Each invited player gets a card: mission name, player count, their payout share, and Accept / Decline. It expires after 30 seconds (counts as a decline). Declining is fine: you stay in the crew and in free roam.
3. Everyone who accepted gets a GPS route to the start point and a 2-minute timer. Players more than 400 m away can choose Quick travel: a short fade, then they appear at the start point (not during a wanted level or another mission).
4. The mission launches only when every accepted player is in the start circle. If someone is still missing when the timer runs out, the leader chooses Wait 1 more minute or Start without them.
5. A crew member who missed the start, or reconnects after a drop, can still join until the first objective is complete, through a Join card on their phone.

### Rules during a mission
- Payout is split evenly by default; the leader can change the split before the start, with at least 15% for each player. Each player's share is paid by the server to their own account.
- Enemies, guard numbers and police response scale with crew size, and so does the payout (+25% for each extra player, capped at 4 players).
- Each mission says Solo or crew or Crew only (2+). Every heist is crew only.
- A downed player can be revived by a teammate within 30 seconds (the co-op rescue system, request R61); the mission fails only if the whole crew is down.
- Leaving the mission or disconnecting for more than 2 minutes removes you from it with no share; the rest carry on with your role taken over (the remaining player can do both parts of a two-person action, at a slower pace).

## Sea heists and islands (added by Abdallah, Dec 20, 11:18 PM)

The sea grows from a 150 m strip around the city to open water up to about 700 m out, with six new places to rob: four islands, an offshore rig and an anchorage where big ships moor. Each sea heist is built for 2 players working different jobs at the same time, with a scout, one or two preps and a finale.

### The bigger sea
- Today the land runs about 860 m across (BOUNDS in world-plan.js) and the sea reaches 150 m past it (SEA_MARGIN). The sea is south and east of the land, so that is where it grows: to about 700 m out, with deeper water further out.
- This waits for stage 28.1 (connected water, swimming, diving, oxygen) and 28.2 (boats), which are in progress. It reuses their water, boats, Coast Guard and boat combat.
- To keep it light: far islands are drawn as simple shapes until you are within about 300 m; guards and boats on them only exist during a heist or when a player lands; no new traffic at sea apart from a few drifting boats. None of this adds Cloudflare cost: it all runs in the browser.

| Place | Size | Where | What's there | Guards |
|---|---|---|---|---|
| Gull Rock | ~60 m | ~300 m off Lantern Point (south-west) | Lighthouse, smugglers' dock, a sea cave | 4–6 smugglers, 1 boat |
| Coral Key | ~180 m | ~450 m south | Resort, beach bar, helipad, one guarded villa for sale | Resort security during heists only |
| Kingfisher Island | ~350 m | ~650 m south-east | A drug lord's compound: mansion and vault, docks, helipad, guard towers, generator, radio mast | 16–24, towers with searchlights, 2 patrol boats, a helicopter if the alarm goes off |
| Saltpan Rig | ~80 m platform | ~500 m east | Offshore platform: crane, cargo deck, server room | 8–12 |
| The Anchorage | open water | ~350 m south-east | Mooring for the yacht, the freighter and the casino boat when their heist is on | Per vessel |
| The wreck | 15–25 m deep | Between Gull Rock and Coral Key | A sunken cargo ship | Rival divers and their salvage boat |

Island guards use the stage 39 house-guard AI, adapted for open ground: patrol routes, towers with searchlight cones, a detection meter (dim light and crouching slow it), radios (a guard who sees a body or a cut fence calls it in), and an alarm that brings patrol boats and, on Kingfisher Island, a helicopter. Killing the guard at the radio desk or cutting the radio mast delays the alarm.

### How every sea heist works for 2 players
1. Scout (together): look over the target from a boat, a helicopter or a hill with binoculars. Tagging guards, cameras and the loot reveals them in the finale and adds 10% to the payout.
2. Preps (1–2, together): get what the finale needs, such as a fast boat, diving gear, a keycard, a disguise or an access code. Each prep is a short mission of its own.
3. Finale: pick an approach (stealth at night by swimming in, fast assault by boat, or a helicopter drop) and an escape (boat, helicopter, or a hidden sub-dock).
4. Two jobs at once: every finale has moments only two players can do, such as two keycards turned within 1 second, one player hacking while the other holds off guards, or one driving the boat while the other shoots. With 3–4 players the extra players take support jobs (sniper on overwatch, second boat).
5. Loot and cooldown: the main prize is random each time, with extra loot to grab if you have time and space. Each heist then has a 2-hour cooldown per player. Payouts below are for the crew, split by the crew rules.

### Sea heist ideas
- **Gull Rock Cache** (first sea heist, $20,000 – $35,000). Smugglers stash cargo in the lighthouse cave. One player swims into the cave and carries the crates out; the other holds the boat at the cave mouth, keeps the lighthouse lamp off by sniping the guard at its switch, and fights off the smugglers' boat on the way out.
- **Deep Ledger** ($30,000 – $50,000). Gold is still in the strongroom of the wreck. The diver cuts the strongroom open while their oxygen runs down; the partner on the boat sends down fresh air tanks on a line and fights off the rival salvage crew, whose divers come down to stop the diver. Heavier loot means the boat partner must winch it up.
- **The Anchorage Job** ($50,000 – $80,000). A rich collector throws a party on a superyacht. One player boards in a waiter's disguise (from a prep) and finds the safe; the other climbs the anchor chain at the stern, cuts the yacht's cameras and power, and opens the safe room door from the engine room at the same moment the first player reaches it. Escape by jet ski or the yacht's own tender.
- **Iron Tide** ($60,000 – $90,000). A freighter at anchor carries one valuable container among hundreds. One player reads the ship's manifest at the bridge computer and calls out the container's code; the other searches the deck rows and runs the ship's crane to lower it onto a waiting barge, while guards close in from both ends.
- **Saltpan Rig** ($60,000 – $100,000). A black-market data server sits on the offshore rig. Both land by helicopter; one runs the server download (a hold-out timer) while the other defends the stairs and helipad from guard waves arriving by boat. Then one flies the helicopter out while the other mans the door gun.
- **Westwater Cut barge** ($35,000 – $60,000). A cash barge moves through the city channel. One player drops from the bridge onto the barge as it passes under; the other follows in a speedboat, picks up the cash bags thrown overboard, and blocks the police boats. Uses the channel and bridges from stage 28.
- **The Lucky Current** ($70,000 – $110,000). A floating casino cruises a loop offshore at night. One player plays inside and gets the manager's keycard; the other boards from below. They open the cash cage with two keycards turned at once, then fight through casino security to a boat.
- **Kingfisher Island** (the big one, $120,000 – $200,000; needs 3 preps). A drug lord's compound with a vault under the mansion. Preps: steal a quiet submarine-style boat, get the guard rotation from the radio mast, and plant a charge on the island's generator. Finale at night: one player blacks out the compound at the generator and goes up a tower as a sniper while the other crosses the compound to the vault; they swap jobs at the vault door, which needs one player at the panel inside and one at the breaker outside. Escape by sea or by stealing the island's helicopter.

Optional extra: Coral Key's villa is a guarded house that can only be reached by boat or helicopter, which makes it a strong place to defend in raids.

## Death, arrest and fairness

Death costs a hospital bill, arrest costs bail plus your guns; both only
touch what you carry, so banking money and storing guns is the defence.

|                 | Death (“wasted”)                                                | Arrest (“busted”)                                                    |
|-----------------|-----------------------------------------------------------------|----------------------------------------------------------------------|
| Cash lost       | 10% of cash on you, min \$100, max \$10,000                     | 20% of cash on you, min \$500, max \$25,000                          |
| Where it goes   | Hospital bill (half drops as a cash bag if a player killed you) | Bail, gone                                                           |
| Weapons         | Drop the one in your hand; lose 50% of carried ammo             | All confiscated except melee                                         |
| Respawn         | Nearest hospital                                                | Police station                                                       |
| Car you were in | Registered: goes home (insurance if destroyed). Stolen: lost    | Registered: impounded, \$500 to collect at the station. Stolen: lost |
| Mission         | Fails if the whole crew is down                                 | Fails for you                                                        |

**Keeping a shared world fair**

- **Passive mode** (toggle, 2-minute cooldown): other players can’t
  damage you and you can’t damage them or do missions. For friends who
  just want to cruise. Passive mode can’t be switched on during a raid
  or within 5 minutes of one.

- **No griefing reward:** killing another player pays only the dropped
  cash bag; repeat kills of the same player within 5 minutes drop
  nothing. Owned cars of offline players are never in the world.

- **Cheat codes earn nothing** (see Key design decisions).

- **Server checks** on every payout: token, cooldown, time and loot
  limits. Impossible numbers are refused and logged.

- **Admin tools** for Abdallah (an admin account flag set directly in
  the database, never in the repo): give/take money, reset a password,
  kick or ban, reset a player, and view the ledger. A short admin page
  behind the admin account.

- **Backups:** a daily export of the database to a second storage
  (Cloudflare R2 free tier or a JSON download), keeping 7 days.

## Leaderboards

Leaderboards show who is on top and give everyone a target: an all-time
net-worth board for status, plus weekly boards that reset so newer
players can win too.

| Board       | Ranks players by                                                              | Resets |
|-------------|-------------------------------------------------------------------------------|--------|
| Net worth   | Cash + bank + vaults + house prices + registered car values                   | Never  |
| Landlords   | Guarded houses held right now, then total days held                           | Never  |
| Raiders     | Houses taken over, then raids defended                                        | Weekly |
| Earners     | Money earned from missions and jobs this week (not transfers or house income) | Weekly |
| Most wanted | Longest time survived at 5 stars this week                                    | Weekly |

- **Where to see them:** a Leaderboards tab in the pause menu and on the
  phone, and a big screen in the downtown plaza showing the top 3 on
  each board.

- **On the map:** the current net-worth leader gets a crown icon by
  their name, visible to everyone, so they become a target.

- **Weekly prizes:** each weekly board pays its \#1 player \$25,000 and
  a title shown over their name for the next week (e.g. “Top Raider”).
  Weekly boards reset every Monday at midnight Arizona time.

- **Fair counting:** the server calculates every board from its own
  database every 5 minutes, never from numbers a browser sends. Only
  signed-in players appear; guests and anything earned with cheats on
  are left out. Admin accounts are hidden from the boards.

## UI and interiors (Abdallah, Dec 21 2026)

Abdallah sent six reference screenshots (`docs/refs/online-ui/`, layout only, nothing copied) and asked for "similar
layout and not clustered and easy to access like here and similar interior of house, and u can choose missions to do
like this and vaults and all that". Everything below uses original names.

**Menu and HUD (part 33.6).** The screen stays clean: the city fills it and the HUD sits at the edges.
- Top bar: Cash and Bank, level and XP bar, and at most two highlighted buttons for what's on now (events, a daily
  challenge).
- Left side: one short list of menu entries with an icon each (Jobs, Shop, Garage, Home, Crew, Police record, Settings),
  above the minimap. A small "Payday" or income line sits on top of the list when there's money to collect.
- Right side: the controls for what you're holding or driving, as key hints, and a "Suggested job" line with Ignore.
- One menu key (N) opens a single full-screen menu with the same entries as top tabs, so every screen is one press
  away. Esc or the X closes it. Works the same on the phone layout.

**Job menu (part 37.6).** The Jobs tab has sub-tabs Jobs, Side jobs and Contracts. Jobs are grouped in sections
(Heists, Robberies, Street jobs, Racing, Bounties, Turf), two cards per row. Each card shows an icon, the job's name,
a risk tag (Low, Medium, High, Extreme) and tags such as Armed or On the move, the payout and XP, and a status: Ready,
Opens in 10:00 (cooldown), Next in 3:52 (a timed opportunity), In progress, or what unlocks it. Hovering or tapping
a card shows a short description and the crew size. Starting a job from the card asks the server to reserve it
(37.1). Jobs also earn XP toward a level shown in the top bar; levels unlock jobs alongside contact reputation.

**Home interiors (parts 34.2-34.3).** Lived-in, simple rooms: a bedroom with a bed, wardrobe, desk and chair,
armchair, rug, plants and big windows; stairs or a door down to the vault room. Bigger tiers add rooms, not clutter.

**Vault room and vault screen (part 34.5).** Every home except the motel has a vault room behind a heavy door, with
weapon lockers and a safe. Opening the safe shows the vault screen:
- Left, **Stored**: Cash (stored / cap) with Take out $1,000, $10,000 and All, and the **raid limit** (the most a
  raider could take in a takeover: 10% of the vault by the stage 39 default, shown only for guarded homes); then
  collapsible sections with slot counts: Weapons (the locker, 36.3), Armour, Gear, Loot (valuables waiting for the
  fence, 37.3).
- Right, **On you**: Cash with Put in $1,000, $10,000 and All; the weapons you carry (6 slots, 36.2), each with a lock
  for the one in your hand.
- The server makes every move (33.3, 36.3); the screen only asks.

## Build stages 31–41

Ten stages, in order; each must pass its checks and be playable live
before the next one that depends on it starts. Stages 34 and 35 can run
in parallel, as can 37 and 38 once 36 is done. Stage 26 (final pass)
moves to after stage 41.

1.  **Stage 31: Accounts and saving.** worker: SQLite tables users,
    sessions, saves; routes sign-up, sign-in, sign-out, recovery; PBKDF2
    hashing; rate limit. Client: title-screen sign-in/create/guest;
    token in localStorage; save/load of position, look, settings.
    ~~One-time import of old localStorage saves~~ (dropped: the Accounts
    section wins, old saves are not imported; see Decisions below).

    - Checks: check:accounts (create, wrong password, lockout, token
      reuse, sign-out); no password or hash ever sent to the browser;
      guest play unchanged; git grep finds no secrets.

2.  **Stage 32: One persistent world.** Replace room codes with
    world:main (keep private rooms as an option for testing). Up to 8
    per live copy; overflow copy shares the same save. World clock and
    weather from wall time. Rejoin rules (Accounts section). Message
    diet: 10 Hz, skip idle. Usage meter.

    - Checks: two browsers join with no code and see each other; leave
      and rejoin within 30 min resumes position; 9th player lands in
      copy 2; check:mp-\* all still pass; usage meter shows numbers.

3.  **Stage 33: Money core.** Tables wallets, ledger. Server-only money
    changes; Cash/Bank HUD; bank, ATMs and home vaults; daily bank fee
    above \$25,000; prices on everything (gunshop, clothes, ammo); death
    and arrest losses; player-to-player give; merge DD Arena wallet;
    cheat mode earns nothing.

    - Checks: check:money (no negative balance, every change has a
      ledger row, death/arrest math, cheat mode payout = 0); faking a
      payout message from the browser console is refused.

4.  **Stage 34: Homes.** Tables properties, owned_properties. The
    starter motel, 6 private apartments and 11 one-owner guarded houses
    (buyable now, raidable from stage 39); buy/sell; private copies;
    vaults; invites; bed spawn; wardrobe; laptop menu; garage interior.

    - Checks: two players own the same apartment and each sees only
      their own interior; PvP off and police blocked inside; spawn at
      home after a long absence; a second player can’t buy a guarded
      house someone owns.

5.  **Stage 35: Cars you own.** vehicle-values.js; trackers; 2–3
    registration shops; chop shop; tables vehicles; garage slots;
    insurance; one car out; call-car key K with pathing from out of
    sight; impound.

    - Checks: cheat/mission/police cars refused; register → log out →
      log in → car in garage; destroyed car returns after a claim;
      called car arrives by road and is never seen popping in.

6.  **Stage 36: Weapons and locker.** Gunshop prices; carry limit;
    locker per home; death/arrest weapon rules; table lockers.

    - Checks: buy → store → die → locker still full; arrest removes
      carried guns; cheat loadout can’t be stored.

7.  **Stage 37: Mission framework + pack 1.** (Dec 20: also mission invites and joining, see Playing missions with
    friends.) Mission data format,
    server reservation and tokens, crew split, cooldowns, reputation,
    contacts, job board. Pack 1: house robbery (6 houses first), store
    holdup, assassination, car export, plus the fence.

    - Checks: check:missions (token required, double payout refused,
      cooldown honoured, split sums to total); one full robbery played
      stealth and loud by two players together.

8.  **Stage 38: Mission pack 2.** The rest of the idea list, remaining
    target houses (20–30 in total), daily challenges, random street
    events, reworked heists with crew payouts.

    - Checks: every mission completes and fails cleanly; each pays
      within its listed range.

9.  **Stage 39: Guarded houses and raids.** House guards (friendly to
    the owner, hostile to others), security levels 2 and 3 with upkeep,
    daily house income, raid start rules (owner online, full price on
    hand, breach kit), office capture, buy-out, vault cut, locker and
    garage moves, all cooldowns.

    - Checks: two players raid an online owner start to finish; rockets
      from outside can’t clear the house; the buy-out pays 80% and the
      vault splits 10/90; cooldowns block a repeat raid; no raid can
      start on an offline owner.

10. **Stage 40: Fairness, admin, balance and polish.** Leaderboards
    (menu tab, plaza screen, map crown, weekly prizes). Passive mode,
    griefing rules, admin account and page, backups, ban list. Tune
    prices, payouts, guard strength and house income to the target pace
    (starter home in 1–2 h, mansion in 20–30 h), tutorial pop-ups for
    new accounts, a stats screen, and a first-time “how to make money”
    phone message.

    - Checks: a fresh account played for 1 hour can afford the starter
      apartment; no console errors in a 4-player, 1-hour session; the
      admin page refuses non-admins; a backup restores into a fresh
      database; leaderboard numbers match the database and exclude
      guests, cheats and admins; the weekly reset pays the right
      winners.

11. **Stage 41: Islands and sea heists.** Grow the sea to about 700 m south and east; build Gull Rock, Coral Key,
    Kingfisher Island, Saltpan Rig, the Anchorage and the wreck; island guards (towers, searchlights, radios, patrol
    boats, a helicopter on alarm); the scout, prep and finale chain with two-person actions; the eight sea heists,
    starting with Gull Rock Cache and Deep Ledger. Waits for 28.1, 28.2, 37.1 and 39.1.

    - Checks: two players finish each sea heist both stealthy and loud; every two-person action needs two players
      (or the slower fallback after a disconnect); frame rate on the mainland is unchanged with the bigger sea
      (measured before and after); payouts land in range and split by the crew rules.

## Decisions for Abdallah

Abdallah answered these on 2026-12-20 (confirmed again with the 11:18 PM update), and AI workers follow them. Open
items use their default until he says otherwise.

- **Cloudflare:** stay on the free plan. Check usage after the first
  long sessions; the message diet in stage 32 is required.

- **Guest play:** keep it, exactly like today’s game (everything free,
  cheats, nothing saved), outside the economy.

- **Guarded houses:** one owner each, first come first served, with
  guards, raids and buy-outs (see Houses and Raids and takeovers).

- **Death and arrest losses:** as written.

- **PvP:** on by default, with passive mode.

- **New accounts:** start from the bottom (\$1,000, basic outfit, no
  guns, motel room); nothing is free; old saves are not imported.

- **Order:** stage order as written.

- **Timing:** finish stage 15 and the open bug list, then start stage 31
  as soon as possible; water and boats (28.1, 28.2) run alongside.

**Still open**

- [ ] Raids only while the owner is online. Default: yes.

- [ ] Old owner’s share of the buy-out price. Default: 80% (the other
  option is 100%).

- [ ] Vault cut the raider takes. Default: 10% (the other option is 5%).

- [ ] Bank fee. Default: 0.5% a day on the balance above \$25,000.

## Decisions for Abdallah, using default until he answers

Added Dec 21, 2026 when the plan was copied in. Each one uses the default below until Abdallah says otherwise.

1. **Old saves are not imported.** The Accounts section and his Dec 20 answer ("old saves are not imported") win
   over the one-time import that stage 31 listed; the import is dropped from stage 31. Only control settings carry
   over, and localStorage keeps working for guest play.
2. **The shared co-op queue folds into the plan.** Items in the co-op PvE queue (docs/ROADMAP.md) that overlap the
   plan's economy, ownership or missions are built once, inside the matching stage, instead of twice. R63 (the
   Meridian Job roles, in progress) finishes as it stands. Where each remaining item goes:

   | Item | What | Goes to |
   | --- | --- | --- |
   | R63 | Criminal career (Meridian Job roles, pursuit, payout split) | Finishes now; reworked with prep and server payouts in 38.7 |
   | R64 | More robberies: stores, jewelry shops, banks, armored trucks | Store holdup 37.4; jewelry, bank variants, armored truck 38.1 |
   | R65 | Save cash and progression between sessions | 31.4 saves and 33.1-33.2 money core |
   | R66 | Personal garages and ownership (cars, boats, helicopters, weapons, armor) | Cars 35.x (boats and helicopters 35.6), weapons and armor 36.x, garage interior 34.3 |
   | R67 | Military base raid, steal a tank | Mission in 38.4 |
   | R68 | Prison break | Rescue / prison break mission, 38.4 |
   | R69 | Bounty hunting | Built as BOUNTY BOARD (branch `a/bounty-1`); hooked into the mission framework in 37.5 (bail bondsman contact, server payout) |
   | R70 | Convoy ambush | 38.4 |
   | R71 | Survival, hold a position | Built as LAST STAND (branch `a/holdout-1`); hooked into 37.5 and reused for turf war in 38.3 |
   | R72 | Smuggling | Boat smuggling and courier run, 38.2 |
   | R73 | Hostage rescue | 38.4 |
   | R74 | Property and business progression | Homes 34.x, guarded house income 39.2; businesses with passive income are not in the plan: open, default is house income only |
   | R75 | Territory wars | Turf war, 38.3 |
   | R76 | Random free-roam events | Random street events, 38.6 |

3. **Finished co-op work is hooked in, not redone.** BOUNTY BOARD, LAST STAND, the Meridian Job, races and the other
   minigames become missions (data plus a server payout) in 37.5 and 38; their gameplay stays.
4. **Stage 35 and Claude B's stage 15.** Stage 35 touches the same car files as Claude B's open stage 15 vehicle
   parts (`car-model.js`, `04-vehicles.js`, `car-style.js`, the new models). A stage 35 worker checks B's claims on
   the board first and asks through REQUESTS.md before changing a file B holds.
5. **The plan's four open items** (raids only while the owner is online: yes; old owner's share: 80%; vault cut: 10%;
   bank fee: 0.5% a day above $25,000) use their defaults, as the plan says.

## Instructions for the AI workers

This plan is the goal for every session working on the repo (Claude A
lanes, Claude B lanes, Codex). Copy it into the repo first, then build
it stage by stage under the existing rules.

**First task (one worker, lane A-online-plan): done Dec 21, 2026.** The plan is in `docs/online/PLAN.md` (with a
pointer at `docs/specs/online-world.md`), each stage's parts are in `docs/online/stage-3X.md`, and the roadmap and
board list them. The steps as written:

1.  Add this plan as docs/specs/online-world.md (copy the sections as
    they stand; no AI or assistant names anywhere).

2.  Add stages 31–40 to docs/ROADMAP.md with their parts and checks as
    unchecked boxes, and move stage 26 (final pass) after stage 40.

3.  Add a line to HANDOFF.md: “Current goal: the online world in
    docs/specs/online-world.md, stages 31–40.”

4.  Post the claim and the merge in docs/collab/BOARD.md and
    docs/collab/LOG.md as usual.

**Rules for every stage**

- Follow COLLAB.md and HANDOFF.md: claim a lane on BOARD before
  starting, work on a branch, take the merge lock, run npm run
  check:changed (and check:all before merging a stage), and log the
  merge.

- One stage per lane; split a stage into parts (e.g. 35a registration,
  35b call-car) when two workers share it, and say so on BOARD.

- Add a check:\* gate for each stage’s checks (named in Build stages)
  before marking it done.

- The server is the only place money and ownership change. Never trust a
  number sent by a browser; the browser asks, the server decides.

- Don’t break: driving, shooting, police, customization, online play,
  minigames, guest play or the hidden iamgod cheat.

- Keep it light: 3–4 friends play in a browser. No new big libraries;
  reuse existing systems (interiors, activity manager, traffic pathing,
  heists).

- Keep the game original: no real brands, celebrities, or names, logos
  and characters from other games.

- The repo is public: no secrets, tokens, passwords, admin usernames or
  personal details in code, commits or docs. Cloudflare secrets stay in
  GitHub secrets / Wrangler secrets.

- Pushing to main deploys live, so merge only playable work; database
  changes must migrate old data, never wipe it.

- When something in this plan doesn’t work in practice, write the change
  and the reason in the spec and on BOARD instead of silently doing
  something else. Decisions marked “for Abdallah” use their default
  until he answers.

**Sources:** [Cloudflare Durable Objects
pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)
· [How to keep stolen cars in GTA 6 (Beat
Cop)](https://beatcopgame.com/how-to-keep-stolen-cars-in-gta-6/)
