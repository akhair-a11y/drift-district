// Casino Row. Chips are local to this session, with no link to the wallet or network.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { addCollider } from "./01-city-layout.js";
import { player } from "./05-player.js";
import { definePlace } from "./activity-places.js";
import { registerActivity } from "./activity.js";
import { cnv, glow, makeRoom, std, toTex } from "./interior-kit.js";
import { NEWMAP } from "./map-mode.js";
import { SITES } from "./world-plan.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

const { x: X, z: Z } = SITES.find(s => s.id === "casino");
const tables = [-5, 5], machines = [-6, -4, -2, 2, 4, 6];
const symbols = ["★", "◆", "♥", "7", "♣", "♠"];
const ranks = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
const suits = ["♠","♥","♦","♣"];
const BET = 10;
let chips = 100;

function near(p) {
  if (Math.abs(p.y) > 1) return "";
  if (tables.some(x => Math.hypot(p.x-X-x,p.z-Z) < 3.1)) return "BLACKJACK";
  if (p.z > Z-7 && p.z < Z-4.5 && machines.some(x => Math.abs(p.x-X-x) < 1.1)) return "SLOTS";
  return "";
}
export function handValue(hand) {
  let total = 0, aces = 0;
  for (const card of hand) {
    const rank = card%13;
    if (rank === 0) aces++;
    total += rank === 0 ? 11 : Math.min(10,rank+1);
  }
  while (total>21 && aces>0) { total -= 10; aces--; }
  return total;
}
export function payout(reels) {
  const distinct = new Set(reels).size;
  return distinct === 1 ? (reels[0] === 3 ? 200 : 80) : distinct === 2 ? 15 : 0;
}
function settle(d, paid, label) {
  chips += paid;
  d.playing = false;
  const net = paid-BET;
  d.message = label+" · "+(net>0 ? "+" : "")+net;
}
function stand(d) {
  while (handValue(d.dealer)<17) d.dealer.push(d.deck.pop());
  const me = handValue(d.hand), dealer = handValue(d.dealer);
  if (dealer>21 || me>dealer) settle(d,20,dealer>21 ? "Dealer bust" : "You win");
  else if (me===dealer) settle(d,10,"Push");
  else settle(d,0,"Dealer wins");
}
function play(d) {
  if (d.playing) {
    if (!d.slots) stand(d);
    return;
  }
  if (chips < BET) chips = 100;
  chips -= BET;
  d.playing = true;
  d.message = "";
  if (d.slots) {
    d.spin = 0;
    d.reels = Array.from({length:3},()=>Math.floor(Math.random()*symbols.length));
    return;
  }
  d.deck = Array.from({length:52},(_,i)=>i);
  for (let i=51;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [d.deck[i],d.deck[j]] = [d.deck[j],d.deck[i]];
  }
  d.hand = d.deck.splice(-2);
  d.dealer = d.deck.splice(-2);
  const natural = handValue(d.hand)===21;
  if (handValue(d.dealer)===21) settle(d,natural ? 10 : 0,natural ? "Push" : "Dealer blackjack");
  else if (natural) settle(d,25,"Blackjack");
}
function hit(d) {
  if (!d.slots && d.playing) {
    d.hand.push(d.deck.pop());
    const value = handValue(d.hand);
    if (value>21) settle(d,0,"Bust");
    else if (value===21) stand(d);
  }
  return true;
}

function card(c) {
  const suit = Math.floor(c/13);
  const ink = c==null ? "#ac904d" : suit===1 || suit===2 ? "#b43345" : "#182236";
  return '<span style="display:inline-block;background:#fff7df;border-radius:5px;padding:7px 5px;margin:2px;color:'+ink+'">'+
    (c==null ? "◆" : ranks[c%13]+suits[suit])+"</span>";
}
// 40.6: the tracker's steps at a table or a machine: bet, play the hand (or watch the reels), again or leave
function casinoSteps(ctx) {
  return ctx && ctx.data && ctx.data.slots
    ? { subtitle: "SLOTS", steps: [{ text: "Spin the reels (ENTER, 10 chips)" }, { text: "Watch the reels", kind: "win" }, { text: "Spin again, or BACKSPACE to leave" }] }
    : { subtitle: "BLACKJACK", steps: [{ text: "Deal a hand (ENTER, 10 chips)" }, { text: "E to hit, ENTER to stand", kind: "win" }, { text: "Deal again, or BACKSPACE to leave" }] };
}
function panel(dt,ctx) {
  const d = ctx.data;
  objRun(ctx, "casino").step(d.playing ? 1 : d.message ? 2 : 0);
  let body = "", prompt = "ENTER · "+(d.slots ? "Spin" : "Deal")+" for 10";
  if (d.slots) {
    if (d.playing && (d.spin+=dt)>=1.45) {
      const paid = payout(d.reels);
      settle(d,paid,paid===200 ? "Jackpot" : paid ? "Match" : "No match");
    }
    const reels = (d.reels || [0,3,2]).map((stop,i)=>{
      const remaining = d.playing ? Math.max(0,.75+i*.35-d.spin) : 0;
      const travel = remaining*remaining*8;
      const first = stop+Math.floor(travel);
      const offset = Math.round((travel%1)*44);
      return '<span style="display:inline-block;overflow:hidden;height:44px;width:48px;margin:3px;background:#fff2ce;color:#8c2545;border-radius:6px">'+
        '<span style="display:block;transform:translateY(-'+offset+'px)">'+symbols[first%6]+"<br>"+symbols[(first+1)%6]+"</span></span>";
    });
    body = '<div style="font-size:30px;line-height:44px;margin:12px">'+reels.join("")+'</div>Pair 15 · Three 80 · 777 pays 200';
    if (d.playing) prompt = "Spinning…";
  } else if (d.hand) {
    body = "Dealer "+(d.playing ? card(d.dealer[0])+card(null) : d.dealer.map(card).join("")+" "+handValue(d.dealer))+
      "<br>You "+d.hand.map(card).join("")+" "+handValue(d.hand);
    if (d.playing) prompt = "E · Hit　 ENTER · Stand";
  } else body = "Blackjack pays 3 to 2 · Dealer stands on 17";
  if (!d.playing && chips<BET) prompt = "ENTER · Refill free chips and play";
  return '<div style="text-align:center;line-height:1.7"><b style="letter-spacing:2px;color:#ffca81">AURORA　'+
    (d.slots ? "SLOTS" : "BLACKJACK")+"</b><br>"+chips+" practice chips<br>"+body+
    '<div style="color:#8cf5d4">'+(d.message || "")+'</div>'+prompt+
    '<div style="opacity:.7;font-size:11px">BACKSPACE · Leave'+(d.playing ? " and forfeit bet" : "")+"</div></div>";
}

export function registerCasino() {
  if (!NEWMAP) return;
  const id = "casino", name = "AURORA CASINO", col = "#ffc470";
  definePlace({id,name,col,at:()=>[X,Z],r:10});
  registerActivity({id,name,col,near,privatePlay:true,objectives:casinoSteps,noPolice:false,needs:"foot",noWeapons:true,restore:false,
    setup(ctx) { ctx.data.slots = near(player.pos)==="SLOTS"; },
    onEnter(ctx) { play(ctx.data); return true; },
    onUse:ctx=>hit(ctx.data),panel,
  });
}

// The shell and furnishings share the same material batches. No per-machine ticks.
export function buildCasino() {
  if (!NEWMAP) return;
  const room = makeRoom("casino",{x0:X-13,x1:X+13,z0:Z-10,z1:Z+11,H:7});
  const plum = std("casino-plum",{color:0x3a1935}), velvet = std("casino-velvet",{color:0x98284c});
  const felt = std("casino-felt",{color:0x087961}), ink = std("casino-ink",{color:0x13142b});
  const brass = std("casino-brass",{color:0xe3ad54,metalness:.45});
  const gold = glow(0xffbb62,1.35), rose = glow(0xff537d,1.2);
  function block(mat,x,z,w,h,d,y=0,solid=false) {
    room.block(mat,w,h,d,X+x,y,Z+z);
    if (solid) addCollider(X+x-w/2,X+x+w/2,Z+z-d/2,Z+z+d/2,h+y,y);
  }
  block(plum,0,-8.9,24,5,.4,0,true);
  block(ink,0,0,24.6,.5,18.6,5,true);
  block(plum,0,0,23.6,.09,17.4);
  block(velvet,0,4,3,.1,10);
  block(ink,0,9,4,2,.4,3,true);
  for (const s of [-1,1]) {
    block(plum,s*11.8,0,.4,5,17.4,0,true);
    block(ink,s*7,9,10,5,.4,0,true);
    for (const y of [.55,3.45,4.8]) block(gold,s*7,9.24,9.95,.06,.08,y);
    for (let i=3;i<12;i++) block(i%2 ? brass : rose,s*i,9.28,.13,2.68,.12,.68);
    for (const x of [3,8]) {
      room.cyl(gold,1.05,1.05,.12,X+s*x,4.7,Z,24);
      room.cyl(rose,.67,.67,.1,X+s*x,4.56,Z,24);
    }
  }
  // Staff silhouettes are part of the static room batches.
  const skin = std("casino-staff",{color:0xb27754});
  function attendant(x,z) {
    block(ink,x,z,.43,.85,.29,.09);
    block(velvet,x,z,.5,.56,.33,.94);
    block(brass,x,z+.17,.08,.33,.025,1.16);
    room.cyl(skin,.17,.14,.33,X+x,1.67,Z+z,12);
    room.cyl(ink,.14,.18,.12,X+x,1.84,Z+z,12);
    for (const side of [-1,1]) {
      block(ink,x+side*.31,z,.12,.48,.21,1);
      block(skin,x+side*.31,z+.22,.12,.12,.28,1);
    }
    addCollider(X+x-.35,X+x+.35,Z+z-.2,Z+z+.2,1.9);
  }
  attendant(-7,4.35);
  for (const x of tables) {
    attendant(x,-1.9);
    room.cyl(ink,.69,.82,.82,X+x,.51,Z);
    room.cyl(brass,1.6,1.6,.16,X+x,1,Z,32);
    room.cyl(felt,1.52,1.52,.05,X+x,1.105,Z,32);
    addCollider(X+x-1.45,X+x+1.45,Z-1.45,Z+1.45,1.14);
    for (const side of [-1,1]) {
      const sx = x+side*2.15;
      block(brass,sx,0,.24,.62,.24);
      block(velvet,sx,0,.75,.22,.75,.62,true);
      block(gold,x+side*.7,.3,.22,.02,.32,1.14);
    }
  }
  for (const x of machines) {
    block(ink,x,-7.95,1.5,2.35,1.35,0,true);
    block(rose,x,-7.22,1.42,.13,.08,2.1);
    block(brass,x,-7.14,1.38,.14,.35,.99);
    for (let k=-1;k<=1;k++) {
      block(gold,x+k*.4,-7.24,.34,.59,.08,1.32);
      block(k ? velvet : ink,x+k*.4,-7.18,.2,.2,.05,1.51);
    }
  }
  block(ink,-7,5.4,5,1.15,1.2,0,true);
  block(brass,-7,5.4,5.1,.09,1.28,1.15);
  block(gold,-7,6.05,4.8,.1,.06,.84);
  const [canvas,g] = cnv(1024,192);
  g.fillStyle="#16152a"; g.fillRect(0,0,1024,192);
  g.textAlign="center"; g.fillStyle="#ffca81"; g.font="bold 98px Georgia";
  g.fillText("A U R O R A",512,104);
  g.font="bold 35px sans-serif"; g.fillText("◆   C A S I N O   ◆",512,161);
  const sign = new THREE.MeshBasicMaterial({map:toTex(canvas)});
  room.panel(sign,9,1.68,X,4.23,Z+9.42);
  room.panel(sign,6,1.12,X,3.5,Z-8.66);
  room.finish(scene);
}
