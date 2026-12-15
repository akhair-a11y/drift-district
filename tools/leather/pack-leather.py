# R15.8: packs the CC0 ambientCG maps for the gun belts, holsters and slings into small WebP files in public/tex/weapons/.
#   leather-col.webp, leather-nor.webp: ambientCG Leather022 (1K-JPG Color, NormalGL), 512 px, tileable
#   brass-col.webp: ambientCG Metal008 (1K-JPG Color), 128 px, for buckles and rivets
# The colour maps are packed as neutral grey detail (mean 200) and tinted in src/game/holsters.js.
# Sources: the zuujis-cc0 mirrors ambientcg-materials-leather and ambientcg-materials-metal (SHA-256 checked below).
# Run: python3 -I tools/leather/pack-leather.py <ambientcg-materials-leather folder> <ambientcg-materials-metal folder>
import hashlib, os, sys
from PIL import Image
lea, met = sys.argv[1], sys.argv[2]
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = os.path.join(root, "public/tex/weapons")
os.makedirs(out, exist_ok=True)
SRC = [
    (os.path.join(lea, "Leather022/1K-JPG/Leather022_1K-JPG_Color.jpg"), "f5322a2bb7c5852fcbfb1d11d39a8c3786bb80055ed661bec76959047261c5ce", "leather-col.webp", 512, 70),
    (os.path.join(lea, "Leather022/1K-JPG/Leather022_1K-JPG_NormalGL.jpg"), "2800e3a74d90e26631b0fe821db9f124a065d9d1cf5abede7964cefa571aedee", "leather-nor.webp", 512, 88),
    (os.path.join(met, "Metal008/1K-JPG/Metal008_1K-JPG_Color.jpg"), "89e08ccdd93901f03556b37d6361e39dee1ce614b13a10a13c73030ba6375c59", "brass-col.webp", 128, 86),
]
for path, sha, name, px, q in SRC:
    h = hashlib.sha256(open(path, "rb").read()).hexdigest()
    if h != sha: sys.exit(f"{path}: SHA-256 {h} is not the mirror's {sha}")
    im = Image.open(path).convert("RGB").resize((px, px), Image.LANCZOS)
    if name.endswith("-col.webp"):
        # the colour maps become neutral grey detail round a mean of 200 (the game tints them per strap, holster and
        # buckle, matching the old plain colours); Leather022's colour is nearly flat, so its grain is raised 8x
        k = 8.0 if name.startswith("leather") else 1.5
        g = im.convert("L")
        mean = sum(i * n for i, n in enumerate(g.histogram())) / (px * px)
        g = g.point(lambda v: max(0, min(255, round(200 + (v - mean) * k))))
        im = Image.merge("RGB", (g, g, g))
    im.save(os.path.join(out, name), quality=q, method=6)
    print("wrote", name, os.path.getsize(os.path.join(out, name)), "bytes")
