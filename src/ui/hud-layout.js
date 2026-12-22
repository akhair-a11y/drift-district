// Online plan 33.6: the clean edge layout. The city fills the screen and the HUD sits in six places at the edges:
//   top left      MENU (N), Cash/Bank on small screens, the online room chip, crew, key hints, race controls
//   top right     FPS and clock on one row, the camera chip (shows for a moment after a change), wanted stars,
//                 the weapon card, the objective checklist
//   bottom right  radio, race dash, speed cluster
//   bottom left   GPS strip, minimap, vitals
//   top centre    the money bar, the district name, race / minigame cards
//   bottom centre the key prompt, DRIFT / AIR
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
};
// minimap size in px for a viewport (hudTheme.js MM_SIZE: min(340px, 40vh, 46vw))
export const mmPx = (W, H) => Math.min(340, H * 0.4, W * 0.46);
// the top-right column's width: the objective panel (clamp(190px, 21vw, 260px); phones min(200px, 40vw)), at least
// the weapon card (160) and the FPS + clock row (200)
export const trWidth = (W, touch) => touch ? Math.max(160, Math.min(200, W * 0.4)) : Math.max(200, Math.min(260, Math.max(190, W * 0.21)));
const portrait = (W, H) => H > W;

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
  }`;
}

// The boxes (x, y, w, h in px) each part of the edge layout can take at most, for one viewport.
// touch: the phone layout (touch-controls.js on screen).
export function edgeBoxes(W, H, touch = false) {
  const E = EDGE, mm = mmPx(W, H), out = {};
  const box = (id, x, y, w, h) => { out[id] = { id, x, y, w, h }; };
  const port = touch && portrait(W, H);
  const lift = port ? 204 - E.bl.mapBottom : 0;            // portrait phones: the minimap stack moves up, over the stick
  const blLeft = touch && !port ? E.bl.touchLeft : E.bl.left;
  // bottom left: vitals, minimap, GPS strip
  box("vitals", blLeft, H - E.bl.vitalsBottom - E.bl.vitalsH - lift, E.bl.vitalsW, E.bl.vitalsH);
  box("minimap", blLeft, H - E.bl.mapBottom - mm - lift, mm, mm);
  const gpsW = Math.min(252, Math.max(184, mm));
  const gpsBottom = mm + E.bl.mapBottom + E.bl.gpsGap;
  box("gps", blLeft, H - gpsBottom - E.bl.gpsH - lift, gpsW, E.bl.gpsH);
  const gpsTop = out.gps.y;
  // top left: down to the GPS strip, less a gap
  const tlW = touch && port ? Math.min(E.tl.width, W - (E.tr.right + 160 + E.pad + E.gap + E.tl.left)) : Math.min(E.tl.width, W - 2 * E.pad);
  box("topLeft", E.tl.left, E.tl.top, tlW, gpsTop - E.gap - E.tl.top);
  // bottom right
  const P = E.touch.pad, padTop = P.bottom + P.h + E.gap;
  if (!touch) box("bottomRight", W - E.br.right - E.br.width, H - E.br.bottom - E.br.max, E.br.width, E.br.max);
  else if (port) box("bottomRight", W - E.br.right - E.br.portraitWidth, H - padTop - E.br.touchMax, E.br.portraitWidth, E.br.touchMax);
  else box("bottomRight", W - (P.right + P.w + E.gap) - E.br.touchWidth, H - P.bottom - E.br.touchMax, E.br.touchWidth, E.br.touchMax);
  // top right
  const trW = trWidth(W, touch), trTop = touch ? E.tr.touchTop : E.tr.top;
  const trMax = !touch ? H - (E.tr.top + E.br.bottom + E.br.max + E.gap) : port ? H - (E.tr.touchTop + padTop + E.br.touchMax + 2 * E.gap) : H - (E.tr.touchTop + padTop + E.gap);
  box("topRight", W - E.tr.right - trW, trTop, trW, Math.max(0, trMax));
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
  }
  return out;
}
// which boxes overlap (pairs of ids); the centre cards and the money bar share the top-centre lane on purpose
const SHARED = new Set(["moneyBar|centreCards", "centreCards|moneyBar"]);
export function overlaps(boxes) {
  const list = Object.values(boxes), bad = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (SHARED.has(a.id + "|" + b.id)) continue;
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad.push(a.id + " / " + b.id);
  }
  return bad;
}
