# Cartoon base bodies (R6): one shared, skinned mesh for 8 bodies (him and her, each skinny, fat, muscular and fat +
# muscular), written to src/game/models/base-bodies.js. Run: tools/blender/base-bodies.sh [preview]
#
# 1. The in-between body (base_sdf.mid_build) is meshed with surface nets on a grid that is fine round the hands
#    (1.5 mm, so the fingers stay apart), finer on the head and coarse elsewhere; Blender decimates it, keeping the
#    hands' detail, and the +x half is mirrored, so the mesh is exactly symmetric (center vertices on x = 0).
# 2. Each vertex gets a label (the part it belongs to) and is moved onto every build's own shape in small steps
#    (continuation): Newton steps onto the build's field, limited to the parts it may reach (base_sdf.REACH, so a
#    hand never lands on a thigh), with the deformation smoothed between neighbours so the mesh keeps its layout.
#    The cranium and upper face don't move: hair fits every body.
# 3. Skin weights follow the game's rig (src/game/05-player.js makeHuman): hips, head, arms, forearms, legs, shins,
#    plus new bones the game adds: hands, fingers, finger tips, thumbs, feet, and half-turn helpers at the neck,
#    shoulders, elbows, hips and knees so joints bend without pinching.
# 4. Underwear (briefs, and a band top for her) is a second material on the same mesh, cut along clean lines.
import bpy, bmesh, sys, os, math, time, base64, json
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import base_sdf as S
import surface_nets as N

T0 = time.time()
def log(*a): print("BASE", f"{time.time() - T0:6.1f}s", *a, flush=True)
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "src/game/models/base-bodies.js")
TMP = "/tmp/base-bodies"
os.makedirs(TMP, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TARGET_TRIS = int(os.environ.get("BASE_TRIS", "6000"))     # per half (the clothes lines add about 1500 more)
CUT_SNAP = float(os.environ.get("BASE_SNAP", "0.006"))   # a vertex this close to a clothing line joins it (no slivers)
HAND_TRIS = 1400                                               # of those, one hand

BUILD_LIST = [(g, b) for g in ("m", "f") for b in ("skinny", "fat", "muscular", "fatmus")]
def params(g, b): f = 1.0 if g == "f" else 0.0; fat, mus = S.BUILDS[b]; return (f, fat, mus)
MID = S.mid_build()

# ---------------------------------------------------------------- 1. the shared mesh
def axis(segs):
    out = []
    for a, b, h in segs:
        n = max(1, int(round((b - a) / h)))
        out.append(np.linspace(a, b, n + 1)[:-1] if out is not None else None)
    out.append(np.array([segs[-1][1]]))
    return np.concatenate(out)

def mesh_mid():
    cache = os.path.join(TMP, "raw.npz")
    key = str(os.path.getmtime(os.path.join(HERE, "base_sdf.py")))
    if os.path.exists(cache):
        z = np.load(cache)
        if str(z["key"]) == key: return z["V"], z["Q"]
    f, fat, mus = MID
    ax = S.arm_x(f, fat, mus)
    xs = axis([(-0.06, 0.13, 0.003), (0.13, ax + 0.075, 0.0015), (ax + 0.075, 0.56, 0.0045)])
    ys = axis([(-0.02, 0.75, 0.0045), (0.75, 1.03, 0.0015), (1.03, 1.47, 0.0045), (1.47, 1.86, 0.0025)])
    zs = axis([(-0.32, -0.085, 0.0035), (-0.085, 0.125, 0.0015), (0.125, 0.36, 0.0035)])
    log("grid", len(xs), len(ys), len(zs), len(xs) * len(ys) * len(zs))
    F = np.empty((len(xs), len(ys), len(zs)), np.float32)
    X, Z = np.meshgrid(xs, zs, indexing="ij")
    per = max(1, 1_500_000 // (len(xs) * len(zs)))
    for j0 in range(0, len(ys), per):
        j1 = min(len(ys), j0 + per)
        P = np.stack(np.broadcast_arrays(X[:, None, :], ys[None, j0:j1, None], Z[:, None, :]), -1).reshape(-1, 3)
        F[:, j0:j1, :] = S.body(P, f, fat, mus).reshape(len(xs), j1 - j0, len(zs))
    log("field done")
    Vi, Q = N.nets(F, np.zeros(3), 1.0)
    V = np.stack([np.interp(Vi[:, 0], np.arange(len(xs)), xs), np.interp(Vi[:, 1], np.arange(len(ys)), ys),
                  np.interp(Vi[:, 2], np.arange(len(zs)), zs)], 1)
    np.savez(cache, V=V, Q=Q, key=key)
    log("raw mesh", len(V), "verts", len(Q), "quads")
    return V, Q

def g2b(P): return np.stack([P[:, 0], -P[:, 2], P[:, 1]], -1)
def b2g(P): return np.stack([P[:, 0], P[:, 2], -P[:, 1]], -1)

def to_object(name, V, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in g2b(V)], [], [tuple(int(i) for i in q) for q in F])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob

def read_object(ob):
    me = ob.data
    V = np.array([v.co for v in me.vertices]).reshape(-1, 3)
    F = [list(p.vertices) for p in me.polygons]
    return b2g(V), F

def hand_weight(V):
    """1 on the hands (kept detailed by the decimation), 0.5 on the forearms"""
    lab = labels_of(V, MID)
    L = np.array(LABELS)[lab]
    return np.where((L == "handR") | (L == "handL"), 1.0, np.where(((L == "armR") | (L == "armL")) & (V[:, 1] < 1.08), 0.5, 0.0))

def decimate_half(V, Q):
    """cut at x = 0 (keep the +x half), decimate in Blender, put the cut's edge back on x = 0; triangles"""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    ob = to_object("mid", V, Q)
    bpy.context.view_layer.objects.active = ob
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data); bm.free()
    # two passes, so the hands keep enough triangles for separate fingers: the hands alone first, then the rest
    # (in a collapse decimation a vertex group weight of 0 keeps those vertices, 1 lets them go)
    def dec(hand_w, ratio):
        Vb, _ = read_object(ob)
        L = np.array(LABELS)[labels_of(Vb, MID)]
        hand = (L == "handR") | (L == "handL")
        for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)
        vg = ob.vertex_groups.new(name="dec")
        w = np.where(hand, hand_w, 1.0 - hand_w)
        for val in (0.0, 1.0):
            idx = np.nonzero(w == val)[0].tolist()
            if idx: vg.add(idx, val, "REPLACE")
        m = ob.modifiers.new("dec", "DECIMATE")
        m.decimate_type = "COLLAPSE"; m.ratio = ratio; m.vertex_group = "dec"
        bpy.ops.object.modifier_apply(modifier="dec")
        return int(hand.sum())
    Vb, _ = read_object(ob)
    L = np.array(LABELS)[labels_of(Vb, MID)]
    nhand = int(((L == "handR") | (L == "handL")).sum()) * 2       # about 2 triangles per vertex
    nt = len(ob.data.polygons)
    dec(1.0, (nt - nhand + HAND_TRIS) / nt)                         # just the hand
    log("hand pass", nt, "->", len(ob.data.polygons))
    nt = len(ob.data.polygons)
    dec(0.0, TARGET_TRIS / nt)                                      # the rest
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for v in bm.verts:
        if v.is_boundary: v.co.x = 0.0
    bm.to_mesh(ob.data); bm.free()
    Vh, Fh = read_object(ob)
    Vh[np.abs(Vh[:, 0]) < 1e-5, 0] = 0.0
    log("decimated half to", len(Fh), "tris,", int((Vh[:, 0] == 0).sum()), "on the middle")
    return Vh, np.array(Fh, np.int64)

def build_full(Vh, Fh):
    """half (x >= 0) -> full symmetric mesh: [center verts, side verts, mirrored side verts]"""
    center = Vh[:, 0] == 0.0
    order = np.concatenate([np.nonzero(center)[0], np.nonzero(~center)[0]])
    remap = np.empty(len(Vh), np.int64); remap[order] = np.arange(len(Vh))
    Vh = Vh[order]; Fh = remap[Fh]
    nc = int(center.sum()); ns = len(Vh) - nc
    mir = np.concatenate([np.arange(nc), np.arange(nc, nc + ns) + ns])    # half index -> mirrored full index
    V = np.concatenate([Vh, Vh[nc:] * np.array([-1.0, 1.0, 1.0])])
    F = np.concatenate([Fh, mir[Fh][:, ::-1]])
    return V, F, nc, ns

# ---------------------------------------------------------------- 2. moving the mesh onto each build
LABELS = list(S.ALL)
def labels_of(V, p):
    Fp = S.parts(V, *p)
    D = np.stack([Fp[k] for k in LABELS], 1)
    return np.argmin(D, 1)

def field(V, lab, p):
    out = np.empty(len(V))
    for i, k in enumerate(LABELS):
        m = lab == i
        if m.any(): out[m] = S.body(V[m], *p, groups=S.REACH[k])
    return out

def grad(V, lab, p, e=4e-4):
    G = np.zeros_like(V)
    for a in range(3):
        d = np.zeros(3); d[a] = e
        G[:, a] = (field(V + d, lab, p) - field(V - d, lab, p)) / (2 * e)
    return G

def project(V, lab, p, iters=3, lock=None):
    for _ in range(iters):
        d = field(V, lab, p); g = grad(V, lab, p)
        if lock is not None: g[lock, 0] = 0.0
        V = V - (d / np.maximum(np.sum(g * g, 1), 1e-8))[:, None] * g
    return V

def neighbours(F, n):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    e = np.unique(e, axis=0)
    return e

def smooth_disp(D, E, n, normal):
    acc = np.zeros_like(D); cnt = np.zeros(n)
    np.add.at(acc, E[:, 0], D[E[:, 1]]); np.add.at(cnt, E[:, 0], 1)
    avg = acc / np.maximum(cnt, 1)[:, None]
    delta = avg - D
    delta -= np.sum(delta * normal, 1)[:, None] * normal      # only along the surface
    return D + 0.5 * delta

def normals_of(V, F):
    t = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    n = np.zeros_like(V)
    for k in range(3): np.add.at(n, F[:, k], t)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]

def fixed_head(V):
    """the cranium and upper face don't move between builds"""
    return (V[:, 1] > 1.64) | ((V[:, 1] > 1.6) & (V[:, 2] < 0.0))

def morph(V0, F, lab, target, steps=8):
    E = neighbours(F, len(V0))
    lock = V0[:, 0] == 0.0
    fixed = fixed_head(V0)
    V = V0.copy()
    # the arms hang from the shoulders, so they move sideways with the shoulder width, and the hands also scale about
    # the wrist: that much is known exactly (the guide); the projection only has to find what's left. Without it
    # the fingers, packed side by side, get projected onto their neighbours.
    L = np.array(LABELS)[lab]
    armv = np.isin(L, ("armR", "armL", "handR", "handL")); handv = np.isin(L, ("handR", "handL"))
    sx = np.sign(V0[:, 0])
    # how much of the shoulder's sideways move each vertex takes: all of it down the arm, and over the shoulder cap a
    # ramp across from the neck to the arm, so the core and the arm don't fold into each other at the seam
    sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    ax0 = S.arm_x(*MID); ax_, y_ = np.abs(V0[:, 0]), V0[:, 1]
    wy = sm(1.26, 1.38, y_)
    wsh = (1 - wy) * armv + wy * sm(ax0 - 0.13, ax0 - 0.02, ax_) * ((armv) | (y_ > 1.26))
    def guide(p):
        G = np.zeros_like(V0)
        dax = S.arm_x(*p) - S.arm_x(*MID)
        G[:, 0] = sx * dax * wsh
        W0 = np.array(S.hand_joints(*MID)["W"]); sc0 = 1 - 0.08 * MID[0]; sc = 1 - 0.08 * p[0]
        Q = V0[handv] * np.array([1.0, 1.0, 1.0]); Q[:, 0] = np.abs(Q[:, 0])
        G[handv] += (Q - W0) * (sc / sc0 - 1) * np.stack([sx[handv], np.ones(handv.sum()), np.ones(handv.sum())], 1)
        return G
    D = np.zeros_like(V0)
    for s in range(1, steps + 1):
        t = s / steps
        p = tuple(MID[i] + t * (target[i] - MID[i]) for i in range(3))
        G = guide(p)
        V = V0 + G + D
        V = project(V, lab, p, iters=2, lock=lock)
        nrm = normals_of(V, F)
        D = V - V0 - G
        for _ in range(3): D = smooth_disp(D, E, len(V), nrm)
        V = V0 + G + D
        V[lock, 0] = 0.0
        V = project(V, lab, p, iters=2, lock=lock)
    V[fixed] = project(V0[fixed], lab[fixed], target, iters=3, lock=lock[fixed])
    V[lock, 0] = 0.0
    return V

def fix_symmetry(V, nc, ns):
    V[:nc, 0] = 0.0
    V[nc + ns:] = V[nc:nc + ns] * np.array([-1.0, 1.0, 1.0])
    return V

# ---------------------------------------------------------------- 3. skin weights
# bones (R = the +x side; the game mirrors them for the -x side)
BONES = ["hips", "head", "neckH", "armR", "shR", "foreR", "elR", "handR", "fingR", "tipR", "thumbR", "legR", "hipR",
         "shinR", "knR", "footR", "armL", "shL", "foreL", "elL", "handL", "fingL", "tipL", "thumbL", "legL", "hipL",
         "shinL", "knL", "footL"]
BI = {b: i for i, b in enumerate(BONES)}
MIRROR_BONE = [BI[b[:-1] + ("L" if b.endswith("R") else "R")] if b[-1] in "RL" else i for i, b in enumerate(BONES)]

def sstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def chain(W, m, p, r, parent, helper, child, scale=None):
    """crossfade parent -> helper -> child across a joint; p < -r parent, p > r child (on the vertices m)"""
    sc = np.ones(m.sum()) if scale is None else scale
    p = p[m]
    a = sstep(-r, 0, p); b = sstep(0, r, p)
    wp = (1 - a); wh = a * (1 - b) if helper is not None else 0 * a; wc = a * b if helper is not None else a
    base = W[m].sum(1) if False else None
    old = W[m, BI[parent]].copy()          # the joint shares the weight the parent had here
    W[m, BI[parent]] = old * (1 - sc * (1 - wp))
    if helper is not None: W[m, BI[helper]] += old * sc * wh
    W[m, BI[child]] += old * sc * wc

def weights(V, lab, nc, T=None):
    """skin weights on the half mesh (center + side vertices, x >= 0) from the mid build"""
    f, fat, mus = MID
    ax = S.arm_x(f, fat, mus)
    n = len(V)
    W = np.zeros((n, len(BONES))); W[:, BI["hips"]] = 1.0
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    L = np.array(LABELS)[lab]
    core = L == "core"; arm = (L == "armR") | (L == "handR"); legm = L == "legR"
    # neck and head: the head's own part (closer to the head than to the neck) is rigid on the head
    hd = S.head(V, f, fat, mus); nk = S.neck(V, f, fat, mus)
    headness = sstep(-0.006, 0.014, nk - hd)
    m = core.copy()
    chain(W, m, (y - 1.535) + 0.05 * headness, 0.045, "hips", "neckH", "head")
    W[m & (headness > 0.99), :] = 0; W[m & (headness > 0.99), BI["head"]] = 1
    # shoulders: arm vertices from the hips through a half-turn helper to the arm; core vertices near the joint too
    Sj = np.array((ax, S.SHOULDER_Y, 0.0))
    chain(W, arm, (1.43 - y) - 0.4 * np.maximum(0, ax - 0.05 - x), 0.06, "hips", "shR", "armR")
    ds = np.linalg.norm(V - Sj, axis=1)
    chain(W, core & (x > 0.06), (0.11 - ds), 0.04, "hips", "shR", "armR", scale=0.5 * sstep(ax - 0.13, ax - 0.04, x[core & (x > 0.06)]))
    # elbow
    E = S.SHOULDER_Y - S.ELBOW_DY
    chain(W, arm, (E - y), 0.045, "armR", "elR", "foreR")
    # wrist and hand
    Wy = E - S.WRIST_DY
    chain(W, arm, (Wy + 0.015 - y), 0.025, "foreR", None, "handR")
    pd, fd, td = S.hand_pieces(V, f, fat, mus)
    hm = arm & (y < Wy + 0.01)
    th = sstep(0.01, -0.01, td - np.minimum(pd, fd))
    fg = sstep(0.003, -0.003, fd - np.minimum(pd, td))
    sc = 1.0 - 0.08 * f
    J = S.hand_joints(f, fat, mus)
    ky = J["W"][1] - 0.083 * sc; k1y = J["W"][1] - 0.111 * sc
    w0 = W[hm].copy()
    wt = th[hm][:, None]; wf = (fg[hm] * (1 - th[hm]))[:, None]
    W[hm] = w0 * (1 - wt - wf)
    W[hm, BI["thumbR"]] += th[hm] * w0[:, BI["handR"]]
    fw = fg[hm] * (1 - th[hm]) * w0[:, BI["handR"]]
    knuck = sstep(ky + 0.008, ky - 0.008, y[hm]); tip = sstep(k1y + 0.006, k1y - 0.006, y[hm])
    W[hm, BI["handR"]] += fw * (1 - knuck)
    W[hm, BI["fingR"]] += fw * knuck * (1 - tip)
    W[hm, BI["tipR"]] += fw * knuck * tip
    # hips and legs: leg vertices through a half-turn helper; the pelvis's lower side vertices follow a little
    chain(W, legm, (0.87 - y) + 0.3 * np.maximum(0, x - 0.2), 0.06, "hips", "hipR", "legR")
    lowcore = core & (y < 0.93) & (x > 0.02)
    chain(W, lowcore, (0.87 - y), 0.06, "hips", "hipR", "legR", scale=0.6 * sstep(0.02, 0.09, x[lowcore]))
    # knee and ankle
    chain(W, legm, (S.KNEE_Y - y), 0.045, "legR", "knR", "shinR")
    chain(W, legm, (0.1 - y) + 0.5 * np.maximum(0, z - 0.04), 0.03, "shinR", None, "footR")
    # where the arm meets the ribs (the armpit) and the thighs meet the pelvis, the labels change in a step; spread
    # the weights over the surface there (heat diffusion along the mesh's edges) so the skin stretches smoothly
    if T is not None:
        T = T[np.all(T < n, 1)]
        E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        E = np.concatenate([E, E[:, ::-1]])
        deg = np.bincount(E[:, 0], minlength=n).astype(float)
        pit = (x > 0.12) & (y > 1.18) & (y < 1.56) & (x < ax + 0.08) & ~((y > 1.47) & (x < ax - 0.09))
        crotch = (y > 0.68) & (y < 0.97) & (x < 0.2) & (core | legm)
        msk = (pit | crotch) & (deg > 0)
        for _ in range(60):
            acc = np.zeros_like(W)
            np.add.at(acc, E[:, 0], W[E[:, 1]])
            W[msk] = 0.5 * W[msk] + 0.5 * acc[msk] / deg[msk][:, None]
    # center vertices keep center bones only
    c = np.arange(n) < nc
    # a center vertex is on both sides: a right-side bone's share goes half to it and half to its left twin
    for i, bn in enumerate(BONES):
        if bn.endswith("R"):
            j = BI[bn[:-1] + "L"]
            W[c, j] += 0.5 * W[c, i]; W[c, i] *= 0.5
    # four strongest, normalized, as bytes
    idx = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    wb = np.round(w * 255).astype(np.int64)
    wb[:, 0] += 255 - wb.sum(1)
    idx[wb == 0] = 0
    return idx.astype(np.uint8), wb.astype(np.uint8)

# ---------------------------------------------------------------- 4. underwear (second material)
def cut_underwear(Vh, Fh):
    """add clean edges along the underwear's lines on the half mesh; returns new half mesh and a per-face flag"""
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    ob = to_object("half", Vh, Fh)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    lab = labels_of(Vh, MID)
    def region(pred):
        bm.verts.ensure_lookup_table()
        return [fc for fc in bm.faces if all(pred(b2g(np.array([v.co]))[0]) for v in fc.verts)]
    nb = np.array((-0.55, 1.0, 0.0)); nb /= np.linalg.norm(nb)
    cuts = [((0, 0.985, 0), (0, 1, 0), lambda p: p[0] < 0.2 and p[1] > 0.8 and p[1] < 1.1),            # waistband
            ((0.02, 0.80, 0), tuple(nb), lambda p: p[0] < 0.21 and p[1] > 0.74 and p[1] < 1.0),          # leg openings
            ((0, 1.205, 0), (0, 1, 0), lambda p: p[0] < 0.19 and p[1] > 1.1 and p[1] < 1.3),             # her band top
            ((0, 1.345, 0), (0, 1, 0), lambda p: p[0] < 0.17 and p[1] > 1.25 and p[1] < 1.42)]
    cuts += [c for i, c in enumerate(garment_cuts()) if str(i) not in os.environ.get('BASE_SKIP', '').split(',')]
    for co, no, pred in cuts:
        geom = region(pred)
        if not geom: continue
        edges = list({e for fc in geom for e in fc.edges}); verts = list({v for fc in geom for v in fc.verts})
        cog = g2b(np.array([co]))[0]; nob = g2b(np.array([no]))[0]
        bmesh.ops.bisect_plane(bm, geom=verts + edges + geom, dist=CUT_SNAP, plane_co=tuple(cog), plane_no=tuple(nob))
        nn = nob / np.linalg.norm(nob)                                  # the vertices it took as on the line go onto it
        for v in verts:
            if not v.is_valid: continue
            d = float(np.dot(np.array(v.co) - cog, nn))
            if abs(d) < CUT_SNAP and v.co.x > 1e-5: v.co -= __import__("mathutils").Vector(tuple(d * nn))
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data); bm.free()
    V, F = read_object(ob)
    V[np.abs(V[:, 0]) < 1e-5, 0] = 0.0
    F = np.array(F, np.int64)
    return V, F

def underwear_faces(V, F, lab):
    c = V[F].mean(1)
    L = np.array(LABELS)[lab[F]]
    body = np.all((L == "core") | (L == "legR"), 1)
    x, y = np.abs(c[:, 0]), c[:, 1]
    brief = body & (y < 0.985) & (y > 0.80 + 0.55 * np.maximum(0, x - 0.02))
    top = np.all(L == "core", 1) & (y > 1.205) & (y < 1.345)
    return brief, top

# ---------------------------------------------------------------- 4b. clothes (R6 part 2)
# Every garment is a set of the body's own triangles, pushed out along the normal by a thickness per vertex, so
# it fits all 8 bodies and bends with the same skin weights. Its lines are cut into the mesh like the underwear's.
NECK_N = np.array((0, 1.0, 0.25)) / np.linalg.norm((0, 1.0, 0.25)); NECK_P = np.array((0, 1.50, 0.06))        # crew
COLL_N = np.array((0, 1.0, 0.2)) / np.linalg.norm((0, 1.0, 0.2)); COLL_P = np.array((0, 1.515, 0.06))          # collars
SCOOP_N = np.array((0, 1.0, 0.6)) / np.linalg.norm((0, 1.0, 0.6)); SCOOP_P = np.array((0, 1.45, 0.07))         # tank
Y_TEE_SLEEVE, Y_LONG_SLEEVE, Y_HEM, Y_WAIST = 1.29, 1.005, 0.93, 0.985
Y_SHORTS, Y_HEM_LEG, Y_BOOT, Y_SOLE = 0.56, 0.115, 0.21, 0.025
GARMENTS = ["tee", "polo", "shirt", "long", "tank", "hoodie", "jacket", "pants", "joggers", "shorts", "sneakers",
            "boots", "sole"]

def strap_x():
    return S.arm_x(*MID) - 0.075

def garment_cuts():
    ax = S.arm_x(*MID)
    arm = lambda p: p[0] > ax - 0.09 and p[1] < 1.4
    leg = lambda lo, hi: (lambda p: p[1] > lo and p[1] < hi and p[0] > 0.02)
    return [
        (tuple(NECK_P), tuple(NECK_N), lambda p: p[0] < 0.14 and 1.42 < p[1] < 1.6),
        (tuple(COLL_P), tuple(COLL_N), lambda p: p[0] < 0.14 and 1.43 < p[1] < 1.6),
        (tuple(SCOOP_P), tuple(SCOOP_N), lambda p: p[0] < 0.12 and 1.36 < p[1] < 1.56 and p[2] > -0.02),
        ((0, Y_TEE_SLEEVE, 0), (0, 1, 0), lambda p: arm(p) and 1.2 < p[1] < 1.36),
        ((0, Y_LONG_SLEEVE, 0), (0, 1, 0), lambda p: arm(p) and 0.95 < p[1] < 1.06),
        ((0, Y_HEM, 0), (0, 1, 0), lambda p: p[0] < ax - 0.07 and 0.88 < p[1] < 0.97),
        ((strap_x(), 0, 0), (1, 0, 0), lambda p: 1.3 < p[1] < 1.56 and p[0] < ax - 0.03 and p[0] > ax - 0.13),
        ((0.05, 0, 0), (1, 0, 0), lambda p: p[2] > 0.02 and 0.925 < p[1] < 1.56 and p[0] < 0.1),
        ((0, Y_SHORTS, 0), (0, 1, 0), leg(0.5, 0.62)),
        ((0, Y_HEM_LEG, 0), (0, 1, 0), leg(0.07, 0.16)),
        ((0, Y_BOOT, 0), (0, 1, 0), leg(0.16, 0.26)),
        ((0, Y_SOLE, 0), (0, 1, 0), leg(-0.01, 0.06)),
    ]

def garment_faces(V, F, lab):
    """per triangle, a bit for each garment that covers it"""
    c = V[F].mean(1)
    L = np.array(LABELS)[labels_of(c, MID)]
    x, y, z = np.abs(c[:, 0]), c[:, 1], c[:, 2]
    ax = S.arm_x(*MID)
    core = L == "core"; arm = (L == "armR") | (L == "armL"); leg = (L == "legR") | (L == "legL")
    below = lambda P, N: ((c - P) @ N) < 0
    crew = core & below(NECK_P, NECK_N); coll = core & below(COLL_P, COLL_N)
    def top(neck, sleeve_y, hem=Y_HEM):
        return (neck & (y > hem)) | (arm & (y > sleeve_y))
    g = {}
    g["tee"] = top(crew, Y_TEE_SLEEVE)
    g["polo"] = top(coll, Y_TEE_SLEEVE)
    g["shirt"] = top(coll, Y_TEE_SLEEVE)
    g["long"] = top(crew, Y_LONG_SLEEVE)
    g["tank"] = core & below(SCOOP_P, SCOOP_N) & (y > Y_HEM) & ~((x > strap_x()) & (y > 1.3))
    g["hoodie"] = top(crew, Y_LONG_SLEEVE)
    g["jacket"] = top(coll, Y_LONG_SLEEVE) & ~((x < 0.05) & (z > 0.02) & core)
    pants = core & (y < Y_WAIST) | leg & (y > Y_HEM_LEG)
    g["pants"] = pants; g["joggers"] = pants
    g["shorts"] = core & (y < Y_WAIST) | leg & (y > Y_SHORTS)
    g["sneakers"] = leg & (y < Y_HEM_LEG)
    g["boots"] = leg & (y < Y_BOOT)
    g["sole"] = leg & (y < Y_SOLE)
    bits = np.zeros(len(F), np.uint32)
    for i, k in enumerate(GARMENTS): bits |= g[k].astype(np.uint32) << i
    return bits

def garment_thickness(V, lab):
    """thickness (m) of each garment at each vertex of the mid body"""
    x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
    hem = sstep(1.0, Y_HEM, y)                      # tops hang a little loose at the hem
    toe = sstep(0.0, 0.07, z) * sstep(0.12, 0.05, y)
    ax = S.arm_x(*MID)                              # thick tops thin out in the armpit, which stretches when the arm lifts
    elbow = sstep(1.07, 1.13, y) * sstep(1.27, 1.21, y) * sstep(ax - 0.1, ax - 0.07, x)   # and at the elbow, which bends
    pit = sstep(1.18, 1.26, y) * sstep(1.42, 1.32, y) * sstep(ax - 0.13, ax - 0.08, x) * sstep(ax + 0.03, ax - 0.01, x)
    t = {
        "tee": 0.0055 + 0.0035 * hem, "polo": 0.006 + 0.0035 * hem, "shirt": 0.0065 + 0.004 * hem,
        "long": 0.0055 + 0.0035 * hem, "tank": 0.0045 + 0.003 * hem, "hoodie": (0.012 + 0.004 * hem) * (1 - 0.5 * pit) * (1 - 0.5 * elbow),
        "jacket": (0.017 + 0.004 * hem) * (1 - 0.55 * pit) * (1 - 0.6 * elbow),
        "pants": 0.0058 + 0.0025 * sstep(0.5, 0.2, y), "joggers": 0.009 + 0.003 * sstep(0.5, 0.25, y),
        "shorts": 0.007 + 0.008 * sstep(0.7, Y_SHORTS, y),
        "sneakers": 0.010 + 0.012 * toe, "boots": 0.011 + 0.01 * toe, "sole": 0.0,
    }
    return {k: np.clip(v * np.ones(len(V)), 0, 0.0255) for k, v in t.items()}

# ---------------------------------------------------------------- 5. ambient occlusion (cheap, on the mid body)
def ambient(V, Nn, lab, p):
    """occlusion from the body's own field: sample a few points along the normal"""
    occ = np.zeros(len(V))
    for k, dist in enumerate((0.01, 0.025, 0.05, 0.09)):
        d = S.body(V + Nn * dist, *p)
        occ += np.clip((dist - d) / dist, 0, 1) / (k + 1)
    return np.clip(1.0 - 0.55 * occ, 0.35, 1.0)

# ---------------------------------------------------------------- run
def main():
    V, Q = mesh_mid()
    Vh, Fh = decimate_half(V, Q)
    log("half mesh", len(Vh), "verts", len(Fh), "tris")
    Vh, Fh = cut_underwear(Vh, Fh)
    log("after cuts", len(Vh), "verts", len(Fh), "tris")
    V0, F, nc, ns = build_full(Vh, Fh)
    lab = labels_of(V0, MID)
    lock = V0[:, 0] == 0.0
    V0 = project(V0, lab, MID, iters=4, lock=lock)
    V0 = fix_symmetry(V0, nc, ns)
    lab = labels_of(V0, MID)
    log("mid", len(V0), "verts", len(F), "tris, center", nc)
    poses = []
    for g, b in BUILD_LIST:
        Vb = morph(V0, F, lab, params(g, b))
        Vb = fix_symmetry(Vb, nc, ns)
        err = np.abs(S.body(Vb, *params(g, b)))
        log("build", g, b, "surface error mean %.2f mm, max %.2f mm" % (err.mean() * 1000, err.max() * 1000),
            " ".join("%s:%.1f" % (k, err[lab == i].max() * 1000) for i, k in enumerate(LABELS) if (lab == i).any()))
        poses.append(Vb)
    nh = nc + ns
    half_tris = F[: len(F) // 2]
    brief, top = underwear_faces(V0, half_tris, lab)
    idx, wb = weights(V0[:nh], lab[:nh], nc, half_tris)
    gbits = garment_faces(V0, half_tris, lab)
    gth = garment_thickness(V0[:nh], lab[:nh])
    log("garments", " ".join("%s:%d" % (k, int(((gbits >> i) & 1).sum())) for i, k in enumerate(GARMENTS)))
    Nn = normals_of(V0, F)
    ao = ambient(V0[:nh], Nn[:nh], lab[:nh], MID)
    np.savez(os.path.join(TMP, "out.npz"), poses=np.array(poses), F=F, nc=nc, ns=ns, lab=lab, idx=idx, wb=wb, ao=ao,
             brief=brief, top=top, V0=V0)
    write_js(poses, half_tris, nc, ns, idx, wb, ao, brief, top, gbits, gth)
    if "preview" in ARGS: preview(poses, F, brief, top, nh)

def write_js(poses, T, nc, ns, idx, wb, ao, brief, top, gbits, gth):
    nh = nc + ns
    Qs = 1 / 16000.0
    # triangles: skin first, then briefs, then the band top (his band top faces are skin)
    order = np.concatenate([np.nonzero(~brief & ~top)[0], np.nonzero(brief)[0], np.nonzero(top & ~brief)[0]])
    T = T[order]
    nSkin = int((~brief & ~top).sum()); nBrief = int(brief.sum()); nTop = int((top & ~brief).sum())
    chunks = []; off = 0; offs = {}
    def put(name, arr):
        nonlocal off
        b = arr.tobytes()
        offs[name] = off
        chunks.append(b); off += len(b)
        pad = (-off) % 4
        if pad: chunks.append(b"\0" * pad); off += pad
    for i, Vb in enumerate(poses):
        put("pos%d" % i, np.round(Vb[:nh] / Qs).astype("<i2"))
    put("tri", T.astype("<u2"))
    put("bone", idx); put("weight", wb); put("ao", np.round(ao * 255).astype(np.uint8))
    put("garment", gbits[order].astype("<u4"))
    for k in GARMENTS:
        if k != "sole": put("th_" + k, np.round(gth[k] * 10000).astype(np.uint8))
    data = base64.b64encode(b"".join(chunks)).decode()
    f, fat, mus = MID
    meta = {
        "q": Qs, "nCenter": int(nc), "nSide": int(ns), "nTri": int(len(T)), "skin": nSkin, "brief": nBrief, "top": nTop,
        "builds": [g + "_" + b for g, b in BUILD_LIST], "offsets": offs, "bones": BONES, "mirrorBone": MIRROR_BONE,
        "armX": {g + "_" + b: round(S.arm_x(*params(g, b)), 4) for g, b in BUILD_LIST},
        "handScale": {"m": 1.0, "f": 0.92}, "garments": GARMENTS, "thQ": 1e-4,
        "eyes": {"x": 0.034, "y": 1.676, "z": round(float(eye_z()), 4)},
    }
    with open(OUT, "w") as fh:
        fh.write("// generated by tools/blender/base_bodies.py: the cartoon base bodies (R6), one skinned mesh for 8 bodies.\n")
        fh.write("// Don't edit by hand. Layout: META.offsets name byte offsets into BASE_BODY_DATA (little endian):\n")
        fh.write("// pos0..7 Int16 xyz * q for the half mesh (center vertices first) per build (META.builds order), tri Uint16\n")
        fh.write("// (half mesh: skin, then briefs, then her band top; mirror for the other half), bone/weight Uint8 x4, ao Uint8.\n")
        fh.write("export const BASE_BODY_META = " + json.dumps(meta) + ";\n")
        fh.write('export const BASE_BODY_DATA = "' + data + '";\n')
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")

def eye_z():
    """the eyes sit on the cranium's front (the same in every build)"""
    z = np.linspace(0.04, 0.14, 400)
    P = np.stack([np.full_like(z, 0.034), np.full_like(z, 1.676), z], 1)
    d = S.head(P, *MID)
    i = np.nonzero(d > 0)[0][0]
    return z[i] - 0.004

def preview(poses, F, brief, top, nh):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sc = bpy.context.scene
    skin = bpy.data.materials.new("skin"); skin.use_nodes = True
    skin.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.5, 0.36, 1)
    cloth = bpy.data.materials.new("cloth"); cloth.use_nodes = True
    cloth.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.08, 0.1, 0.2, 1)
    nT = len(F) // 2
    for i, Vb in enumerate(poses):
        ob = to_object("b%d" % i, Vb + np.array([i * 0.75 - 2.625, 0, 0]), F)
        ob.data.materials.append(skin); ob.data.materials.append(cloth)
        uw = np.concatenate([brief | (top & (i >= 4)), brief | (top & (i >= 4))])
        for k, pgon in enumerate(ob.data.polygons):
            pgon.use_smooth = True; pgon.material_index = 1 if uw[k] else 0
    sc.render.engine = "CYCLES"; sc.cycles.samples = 10; sc.cycles.use_denoising = False; sc.cycles.device = "CPU"
    if sc.world is None: sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True; bg = sc.world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (0.8, 0.85, 0.95, 1); bg.inputs[1].default_value = 0.7
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3; sun.rotation_euler = (0.8, 0.3, 0.5); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    from mathutils import Vector
    def shoot(name, eye, at, w, h, ortho):
        sc.render.resolution_x, sc.render.resolution_y = w, h; cam.data.type = "ORTHO"; cam.data.ortho_scale = ortho
        e = Vector(eye); a = Vector(at); cam.location = e; cam.rotation_euler = (a - e).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(TMP, name + ".png"); bpy.ops.render.render(write_still=True)
    shoot("front", (0, -9, 0.95), (0, 0, 0.95), 1800, 560, 6.2)
    shoot("back", (0, 9, 0.95), (0, 0, 0.95), 1800, 560, 6.2)
    shoot("hands", (-2.4, -2, 0.9), (-2.4 + 0.24, 0, 0.9), 600, 600, 0.35)
    # wireframe-ish check of topology: one body close up
    shoot("closeup", (-2.625 + 0.6, -1.6, 1.5), (-2.625, 0, 1.3), 800, 800, 0.9)

if __name__ == "__main__": main()
