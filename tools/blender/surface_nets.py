# Surface nets: a closed quad mesh of a field's zero level on a regular grid (numpy, no Blender needed).
import numpy as np

def grid_eval(fn, lo, hi, h, chunk=2_000_000):
    lo = np.asarray(lo, float); hi = np.asarray(hi, float)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = lo[0] + np.arange(n[0]) * h; ys = lo[1] + np.arange(n[1]) * h; zs = lo[2] + np.arange(n[2]) * h
    F = np.empty((n[0], n[1], n[2]), np.float32)
    per = max(1, chunk // (n[0] * n[2]))
    X, Z = np.meshgrid(xs, zs, indexing="ij")
    for j0 in range(0, n[1], per):
        j1 = min(n[1], j0 + per)
        Y = ys[j0:j1]
        P = np.stack(np.broadcast_arrays(X[:, None, :], Y[None, :, None], Z[:, None, :]), -1)
        F[:, j0:j1, :] = fn(P.reshape(-1, 3)).reshape(n[0], j1 - j0, n[2])
    return F, lo, h

def nets(F, lo, h):
    """vertices (V, 3) and quads (Q, 4), outward facing, for the zero level of F (negative inside)"""
    s = F < 0
    nx, ny, nz = F.shape
    c = [s[i:nx - 1 + i, j:ny - 1 + j, k:nz - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    anyin = np.zeros_like(c[0]); allin = np.ones_like(c[0])
    for x in c: anyin |= x; allin &= x
    act = anyin & ~allin
    idx = np.full(act.shape, -1, np.int64)
    ci = np.argwhere(act)
    idx[act] = np.arange(len(ci))
    # vertex = mean of the 12 edges' crossings
    acc = np.zeros((len(ci), 3)); cnt = np.zeros(len(ci))
    corners = np.array([(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)])
    edges = [(a, b) for a in range(8) for b in range(a + 1, 8) if np.abs(corners[a] - corners[b]).sum() == 1]
    I, J, K = ci[:, 0], ci[:, 1], ci[:, 2]
    for a, b in edges:
        ca, cb = corners[a], corners[b]
        fa = F[I + ca[0], J + ca[1], K + ca[2]].astype(float); fb = F[I + cb[0], J + cb[1], K + cb[2]].astype(float)
        m = (fa < 0) != (fb < 0)
        t = fa[m] / (fa[m] - fb[m])
        p = ca[None] + (cb - ca)[None] * t[:, None]
        acc[m] += p; cnt[m] += 1
    V = lo + (ci + acc / cnt[:, None]) * h
    # a quad for every grid edge that crosses the surface, from the 4 cells round it
    Q = []
    for ax in range(3):
        o1, o2 = [a for a in range(3) if a != ax]
        sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3
        sl0[ax] = slice(0, F.shape[ax] - 1); sl1[ax] = slice(1, F.shape[ax])
        cross = s[tuple(sl0)] != s[tuple(sl1)]
        # an edge needs cells on both sides along o1 and o2 (not on the grid's border)
        e = np.argwhere(cross)
        e = e[(e[:, o1] > 0) & (e[:, o2] > 0) & (e[:, o1] < F.shape[o1] - 1) & (e[:, o2] < F.shape[o2] - 1)]
        inside_first = s[e[:, 0], e[:, 1], e[:, 2]]
        def cell(d1, d2):
            q = e.copy(); q[:, o1] -= d1; q[:, o2] -= d2
            return idx[q[:, 0], q[:, 1], q[:, 2]]
        a, b, c2, d = cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)
        quad = np.stack([a, b, c2, d], 1)
        flip = inside_first if (o1, o2) in ((1, 2), (2, 0), (0, 1)) else ~inside_first
        quad[flip] = quad[flip][:, ::-1]
        Q.append(quad)
    Q = np.concatenate(Q)
    return V, Q
