# Packs the CC0 Poly Haven "Baseball Bat" (Enrique Martin, https://polyhaven.com/a/baseball_bat, 1k glTF) for the game:
# the mesh into src/game/models/bat.js (gun space: the handle through the fist along +z, the knob just under the
# gun hand, the barrel up past the thumb) and its colour and
# normal maps into public/tex/weapons/ as 512 px WebP. Run: python3 tools/bat/pack-bat.py <folder with baseball_bat_1k.gltf>
import base64, json, struct, sys, os
from PIL import Image
src = sys.argv[1]
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
g = json.load(open(os.path.join(src, "baseball_bat_1k.gltf")))
b = open(os.path.join(src, "baseball_bat.bin"), "rb").read()
def acc(i, fmt, n):
    a = g["accessors"][i]; bv = g["bufferViews"][a["bufferView"]]; o = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    sz = struct.calcsize("<" + fmt)
    return [struct.unpack_from("<" + fmt, b, o + sz * k) for k in range(a["count"])]
p = g["meshes"][0]["primitives"][0]
P = acc(p["attributes"]["POSITION"], "3f", 3)
N = acc(p["attributes"]["NORMAL"], "3f", 3)
U = acc(p["attributes"]["TEXCOORD_0"], "2f", 2)
ia = g["accessors"][p["indices"]]
I = [k[0] for k in acc(p["indices"], "H" if ia["componentType"] == 5123 else "I", 1)]
KNOB = -0.11                                 # the knob's end, gun z (the gun hand wraps z -0.09..0, the other hand above)
zmax = max(v[2] for v in P)
# file (x, y, z), barrel at -z, knob at +z  ->  gun space (-x, y, shift - z): barrel +z (a half turn about y)
def tf(v, shift): return (-v[0], v[1], shift - v[2])
shift = zmax + KNOB
pos = b"".join(struct.pack("<3f", *tf(v, shift)) for v in P)
nrm = b"".join(struct.pack("<3b", *[max(-127, min(127, round(c * 127))) for c in tf(n, 0)]) for n in N)
uv = b"".join(struct.pack("<2H", round(max(0, min(1, u)) * 65535), round(max(0, min(1, v)) * 65535)) for u, v in U)
idx = b"".join(struct.pack("<H", i) for i in I)
zs = [tf(v, shift)[2] for v in P]
e = lambda x: base64.b64encode(x).decode()
out = f"""// CC0 Poly Haven "Baseball Bat" by Enrique Martin (https://polyhaven.com/a/baseball_bat), 1k glTF, packed by
// tools/bat/pack-bat.py: gun space (the handle along +z through the fist, knob end at z {KNOB}, barrel up), {len(I)//3} triangles. Its own photo maps are
// public/tex/weapons/bat-diff.webp and bat-nor.webp. Credits: assets/models/CREDITS-weapons.md.
// pos: float32 x,y,z; nrm: int8 x,y,z (/127); uv: uint16 u,v (/65535, glTF top-left origin); idx: uint16.
export const BAT = {{
  knob: {min(zs):.4f}, tip: {max(zs):.4f}, verts: {len(P)}, tris: {len(I)//3},
  pos: "{e(pos)}",
  nrm: "{e(nrm)}",
  uv: "{e(uv)}",
  idx: "{e(idx)}",
}};
"""
open(os.path.join(root, "src/game/models/bat.js"), "w").write(out)
tex = os.path.join(src, "textures")
Image.open(os.path.join(tex, "baseball_bat_diff_1k.jpg")).convert("RGB").resize((512, 512), Image.LANCZOS).save(os.path.join(root, "public/tex/weapons/bat-diff.webp"), quality=86)
Image.open(os.path.join(tex, "baseball_bat_nor_gl_1k.jpg")).convert("RGB").resize((512, 512), Image.LANCZOS).save(os.path.join(root, "public/tex/weapons/bat-nor.webp"), quality=90)
print("wrote bat.js", len(out), "bytes; knob", round(min(zs), 3), "tip", round(max(zs), 3))
