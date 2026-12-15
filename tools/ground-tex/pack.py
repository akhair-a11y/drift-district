# Packs the CC0 ambientCG ground photos into the game's ground detail maps (public/tex/ground/*.webp), R17 B-map.
# One 512 px image per surface: R = the photo's brightness around its own average (0.5 = no change), G and B = the
# photo set's normal map (OpenGL convention: G = x slope, B = the up-the-image slope). src/game/ground-tex.js lays
# them by world position on the new map's ground. Sources and licence: public/tex/ground/CREDITS.md.
#   python3 tools/ground-tex/pack.py <folder with the ambientCG 1K-JPG files>
import sys, os
import numpy as np
from PIL import Image

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "tex", "ground")
SET = {"asphalt": "Asphalt010", "grass": "Grass004", "dirt": "Ground015", "pavement": "PavingStones006"}
N = 512

def load(path):
    return np.asarray(Image.open(path).convert("RGB").resize((N, N), Image.LANCZOS), dtype=np.float32) / 255.0

for kind, aid in SET.items():
    col = load(os.path.join(SRC, f"{aid}_1K-JPG_Color.jpg"))
    nor = load(os.path.join(SRC, f"{aid}_1K-JPG_NormalGL.jpg"))
    lin = col ** 2.2
    lum = lin[..., 0] * 0.2126 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.0722
    det = np.clip(0.5 + (lum / lum.mean() - 1.0) * 0.5, 0, 1)
    img = np.stack([det, nor[..., 0], nor[..., 1]], -1)
    Image.fromarray((img * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, kind + ".webp"), quality=90, method=6)
    print(kind, aid, os.path.getsize(os.path.join(OUT, kind + ".webp")), "bytes")
