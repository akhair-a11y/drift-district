// Original course coordinates in metres, relative to the race district.
// Keep the start straight clear for the grandstands and the eight-car grid.
import * as THREE from "three";

export const layouts = {
  "breakwater-1": {
    // The last leg is a return road behind the sprint finish.
    points: [[0,0],[200,0],[355,-25],[482,-100],[550,-228],[562,-380],
      [510,-495],[407,-495],[355,-386],[298,-340],[241,-365],[201,-487],
      [110,-557],[-60,-580],[-240,-544],[-345,-498],[-466,-500],[-610,-490],
      [-697,-400],[-680,-246],[-571,-154],[-422,-64],[-245,0]],
    finish: [-610,-490], river: [[1040,-245],[520,-245],[394,-257]],
    lake: [735,-630,184], tunnel: null,
    bumps: [[.17,5,26],[.39,4,25],[.6,3,24]],
  },
  "exchange-1": {
    points: [[0,0],[206,0],[304,-28],[337,-122],[342,-254],[410,-305],
      [580,-310],[658,-374],[655,-570],[596,-638],[330,-645],[256,-566],
      [246,-409],[159,-354],[32,-354],[-37,-432],[-57,-578],[-144,-623],
      [-389,-620],[-468,-541],[-464,-389],[-382,-315],[-282,-293],
      [-248,-227],[-327,-178],[-511,-178],[-588,-109],[-533,-16],[-260,0]],
    river: [[900,740],[980,750]], lake: [790,586,60], tunnel: [443,-650],
    bumps: [[.19,2,24],[.62,3,30]],
    shortcut: ["WAREHOUSE CUT", [596,-638], [[446,-552],[346,-421]], [159,-354], 7, "paved"],
  },
  "summit-1": {
    points: [[0,0],[194,0],[365,-34],[501,-103],[608,-92],[678,-148],
      [646,-250],[504,-284],[306,-236],[232,-277],[257,-355],[404,-397],
      [591,-408],[654,-491],[585,-600],[399,-641],[186,-580],[32,-508],
      [-83,-541],[-203,-683],[-378,-694],[-510,-612],[-493,-525],[-308,-440],
      [-175,-408],[-129,-336],[-207,-275],[-386,-308],[-546,-283],[-620,-174],
      [-530,-61],[-350,0],[-185,0]],
    river: [[-1000,-154],[-626,-154],[-504,-159]], lake: [-780,-132,95],
    tunnel: [-229,-694], bumps: [[.28,36,93],[.46,64,115],[.65,39,82],[.81,16,45]],
  },
};

export function previewPath(layout) {
  const curve = new THREE.CatmullRomCurve3(layout.points.map(([x,z]) => new THREE.Vector3(x,0,z)), true, "centripetal");
  let end = Math.ceil(curve.getLength() / 3);
  const pts = curve.getSpacedPoints(end);
  if (layout.finish) {
    const dist = p => Math.hypot(p.x-layout.finish[0], p.z-layout.finish[1]);
    end = pts.reduce((i,p,j) => dist(p)<dist(pts[i]) ? j : i, 0);
  }
  return { px: pts.map(p => p.x), pz: pts.map(p => p.z), N: end, sprint: !!layout.finish,
    km: (pts.slice(1,end+1).reduce((sum,p,i) => sum+p.distanceTo(pts[i]),0) / 1000).toFixed(2) };
}

// Batch the extra scenery by material. Every building is clear of the
// centerline, the shortcut and the stands. No extra point lights.
export function dressCourse(id, group, track, clear) {
  const boxes = [], strips = [];
  const box = (list, x,y,z,w,h,d,color) => list.push([x,y,z,w,h,d,color]);
  if (id === "exchange-1") {
    for (let x=-735; x<=765; x+=60) for (let z=-765; z<=145; z+=60) {
      if (!clear(x,z,34) || (Math.abs(x)<180 && Math.abs(z)<70)) continue;
      const h = track.hAt(x,z);
      if (h < -1 || h > 18) continue;
      const n = Math.abs(Math.floor(Math.sin(x*9 + z*3)*231));
      const high = 14 + n%9*8, w = 24 + n%13;
      box(boxes,x,h+high/2-7,z,w,high+14,28,[0x26283a,0x343951,0x434863][n%3]);
      box(boxes,x,h+high+1,z,w*.5,2,15,0x23293a);
      const neon = [0x5eeaff,0xfe5886,0xffce62,0xae7cff][n%4];
      for (let y=6; y<high; y+=5) {
        box(strips,x,h+y,z,w+.25,.58,28.25,y+5>=high ? neon : 0x8298ac);
      }
    }
  }
  if (id === "breakwater-1") {
    // A line of marker buoys, sailboats and timber jetties along the finish.
    for (let i=0; i<20; i++) {
      const x = -635+i*38;
      box(boxes,x,-4,-686,1.6,2.1,1.6,0xe65832);
      box(strips,x,-2.8,-686,.7,.6,.7,0xffeba3);
      if (i%3) continue;
      const z = -722-i%5*18;
      box(boxes,x,-3.7,z,5,2,14,i%2 ? 0xb43536 : 0xe7e6d8);
      box(boxes,x,-2,z,3,2,6,0xeee9d7);
      box(boxes,x,6,z,.24,18,.24,0xc1c1ba);
      for (let k=0;k<7;k++) box(boxes,x,k*2+.7,z-3.5+k*.5,.18,2,7-k,0xf7f5e6);
    }
    for (const x of [-460,-420,-380]) {
      box(boxes,x,-2,-626,4,.6,76,0x9b7254);
      for (let z=-660;z<-590;z+=8) for (const side of [-2,2]) box(boxes,x+side,-6,z,.5,10,.5,0x654939);
    }
  }
  for (const list of [boxes,strips]) {
    if (!list.length) continue;
    const mat = list === boxes ? new THREE.MeshStandardMaterial() : new THREE.MeshBasicMaterial();
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),mat,list.length);
    const transform = new THREE.Matrix4(), color = new THREE.Color();
    list.forEach(([x,y,z,w,h,d,c],i) => {
      mesh.setMatrixAt(i,transform.makeScale(w,h,d).setPosition(x,y,z));
      mesh.setColorAt(i,color.setHex(c));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }
}
