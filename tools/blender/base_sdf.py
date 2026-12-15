# Shape of the cartoon base bodies (R6), as signed distance fields in game axes (x = sideways, y = up, z = forward,
# metres, the feet's soles at y = 0). Shared by base_bodies.py (bodies) and base_hair.py (hair), plain numpy, so it
# also runs outside Blender.
#
# Every body is one field: torso + neck + head, blended into two legs and two arms + hands. The joints sit exactly
# where the game's rig has them (src/game/05-player.js makeHuman): hips 0.94, shoulders 0.5 above the hips at
# x = +-armX, elbows 0.27 below the shoulders, wrists 0.2 below the elbows (gun-hold.js holds the grip 0.25 below),
# hips' leg joints at x = +-0.13, 0.05 below the hips, knees 0.43 below those, the head's pivot 0.7 above the hips.
#
# A build is (f, fat, mus): f = 1 female, fat and mus 0..1. The four builds: skinny (0, 0), fat (1, 0), muscular
# (0, 1), fat and muscular (1, 1). The cranium and the upper face are the same in every build and both genders, so
# hair (and later the face's features) made once fits all eight bodies.
import numpy as np

HIPS_Y = 0.94
SHOULDER_Y = HIPS_Y + 0.5
ELBOW_DY = 0.27
WRIST_DY = 0.20
LEG_X = 0.13
LEG_Y = HIPS_Y - 0.05
KNEE_Y = LEG_Y - 0.43
HEAD_Y = HIPS_Y + 0.7
CRANIUM = dict(c=(0.0, 1.676, -0.004), r=(0.09, 0.112, 0.104))   # the same in every body: hair is fitted to it

BUILDS = {"skinny": (0.0, 0.0), "fat": (1.0, 0.0), "muscular": (0.0, 1.0), "fatmus": (1.0, 1.0)}

def arm_x(f, fat, mus):
    """the shoulder joint's distance from the middle: wide enough that a hanging arm clears the torso and hips"""
    return (0.23 - 0.024 * f) + 0.047 * fat + 0.042 * mus + 0.005 * fat * mus + 0.024 * f * fat * (1 - mus)   # her wide hips

# ---------------------------------------------------------------- primitives (P: (..., 3) array)
def _len(v): return np.sqrt(np.sum(v * v, -1))

def sph(P, c, r): return _len(P - np.asarray(c)) - r

def ell(P, c, r):
    """approximate distance to an ellipsoid (exact on its surface, fine for blending and projecting)"""
    q = (P - np.asarray(c)) / np.asarray(r)
    k0 = _len(q); k1 = _len(q / np.asarray(r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)

def rcone(P, a, b, ra, rb):
    """a round cone: spheres of radius ra at a and rb at b and the cone joining them (exact)"""
    a = np.asarray(a, float); b = np.asarray(b, float)
    ba = b - a; l2 = ba @ ba; rr = ra - rb; a2 = l2 - rr * rr; il2 = 1.0 / l2
    pa = P - a
    y = pa @ ba; z = y - l2
    xv = pa * l2 - y[..., None] * ba
    x2 = np.sum(xv * xv, -1)
    y2 = y * y * l2; z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d1 = np.sqrt(x2 * a2 * il2) + y * rr
    out = np.where(np.sign(z) * a2 * z2 > k, np.sqrt(x2 + z2) * il2 - rb,
          np.where(np.sign(y) * a2 * y2 < k, np.sqrt(x2 + y2) * il2 - ra, (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra))
    return out

def econe(P, a, b, ra, rb, sx=1.0, sz=1.0):
    """a round cone squashed across its length (sx sideways, sz front to back): oval limbs and torso slices"""
    S = np.array([1.0 / sx, 1.0, 1.0 / sz])
    return rcone(P * S, np.asarray(a) * S, np.asarray(b) * S, ra, rb) * min(sx, sz) ** 0.5 * max(sx, sz) ** 0.5

def rbox(P, c, h, r):
    q = np.abs(P - np.asarray(c)) - (np.asarray(h) - r)
    return _len(np.maximum(q, 0)) + np.minimum(np.max(q, -1), 0) - r

def smin(a, b, k):
    k = np.maximum(np.asarray(k, float), 1e-6)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)

def smax(a, b, k): return -smin(-a, -b, k)

def sstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def U(*fs, k):
    d = fs[0]
    for x in fs[1:]: d = smin(d, x, k)
    return d

# ---------------------------------------------------------------- the body's parts
def mirror(P, s):
    """parts are written for the +x side; s = -1 evaluates them for the -x side"""
    return P * np.array([s, 1.0, 1.0]) if s < 0 else P

def head(P, f, fat, mus):
    """cranium (fixed) + jaw and cheeks (fuller with fat, squarer for him) + a plain nose + ears"""
    cr = ell(P, CRANIUM["c"], CRANIUM["r"])
    jaw = ell(P, (0, 1.612, 0.022), (0.072 - 0.008 * f + 0.013 * fat + 0.005 * mus, 0.07, 0.084 + 0.006 * fat))
    chin = ell(P, (0, 1.556, 0.062), (0.033 - 0.007 * f + 0.005 * mus, 0.026 + 0.006 * fat, 0.027))
    d = smin(cr, jaw, 0.045)
    d = smin(d, chin, 0.03)
    d = smin(d, ell(P, (0.0, 1.697, 0.08), (0.066, 0.02, 0.028)), 0.02)   # a soft brow
    nose = rcone(P, (0, 1.672, 0.096), (0, 1.63, 0.121), 0.010 - 0.001 * f, 0.0165 - 0.003 * f)
    d = smin(d, nose, 0.012)
    Q = P * np.array([1.0, 1.0, 1.0]); Q[..., 0] = np.abs(Q[..., 0])          # both ears at once
    ear = ell(Q, (0.09, 1.655, -0.01), (0.012, 0.031, 0.022))
    d = smin(d, ear, 0.012)
    return d

def neck(P, f, fat, mus):
    r0 = 0.064 - 0.01 * f + 0.022 * fat + 0.016 * mus
    return econe(P, (0, 1.455, -0.012), (0, 1.6, 0.0), r0, 0.054 - 0.008 * f + 0.01 * fat, sx=1.0, sz=0.92)

def torso(P, f, fat, mus):
    ax = arm_x(f, fat, mus)
    Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0])
    pelvis = ell(P, (0, 0.92, -0.008), (0.122 + 0.046 * f + 0.045 * fat + 0.006 * mus, 0.12, 0.095 + 0.03 * fat + 0.008 * f))
    waist = ell(P, (0, 1.07, 0.004 + 0.03 * fat), (0.108 - 0.008 * f + 0.065 * fat + 0.02 * mus, 0.12, 0.082 + 0.075 * fat + 0.006 * mus))
    # a V: the ribcage tapers from broad shoulders to a narrow waist, rounded over the top
    rib = econe(P, (0, 1.33, -0.006), (0, 1.13, 0.0), 0.16 - 0.028 * f + 0.03 * fat + 0.04 * mus, 0.112 - 0.012 * f + 0.05 * fat + 0.02 * mus, sx=1.0, sz=0.68)
    top = ell(P, (0, 1.35, -0.005), (0.15 - 0.03 * f + 0.03 * fat + 0.035 * mus, 0.1, 0.105 - 0.008 * f + 0.03 * fat + 0.022 * mus))
    d = U(pelvis, waist, smin(rib, top, 0.04), k=0.07)
    # shoulders: a slope from the neck to the shoulder joint (traps), the deltoid cap over the joint
    trap = rcone(Q, (0.04, 1.5, -0.022), (ax - 0.05, 1.448, -0.012), 0.044 - 0.008 * f + 0.016 * mus + 0.012 * fat, 0.046 - 0.006 * f + 0.01 * mus + 0.01 * fat)
    d = smin(d, trap, 0.05)
    # him: pecs and a flatter chest; her: a modest bust
    pec = ell(Q, (0.066, 1.315, 0.058 + 0.025 * mus + 0.02 * fat), (0.07 + 0.012 * mus, 0.05 + 0.006 * mus, 0.032 + 0.016 * mus + 0.012 * fat))
    bust = ell(Q, (0.074, 1.282, 0.068 + 0.022 * fat + 0.01 * mus), (0.062 + 0.01 * fat, 0.058 + 0.008 * fat, 0.05 + 0.012 * fat))
    d = smin(d, pec * (1 - f) + bust * f, 0.035)
    # lats (muscle) and love handles (fat)
    lat = ell(Q, (0.12 + 0.015 * mus - 0.012 * f, 1.28, -0.02), (0.045 + 0.012 * mus, 0.1, 0.06))
    d = smin(d, lat, 0.05)
    side = ell(Q, (0.085 + 0.075 * fat, 1.02, -0.01), (0.02 + 0.07 * fat, 0.06 + 0.04 * fat, 0.05 + 0.05 * fat))
    d = smin(d, side, 0.05)
    # belly (fat) forward and a touch down
    belly = ell(P, (0, 1.04 - 0.02 * fat, 0.04 + 0.065 * fat), (0.09 + 0.07 * fat, 0.08 + 0.055 * fat, 0.04 + 0.08 * fat))
    d = smin(d, belly, 0.06)
    # bottom
    glute = ell(Q, (0.07, 0.88, -0.066 - 0.012 * f - 0.012 * fat), (0.074 + 0.012 * f + 0.014 * fat + 0.006 * mus, 0.082 + 0.006 * fat, 0.058 + 0.01 * f + 0.012 * fat + 0.008 * mus))
    d = smin(d, glute, 0.05)
    # the back flattens a little between the shoulder blades
    return d

def leg(P, f, fat, mus, s=1):
    P = mirror(P, s)
    hip = np.array((LEG_X, LEG_Y, 0.0)); knee = np.array((LEG_X - 0.004, KNEE_Y, 0.006)); ank = np.array((LEG_X - 0.004, 0.085, -0.012))
    th = econe(P, hip + (-0.012, 0, 0), knee, 0.064 + 0.014 * f + 0.03 * fat + 0.016 * mus, 0.044 + 0.008 * fat + 0.006 * mus, sx=1.0, sz=0.95)
    quad = ell(P, (LEG_X + 0.004, 0.68, 0.02), (0.046 + 0.02 * mus + 0.01 * fat, 0.15, 0.042 + 0.02 * mus + 0.01 * fat))
    inner = ell(P, (LEG_X - 0.03, 0.75, -0.004), (0.038 + 0.006 * f + 0.03 * fat, 0.11, 0.052 + 0.02 * fat))
    shin = econe(P, knee, ank, 0.042 + 0.006 * fat + 0.004 * mus, 0.027 + 0.003 * fat, sx=0.95, sz=1.0)
    calf = ell(P, (LEG_X - 0.002, 0.33, -0.02), (0.038 + 0.008 * fat + 0.01 * mus, 0.095, 0.037 + 0.008 * fat + 0.01 * mus))
    kneecap = sph(P, (LEG_X - 0.002, KNEE_Y + 0.005, 0.036), 0.027)
    foot = ell(P, (LEG_X - 0.008, 0.036, 0.045), (0.046 + 0.004 * fat, 0.036, 0.118))
    heel = sph(P, (LEG_X - 0.004, 0.04, -0.035), 0.04)
    toe = ell(P, (LEG_X - 0.012, 0.03, 0.12), (0.048 + 0.004 * fat, 0.03, 0.05))
    d = smin(th, quad, 0.04); d = smin(d, inner, 0.05)
    d = smin(d, smin(shin, calf, 0.04), 0.04); d = smin(d, kneecap, 0.02)
    ft = smin(smin(foot, heel, 0.03), toe, 0.03)
    d = smin(d, ft, 0.035)
    return np.maximum(d, -P[..., 1])     # flat soles at y = 0

def arm(P, f, fat, mus, s=1):
    """upper arm and forearm down to the wrist (the hand is its own part)"""
    P = mirror(P, s)
    ax = arm_x(f, fat, mus)
    S = np.array((ax, SHOULDER_Y, 0.0)); E = S + (0, -ELBOW_DY, -0.004); W = E + (0, -WRIST_DY, 0.006)
    up = econe(P, S + (0, -0.025, 0), E, 0.04 - 0.005 * f + 0.02 * fat + 0.012 * mus, 0.033 - 0.002 * f + 0.008 * fat + 0.006 * mus, sx=0.95, sz=1.0)
    delt = ell(P, S + (0.004, -0.038, 0.0), (0.05 - 0.012 * f + 0.012 * fat + 0.016 * mus, 0.062 + 0.008 * mus, 0.05 - 0.006 * f + 0.01 * fat + 0.014 * mus))
    bic = ell(P, S + (-0.002, -0.14, 0.016), (0.03 - 0.004 * f + 0.018 * mus + 0.012 * fat, 0.07, 0.027 - 0.003 * f + 0.022 * mus + 0.01 * fat))
    tri = ell(P, S + (0.0, -0.12, -0.016), (0.03 - 0.004 * f + 0.014 * mus + 0.014 * fat, 0.08, 0.026 - 0.003 * f + 0.016 * mus + 0.012 * fat))
    fore = econe(P, E, W, 0.04 - 0.004 * f + 0.008 * fat + 0.008 * mus, 0.028 - 0.002 * f + 0.002 * fat + 0.003 * mus, sx=0.85, sz=1.0)
    fm = ell(P, E + (0, -0.065, 0.006), (0.037 - 0.004 * f + 0.008 * mus + 0.006 * fat, 0.075, 0.042 - 0.004 * f + 0.012 * mus + 0.006 * fat))
    d = smin(up, delt, 0.035); d = smin(d, smin(bic, tri, 0.02), 0.025)
    d = smin(d, smin(fore, fm, 0.03), 0.03)
    return d

def hand_joints(f, fat, mus, s=1):
    """joint positions of one hand (game space, +x side unless s = -1): wrist, knuckles, finger tips, thumb"""
    ax = arm_x(f, fat, mus)
    W = np.array((ax, SHOULDER_Y - ELBOW_DY - WRIST_DY, 0.002))
    return dict(W=W, K=W + (0, -0.085, 0), M=W + (-0.01, -0.115, 0), T0=W + (-0.006, -0.03, 0.026))

def hand_pieces(P, f, fat, mus, s=1):
    """the hand's three pieces as separate fields (palm with the wrist, the four fingers, the thumb); base_bodies.py
    uses them to tell finger and thumb vertices apart for skinning"""
    P = mirror(P, s)
    sc = 1.0 - 0.08 * f
    J = hand_joints(f, fat, mus)
    W = J["W"]; th = 0.0015 * fat + 0.001 * mus
    Q = W + (P - W) / sc           # the hand built at his size, scaled about the wrist
    wrist = econe(Q, W + (0, 0.035, 0), W + (0, -0.01, 0), 0.026 + 0.002 * fat, 0.025 + th, sx=0.8, sz=1.0)
    palm = rbox(Q, W + (-0.002, -0.048, 0.003), (0.015 + th, 0.04, 0.037 + th), 0.013)
    pd = smin(wrist, palm, 0.02)
    # four fingers: index (front, toward the thumb) to little finger, two bends each, tips fanned a little
    fing = None
    for zf, ln, r in ((0.026, 1.0, 0.0096), (0.008, 1.08, 0.0098), (-0.01, 1.0, 0.0094), (-0.027, 0.82, 0.0086)):
        k0 = W + (-0.001, -0.083, zf)
        k1 = k0 + np.array((-0.004, -0.029, 0.06 * zf)) * ln     # a soft curl, tips kept clear of the thigh
        k2 = k1 + np.array((-0.006, -0.023, 0.1 * zf)) * ln
        k3 = k2 + np.array((-0.006, -0.016, 0.08 * zf)) * ln
        fd = rcone(Q, k0, k1, r + th, r * 0.96 + th)
        fd = np.minimum(fd, rcone(Q, k1, k2, r * 0.96 + th, r * 0.9 + th))
        fd = np.minimum(fd, rcone(Q, k2, k3, r * 0.9 + th, r * 0.84 + th))
        fing = fd if fing is None else np.minimum(fing, fd)
    # the thumb: from the heel of the palm, forward and down
    t0 = W + (-0.008, -0.022, 0.024); t1 = t0 + (-0.009, -0.03, 0.022); t2 = t1 + (-0.006, -0.024, 0.008); t3 = t2 + (-0.004, -0.017, 0.0)
    td = rcone(Q, t0, t1, 0.0135 + th, 0.0112 + th)
    td = np.minimum(td, rcone(Q, t1, t2, 0.0112 + th, 0.0102 + th))
    td = np.minimum(td, rcone(Q, t2, t3, 0.0102 + th, 0.0094 + th))
    return pd * sc, fing * sc, td * sc

def hand(P, f, fat, mus, s=1):
    """a cartoon hand, a little big, palm toward the body, fingers relaxed in a soft curl, thumb forward"""
    sc = 1.0 - 0.08 * f
    pd, fd, td = hand_pieces(P, f, fat, mus, s)
    # the fingers blend into the palm a little (k 0.006 at his size), the thumb a little more
    return smin(smin(pd, fd, 0.006 * sc), td, 0.012 * sc)

# ---------------------------------------------------------------- whole bodies and the parts a vertex may project onto
def cull(P, lo, hi, fn):
    """fn only where P is inside the box lo..hi; elsewhere the distance to the box (never more than the true one)"""
    lo = np.asarray(lo, float); hi = np.asarray(hi, float)
    q = np.maximum(lo - P, 0) + np.maximum(P - hi, 0)
    d = _len(q)
    m = d <= 0
    d = d + 0.25         # far: never blends with anything (each box holds its part and its blends)
    if np.any(m): d[m] = fn(P[m])
    return d

def parts(P, f, fat, mus, which=None):
    """the body's fields by group: core (torso + neck + head), legR/legL, armR/armL, handR/handL (R = the +x side)"""
    out = {}
    def want(k): return which is None or k in which
    ax = arm_x(f, fat, mus)
    if want("core"):
        t = cull(P, (-0.4, 0.7, -0.3), (0.4, 1.62, 0.32), lambda Q: smin(torso(Q, f, fat, mus), neck(Q, f, fat, mus), 0.045))
        hd = cull(P, (-0.16, 1.46, -0.16), (0.16, 1.82, 0.19), lambda Q: head(Q, f, fat, mus))
        out["core"] = smin(t, hd, 0.03)
    for s, tag in ((1, "R"), (-1, "L")):
        def box(x0, x1, y0, y1, z0, z1):
            return ((x0, y0, z0), (x1, y1, z1)) if s > 0 else ((-x1, y0, z0), (-x0, y1, z1))
        if want("leg" + tag): out["leg" + tag] = cull(P, *box(-0.06, 0.33, -0.02, 1.1, -0.22, 0.25), lambda Q: leg(Q, f, fat, mus, s))
        if want("arm" + tag): out["arm" + tag] = cull(P, *box(ax - 0.12, ax + 0.12, 0.88, 1.56, -0.14, 0.14), lambda Q: arm(Q, f, fat, mus, s))
        if want("hand" + tag): out["hand" + tag] = cull(P, *box(ax - 0.1, ax + 0.07, 0.76, 1.03, -0.08, 0.12), lambda Q: hand(Q, f, fat, mus, s))
    return out

def join(F, P, groups):
    """put the groups together the way the full body does: legs and arms blend into the core only near their roots
    (an arm hanging by the hips or a fat thigh never fuses to the other part); hands blend into their forearm"""
    y = P[..., 1]
    kleg = 0.05 * sstep(0.74, 0.86, y)
    karm = 0.045 * sstep(1.28, 1.4, y)
    out = []
    core = F.get("core") if "core" in groups else None
    for tag in ("R", "L"):
        a = F.get("arm" + tag) if "arm" + tag in groups else None
        h = F.get("hand" + tag) if "hand" + tag in groups else None
        if a is not None and h is not None: a = smin(a, h, 0.012)
        elif h is not None: a = h
        if a is not None: out.append(smin(core, a, karm) if core is not None else a)
        l = F.get("leg" + tag) if "leg" + tag in groups else None
        if l is not None: out.append(smin(core, l, kleg) if core is not None else l)
    if not out: return core
    d = out[0]
    for x in out[1:]: d = np.minimum(d, x)
    return d

ALL = ("core", "legR", "legL", "armR", "armL", "handR", "handL")
# which groups a vertex of each label may land on when it is moved to another build (see base_bodies.py)
REACH = {
    "core": ("core", "legR", "legL", "armR", "armL"),
    "legR": ("core", "legR"), "legL": ("core", "legL"),
    "armR": ("core", "armR"), "armL": ("core", "armL"),
    "handR": ("armR", "handR"), "handL": ("armL", "handL"),
}

def body(P, f, fat, mus, groups=ALL):
    F = parts(P, f, fat, mus, set(groups))
    return join(F, P, groups)

def mid_build():
    """the in-between body the shared mesh is made from (every build is this mesh moved onto its own shape)"""
    return (0.5, 0.45, 0.45)
