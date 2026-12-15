# Cartoon hair for the cartoon base bodies (R6), built as signed distance fields and meshed.
#
#   blender -b --factory-startup -P tools/blender/base_hair.py -- [preview]
#   (writes src/game/models/base-hair.js; with "preview" also /tmp/hair/preview-front.png and preview-back.png)
#
# Every style is one field in game axes (x sideways, y up, z forward, metres, feet at y = 0; see base_sdf.py):
# the cranium offset outward into a cap that the hairline cuts (forehead, temples, sideburns, above the ears, the
# nape), smooth-unioned with the style's own volumes (quiff, ponytail, bun, braids, curls, spikes...), with soft
# grooves between clumps. The field is solid all the way through the head, so the mesh is just the hair's outside
# plus cut faces inside the head, which are thrown away. Then:
#   - the ENVELOPE is the union of the 8 bodies' cores (head + neck + torso, 2 genders x 4 builds); every vertex
#     keeps >= 2 mm outside it, so the same hair fits every build
#   - hair hanging behind keeps >= 1 cm from the shoulders and upper back while the head turns +-0.35 rad about its
#     pivot (0, 1.64, 0) (the body stays still), and ends above y = 1.40
#   - the face stays clear: nothing with z > 0.045, |x| < 0.075, y < 1.728 (bangs stop at the box's top)
# The head itself is base_sdf.head (the biggest build's), never a copy, so the hair follows any change to it.
# Meshed with surface nets (~1.75 mm), decimated in Blender to a budget, shaded with an analytic ambient occlusion
# baked into a per-vertex value. Positions are exported relative to the head's pivot.
import sys, os, math, time, base64
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import base_sdf as S
from surface_nets import nets

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = "preview" in argv
ONLY = [a[5:].split(",") for a in argv if a.startswith("only=")]
ONLY = ONLY[0] if ONLY else None
TMP = "/tmp/hair"
os.makedirs(TMP, exist_ok=True)
REPO = os.path.dirname(os.path.dirname(HERE))
OUT_JS = os.path.join(REPO, "src", "game", "models", "base-hair.js")
T0 = time.time()
def log(*a): print("HAIR", f"{time.time() - T0:6.1f}s", *a, flush=True)

STYLES = ["short", "buzz", "sidepart", "long", "wavy", "bob", "pony", "bun", "braids", "curly", "spiky", "mohawk", "afro", "bald"]
BUDGET = dict(short=1050, buzz=720, sidepart=1100, long=1450, wavy=1750, bob=1100, pony=1150, bun=1050, braids=1350,
              curly=1600, spiky=1300, mohawk=1050, afro=1650)
ASYM = {"sidepart"}
PIVOT = np.array((0.0, S.HEAD_Y, 0.0))
Q = 1.0 / 16000
H = 0.00175                     # meshing grid step
C = np.array(S.CRANIUM["c"]); R = np.array(S.CRANIUM["r"])
CLEAR = 0.0024                  # vertices are pushed to this far outside the envelope (2 mm required)
smin, smax, sstep, ell, rcone, sph = S.smin, S.smax, S.sstep, S.ell, S.rcone, S.sph
TURN = np.linspace(-0.35, 0.35, 7)

# ------------------------------------------------------------------ the bodies
BUILDS8 = [(f, fat, mus) for f in (0.0, 1.0) for (fat, mus) in S.BUILDS.values()]

def envelope(P):
    """union of the 8 bodies' cores (exact; for vertices, not grids)"""
    d = None
    for f, fat, mus in BUILDS8:
        x = S.parts(P, f, fat, mus, {"core"})["core"]
        d = x if d is None else np.minimum(d, x)
    return d

def env_grad(P, e=0.0004):
    g = np.zeros_like(P)
    for a in range(3):
        o = np.zeros(3); o[a] = e
        g[:, a] = (envelope(P + o) - envelope(P - o)) / (2 * e)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

def head_base(P, ears=True):
    """the biggest head (him, fat and muscular: his jaw, chin and nose contain every other build's), straight from
    base_sdf so the hair can't drift from the heads (ears are always in it; the argument is kept for old calls)"""
    return S.head(P, 0.0, 1.0, 1.0)

# torso and neck of all 8 builds on a coarse grid (for the turning-head clearance), cached
BLO = np.array((-0.34, 1.28, -0.32)); BHI = np.array((0.34, 1.70, 0.26)); BH = 0.004
def body_grid():
    fn = os.path.join(TMP, "body.npz")
    n = np.ceil((BHI - BLO) / BH).astype(int) + 1
    if os.path.exists(fn):
        z = np.load(fn)
        if tuple(z["torso"].shape) == tuple(n): return z["torso"], z["neck"]
    log("body grid", n)
    xs, ys, zs = [BLO[a] + np.arange(n[a]) * BH for a in range(3)]
    P = np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), -1).reshape(-1, 3)
    A = B = None
    for f, fat, mus in BUILDS8:
        a = S.torso(P, f, fat, mus); b = S.neck(P, f, fat, mus)
        A = a if A is None else np.minimum(A, a); B = b if B is None else np.minimum(B, b)
    A = A.reshape(n).astype(np.float32); B = B.reshape(n).astype(np.float32)
    np.savez(fn, torso=A, neck=B)
    return A, B

def body_exact(P, part):
    d = None
    for f, fat, mus in BUILDS8:
        x = S.torso(P, f, fat, mus) if part == "torso" else S.neck(P, f, fat, mus)
        d = x if d is None else np.minimum(d, x)
    return d

def interp3(A, lo, h, P, outside=1.0):
    u = (P - lo) / h
    n = np.array(A.shape)
    bad = np.any((u < 0) | (u > n - 1.001), axis=-1)
    u = np.clip(u, 0, n - 1.001)
    i = np.floor(u).astype(np.int64); t = u - i
    out = np.zeros(len(P))
    for dx in (0, 1):
        wx = t[:, 0] if dx else 1 - t[:, 0]
        for dy in (0, 1):
            wy = t[:, 1] if dy else 1 - t[:, 1]
            for dz in (0, 1):
                wz = t[:, 2] if dz else 1 - t[:, 2]
                out += wx * wy * wz * A[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
    out[bad] = outside
    return out

def turned(P, th):
    c, s = math.cos(th), math.sin(th)
    Q2 = P - PIVOT
    x = Q2[:, 0] * c + Q2[:, 2] * s; z = -Q2[:, 0] * s + Q2[:, 2] * c
    return np.stack([x, Q2[:, 1], z], 1) + PIVOT

TORSO_CLEAR = 0.0105            # from the shoulders and upper back, at any head turn
NECK_CLEAR = 0.003

def body_turn(P, A, exact=False):
    """a body part's (torso or neck grid, or "torso"/"neck" exactly) distance from a hair point at the worst head turn"""
    d = None
    for th in TURN:
        x = body_exact(turned(P, th), A) if exact else interp3(A, BLO, BH, turned(P, th))
        d = x if d is None else np.minimum(d, x)
    return d

# ------------------------------------------------------------------ hair field helpers
def azim(P):
    """angle round the vertical axis, 0 at the front, +-pi at the back (+ toward +x)"""
    return np.arctan2(P[..., 0], P[..., 2] - C[2])

# the hairline's height by azimuth (degrees from the front): forehead, temple corners, sideburns in front of the
# ear (x ~ 0.09, down to the ear's top), up over the ear (the ear spans about 80..108 degrees), down to the nape
HAIRLINE = [(0, 1.741), (20, 1.739), (34, 1.733), (50, 1.722), (58, 1.71), (66, 1.688), (75, 1.68), (81, 1.692),
            (86, 1.702), (100, 1.702), (110, 1.692), (125, 1.662), (150, 1.614), (180, 1.6)]
def hairline(P, table=HAIRLINE):
    a = np.degrees(np.abs(azim(P)))
    return np.interp(a, [t[0] for t in table], [t[1] for t in table])

def table_with(**kw):
    """the default hairline with some heights replaced: front=, temple=, side=, over_ear=, nape="""
    t = dict(HAIRLINE)
    if "front" in kw: t[0] = kw["front"]; t[20] = kw["front"] - 0.002
    if "temple" in kw: t[34] = kw["temple"]; t[50] = kw["temple"] - 0.011
    if "side" in kw: t[66] = kw["side"] + 0.008; t[75] = kw["side"]
    if "over_ear" in kw: t[81] = kw["over_ear"] - 0.008; t[86] = kw["over_ear"]; t[100] = kw["over_ear"]
    if "nape" in kw: t[180] = kw["nape"]; t[150] = kw["nape"] + 0.014
    return sorted(t.items())

def unit_dir(P):
    v = (P - C) / R
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

def cap(P, tt, ts, tb, tf, table=HAIRLINE, taper=0.012, tmin=0.003, yh=None):
    """the scalp shell: thickness tt on top, ts at the sides, tb at the back, tf at the front, thinning to tmin at
    the hairline; solid inside (the head is inside the hair's field), cut below the hairline"""
    n = unit_dir(P)
    up = n[..., 1]; fw = n[..., 2]
    wt = sstep(0.3, 0.92, up)
    wb = sstep(0.0, 0.7, -fw) * (1 - wt)
    wf = sstep(0.1, 0.7, fw) * (1 - wt)
    t = wt * tt + wb * tb + wf * tf + (1 - wt - wb - wf) * ts
    if yh is None: yh = hairline(P, table)
    t = tmin + (t - tmin) * sstep(0.0, taper, P[..., 1] - yh)
    d = head_base(P) - t
    return smax(d, yh - P[..., 1], 0.004)

def pole_coords(P, pole, front=(0, 0, 1)):
    """longitude (0 toward front, antisymmetric in x) and polar angle round a pole direction from the cranium"""
    v = unit_dir(P)
    k = np.asarray(pole, float); k = k / np.linalg.norm(k)
    e1 = np.array((1.0, 0, 0))
    f = np.asarray(front, float); e2 = f - (f @ k) * k; e2 /= np.linalg.norm(e2)
    lon = np.arctan2(v @ e1, v @ e2)
    pol = np.arccos(np.clip(v @ k, -1, 1))
    return lon, pol

def lobes(lon, n, sharp=3.0, phase=0.0):
    """0 on a clump's middle, 1 in the groove between two clumps"""
    c = np.cos(n * lon + phase)
    return ((1 - c) * 0.5) ** sharp

FACE_X, FACE_Y, FACE_Z = 0.0765, 1.7292, 0.0435     # the rule's box (0.075, 1.728, 0.045) and a margin
def face_cut(P):
    """the face's box (negative inside): no hair in front of the face below the brow"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    return np.maximum(np.maximum(np.abs(x) - FACE_X, y - FACE_Y), FACE_Z - z)

def tilt(v): v = np.asarray(v, float); return v / np.linalg.norm(v)

def fib(n, seed=0.0):
    i = np.arange(n) + 0.5
    y = 1 - 2 * i / n
    r = np.sqrt(1 - y * y)
    th = math.pi * (3 - math.sqrt(5)) * i + seed
    return np.stack([r * np.cos(th), y, r * np.sin(th)], 1)

def on_scalp(dirs, lift):
    """points on the cranium (plus lift metres) in the given unit directions of the stretched sphere"""
    d = dirs * R; d /= np.linalg.norm(d, axis=1, keepdims=True)
    # distance along d to the ellipsoid
    t = 1.0 / np.sqrt(np.sum((d / R) ** 2, 1))
    return C + d * (t + lift)[:, None]

def mirror_pts(pts, eps=0.012):
    """keep the +x points (and those on the middle) and mirror them: symmetric sets of bumps"""
    keep = pts[pts[:, 0] >= -1e-9]
    mid = np.abs(keep[:, 0]) < eps
    keep[mid, 0] = 0
    m = keep[~mid] * np.array((-1, 1, 1))
    return np.vstack([keep, m])

# ------------------------------------------------------------------ grid with local operations
class Grid:
    def __init__(self, lo, hi):
        # (off the middle by a fraction of a step: a grid exactly symmetric about x = 0 puts vertices on the mirror
        # plane, which stalls Blender's symmetric decimation)
        self.lo = np.asarray(lo, float) + (0.37 * H, 0, 0); self.hi = np.asarray(hi, float)
        self.n = np.ceil((self.hi - self.lo) / H).astype(int) + 1
        self.ax = [self.lo[a] + np.arange(self.n[a]) * H for a in range(3)]
        self.F = None

    def pts(self, sl):
        xs, ys, zs = [self.ax[a][sl[a]] for a in range(3)]
        return np.stack(np.meshgrid(xs, ys, zs, indexing="ij"), -1)

    def full(self, fn):
        """F = fn(P) over the whole grid, in slabs"""
        F = np.empty(tuple(self.n), np.float64)
        step = max(1, 1_500_000 // (self.n[0] * self.n[2]))
        for j0 in range(0, self.n[1], step):
            sl = (slice(None), slice(j0, min(self.n[1], j0 + step)), slice(None))
            P = self.pts(sl)
            F[sl] = fn(P.reshape(-1, 3)).reshape(P.shape[:3])
        return F

    def box(self, lo, hi):
        i0 = np.clip(np.floor((np.asarray(lo) - self.lo) / H).astype(int), 0, self.n)
        i1 = np.clip(np.ceil((np.asarray(hi) - self.lo) / H).astype(int) + 1, 0, self.n)
        if np.any(i1 <= i0): return None
        return tuple(slice(i0[a], i1[a]) for a in range(3))

    def op(self, kind, fn, lo, hi, k):
        """F = smin/smax/min/max(F, fn(P), k) inside the box lo..hi (which must hold the primitive and its blend)"""
        sl = self.box(lo, hi)
        if sl is None: return
        P = self.pts(sl); sh = P.shape[:3]
        d = fn(P.reshape(-1, 3)).reshape(sh)
        a = self.F[sl]
        if kind == "smin": self.F[sl] = smin(a, d, k)
        elif kind == "smax": self.F[sl] = smax(a, d, k)
        elif kind == "min": self.F[sl] = np.minimum(a, d)
        elif kind == "max": self.F[sl] = np.maximum(a, d)
        elif kind == "add": self.F[sl] = a + d

    def where(self, fn, lo, hi):
        """apply fn(P, Fsub) -> new Fsub inside a box"""
        sl = self.box(lo, hi)
        if sl is None: return
        P = self.pts(sl); sh = P.shape[:3]
        self.F[sl] = fn(P.reshape(-1, 3), self.F[sl].reshape(-1)).reshape(sh)

def bump(G, c, r, k, kind="smin"):
    c = np.asarray(c, float); m = r + 2 * k + 0.004
    G.op(kind, lambda P: sph(P, c, r), c - m, c + m, k)

def cone(G, a, b, ra, rb, k, kind="smin"):
    a = np.asarray(a, float); b = np.asarray(b, float); m = max(ra, rb) + 2 * k + 0.004
    G.op(kind, lambda P: rcone(P, a, b, ra, rb), np.minimum(a, b) - m, np.maximum(a, b) + m, k)

def ellb(G, c, r, k, kind="smin"):
    c = np.asarray(c, float); r = np.asarray(r, float); m = r + 2 * k + 0.004
    G.op(kind, lambda P: ell(P, c, r), c - m, c + m, k)

# ------------------------------------------------------------------ the styles
# Each returns the Grid with its field. Grooves are added as a small displacement (positive = inward).

def st_short():
    G = Grid((-0.135, 1.6, -0.145), (0.135, 1.85, 0.15))
    tb = table_with(front=1.738, temple=1.729)
    def f(P):
        lon, pol = pole_coords(P, (0, 0.8, -0.6))
        yh = hairline(P, tb)
        u = unit_dir(P)
        fr = sstep(0.4, 0.9, u[:, 2])
        g = lobes(lon, 15, 2.5)
        yh = yh - 0.006 * fr * (1 - g) ** 2           # the fringe comes down in soft points
        d = cap(P, 0.018, 0.0075, 0.0095, 0.016, yh=yh, taper=0.014)
        # a soft lift at the front of the top
        d = smin(d, ell(P, (0, 1.776, 0.045), (0.062, 0.027, 0.052)), 0.032)
        fade = sstep(0.15, 0.5, pol) * sstep(0.0, 0.012, P[:, 1] - yh)
        d = d + 0.0045 * g * fade
        return d
    G.F = G.full(f)
    return G

def st_buzz():
    G = Grid((-0.125, 1.57, -0.135), (0.125, 1.81, 0.13))
    def f(P):
        d = cap(P, 0.0038, 0.0035, 0.0036, 0.0036, taper=0.006, tmin=0.0031)
        lon, pol = pole_coords(P, (0, 0.8, -0.6))
        return d + 0.00035 * lobes(lon, 40, 1.0) * sstep(0.2, 0.5, pol)
    G.F = G.full(f)
    return G

def st_sidepart():
    G = Grid((-0.14, 1.6, -0.145), (0.135, 1.85, 0.15))
    PX = 0.036                                        # the part, on the +x side
    tb = table_with(front=1.738, temple=1.728)
    def f(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        yh = hairline(P, tb)
        sw = sstep(0.02, -0.06, x) * sstep(0.4, 0.9, unit_dir(P)[:, 2])
        yh = yh - 0.005 * sw                          # the swoop over the forehead dips toward -x
        big = sstep(PX + 0.005, PX - 0.035, x)        # the swept side
        d = cap(P, 0.011 + 0.011 * big, 0.0075, 0.0095, 0.011 + 0.01 * big, yh=yh, taper=0.014)
        d = smin(d, ell(P, (-0.025, 1.773, 0.052), (0.062, 0.02, 0.045)), 0.036)
        s = z + 0.5 * (x - PX)
        g_top = ((1 - np.cos(2 * math.pi * s / 0.032)) * 0.5) ** 2.5
        lon, pol = pole_coords(P, (0.3, 0.8, -0.5))
        g_side = lobes(lon, 16, 2.5)
        topw = sstep(1.72, 1.77, y) * big
        g = topw * g_top + (1 - topw) * g_side
        d = d + 0.004 * g * sstep(0.0, 0.012, y - yh) * sstep(0.12, 0.35, pol)
        part = np.exp(-((x - PX) / 0.0045) ** 2) * sstep(1.742, 1.765, y) * sstep(-0.09, -0.04, z)
        return d + 0.007 * part
    G.F = G.full(f)
    return G

def curtain_field(P, wav=0.0, rx=0.108, rz=0.114):
    """long hair hanging round the back and sides of the head: close over the crown, straight down past the jaw,
    gathering in and leaning back over the upper back (carved later by the head and the body)"""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    k = sstep(1.6, 1.48, y)
    ax = rx - 0.034 * sstep(1.68, 1.76, y) - 0.022 * k
    az = rz - 0.03 * sstep(1.68, 1.78, y) - 0.012 * k
    zc = -0.02 - 0.016 * sstep(1.62, 1.48, y)
    q = np.stack([x / ax, (z - zc) / az], 1)
    r = np.linalg.norm(q, axis=1)
    d = (r - 1) * np.minimum(ax, az)
    d = smax(d, y - 1.75, 0.02)
    zf = 0.028 - 0.07 * sstep(1.64, 1.52, y)          # the front edge: in front of the ears, sweeping back below
    d = smax(d, z - zf, 0.016)
    if wav:
        d = d - wav * np.cos(2 * math.pi * (y - 1.70) / 0.07 + 0.6 * np.cos(4 * azim(P))) * sstep(1.69, 1.62, y) * sstep(1.47, 1.53, y)
    return d

def long_common(G, wav):
    tb = table_with(front=1.738, temple=1.728, side=1.69, over_ear=1.69)
    def f(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        yh = hairline(P, tb) + 0.012 * np.exp(-(x / 0.018) ** 2) * sstep(0.5, 0.9, unit_dir(P)[:, 2])   # centre part
        d = cap(P, 0.012, 0.012, 0.013, 0.012, yh=yh, taper=0.012)
        c = curtain_field(P, wav=wav, rx=0.108 + (0.012 if wav else 0), rz=0.114 + (0.01 if wav else 0))
        c = smax(c, 0.0045 - head_base(P, ears=True), 0.012)      # round the cheeks, jaw and ears
        Qe = np.abs(P * np.array((1.0, 1, 1))); Qe[:, 1:] = P[:, 1:]
        c = smax(c, -ell(Qe, (0.1, 1.652, -0.004), (0.026, 0.036, 0.026)), 0.01)   # the ears show, the hair goes behind
        d = smin(d, c, 0.02)
        a = np.abs(azim(P))
        ph = 1.0 * np.cos(2 * math.pi * (y - 1.7) / 0.075) * sstep(1.68, 1.6, y) if wav else 0.0
        lon, pol = pole_coords(P, (0, 1, -0.15))
        g = lobes(a + ph / 11, 22, 2.2)
        d = d + (0.0045 if wav else 0.0035) * g * sstep(0.25, 0.6, pol)
        part = np.exp(-(x / 0.0045) ** 2) * sstep(1.74, 1.77, y) * sstep(-0.04, 0.02, z)
        d = d + 0.006 * part
        # the ends: a rounded U, just under the jaw at the sides and down between the shoulder blades at the back,
        # in soft points
        hem = 1.566 - 0.07 * sstep(95, 165, np.degrees(a)) + 0.016 * lobes(a, 11, 1.2)
        d = smax(d, hem - y, 0.008)
        return d
    G.F = G.full(f)
    return G

def st_long():
    G = Grid((-0.16, 1.39, -0.19), (0.16, 1.83, 0.14))
    return long_common(G, 0.0)

def st_wavy():
    G = Grid((-0.175, 1.39, -0.2), (0.175, 1.835, 0.14))
    return long_common(G, 0.0048)

def st_bob():
    G = Grid((-0.16, 1.53, -0.165), (0.16, 1.84, 0.15))
    tb = table_with(front=1.74, temple=1.73, side=1.69, over_ear=1.69)
    def f(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        d = cap(P, 0.013, 0.012, 0.012, 0.014, table=tb, taper=0.01)
        b = ell(P, (0, 1.676, -0.01), (0.122, 0.14, 0.128))
        bot = 1.562 + 0.03 * sstep(0.0, -0.12, z)
        b = smax(b, bot - y, 0.012)
        b = smax(b, z - (0.046 - 0.04 * sstep(1.7, 1.6, y)), 0.015)
        b = smax(b, 0.0045 - head_base(P, ears=True), 0.012)
        d = smin(d, b, 0.02)
        fr = ell(P, (0, 1.752, 0.036), (0.088, 0.052, 0.08))
        fr = smax(fr, 1.7295 - y, 0.004)
        d = smin(d, fr, 0.015)
        lon, pol = pole_coords(P, (0, 1, -0.1))
        g = lobes(azim(P), 26, 2.5)
        d = d + 0.003 * g * sstep(0.3, 0.6, pol)
        return d
    G.F = G.full(f)
    return G

def pulled_back(P, tie, tt=0.0085, ts=0.006, tb=0.008, n=18, table=HAIRLINE):
    """a slicked cap whose clumps all run to the tie"""
    d = cap(P, tt, ts, tb, tt, table=table, taper=0.01)
    lon, pol = pole_coords(P, np.asarray(tie) - C, front=(0, 1, 0))
    yh = hairline(P, table)
    return d + 0.0032 * lobes(lon, n, 2.0) * sstep(0.35, 0.7, pol) * sstep(0.0, 0.012, P[:, 1] - yh)

def chain(pts, rad, k):
    pts = [np.asarray(p, float) for p in pts]
    def f(P):
        d = None
        for i in range(len(pts) - 1):
            x = rcone(P, pts[i], pts[i + 1], rad[i], rad[i + 1])
            d = x if d is None else smin(d, x, k)
        return d
    return f

def st_pony():
    G = Grid((-0.13, 1.44, -0.235), (0.13, 1.83, 0.135))
    tie = np.array((0, 1.71, -0.116))
    G.F = G.full(lambda P: pulled_back(P, tie))
    ellb(G, tie + (0, 0, -0.006), (0.025, 0.023, 0.018), 0.005)                 # the band
    pts = [tie + (0, 0.004, -0.02), (0, 1.697, -0.16), (0, 1.645, -0.179), (0, 1.58, -0.179), (0, 1.52, -0.168), (0, 1.468, -0.15)]
    rad = [0.024, 0.032, 0.033, 0.028, 0.019, 0.006]
    tail = chain(pts, rad, 0.012)
    def tailg(P):
        a = np.arctan2(P[:, 0], P[:, 2] + 0.168)
        return tail(P) + 0.0035 * lobes(a, 7, 2.0) * sstep(1.69, 1.665, P[:, 1])
    G.op("smin", tailg, np.min(pts, 0) - 0.06, np.max(pts, 0) + 0.06, 0.01)
    return G

def st_bun():
    G = Grid((-0.13, 1.58, -0.18), (0.13, 1.87, 0.135))
    B = on_scalp(tilt((0, 0.72, -0.69))[None], 0.034)[0]
    G.F = G.full(lambda P: pulled_back(P, B, n=20))
    ax = tilt(B - C)
    def bun(P):
        d = ell(P, B, (0.046, 0.041, 0.046))
        v = P - B
        h = v @ ax; r = np.linalg.norm(v - h[:, None] * ax, axis=1)
        e1 = np.array((1.0, 0, 0)); e2 = np.cross(ax, e1)
        a = np.arctan2(v @ e1, v @ e2)
        return d + 0.004 * lobes(a, 6, 2.0) * sstep(0.008, 0.025, r)
    G.op("smin", bun, B - 0.08, B + 0.08, 0.012)
    ellb(G, B - ax * 0.029, (0.032, 0.018, 0.032), 0.006)
    return G

def st_braids():
    G = Grid((-0.14, 1.39, -0.2), (0.14, 1.83, 0.135))
    tb = table_with(front=1.738)
    def f(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        yh = hairline(P, tb) + 0.012 * np.exp(-(x / 0.018) ** 2) * sstep(0.5, 0.9, unit_dir(P)[:, 2])
        d = cap(P, 0.008, 0.007, 0.008, 0.008, yh=yh, taper=0.01)
        part = np.exp(-(x / 0.0045) ** 2) * sstep(1.7, 1.76, y)
        lon, pol = pole_coords(P, (0, 1, -0.2))
        return d + 0.005 * part + 0.003 * lobes(np.abs(azim(P)), 26, 2.0) * sstep(0.3, 0.6, pol)
    G.F = G.full(f)
    for s in (-1, 1):
        ellb(G, (s * 0.064, 1.635, -0.092), (0.024, 0.028, 0.022), 0.012)
        path = np.array([(s * 0.066, 1.613, -0.108), (s * 0.066, 1.57, -0.13), (s * 0.063, 1.5, -0.143), (s * 0.06, 1.445, -0.145)])
        L = np.cumsum(np.r_[0, np.linalg.norm(np.diff(path, axis=0), axis=1)])
        n = 9
        for i in range(n):
            t = L[-1] * (i + 0.5) / n
            j = int(np.clip(np.searchsorted(L, t) - 1, 0, len(path) - 2))
            u = (t - L[j]) / (L[j + 1] - L[j]); c = path[j] + (path[j + 1] - path[j]) * u
            dirv = tilt(path[j + 1] - path[j])
            side = np.array((s * 1.0, 0, 0)) * (1 if i % 2 else -1)
            r = 0.0145 - 0.004 * i / n
            a = c - side * 0.0085 - dirv * 0.008; b = c + side * 0.0085 + dirv * 0.008
            cone(G, a, b, r, r * 0.92, 0.004)
        tip = path[-1]
        ellb(G, tip + (0, -0.004, 0), (0.0105, 0.007, 0.0105), 0.003)          # the tie
        cone(G, tip + (0, -0.008, 0), tip + (0, -0.026, 0.003), 0.012, 0.005, 0.004)   # the tuft
    return G

def st_curly():
    G = Grid((-0.16, 1.6, -0.17), (0.16, 1.87, 0.16))
    tb = table_with(front=1.742, temple=1.73, side=1.69, over_ear=1.705)
    G.F = G.full(lambda P: cap(P, 0.022, 0.014, 0.017, 0.018, table=tb, taper=0.016))
    dirs = fib(150, 0.3)
    pts = on_scalp(dirs, 0.0)
    sel = np.array([p for p in pts if p[1] > hairline(p[None], tb)[0] + 0.006])
    for p in mirror_pts(sel):
        dv = unit_dir(p[None])[0]
        up = max(dv[1], 0)
        r = 0.015 + 0.004 * up
        nrm = tilt((p - C) / R ** 2)
        c = p + nrm * (0.009 + 0.013 * up)
        if c[2] > 0.043 and abs(c[0]) < 0.08 and c[1] - r < 1.73: c[1] = 1.73 + r
        bump(G, c, r, 0.007)
    return G

def dir_ae(az, el):
    az, el = math.radians(az), math.radians(el)
    return np.array((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))

def st_spiky():
    G = Grid((-0.17, 1.6, -0.2), (0.17, 1.92, 0.18))
    tb = table_with(front=1.74)
    G.F = G.full(lambda P: cap(P, 0.013, 0.007, 0.009, 0.012, table=tb, taper=0.012))
    spikes = []                                         # (azimuth, elevation, length, lean up, lean back)
    spikes += [(0, 82, 0.06, 0.4, 0.5)]
    spikes += [(a, 62, 0.06, 0.8, 0.4) for a in (0, 50, -50, 110, -110, 180)]
    spikes += [(a, 38, 0.048, 1.4, 0.45) for a in (25, -25, 75, -75, 135, -135)]
    spikes += [(a, 16, 0.028, 1.8, 0.6) for a in (95, -95, 150, -150)]
    spikes += [(a, 32, 0.036, 1.6, -0.1) for a in (12, -12, 40, -40)]    # the front: up, over the forehead
    for az, el, L, upl, bk in spikes:
        dv = dir_ae(az, el)
        p = on_scalp(dv[None] / R * R.mean(), 0.0)[0]
        nrm = tilt((p - C) / R ** 2)
        d = tilt(nrm + np.array((0, upl, -bk)))
        cone(G, p, p + d * (L + 0.012), 0.022, 0.0025, 0.009)
    return G

def st_mohawk():
    G = Grid((-0.125, 1.57, -0.2), (0.125, 1.92, 0.17))
    G.F = G.full(lambda P: cap(P, 0.0038, 0.0035, 0.0036, 0.0036, taper=0.006, tmin=0.0031))
    angs = np.radians(np.linspace(-58, 125, 9))         # 0 = straight up, + toward the back
    sx = 0.85
    prev = None
    for i, a in enumerate(angs):
        dv = np.array((0, math.cos(a), -math.sin(a)))
        p = on_scalp(dv[None], 0.0)[0]
        nrm = tilt((p - C) / R ** 2)
        back = tilt(np.array((0, -math.sin(a), -math.cos(a))))   # along the crest, toward the back
        deg = math.degrees(a)
        h = 0.068 if -25 < deg < 85 else 0.052
        b = p + tilt(nrm + 0.6 * back) * h
        def spike(P, p=p, b=b):
            Qp = P * np.array((1 / sx, 1, 1))
            return rcone(Qp, p, b, 0.026, 0.003) * sx
        m = 0.05
        G.op("smin", spike, np.minimum(p, b) - m, np.maximum(p, b) + m, 0.014)
    return G

def st_afro():
    G = Grid((-0.2, 1.58, -0.21), (0.2, 1.92, 0.19))
    tb = table_with(front=1.74, temple=1.73, side=1.64, over_ear=1.645, nape=1.6)
    tb = [(a, y) for a, y in tb if a != 81]
    AC = np.array((0, 1.748, -0.018)); AR = np.array((0.14, 0.128, 0.142))
    def f(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        d = ell(P, AC, AR)
        d = smin(d, cap(P, 0.02, 0.02, 0.02, 0.02, table=tb), 0.02)
        zf = 0.07 + 1.3 * np.maximum(0, y - 1.73)
        d = smax(d, z - zf, 0.025)
        d = smax(d, hairline(P, tb) - y, 0.012)
        d = smax(d, 0.0045 - head_base(P, ears=True), 0.012)
        return d
    G.F = G.full(f)
    dirs = fib(160, 0.7)
    for p in mirror_pts(AC + dirs * AR * 0.95):
        if p[1] < 1.62 or (p[1] < 1.745 and p[2] > 0.03 and abs(p[0]) < 0.1): continue
        bump(G, p, 0.025, 0.01)
    return G

STYLE_FN = dict(short=st_short, buzz=st_buzz, sidepart=st_sidepart, long=st_long, wavy=st_wavy, bob=st_bob, pony=st_pony,
                bun=st_bun, braids=st_braids, curly=st_curly, spiky=st_spiky, mohawk=st_mohawk, afro=st_afro)

# ------------------------------------------------------------------ field -> raw mesh (in a worker process)
def build(name):
    t0 = time.time()
    G = STYLE_FN[name]()
    BT, BN = body_grid()
    # rules for every style: the face, the turning head over the still body, ends above y = 1.40
    def rules(P, F):
        F = smax(F, -face_cut(P), 0.004)
        low = P[:, 1] < 1.69
        if np.any(low):
            Pl = P[low]
            F[low] = smax(F[low], TORSO_CLEAR + 0.001 - body_turn(Pl, BT), 0.012)
            F[low] = smax(F[low], NECK_CLEAR + 0.001 - body_turn(Pl, BN), 0.006)
        return smax(F, 1.408 - P[:, 1], 0.004)
    G.where(rules, G.lo, G.hi)
    F = G.F
    np.save(os.path.join(TMP, f"F_{name}.npy"), F.astype(np.float32))
    np.save(os.path.join(TMP, f"F_{name}_lo.npy"), G.lo)
    # pad: the field's border must be outside the hair
    F[0], F[-1], F[:, 0], F[:, -1], F[:, :, 0], F[:, :, -1] = 1, 1, 1, 1, 1, 1
    V, Qd = nets(F.astype(np.float32), G.lo, H)
    e = envelope(V)
    keep = ~np.all(e[Qd] < 0.0015, axis=1)
    Qd = Qd[keep]
    used = np.unique(Qd)
    remap = np.full(len(V), -1); remap[used] = np.arange(len(used))
    V = V[used]; Qd = remap[Qd]
    T = np.concatenate([Qd[:, [0, 1, 2]], Qd[:, [0, 2, 3]]])
    log(f"{name}: field {tuple(G.n)} -> {len(V)} verts {len(T)} tris in {time.time() - t0:.1f}s")
    return name, V, T

# ------------------------------------------------------------------ after decimation
def push_out(V, T, iters=6):
    """move vertices that are too close to the envelope out along its gradient, and out of the face's box (with
    every corner of a triangle whose middle is in the box)"""
    for _ in range(iters):
        e = envelope(V)
        bad = e < CLEAR
        fb = face_cut(V) < 0.0003
        tb = face_cut(V[T].mean(1)) < 0.0003
        if tb.any():
            vt = np.unique(T[tb])
            fb[vt[V[vt, 1] < FACE_Y + 0.0003]] = True
        if not bad.any() and not fb.any(): break
        if bad.any():
            g = env_grad(V[bad])
            V[bad] += g * (CLEAR + 0.0003 - e[bad])[:, None]
        if fb.any():
            # up onto the brow line, the cheapest way out of the box
            V[fb, 1] = np.maximum(V[fb, 1], FACE_Y + 0.0003)
    return V

def vnormals(V, T):
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for k in range(3): np.add.at(N, T[:, k], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

def shade(name, V, N):
    """ambient occlusion from the hair's own field and the head, plus darker roots and undersides"""
    F = np.load(os.path.join(TMP, f"F_{name}.npy")); lo = np.load(os.path.join(TMP, f"F_{name}_lo.npy"))
    occ = np.zeros(len(V)); wsum = 0
    for k in range(1, 7):
        dd = 0.0045 * k
        P = V + N * dd
        D = np.minimum(interp3(F, lo, H, P), envelope(P))
        w = 0.6 ** k
        occ += w * np.clip((dd - D) / dd, 0, 1); wsum += w
    ao = 1 - occ / wsum
    e = envelope(V)
    root = sstep(0.0022, 0.012, e)
    up = 0.5 + 0.5 * N[:, 1]
    s = ao ** 1.3 * (0.62 + 0.38 * up) * (0.6 + 0.4 * root)
    return np.clip(s / 0.92, 0, 1)

# ------------------------------------------------------------------ Blender
def blender_decimate(name, V, T, target):
    import bpy
    me = bpy.data.meshes.new(name)
    Vb = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
    me.from_pydata(Vb.tolist(), [], T.tolist())
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new("dec", "DECIMATE")
    m.decimate_type = "COLLAPSE"; m.ratio = min(1.0, target / len(T))
    if name not in ASYM: m.use_symmetry = True; m.symmetry_axis = "X"
    m.use_collapse_triangulate = True
    t = ob.modifiers.new("tri", "TRIANGULATE")
    dg = bpy.context.evaluated_depsgraph_get()
    em = ob.evaluated_get(dg).to_mesh()
    n = len(em.vertices)
    Vo = np.empty(n * 3); em.vertices.foreach_get("co", Vo); Vo = Vo.reshape(-1, 3)
    em.calc_loop_triangles()
    I = np.empty(len(em.loop_triangles) * 3, np.int64); em.loop_triangles.foreach_get("vertices", I)
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    Vg = np.stack([Vo[:, 0], Vo[:, 2], -Vo[:, 1]], 1)
    return Vg, I.reshape(-1, 3)

def check_orientation(name, V, T):
    """triangles must face outward: compare with the hair field's gradient"""
    F = np.load(os.path.join(TMP, f"F_{name}.npy")); lo = np.load(os.path.join(TMP, f"F_{name}_lo.npy"))
    cen = V[T].mean(1)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    g = np.zeros_like(cen); e = 0.001
    for a in range(3):
        o = np.zeros(3); o[a] = e
        g[:, a] = interp3(F, lo, H, cen + o) - interp3(F, lo, H, cen - o)
    s = np.sum(fn * g, 1)
    return np.mean(s > 0)

def pack(styles):
    blob = bytearray(); meta = {}
    def pad():
        while len(blob) % 4: blob.append(0)
    for name in STYLES:
        if name not in styles:
            meta[name] = (0, 0, len(blob)); continue
        V, N, Sh, T = styles[name]
        pad(); off = len(blob)
        p = np.round((V - PIVOT) / Q).astype(np.int64)
        assert np.abs(p).max() < 32767
        blob += p.astype("<i2").tobytes()
        blob += np.clip(np.round(N * 127), -127, 127).astype(np.int8).tobytes()
        blob += np.clip(np.round(Sh * 255), 0, 255).astype(np.uint8).tobytes()
        pad()
        blob += T.astype("<u2").tobytes()
        pad()
        meta[name] = (len(V), len(T), off)
    b64 = base64.b64encode(bytes(blob)).decode()
    lines = ["// generated by tools/blender/base_hair.py: cartoon hair for the base bodies (R6). Don't edit by hand.",
             "// Per style at its byte offset: positions Int16 x n*3 (metres / Q, relative to the head's pivot (0, 1.64, 0)),",
             "// normals Int8 x n*3 (x127), shade Uint8 x n (0..255), padding to 4 bytes, indices Uint16 x t*3, padding.",
             "export const BASE_HAIR = { q: 1 / 16000, styles: {"]
    for name in STYLES:
        n, t, off = meta[name]
        lines.append(f"  {name}: {{ n: {n}, t: {t}, off: {off} }},")
    lines.append("} };")
    lines.append(f'export const BASE_HAIR_DATA = "{b64}";')
    src = "\n".join(lines) + "\n"
    with open(OUT_JS, "w") as fh: fh.write(src)
    return len(src.encode()), len(blob)

# ------------------------------------------------------------------ preview
def head_mesh():
    fn = os.path.join(TMP, "head.npz")
    if os.path.exists(fn):
        z = np.load(fn); return z["V"], z["T"]
    from surface_nets import grid_eval
    def f(P):
        a = S.parts(P, 0.0, 0.0, 0.0, {"core"})["core"]
        b = S.parts(P, 1.0, 1.0, 1.0, {"core"})["core"]
        return np.minimum(a, b)
    F, lo, h = grid_eval(f, (-0.3, 1.4, -0.26), (0.3, 1.86, 0.26), 0.003)
    F[0], F[-1], F[:, :, 0], F[:, :, -1] = 1, 1, 1, 1
    F[:, 0] = 1
    V, Qd = nets(F, lo, h)
    T = np.concatenate([Qd[:, [0, 1, 2]], Qd[:, [0, 2, 3]]])
    np.savez(fn, V=V, T=T)
    return V, T

def render_preview(styles):
    import bpy
    sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 12; sc.cycles.use_denoising = False
    sc.render.resolution_x = 2048; sc.render.resolution_y = 760; sc.render.film_transparent = False
    if sc.world is None: sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.6, 0.68, 1)
    sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    def mat(name, col, rough, vcol=False):
        m = bpy.data.materials.new(name); m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = col; b.inputs["Roughness"].default_value = rough
        if vcol:
            a = m.node_tree.nodes.new("ShaderNodeVertexColor"); a.layer_name = "shade"
            mix = m.node_tree.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs[6].default_value = col
            m.node_tree.links.new(a.outputs["Color"], mix.inputs[7])
            m.node_tree.links.new(mix.outputs[2], b.inputs["Base Color"])
        return m
    skin = mat("skin", (0.8, 0.52, 0.36, 1), 0.6)
    hairm = mat("hair", (0.085, 0.045, 0.024, 1), 0.42, True)
    eye = mat("eye", (0.02, 0.02, 0.02, 1), 0.2)
    HV, HT = head_mesh()
    def obj(name, V, T, m, loc, shade_v=None):
        me = bpy.data.meshes.new(name)
        Vb = np.stack([V[:, 0], -V[:, 2], V[:, 1] - 1.64], 1)
        me.from_pydata(Vb.tolist(), [], np.asarray(T).tolist()); me.update()
        me.shade_smooth() if hasattr(me, "shade_smooth") else None
        for p in me.polygons: p.use_smooth = True
        me.materials.append(m)
        if shade_v is not None:
            a = me.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
            c4 = np.ones((len(V), 4)); c4[:, :3] = shade_v[:, None]
            a.data.foreach_set("color", c4.reshape(-1))
        o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
        o.location = loc
        return o
    groups = []
    cols = 7
    for i, name in enumerate(STYLES):
        cx = (i % cols - (cols - 1) / 2) * 0.36; cz = (0.5 - i // cols) * 0.46
        e = bpy.data.objects.new("pivot_" + name, None); sc.collection.objects.link(e); e.location = (cx, 0, cz)
        h = obj("head_" + name, HV, HT, skin, (0, 0, 0)); h.parent = e
        for s in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.012, location=(s * 0.034, -0.094, 1.676 - 1.64))
            eo = bpy.context.active_object; eo.data.materials.append(eye); eo.parent = e
        if name in styles:
            V, N, Sh, T = styles[name]
            o = obj("hair_" + name, V, T, hairm, (0, 0, 0), Sh); o.parent = e
        groups.append(e)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = 2.56
    cam.location = (0, -5, -0.01); cam.rotation_euler = (math.pi / 2, 0, 0)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
    sun.data.energy = 3.0; sun.rotation_euler = (math.radians(50), math.radians(-25), math.radians(-30))
    for view, rot in (("front", 0.0), ("back", math.radians(145))):
        for e in groups: e.rotation_euler = (0, 0, rot)
        sc.render.filepath = os.path.join(TMP, f"preview-{view}.png")
        bpy.ops.render.render(write_still=True)
        log("rendered", sc.render.filepath)

# ------------------------------------------------------------------ main
def main():
    import multiprocessing as mp
    body_grid()
    names = [n for n in STYLES if n != "bald" and (ONLY is None or n in ONLY)]
    order = sorted(names, key=lambda n: -BUDGET[n])
    ctx = mp.get_context("fork")
    with ctx.Pool(4) as pool:
        raw = dict((n, (V, T)) for n, V, T in pool.imap_unordered(build, order))
    out = {}
    if ONLY is not None and os.path.exists(os.path.join(TMP, "styles.npz")):
        z = np.load(os.path.join(TMP, "styles.npz"), allow_pickle=True)["d"].item()
        out.update({k: v for k, v in z.items() if k not in names})
    for name in names:
        V, T = raw[name]
        V, T = blender_decimate(name, V, T, BUDGET[name])
        V = push_out(V, T)
        N = vnormals(V, T)
        frac = check_orientation(name, V, T)
        if frac < 0.5: T = T[:, ::-1]; N = vnormals(V, T); frac = 1 - frac
        Sh = shade(name, V, N)
        out[name] = (V, N, Sh, T)
    np.savez(os.path.join(TMP, "styles.npz"), d=np.array(out, dtype=object))
    # report
    print("style       tris  verts  clear(mm)  face  torso-turn(mm) neck-turn(mm)  minY   outward")
    for name in STYLES:
        if name not in out: print(f"{name:10s} {0:5d} {0:6d}"); continue
        V, N, Sh, T = out[name]
        e = envelope(V).min() * 1000
        cen = V[T].mean(1)
        def in_face(X): return (X[:, 2] > 0.045) & (np.abs(X[:, 0]) < 0.075) & (X[:, 1] < 1.728)
        face = int(in_face(V).sum() + in_face(cen).sum())
        low = V[:, 1] < 1.7
        tt = body_turn(V[low], "torso", True).min() * 1000; tn = body_turn(V[low], "neck", True).min() * 1000
        print(f"{name:10s} {len(T):5d} {len(V):6d} {e:9.2f} {face:5d} {tt:14.1f} {tn:13.1f} {V[:, 1].min():6.3f}  {check_orientation(name, V, T):.3f}")
    size, raw_b = pack(out)
    log(f"wrote {OUT_JS}: {size / 1024:.1f} KB ({raw_b / 1024:.1f} KB binary)")
    if PREVIEW: render_preview(out)

if __name__ == "__main__": main()
