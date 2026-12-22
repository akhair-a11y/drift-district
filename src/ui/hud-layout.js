// Online plan 33.6: the clean edge layout. The city fills the screen and the HUD sits in six places at the edges:
//   top left      MENU (N), Cash/Bank on small screens, the online room chip, crew, key hints, race controls
//   top right     FPS and clock on one row, the camera chip (shows for a moment after a change), wanted stars,
//                 the weapon card, the objective checklist
//   bottom right  radio, race dash, speed cluster
//   bottom left   GPS strip, minimap, vitals
//   top centre    the money bar, the district name, race / minigame cards
//   bottom centre the key prompt, DRIFT / AIR
//   the card lane  pop-up cards (raid alerts, crew invites, contact calls, first-time tips; src/ui/notify-lane.jsx):
//                 desktop top centre under the money bar; phones in landscape between the GPS strip and the top-right
//                 column, with the key prompt right under it (clear of the speed display); phones in portrait a band
//                 under the top columns, which give up their lower part only while a card shows
// Each corner column has a height budget (CSS max-height with clipping) worked out from the minimap's size, so the
// columns can never run into each other or into the minimap, whatever they hold. On phones the columns also keep
// clear of the touch stick, the touch buttons and the Menu / Jobs buttons (src/ui/touch-controls.js).
// DriftDistrict.jsx puts edgeCss() in its style tag and the corner classes on the columns; scripts/check-menus.mjs
// works out the boxes below at 1280x720, 1920x1080 and on phones and checks that nothing overlaps.
import { MM_SIZE } from "./hudTheme.js";

export const EDGE = {
  pad: 16,
  tl: { top: 16, left: 16, width: 380 },            // top-left column (hints are at most 380 px wide)
  tr: { top: 16, right: 16, touchTop: 56 },         // top-right column; phones: under the Menu / Jobs buttons
  br: { right: 20, bottom: 20, width: 260, max: 300, touchMax: 140, touchWidth: 200, portraitWidth: 160 },   // radio is at most 260 wide
  bl: { left: 20, mapBottom: 60, gpsGap: 8, gpsH: 34, vitalsBottom: 14, vitalsH: 44, vitalsW: 162, touchLeft: 160 },
  center: 460,                                      // the widest centred card (race, minigame, district name, message)
  money: { top: 8, height: 46, width: 360 },        // MainMenu.jsx TOP_BAR
  prompt: { bottom: 100, height: 34, width: 460 },
  touch: { stick: { left: 28, bottom: 28, size: 112 }, pad: { right: 20, bottom: 24, w: 138, h: 138 }, buttons: { top: 16, height: 32, right: 16, w: 128 } },
  gap: 12,
  // the card lane (notify-lane.jsx): desktop top centre under the money bar (top 8 + 46 + 8); phones: see laneBox()
  lane: { top: 62, width: 340, vh: 0.5, cardGap: 8, shown: 2, touchShown: 1, touchTop: 16, portraitColH: 150 },
  // phones in landscape: the key prompt sits right above the speed column's budget, under the lane
  promptLand: { bottom: 176 },
};
// minimap size in px for a viewport (hudTheme.js MM_SIZE: min(340px, 40vh, 46vw))
export const mmPx = (W, H) => Math.min(340, H * 0.4, W * 0.46);
// the top-right column's width: the objective panel (clamp(190px, 21vw, 260px); phones min(200px, 40vw)), at least
// the weapon card (160) and the FPS + clock row (200)
export const trWidth = (W, touch) => touch ? Math.max(160, Math.min(200, W * 0.4)) : Math.max(200, Math.min(260, Math.max(190, W * 0.21)));
const portrait = (W, H) => H > W;
// the GPS strip's width (min(252, max(184, minimap))) and, on landscape phones, the lane's left and right edges
const gpsWidth = (mm) => Math.min(252, Math.max(184, mm));
const MM_CLAMP = `clamp(184px, ${MM_SIZE}, 252px)`;   // the GPS strip's width in CSS
// The lane's box (x, y, w, h: the most it can take) for one viewport. card: a card is showing (portrait phones only
// make room while one does; elsewhere the box is the lane's own all the time).
export function laneBox(W, H, touch = false, card = true) {
  const E = EDGE, L = E.lane, mm = mmPx(W, H);
  if (!touch) {
    const w = Math.max(240, Math.min(L.width, W - 2 * (E.tl.left + E.tl.width + E.gap)));
    const h = Math.min(H * L.vh, H - L.top - (E.prompt.bottom + E.prompt.height + E.gap));
    return { x: W / 2 - w / 2, y: L.top, w, h };
  }
  if (portrait(W, H)) {
    if (!card) return null;
    const y = E.tr.touchTop + L.portraitColH + E.gap;
    const gpsTop = H - (mm + E.bl.mapBottom + E.bl.gpsGap + E.bl.gpsH) - (204 - E.bl.mapBottom);
    return { x: E.pad, y, w: W - 2 * E.pad, h: gpsTop - E.gap - y };
  }
  const x = E.bl.touchLeft + gpsWidth(mm) + E.gap, right = E.tr.right + trWidth(W, true) + E.gap;
  const bottom = E.promptLand.bottom + E.prompt.height + E.gap;   // the prompt sits under the lane
  return { x, y: L.touchTop, w: W - right - x, h: H - bottom - L.touchTop };
}
// the lane's CSS (in edgeCss(): the one style tag). The lane element is #dd-notify-lane; data-shown is set while a
// card shows (the portrait phone columns make room only then).
function laneCss() {
  const E = EDGE, L = E.lane, P = E.touch.pad;
  const trPhone = "max(160px, min(200px, 40vw))";
  const land = { left: `calc(${E.bl.touchLeft + E.gap}px + ${MM_CLAMP})`, right: `calc(${E.tr.right + E.gap}px + ${trPhone})` };
  const portTop = E.tr.touchTop + L.portraitColH + E.gap;
  const portGps = `(${MM_SIZE} + ${E.bl.mapBottom + E.bl.gpsGap + E.bl.gpsH + (204 - E.bl.mapBottom)}px)`;
  return `
  #dd-notify-lane { position: fixed; z-index: 45; top: calc(${L.top}px + env(safe-area-inset-top)); left: 50%; transform: translateX(-50%);
    width: max(240px, min(${L.width}px, calc(100vw - ${2 * (E.tl.left + E.tl.width + E.gap)}px)));
    max-height: min(${L.vh * 100}vh, calc(100vh - ${L.top + E.prompt.bottom + E.prompt.height + E.gap}px));
    display: flex; flex-direction: column; gap: ${L.cardGap}px; overflow-x: hidden; overflow-y: auto; scrollbar-width: thin; pointer-events: auto; box-sizing: border-box; }
  #dd-notify-lane:not([data-shown]) { display: none; }
  #dd-notify-lane [data-notify-slot] { flex: none; }
  #dd-notify-lane [data-notify-slot] > * { width: 100% !important; box-sizing: border-box; }
  #dd-notify-lane [data-notify-slot] div { max-width: 100% !important; }
  body:has(#touch-controls) #dd-notify-lane { top: calc(${L.touchTop}px + env(safe-area-inset-top)); transform: none; }
  @media (orientation: landscape) {
    body:has(#touch-controls) #dd-notify-lane { left: ${land.left}; right: ${land.right}; width: auto; max-height: calc(100vh - ${E.promptLand.bottom + E.prompt.height + E.gap + L.touchTop}px); }
    body:has(#touch-controls) .ddtl { max-width: calc(${E.bl.touchLeft - E.tl.left}px + ${MM_CLAMP}); }
    body:has(#touch-controls) .ddprompt { bottom: calc(${E.promptLand.bottom}px + env(safe-area-inset-bottom)) !important;
      left: calc((${E.bl.touchLeft + E.gap}px + ${MM_CLAMP} + 100vw - ${E.tr.right + E.gap}px - ${trPhone}) / 2) !important;
      max-width: calc(100vw - ${E.tr.right + E.gap + E.bl.touchLeft + E.gap}px - ${trPhone} - ${MM_CLAMP}) !important; }
  }
  @media (orientation: portrait) {
    body:has(#touch-controls) #dd-notify-lane { top: ${portTop}px; left: ${E.pad}px; right: ${E.pad}px; width: auto; max-height: calc(100vh - ${portGps} - ${E.gap + portTop}px); }
    body:has(#touch-controls):has(#dd-notify-lane[data-shown]) .ddtl { max-height: ${portTop - E.gap - E.tl.top}px; }
    body:has(#touch-controls):has(#dd-notify-lane[data-shown]) .ddtr { max-height: ${L.portraitColH}px; }
  }`;
}

// the CSS that holds the corner columns to their budgets (DriftDistrict.jsx). calc() keeps it live on resize.
export function edgeCss() {
  const E = EDGE, P = E.touch.pad;
  const gpsTop = (bottom) => `(${MM_SIZE} + ${bottom + E.bl.gpsGap + E.bl.gpsH}px)`;
  const padTop = P.bottom + P.h + E.gap;   // 174: the touch buttons' top edge, from the bottom
  const tlPhone = 204;                     // portrait phones: the minimap sits above the stick (bottom 204)
  return `
  .ddtl { max-height: calc(100vh - ${gpsTop(E.bl.mapBottom)} - ${E.tl.top + E.gap}px); max-width: min(${E.tl.width}px, calc(100vw - ${2 * E.pad}px)); overflow: clip; overflow-clip-margin: 24px; }
  .ddtl > * { max-width: 100%; box-sizing: border-box; }
  .ddtr { max-height: calc(100vh - ${E.tr.top + E.br.bottom + E.br.max + E.gap}px); max-width: max(200px, min(260px, max(190px, 21vw))); overflow: clip; overflow-clip-margin: 24px; }
  .ddtr > * { max-width: 100%; box-sizing: border-box; }
  .ddbr { max-height: ${E.br.max}px; justify-content: flex-end; overflow: clip; overflow-clip-margin: 24px; }
  .ddcam { animation: chipPop 0.45s ease, ddfade 0.5s ease 2.5s forwards; }
  @keyframes ddfade { 85% { opacity: 0; } to { opacity: 0; visibility: hidden; height: 0; padding-top: 0; padding-bottom: 0; margin-top: -8px; border-width: 0; overflow: hidden; } }
  body:has(#touch-controls) .ddtr { top: calc(${E.tr.touchTop}px + env(safe-area-inset-top)) !important; max-height: calc(100vh - ${E.tr.touchTop + padTop + E.gap}px); max-width: max(160px, min(200px, 40vw)); }
  body:has(#touch-controls) .ddbr { max-height: ${E.br.touchMax}px; }
  body:has(#touch-controls) .ddbr > * { max-width: ${E.br.touchWidth}px; }
  @media (orientation: landscape) {
    body:has(#touch-controls) .ddbr { right: calc(${P.right + P.w + E.gap}px + env(safe-area-inset-right)) !important; bottom: calc(${P.bottom}px + env(safe-area-inset-bottom)) !important; }
  }
  @media (orientation: portrait) {
    body:has(#touch-controls) .ddtl { max-width: calc(100vw - ${E.tr.right + 160 + E.pad + E.gap + E.tl.left}px); max-height: calc(100vh - ${gpsTop(tlPhone)} - ${E.tl.top + E.gap}px); }
    body:has(#touch-controls) .ddbr { bottom: calc(${padTop}px + env(safe-area-inset-bottom)) !important; }
    body:has(#touch-controls) .ddbr > * { max-width: ${E.br.portraitWidth}px; }
    body:has(#touch-controls) .ddtr { max-height: calc(100vh - ${E.tr.touchTop + padTop + E.br.touchMax + 2 * E.gap}px); }
    body:has(#touch-controls) .ddmmstack { left: ${E.bl.left}px !important; transform: translateY(-${tlPhone - E.bl.mapBottom}px); }
  }${laneCss()}`;
}

// The boxes (x, y, w, h in px) each part of the edge layout can take at most, for one viewport.
// touch: the phone layout (touch-controls.js on screen). card: a pop-up card shows in the lane (portrait phones'
// top columns give the lane their lower part only then).
export function edgeBoxes(W, H, touch = false, { card = false } = {}) {
  const E = EDGE, mm = mmPx(W, H), out = {};
  const box = (id, x, y, w, h) => { out[id] = { id, x, y, w, h }; };
  const port = touch && portrait(W, H);
  const lift = port ? 204 - E.bl.mapBottom : 0;            // portrait phones: the minimap stack moves up, over the stick
  const blLeft = touch && !port ? E.bl.touchLeft : E.bl.left;
  // bottom left: vitals, minimap, GPS strip
  box("vitals", blLeft, H - E.bl.vitalsBottom - E.bl.vitalsH - lift, E.bl.vitalsW, E.bl.vitalsH);
  box("minimap", blLeft, H - E.bl.mapBottom - mm - lift, mm, mm);
  const gpsW = gpsWidth(mm);
  const gpsBottom = mm + E.bl.mapBottom + E.bl.gpsGap;
  box("gps", blLeft, H - gpsBottom - E.bl.gpsH - lift, gpsW, E.bl.gpsH);
  const gpsTop = out.gps.y;
  // top left: down to the GPS strip, less a gap
  const tlW = touch && port ? Math.min(E.tl.width, W - (E.tr.right + 160 + E.pad + E.gap + E.tl.left))
    : touch ? Math.min(E.tl.width, E.bl.touchLeft - E.tl.left + gpsW)   // landscape phones: up to the card lane
    : Math.min(E.tl.width, W - 2 * E.pad);
  const laneUp = port && card;                              // portrait phones with a card: the top columns stop above the lane
  const colEnd = E.tr.touchTop + E.lane.portraitColH;
  box("topLeft", E.tl.left, E.tl.top, tlW, laneUp ? colEnd - E.tl.top : gpsTop - E.gap - E.tl.top);
  // bottom right
  const P = E.touch.pad, padTop = P.bottom + P.h + E.gap;
  if (!touch) box("bottomRight", W - E.br.right - E.br.width, H - E.br.bottom - E.br.max, E.br.width, E.br.max);
  else if (port) box("bottomRight", W - E.br.right - E.br.portraitWidth, H - padTop - E.br.touchMax, E.br.portraitWidth, E.br.touchMax);
  else box("bottomRight", W - (P.right + P.w + E.gap) - E.br.touchWidth, H - P.bottom - E.br.touchMax, E.br.touchWidth, E.br.touchMax);
  // top right
  const trW = trWidth(W, touch), trTop = touch ? E.tr.touchTop : E.tr.top;
  const trMax = !touch ? H - (E.tr.top + E.br.bottom + E.br.max + E.gap) : port ? H - (E.tr.touchTop + padTop + E.br.touchMax + 2 * E.gap) : H - (E.tr.touchTop + padTop + E.gap);
  box("topRight", W - E.tr.right - trW, trTop, trW, laneUp ? E.lane.portraitColH : Math.max(0, trMax));
  const lane = laneBox(W, H, touch, card);
  if (lane) box("notify", lane.x, lane.y, lane.w, lane.h);
  if (!touch) {
    // centre lanes: the money bar and the centred cards up top, the key prompt at the bottom
    if (W >= 920) box("moneyBar", W / 2 - E.money.width / 2, E.money.top, E.money.width, E.money.height);
    box("centreCards", W / 2 - E.center / 2, E.money.top + E.money.height + 4, E.center, H * 0.6);
    box("prompt", W / 2 - E.prompt.width / 2, H - E.prompt.bottom - E.prompt.height, E.prompt.width, E.prompt.height);
  } else {
    const S = E.touch.stick, B = E.touch.buttons;
    box("touchStick", S.left, H - S.bottom - S.size, S.size, S.size);
    box("touchPad", W - P.right - P.w, H - P.bottom - P.h, P.w, P.h);
    box("touchButtons", W - B.right - B.w, B.top, B.w, B.height);   // Menu (touch-controls.js) and Jobs (job-board.jsx)
    if (!port) {   // landscape: the key prompt under the lane, clear of the minimap and the speed column
      const pw = Math.min(E.prompt.width, lane.w);
      box("prompt", lane.x + lane.w / 2 - pw / 2, H - E.promptLand.bottom - E.prompt.height, pw, E.prompt.height);
    }
  }
  return out;
}
// which boxes overlap (pairs of ids); the centre cards and the money bar share the top-centre lane on purpose
// (the centred race / minigame cards and the card lane share it too: the centre column isn't a corner)
const SHARED = new Set(["moneyBar|centreCards", "centreCards|moneyBar", "notify|centreCards", "centreCards|notify"]);
export function overlaps(boxes) {
  const list = Object.values(boxes), bad = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (SHARED.has(a.id + "|" + b.id)) continue;
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad.push(a.id + " / " + b.id);
  }
  return bad;
}
