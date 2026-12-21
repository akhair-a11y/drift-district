// Online plan 40.2: passive mode, the game side (the state and the server calls are passive.js). The gates every
// player-vs-player hit goes through, what my state tells friends, and friends' name tags. See passive.js's header.
import { net, online } from "./00-scene.js";
import { actBusy, onActivityTick } from "./activity.js";
import { flash } from "./14-law-loop.js";
import { bindPassive, passiveEff } from "./passive.js";

export const PASSIVE_TAG = { color: 0x9fd8ff, opacity: 0.55, every: 0.25 };

export const peerPassive = (p) => !!(p && p.st && p.st.ps === 1);      // a friend's own game says they're passive
// no damage between me and this player (by peer id): either of us passive, online only
export function passiveBlocks(id) {
  if (!online() || id == null) return false;
  return passiveEff() || peerPassive(net.peers.get(id));
}
// 23-online.js sendState: friends learn I'm passive (not while a minigame runs for me)
export function passiveNet(m) { if (passiveEff()) m.ps = 1; return m; }

// friends' name tags: a pale ghost blue, faded, while they're passive
export function tintTags() {
  for (const p of net.peers.values()) {
    const m = p.tag && p.tag.material;
    if (!m || !m.color) continue;
    const ghost = peerPassive(p);
    if (!!p.passiveTag === ghost) continue;
    p.passiveTag = ghost;
    m.color.setHex(ghost ? PASSIVE_TAG.color : 0xffffff);
    m.opacity = ghost ? PASSIVE_TAG.opacity : 1;
    m.needsUpdate = true;
  }
}
let tagT = 0;
function tick(dt) {
  tagT -= dt;
  if (tagT > 0) return;
  tagT = PASSIVE_TAG.every;
  if (online()) tintTags();
}
// once every module has loaded (activity.js keeps its tick list in a const)
queueMicrotask(() => {
  bindPassive({ busy: () => actBusy(), flash: (t, c, d) => flash(t, c, d) });
  onActivityTick(tick);
});
