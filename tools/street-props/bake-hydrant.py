# Bakes the CC0 Poly Haven "fire_hydrant" model (clean variant, 1k glTF) into src/game/models/hydrant.js, R17 B-map.
# The source is ~43k triangles with photo textures; corners use it ~100 times, so it is cut down by vertex clustering
# (LODS, metres) to a near and a far copy, with the colour of its diffuse photo baked into each vertex
# (averaged per cluster, stored linear). Up is +y, origin at the middle of the base, metres.
# Source and licence: assets/models/CREDITS-street.md.
#   python3 -I tools/street-props/bake-hydrant.py <folder with fire_hydrant_1k.gltf, fire_hydrant.bin, textures/>
import sys, os, json, base64, struct
import numpy as np
from PIL import Image

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "src", "game", "models", "hydrant.js")
LODS = {"near": 0.017, "far": 0.04}   # cluster size in metres per level of detail
g = json.load(open(os.path.join(SRC, "fire_hydrant_1k.gltf")))
binb = open(os.path.join(SRC, "fire_hydrant.bin"), "rb").read()
CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}

def acc(i):
    a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]
    off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    n = a["count"] * NC[a["type"]]
    return np.frombuffer(binb, CT[a["componentType"]], n, off).reshape(a["count"], -1)

def trs(n):
    m = np.eye(4)
    if "matrix" in n: return np.array(n["matrix"]).reshape(4, 4).T
    t = n.get("translation", [0, 0, 0]); r = n.get("rotation", [0, 0, 0, 1]); s = n.get("scale", [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1 - 2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1 - 2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1 - 2*(x*x+y*y)]])
    m[:3, :3] = R * np.array(s); m[:3, 3] = t
    return m

tex = np.asarray(Image.open(os.path.join(SRC, "textures", "fire_hydrant_diff_1k.jpg")).convert("RGB"), dtype=np.float32) / 255.0
H, W = tex.shape[:2]
P, C, I = [], [], []
base = 0
# the clean variant: nodes using material 0 (the "_aged" copy uses material 1 and stands beside it)
def walk(ni, parent):
    global base
    n = g["nodes"][ni]; m = parent @ trs(n)
    if "mesh" in n:
        for pr in g["meshes"][n["mesh"]]["primitives"]:
            if pr.get("material") != 0: continue
            p = acc(pr["attributes"]["POSITION"]).astype(np.float64)
            uv = acc(pr["attributes"]["TEXCOORD_0"])
            idx = acc(pr["indices"]).reshape(-1)
            p = (np.c_[p, np.ones(len(p))] @ m.T)[:, :3]
            u = np.mod(uv[:, 0], 1.0); v = np.mod(uv[:, 1], 1.0)
            col = tex[np.clip((v * H).astype(int), 0, H - 1), np.clip((u * W).astype(int), 0, W - 1)]
            P.append(p); C.append(col); I.append(idx + base); base += len(p)
    for c in n.get("children", []): walk(c, m)
for r in g["scenes"][g.get("scene", 0)]["nodes"]: walk(r, np.eye(4))
P = np.vstack(P); C = np.vstack(C); I = np.concatenate(I).reshape(-1, 3)
src_tris = len(I)
# origin: middle of the base
P[:, 0] -= (P[:, 0].min() + P[:, 0].max()) / 2; P[:, 2] -= (P[:, 2].min() + P[:, 2].max()) / 2; P[:, 1] -= P[:, 1].min()
def cut(CELL):
    key = np.floor(P / CELL).astype(np.int64)
    uk, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    cnt = np.bincount(inv).astype(np.float64)
    NP = np.stack([np.bincount(inv, P[:, k]) / cnt for k in range(3)], -1)
    NCol = np.stack([np.bincount(inv, C[:, k] ** 2.2) / cnt for k in range(3)], -1)   # linear
    T = inv[I]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    s = np.sort(T, 1); _, keep = np.unique(s, axis=0, return_index=True); T = T[np.sort(keep)]   # one of each corner set
    used = np.unique(T); remap = -np.ones(len(NP), int); remap[used] = np.arange(len(used))
    NP = NP[used]; NCol = NCol[used]; T = remap[T]
    q = np.round(NP * 10000).astype(np.int16)   # 0.1 mm
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    print(CELL, "tris", src_tris, "->", len(T), "verts", len(NP))
    return len(T), f"""{{ tris: {len(T)}, pos: "{b64(q)}", col: "{b64(np.round(np.clip(NCol, 0, 1) * 255).astype(np.uint8))}", idx: "{b64(T.astype(np.uint16))}" }}"""
parts = {k: cut(c) for k, c in LODS.items()}
js = f"""// CC0 Poly Haven "fire_hydrant" (clean variant), cut down from {src_tris} triangles to {parts['near'][0]} (near) and {parts['far'][0]}
// (far) with its photo colour baked per vertex (linear), by tools/street-props/bake-hydrant.py. Credits: assets/models/CREDITS-street.md.
// pos: int16 x,y,z in 0.1 mm (metres x 10000), up +y, origin middle of the base; col: uint8 linear rgb; idx: uint16.
export const HYDRANT = {{
  height: {P[:,1].max():.4f}, radius: {np.hypot(P[:,0], P[:,2]).max():.4f},
  near: {parts['near'][1]},
  far: {parts['far'][1]},
}};
"""
open(OUT, "w").write(js)
print("bytes", len(js))
