// One generated material atlas for the yard. Each face samples an inset rectangle,
// including the vault stripes previously drawn with twelve separate boxes.
import * as THREE from "three";

const tile = { wall: 0, container: 1, crate: 2, block: 3, step: 4, tower: 5, shed: 6,
  low: 7, hazard: 8, gate: 9, bridge: 10, stand: 11, floor: 12, deck: 13, bay: 14, metal: 15 };
export function finishBox(geo, kind, w, h, d, box) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const face = i >> 2, horizontal = face === 2 || face === 3;
    const width = face < 2 ? d : w;
    let surface = tile[kind] ?? tile.block;
    if (kind === "bridge" && h > .5) surface = tile.bay;
    if (kind === "shed" && (width < 3 || h < 2)) surface = tile.metal;
    if (kind === "container" && width < 2) surface = tile.metal;
    if (kind === "wall" && width < 15) surface = tile.block;
    if (kind === "roof") surface = tile.metal;
    if (horizontal && !["floor","crate","step","stand"].includes(kind))
      surface = kind === "low" ? tile.hazard : tile.deck;
    if (box?.kind === "block" && box.z0 < 0 && !horizontal && width > 4) surface = tile.bay;
    uv.setXY(i, ((surface % 4) + .012 + uv.getX(i) * .976) / 4,
      (3 - (surface >> 2) + .012 + uv.getY(i) * .976) / 4);
  }
}

export function yardAtlas() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1024;
  const c = cv.getContext("2d");
  let seed = 821;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const rect = (x, y, w, h, ink) => { c.fillStyle = ink; c.fillRect(x, y, w, h); };
  const dark = "#252820", tan = "#c8b48a", bone = "#ece8dc";
  const line = (x, y, X, Y, width, ink) => {
    c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); c.lineWidth = width; c.strokeStyle = ink; c.stroke();
  };
  function stencil(text, x, y, size, ink = bone) {
    c.fillStyle = ink; c.font = "900 " + size + "px sans-serif"; c.textAlign = "center";
    c.fillText(text, x, y);
  }
  function bars(y, h) {
    rect(0, y, 256, h, dark);
    for (let x = -25; x < 272; x += 32) line(x, y, x + 13, y + h, 13, "#d9b44a");
  }
  function panel(name, color, paint) {
    const i = tile[name];
    c.save(); c.translate(i % 4 * 256, (i >> 2) * 256);
    c.beginPath(); c.rect(0, 0, 256, 256); c.clip();
    rect(0, 0, 256, 256, color); paint();
    for (let j = 0; j < 1100; j++) rect(rand()*256, rand()*256, 1+rand()*3, rand()*2, j%2 ? "#f4e2c523" : "#160f0a2a");
    for (let j = 0; j < 16; j++) rect(0, 254-j*2, 256, 2, "rgba(28,21,16," + (.35-j*.02) + ")");
    c.restore();
  }
  function corrugate() {
    for (let x = 0; x < 256; x += 16) {
      rect(x, 0, 5, 256, "#11160e4d"); rect(x+6, 0, 2, 256, "#f7eccc36");
      rect(x+1, 9, 2, rand()*80, "#9147219c");
    }
    for (const y of [0, 237]) rect(0, y, 256, 19, "#303426");
  }
  function seams() {
    for (let y = 0; y < 256; y += 64) {
      rect(0, y, 256, 2, "#424238"); rect(0, y+2, 256, 1, "#d7c9b4");
      for (let x = 8; x < 256; x += 60) rect(x, y+10, 4, 4, "#37352c");
    }
  }
  panel("wall", "#79796b", () => {
    for (let x = 0; x < 256; x += 16) {
      rect(x, 0, 1, 256, "#4a4c41"); rect(x+1, 0, .6, 256, "#aea78d");
      rect(x+2, 56, 1, rand()*130, "#593c264a");
    }
    rect(0, 0, 256, 62, "#393b35");
    for (let x = -12; x < 260; x += 4) for (const dx of [-10,10]) line(x,0,x+dx,62,.6,"#a29d88");
    rect(0, 62, 256, 9, tan); rect(0, 196, 256, 4, dark);
  });
  panel("metal", "#585c50", corrugate);
  panel("container", "#515940", () => {
    corrugate();
    rect(10, 34, 83, 49, dark); stencil("CY  08", 51, 67, 20);
    rect(188, 165, 51, 48, tan); stencil("!", 214, 205, 43, dark);
    for (let i=0; i<70; i++) rect(rand()*256, 232-rand()*16, 2, rand()*35, "#833c1eab");
  });
  panel("crate", "#ad895d", () => {
    for (let y=0; y<256; y+=29) rect(0,y,256,3,"#63482e");
    line(0,0,256,256,25,"#80603d");
    for (const x of [12,225]) rect(x,0,19,256,"#4a4739");
    stencil("↑↑", 168, 89, 57, dark);
  });
  panel("block", "#898579", seams);
  panel("step", "#545754", () => { seams(); for (const x of [0,239]) rect(x,0,17,256,tan); });
  panel("tower", "#6a665d", () => {
    seams(); rect(34, 38, 188, 162, "#31372e"); stencil("01",128,159,116);
    stencil("TOWER",128,187,21,tan); bars(211,23);
  });
  panel("shed", "#50563e", () => {
    corrugate(); rect(22, 48, 212, 68, dark); stencil("CONTROL",128,94,32);
    rect(31, 106, 194, 4, tan); rect(78, 21, 100, 9, "#ffe4af");
  });
  panel("low", "#797969", () => { seams(); bars(0,24); });
  panel("hazard", "#d9b44a", () => { for (let i=0;i<8;i++) bars(i*32,32); });
  panel("gate", "#464c38", () => { corrugate(); bars(201,32); stencil("EAST",128,144,56); });
  panel("bridge", "#52544a", () => { for (let y = 0; y < 256; y += 32) bars(y,32); });
  panel("stand", "#464a40", () => {
    for (let x = 0; x < 256; x+=32) rect(x,0,1,256,tan);
    rect(0,20,256,8,tan); rect(0,225,256,8,tan);
  });
  panel("floor", "#655b4e", () => {
    for (let j=0;j<350;j++) rect(rand()*256, rand()*256, rand()*17, 1, "#34271b27");
    for (const y of [43,213]) for (let x=14;x<240;x+=19) rect(x,y,10,1,"#d4b77894");
    for (const y of [78,178]) rect(12,y-10,232,20,"#281f192b");
    for (const x of [0,249]) rect(x,0,7,256,"#22181042");
  });
  panel("deck", "#68695e", () => { seams(); for (const x of [5,247]) rect(x,0,4,256,tan); });
  panel("bay", "#6b5041", () => { corrugate(); stencil("BAY",128,151,72); bars(201,25); });
  return new THREE.CanvasTexture(cv);
}
