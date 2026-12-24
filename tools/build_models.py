"""Builds every RIVERBOUND model in plain Python (numpy + scikit-image). No Blender.

    pip install numpy scikit-image
    python3 tools/build_models.py            -> src/assets/models.glb

Units are metres. +Y up, models face -Z. The beaver's origin sits on the waterline.
Organic parts are signed-distance fields, blended smoothly and meshed with marching cubes.
"""
import json, struct, sys
from pathlib import Path
import numpy as np
from skimage import measure

OUT = Path(__file__).resolve().parent.parent / "src/assets/models.glb"

# ---------- distance fields ----------
def ell(p, c, r):
    r = np.array(r); q = (p - np.array(c))
    k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def cone(p, a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float); ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)
def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)
def path(p, pts, rad, k=.01):
    d = None
    for i in range(len(pts) - 1):
        c = cone(p, pts[i], pts[i + 1], rad[i], rad[i + 1]); d = c if d is None else smin(d, c, k)
    return d
def spline(pts, n):
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for u in np.linspace(0, len(pts) - 1, n):
        i = min(int(u), len(pts) - 2); t = u - i; a, b, c, d = P[i:i + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    return np.array(out)

def mesh(f, lo, hi, step, color, origin=(0, 0, 0)):
    lo, hi = np.array(lo, float), np.array(hi, float)
    ax = [np.arange(lo[i], hi[i] + step, step) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
    v, t, _, _ = measure.marching_cubes(f(G), 0, spacing=(step,) * 3)
    v = v + lo; e = step * .5
    n = np.stack([f(v + np.eye(3)[i] * e) - f(v - np.eye(3)[i] * e) for i in range(3)], -1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    if np.mean(np.sum(np.cross(b - a, c - a) * n[t[:, 0]], 1)) < 0: t = t[:, ::-1]
    col = color(v, n) if callable(color) else np.tile(color, (len(v), 1))
    return dict(v=v - np.array(origin), n=n, i=t, c=col, o=origin)

def join(*ms):
    out = dict(v=[], n=[], i=[], c=[], uv=[]); k = 0
    for m in ms:
        out["v"].append(m["v"]); out["n"].append(m["n"]); out["c"].append(m["c"]); out["i"].append(m["i"] + k)
        out["uv"].append(m.get("uv", np.zeros((len(m["v"]), 2)))); k += len(m["v"])
    return {**{a: np.concatenate(b) for a, b in out.items()}, "o": ms[0].get("o", (0, 0, 0))}

rgb = lambda *c: np.array(c, float)
mix = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[:, None]

# ---------- beaver ----------
BACK, BELLY, FACE = rgb(.150, .070, .030), rgb(.30, .165, .080), rgb(.23, .115, .050)

def body_f(p):
    d = ell(p, (0, -.035, .10), (.180, .160, .27))
    d = smin(d, ell(p, (0, -.045, .235), (.168, .145, .165)), .06)
    d = smin(d, ell(p, (0, -.020, -.14), (.135, .128, .18)), .09)
    d = smin(d, cone(p, (0, .0, -.20), (0, .055, -.335), .108, .080), .07)
    return smin(d, cone(p, (0, -.035, .34), (0, -.014, .470), .075, .038), .06)
def body_c(v, n):
    return mix(BACK, BELLY, (-n[:, 1] - .1) * .8)

H = (0, .050, -.315)
def head_f(p):
    q = p.copy(); q[..., 0] = np.abs(q[..., 0])
    d = ell(q, (0, .082, -.385), (.090, .083, .108))
    d = smin(d, ell(q, (.048, .052, -.425), (.045, .050, .065)), .04)          # cheeks
    d = smin(d, ell(q, (0, .058, -.478), (.050, .047, .062)), .045)            # blunt muzzle
    d = smin(d, cone(q, (0, .035, -.30), (0, .070, -.37), .080, .082), .05)
    ear = ell(q, (.086, .128, -.352), (.027, .031, .013))
    return smin(d, ear, .010)
def head_c(v, n):
    c = mix(BACK * 1.1, FACE, (-v[:, 2] - .40) * 9)
    ear = (np.abs(v[:, 0]) > .073) & (v[:, 1] > .115)
    c[ear] = rgb(.045, .024, .014)
    return c

def face_parts():
    dark = rgb(.010, .008, .007); parts = []
    for s in (-1, 1):
        parts.append(mesh(lambda p: ell(p, (s * .0655, .094, -.452), (.0105, .0125, .0125)), (s * .0655 - .02, .075, -.475), (s * .0655 + .02, .115, -.43), .003, dark, H))
    parts.append(mesh(lambda p: smin(ell(p, (0, .073, -.538), (.024, .017, .012)), ell(p, (0, .062, -.536), (.012, .014, .010)), .01), (-.04, .03, -.565), (.04, .10, -.51), .003, dark * 1.6, H))
    parts.append(mesh(lambda p: np.maximum(np.abs(np.abs(p[..., 0]) - .0065) - .0058, np.maximum(np.abs(p[..., 1] - .022) - .014, np.abs(p[..., 2] + .522) - .004)), (-.02, 0, -.54), (.02, .045, -.50), .002, rgb(.55, .20, .04), H))
    return join(*parts)

# Santa hat: red cloth that rises, folds and flops to the right, as in the sketch
RED, WHITE = rgb(.52, .012, .016), rgb(.86, .84, .80)
hat_pts = spline([(0, .150, -.378), (-.012, .215, -.362), (.012, .268, -.338), (.068, .285, -.312), (.118, .252, -.290)], 14)
hat_rad = np.interp(np.linspace(0, 1, 14), [0, .25, .55, .8, 1], [.082, .068, .046, .029, .017])
def cloth_f(p):
    d = path(p, hat_pts, hat_rad, .012)
    wr = np.sin(p[..., 1] * 95 + p[..., 0] * 60 + np.sin(p[..., 2] * 50) * 1.5) * .0022    # folds
    return np.maximum(d + wr, .138 - (p[..., 1] + (p[..., 2] + .378) * -.18))
def fluff(p, amp, f):
    return amp * (np.sin(p[..., 0] * f + 1) * np.sin(p[..., 1] * f + 2) * np.sin(p[..., 2] * f) + .5 * np.sin(p[..., 0] * f * 2.1) * np.sin(p[..., 1] * f * 1.9 + 1) * np.sin(p[..., 2] * f * 2.3 + 2))
def brim_f(p):
    q = p - np.array((0, .146, -.380)); y = q[..., 1] - q[..., 2] * .18
    r = np.hypot(q[..., 0], q[..., 2] * .96)
    return np.hypot(r - .084, y * .85) - .0215 + fluff(p, .003, 210)
def hat():
    cloth = mesh(cloth_f, (-.13, .11, -.49), (.16, .34, -.25), .0075, RED, H)
    brim = mesh(brim_f, (-.13, .09, -.51), (.13, .21, -.25), .0070, WHITE, H)
    return join(cloth, brim)
POM = tuple(hat_pts[-1])
def pom():
    c = np.array(POM) + (.016, -.020, .004)
    return mesh(lambda p: np.linalg.norm(p - c, axis=-1) - .032 + fluff(p, .004, 230), c - .045, c + .045, .005, WHITE, POM)

T = (0, -.012, .440)
def tail_f(p):
    """Flat paddle: narrow furred root, widest past the middle, rounded tip, thin edges."""
    z = (p[..., 2] - .430) / .315; u = np.clip(z, 0, 1)
    r = np.clip(u / .5, 0, 1); w = .036 + .042 * r * r * (3 - 2 * r)
    end = np.sqrt(np.clip(1 - (np.clip(u - .62, 0, 1) / .38) ** 2, 1e-3, 1)); w = w * end
    th = (.024 - .014 * u) * np.clip(end * 1.6, .1, 1)
    k = np.sqrt((p[..., 0] / w) ** 2 + ((p[..., 1] + .012) / th) ** 2)
    return np.maximum((k - 1) * th, np.maximum(-z, z - 1) * .315)
def tail_c(v, n):
    return np.tile(rgb(.050, .040, .034), (len(v), 1))

def hind(s):
    o = np.array((s * .125, -.115, .20)); ank = o + (s * .02, -.10, .075)
    def f(p):
        d = smin(ell(p, o + (0, .0, .0), (.052, .085, .085)), cone(p, o + (0, -.03, .02), ank, .040, .021), .04)
        toes = None
        for a in np.linspace(-.55, .55, 5):
            tip = ank + (np.sin(a) * .125, -.125 * np.cos(a) * .55, .125 * np.cos(a) * .85)
            c = cone(p, ank, tip, .014, .0075); toes = c if toes is None else smin(toes, c, .012)
        # webbing: a thin sheet between the toes
        q = p - ank; nrm = np.array((0, .85, .55)) / np.hypot(.85, .55); fwd = np.array((0, -.55, .85)) / np.hypot(.55, .85)
        along, side, off = q @ fwd, q[..., 0], q @ nrm
        web = np.maximum(np.maximum(np.abs(off) - .004, np.hypot(along, side) - .112), np.abs(side) - np.maximum(along, 0) * .62)
        return smin(smin(d, toes, .015), web, .006)
    def c(v, n):
        return mix(BACK, rgb(.035, .028, .024), (ank[1] + .03 - v[:, 1]) * 25)
    return mesh(f, o - (.12, .22, .11), o + (.12, .10, .24), .006, c, tuple(o))

def fore(s):
    o = np.array((s * .085, -.105, -.17)); e = o + (0, -.055, .035); w = o + (-s * .02, -.075, -.045)
    def f(p):
        d = smin(cone(p, o, e, .040, .024), cone(p, e, w, .022, .014), .02)
        for a in (-.5, -.2, .1, .4): d = smin(d, cone(p, w, w + (np.sin(a) * .034, -.008, -.034), .009, .005), .008)
        return d
    return mesh(f, o - (.10, .14, .13), o + (.10, .07, .10), .006, lambda v, n: mix(BACK, rgb(.035, .028, .024), (o[1] - .05 - v[:, 1]) * 30), tuple(o))

# ---------- landscape ----------
class Noise:
    def __init__(s, seed): s.g = np.random.default_rng(seed).random((32, 32, 32))
    def __call__(s, p):
        i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
                    r = r + w * s.g[(i[:, 0] + a) % 32, (i[:, 1] + b) % 32, (i[:, 2] + c) % 32]
        return r * 2 - 1
    def fbm(s, p, o=4): return sum(s(p * 2 ** k + k * 7.3) * .5 ** k for k in range(o))

def smooth_normals(v, t):
    f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); n = np.zeros_like(v)
    for k in range(3): np.add.at(n, t[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def icosphere(sub):
    a = (1 + 5 ** .5) / 2
    v = [(-1, a, 0), (1, a, 0), (-1, -a, 0), (1, -a, 0), (0, -1, a), (0, 1, a), (0, -1, -a), (0, 1, -a), (a, 0, -1), (a, 0, 1), (-a, 0, -1), (-a, 0, 1)]
    v = [np.array(x) / np.linalg.norm(x) for x in v]
    t = [(0,11,5),(0,5,1),(0,1,7),(0,7,10),(0,10,11),(1,5,9),(5,11,4),(11,10,2),(10,7,6),(7,1,8),(3,9,4),(3,4,2),(3,2,6),(3,6,8),(3,8,9),(4,9,5),(2,4,11),(6,2,10),(8,6,7),(9,8,1)]
    for _ in range(sub):
        cache, nt = {}, []
        def mid(i, j):
            k = (min(i, j), max(i, j))
            if k not in cache: m = v[i] + v[j]; v.append(m / np.linalg.norm(m)); cache[k] = len(v) - 1
            return cache[k]
        for a, b, c in t:
            x, y, z = mid(a, b), mid(b, c), mid(c, a); nt += [(a, x, z), (b, y, x), (c, z, y), (x, y, z)]
        t = nt
    return np.array(v), np.array(t)

def rock(seed, sub=3):
    """Unit-radius river boulder: rounded, with a few worn flat faces."""
    r = np.random.default_rng(seed); N = Noise(seed); v, t = icosphere(sub); d = np.ones(len(v))
    for _ in range(9):
        k = r.normal(size=3); k /= np.linalg.norm(k); lim = r.uniform(.70, .92); c = v @ k
        d = np.where(c * d > lim, d + (lim / np.maximum(c, 1e-3) - d) * .85, d)
    d *= 1 + .13 * N.fbm(v * 1.6 + 5) + .035 * N.fbm(v * 6 + 9)
    v = v * d[:, None] * np.array((1, .78, 1.0)); n = smooth_normals(v, t)
    tone = .5 + .5 * N.fbm(v * 3 + 3)
    c = mix(rgb(.13, .125, .115), rgb(.25, .235, .205), tone)
    return dict(v=v, n=n, i=t, c=c)

def tube(pts, rad, sides, col, N, bark=.10, caps=True):
    pts = np.array(pts, float); m = len(pts); v = []; uv = []; tw = 0
    for k in range(m):
        d = pts[min(k + 1, m - 1)] - pts[max(k - 1, 0)]; d /= np.linalg.norm(d)
        a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(d, a)
        th = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        ring = np.cos(th)[:, None] * a + np.sin(th)[:, None] * b
        rr = rad[k] * (1 + bark * N(np.c_[ring * 2.2 + k * .13, ][:, :3] + 11) + bark * .7 * np.sin(th * 7 + N(np.full((sides, 3), k * .35)) * 3))
        v.append(pts[k] + ring * rr[:, None])
    v = np.concatenate(v); t = []
    for k in range(m - 1):
        for j in range(sides):
            a, b = k * sides + j, k * sides + (j + 1) % sides; t += [(a, a + sides, b), (b, a + sides, b + sides)]
    t = np.array(t); n = smooth_normals(v, t)
    if np.mean(np.sum(n * (v - np.repeat(pts, sides, 0)), 1)) < 0: t = t[:, ::-1]; n = -n
    c = np.tile(col, (len(v), 1)) * (1 + .35 * N.fbm(v * 5)[:, None]); parts = [dict(v=v, n=n, i=t, c=c)]
    if caps:
        for k, s in ((0, -1), (m - 1, 1)):
            ring = v[k * sides:(k + 1) * sides]; d = pts[min(k + 1, m - 1)] - pts[max(k - 1, 0)]; d = d / np.linalg.norm(d) * s
            cv = np.vstack([pts[k], ring]); ct = np.array([(0, 1 + j, 1 + (j + 1) % sides) for j in range(sides)])
            if np.dot(np.cross(cv[1] - cv[0], cv[2] - cv[0]), d) < 0: ct = ct[:, ::-1]
            cc = np.tile(rgb(.34, .235, .135), (sides + 1, 1)); cc[1:] *= .55
            parts.append(dict(v=cv, n=np.tile(d, (sides + 1, 1)), i=ct, c=cc))
    return join(*parts)

def log(seed):
    """Driftwood lying along X, 1 m long nominal per 2 units, radius ~1 -> scaled in game."""
    r = np.random.default_rng(seed); N = Noise(seed); x = np.linspace(-1.5, 1.5, 22)
    p = np.c_[x, .05 * np.sin(x * 1.7 + seed), .07 * np.sin(x * 1.3 + 2 * seed)]
    parts = [tube(p, .165 * (1 - .08 * x) * (1 + .06 * np.sin(x * 5)), 18, rgb(.135, .098, .068), N)]
    for _ in range(3):
        k = r.integers(4, 18); a = r.uniform(.2, np.pi - .2); d = np.array((r.uniform(-.4, .4), np.sin(a), np.cos(a))); L = r.uniform(.25, .6)
        parts.append(tube([p[k] + d * s for s in np.linspace(.08, L, 5)], np.linspace(.045, .022, 5), 8, rgb(.13, .095, .066), N))
    return join(*parts)

def fallen(seed=3):
    """Fallen trunk, root end at the origin, lying out along +X for 7 m."""
    r = np.random.default_rng(seed); N = Noise(seed); x = np.linspace(-3, 7, 46)
    p = np.c_[x, .10 * np.sin(x * .6), .16 * np.sin(x * .5 + 1)]
    parts = [tube(p, np.interp(x, (-3, 7), (.34, .15)), 22, rgb(.125, .088, .060), N)]
    for _ in range(17):
        k = r.integers(16, 45); a = r.uniform(-.3, np.pi + .3); L = r.uniform(.5, 1.7)
        d = np.array((.55, np.sin(a), np.cos(a))); q = [p[k] + d * s + np.array((0, .12 * s * s, 0)) + r.normal(0, .02, 3) for s in np.linspace(.05, L, 8)]
        parts.append(tube(q, np.linspace(.05, .010, 8), 7, rgb(.11, .078, .054), N, caps=False))
        for j in (3, 5, 6):
            e = d + r.normal(0, .5, 3); parts.append(tube([q[j] + e * s for s in np.linspace(0, .45, 4)], np.linspace(.016, .004, 4), 5, rgb(.10, .07, .05), N, caps=False))
    return join(*parts)

def quads(cards):
    v, n, uv, t, c = [], [], [], [], []
    for (P, Nn, UV, C) in cards:
        k = len(v); v += list(P); n += list(Nn); uv += list(UV); c += [C] * len(P)
        t += [(k, k + 1, k + 2), (k, k + 2, k + 3)] if len(P) == 4 else [(k + a, k + b, k + d) for a, b, d in ((0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4))]
    return dict(v=np.array(v), n=np.array(n), uv=np.array(uv), i=np.array(t), c=np.array(c))

def spruce(seed, whorls, per, wide):
    """Spruce, 1 unit tall. Branch cards share one needle texture; normals point outwards for soft shading."""
    r = np.random.default_rng(seed); cards = []; lean = r.normal(0, .012, 2)
    for w in range(whorls):
        u = (w + r.uniform(-.3, .3)) / whorls; h = .10 + .885 * np.clip(u, 0, 1) ** .92
        L = wide * (1 - h) ** .80 * r.uniform(.78, 1.12) + .018; a0 = r.uniform(0, 6.28)
        k = max(3, int(per * (1 - .45 * h)))
        for j in range(k):
            a = a0 + 6.283 * j / k + r.normal(0, .22); l = L * r.uniform(.72, 1.18); droop = .42 - .75 * h + r.normal(0, .08)
            d = np.array((np.cos(a), 0, np.sin(a))); s = np.array((-d[2], 0, d[0])); hw = l * .46 + .006
            root = np.array((lean[0] * h, h, lean[1] * h)); mid_ = root + d * l * .55 + (0, -droop * l * .40, 0); tip = root + d * l + (0, -droop * l * .62, 0)
            sag = np.array((0, -hw * .34, 0)); nn = lambda q, e: (lambda z: z / np.linalg.norm(z))(d * .75 + np.array((0, .62, 0)) + s * e)
            shade = r.uniform(.75, 1.2) * (.62 + .5 * h); col = rgb(.95, 1, .92) * shade
            P = [root - s * hw + sag, mid_ - s * hw + sag, tip - s * hw + sag, root + 0, mid_ + 0, tip + 0]
            Q = [root + 0, mid_ + 0, tip + 0, root + s * hw + sag, mid_ + s * hw + sag, tip + s * hw + sag]
            cards.append((P, [nn(0, -.5)] * 3 + [nn(0, 0)] * 3, [(0, 0), (.55, 0), (1, 0), (0, .5), (.55, .5), (1, .5)], col))
            cards.append((Q, [nn(0, 0)] * 3 + [nn(0, .5)] * 3, [(0, .5), (.55, .5), (1, .5), (0, 1), (.55, 1), (1, 1)], col))
    return quads(cards)

def trunk():
    N = Noise(5); y = np.linspace(-.03, .97, 9)
    return tube(np.c_[y * 0, y, y * 0], np.interp(y, (-.03, .03, .97), (.022, .015, .002)), 8, rgb(.10, .070, .050), N, .06, False)

def blades(seed, count, spread, h, w, lean):
    """Tuft of curved blades, used for reeds and bank grass."""
    r = np.random.default_rng(seed); parts = dict(v=[], n=[], i=[], c=[])
    for _ in range(count):
        a, q = r.uniform(0, 6.28), r.uniform(0, 6.28); base = np.array((np.cos(a), 0, np.sin(a))) * spread * r.random() ** .5
        d = np.array((np.cos(q), 0, np.sin(q))); s = np.array((-d[2], 0, d[0])); H_ = h * r.uniform(.6, 1.1); le = lean * r.uniform(.3, 1.2)
        k = len(parts["v"]); col = mix(rgb(.055, .075, .018), rgb(.20, .155, .055), np.array([r.random() ** 1.5]))[0]
        for j, u in enumerate((0, .35, .7, 1)):
            c = base + d * le * u * u * H_ + (0, H_ * (u - .25 * le * u * u), 0); ww = w * (1 - u ** 2) + .0004
            for e in (-1, 1):
                parts["v"].append(c + s * ww * e); parts["n"].append((d * -.3 + (0, .9, 0) + s * e * .3)); parts["c"].append(col * (.35 + .9 * u))
            if j: b = k + j * 2; parts["i"] += [(b - 2, b - 1, b), (b - 1, b + 1, b)]
    out = {a: np.array(b, float if a != "i" else int) for a, b in parts.items()}
    out["n"] /= np.linalg.norm(out["n"], axis=1, keepdims=True); return out

# ---------- GLB ----------
def write_glb(nodes, out):
    buf = bytearray(); views, acc, meshes, ns = [], [], [], []
    def add(a, comp, typ, target, norm=False, mm=False):
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=target)); buf.extend(a.tobytes())
        d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a) if typ != "SCALAR" else a.size, type=typ)
        if norm: d["normalized"] = True
        if mm: d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    for name, m in nodes.items():
        v = m["v"].astype("<f4"); assert np.isfinite(v).all(), name
        n4 = np.c_[np.clip(m["n"] * 127, -127, 127).round(), np.zeros(len(v))].astype("i1")
        c = np.c_[np.clip(m["c"], 0, 1) * 65535, np.full(len(v), 65535)].round().astype("<u2")
        at = dict(POSITION=add(v, 5126, "VEC3", 34962, mm=True), NORMAL=None, COLOR_0=add(c, 5123, "VEC4", 34962, True))
        # glTF core wants float normals, kept as float for loader compatibility
        at["NORMAL"] = add(m["n"].astype("<f4"), 5126, "VEC3", 34962)
        if "uv" in m and np.ptp(m["uv"]) > 0: at["TEXCOORD_0"] = add(m["uv"].astype("<f4"), 5126, "VEC2", 34962)
        idx = m["i"].astype("<u4").ravel() if len(v) > 65535 else m["i"].astype("<u2").ravel()
        meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=add(idx, 5125 if len(v) > 65535 else 5123, "SCALAR", 34963))]))
        ns.append(dict(name=name, mesh=len(meshes) - 1, translation=[float(x) for x in m.get("o", (0, 0, 0))]))
        print(f"{name:12s} {len(v):6d} verts {len(m['i']):6d} tris")
    while len(buf) % 4: buf.append(0)
    js = json.dumps(dict(asset=dict(version="2.0", generator="riverbound build_models.py"), scene=0, scenes=[dict(nodes=list(range(len(ns))))], nodes=ns, meshes=meshes, accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(buf))]), separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(buf), 0x004E4942) + bytes(buf))
    print(f"{out} {out.stat().st_size / 1e6:.2f} MB")

if __name__ == "__main__":
    write_glb({
        "body": mesh(body_f, (-.24, -.25, -.45), (.24, .19, .54), .011, body_c),
        "head": mesh(head_f, (-.15, -.08, -.58), (.15, .20, -.20), .0065, head_c, H),
        "face": face_parts(), "hat": hat(), "pom": pom(),
        "tail": mesh(tail_f, (-.10, -.045, .42), (.10, .025, .76), .0040, tail_c, T),
        "hindL": hind(-1), "hindR": hind(1), "foreL": fore(-1), "foreR": fore(1),
        **{f"rock{i}": rock(20 + i) for i in range(4)}, **{f"stone{i}": rock(20 + i, 2) for i in range(4)},
        **{f"log{i}": log(40 + i) for i in range(2)}, "fallen": fallen(),
        **{f"spruce{i}": spruce(60 + i, 25, 8, (.22, .17, .26)[i]) for i in range(3)},
        **{f"spruceFar{i}": spruce(60 + i, 13, 6, (.24, .19, .28)[i]) for i in range(3)},
        "trunk": trunk(), "reeds": blades(1, 34, .32, 1.35, .007, .30), "grass": blades(2, 46, .30, .36, .005, .8),
    }, OUT)
