"""Warlike Honor - provisional low-poly model set (procedural, GLB, metres, Y up, front = +Z)."""
import os, math, json
import numpy as np
import trimesh
from trimesh.transformations import euler_matrix, translation_matrix
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "models")
os.makedirs(OUT, exist_ok=True)

PAL = {
    "olive": (92, 104, 62), "olive_dark": (62, 72, 44), "tan": (176, 150, 104), "tan_dark": (128, 106, 72),
    "khaki": (150, 140, 100), "black": (28, 28, 30), "gunmetal": (58, 62, 68), "steel": (120, 126, 132),
    "grey_dark": (72, 74, 78), "grey": (128, 128, 126), "concrete": (158, 156, 148), "concrete_dark": (112, 110, 104),
    "skin": (214, 164, 126), "brown": (104, 74, 48), "brown_dark": (66, 48, 34), "wood": (140, 98, 58),
    "red": (170, 44, 38), "red_dark": (112, 30, 30), "green_crate": (74, 92, 60), "sand": (196, 176, 130),
    "sand_dark": (164, 144, 102), "glass": (60, 88, 104), "rubber": (36, 36, 38), "yellow": (222, 184, 60),
    "white": (228, 226, 218), "navy": (44, 58, 84), "orange": (212, 120, 44), "rust": (132, 72, 44),
}
NAMES = list(PAL)
N = 8
CELL = 8


def palette_image():
    img = Image.new("RGB", (N * CELL, N * CELL), (255, 0, 255))
    for i, n in enumerate(NAMES):
        x, y = i % N, i // N
        img.paste(PAL[n], (x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL))
    return img


PIMG = palette_image()
PIMG.save(f"{OUT}/warlike_honor_palette.png")


def uv_of(name):
    i = NAMES.index(name)
    return ((i % N + 0.5) / N, 1 - (i // N + 0.5) / N)


# ---------- primitives (all convex -> convex hull gives clean outward faces) ----------
def hull(pts):
    return trimesh.Trimesh(np.asarray(pts, float), process=False).convex_hull


def frust(w0, d0, w1, d1, h, off=(0, 0)):
    """Bottom rectangle w0 x d0 at y=0, top w1 x d1 at y=h (optionally shifted)."""
    p = []
    for (w, d, y, ox, oz) in ((w0, d0, 0, 0, 0), (w1, d1, h, off[0], off[1])):
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.append((sx * w / 2 + ox, y, sz * d / 2 + oz))
    return hull(p)


def box(w, h, d):
    """Centred box."""
    m = frust(w, d, w, d, h)
    m.apply_translation((0, -h / 2, 0))
    return m


def cyl(r0, r1, h, n=8, axis="y", center=False):
    p = []
    for (r, y) in ((r0, 0), (r1, h)):
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            p.append((r * math.cos(a), y, r * math.sin(a)))
    m = hull(p)
    if center:
        m.apply_translation((0, -h / 2, 0))
    if axis == "z":
        m.apply_transform(euler_matrix(math.pi / 2, 0, 0))
    elif axis == "x":
        m.apply_transform(euler_matrix(0, 0, -math.pi / 2))
    return m


def blob(rx, ry, rz, cut=None):
    s = trimesh.creation.icosphere(subdivisions=1)
    v = s.vertices.copy()
    if cut is not None:
        v = v[v[:, 1] >= cut]
    return hull(v * (rx, ry, rz))


def extr(profile_zy, width):
    """Convex profile in (z, y) extruded along x, centred."""
    p = [(sx * width / 2, y, z) for (z, y) in profile_zy for sx in (-1, 1)]
    return hull(p)


class Model:
    def __init__(self, name):
        self.name, self.V, self.Nn, self.UV = name, [], [], []
        self.grp, self.G, self.C, self.piv = "body", [], [], {"body": (0, 0, 0)}

    def add(self, mesh, color, pos=(0, 0, 0), rot=(0, 0, 0)):
        m = mesh.copy()
        T = translation_matrix(pos) @ euler_matrix(*np.radians(rot))
        m.apply_transform(T)
        tri = m.vertices[m.faces]
        self.V.append(tri.reshape(-1, 3))
        self.Nn.append(np.repeat(m.face_normals, 3, axis=0))
        self.UV.append(np.tile(uv_of(color), (len(tri) * 3, 1)))
        self.G += [self.grp] * len(tri)
        self.C += [NAMES.index(color)] * len(tri)
        return self

    def web(self):
        V = np.vstack(self.V).reshape(-1, 3, 3)
        G = np.array(self.G); C = np.array(self.C)
        out = []
        for g, p in self.piv.items():
            k = G == g
            if not k.any():
                continue
            v = np.round((V[k] - np.array(p)) * 1000).astype(int).ravel().tolist()
            out.append(dict(n=g, p=[round(float(x), 3) for x in p], v=v, c=C[k].tolist()))
        return dict(name=self.name, groups=out)

    def mesh(self):
        V = np.vstack(self.V)
        F = np.arange(len(V)).reshape(-1, 3)
        mat = trimesh.visual.material.PBRMaterial(
            name="warlike_honor_palette", baseColorTexture=PIMG, metallicFactor=0.0, roughnessFactor=0.9)
        vis = trimesh.visual.TextureVisuals(uv=np.vstack(self.UV), material=mat)
        return trimesh.Trimesh(V, F, vertex_normals=np.vstack(self.Nn), visual=vis, process=False)

    def save(self):
        m = self.mesh()
        m.export(f"{OUT}/{self.name}.glb", include_normals=True)
        return m


# ---------- characters ----------
def soldier(kind):
    m = Model({"player": "soldier_player", "enemy": "soldier_enemy_rifleman", "heavy": "soldier_enemy_heavy"}[kind])
    c = {
        "player": dict(uni="olive", vest="tan", gear="tan_dark", boots="brown_dark", pad="olive_dark", head="skin"),
        "enemy": dict(uni="grey_dark", vest="black", gear="gunmetal", boots="black", pad="black", head="black"),
        "heavy": dict(uni="black", vest="gunmetal", gear="steel", boots="black", pad="grey_dark", head="black"),
    }[kind]
    k = 1.2 if kind == "heavy" else 1.0
    for s in (1, -1):
        x = s * 0.10 * k
        m.grp = "legL" if s > 0 else "legR"; m.piv[m.grp] = (x, 0.96, 0)
        m.add(box(0.115 * k, 0.12, 0.27), c["boots"], (x, 0.06, 0.03))
        m.add(frust(0.10 * k, 0.11, 0.125 * k, 0.13, 0.40), c["uni"], (x, 0.11, 0))
        m.add(frust(0.125 * k, 0.13, 0.155 * k, 0.16, 0.46), c["uni"], (x, 0.50, 0))
        m.add(box(0.10 * k, 0.10, 0.04), c["pad"], (x, 0.52, 0.075))
        # arms in A-pose
        if kind == "heavy":
            m.add(box(0.13, 0.26, 0.03), c["gear"], (x, 0.74, 0.09))
            m.add(box(0.11, 0.22, 0.03), c["gear"], (x, 0.30, 0.075))
        th = 32
        sh = np.array((s * 0.245 * k, 1.46, 0))
        m.grp = "armL" if s > 0 else "armR"; m.piv[m.grp] = tuple(sh)
        d = np.array((s * math.sin(math.radians(th)), -math.cos(math.radians(th)), 0))
        up = frust(0.085 * k, 0.085 * k, 0.105 * k, 0.105 * k, 0.30); up.apply_translation((0, -0.30, 0))
        m.add(up, c["uni"], sh, (0, 0, s * th))
        el = sh + 0.30 * d
        fo = frust(0.07, 0.07, 0.085 * k, 0.085 * k, 0.26); fo.apply_translation((0, -0.26, 0))
        m.add(fo, c["uni"], el, (0, 0, s * th))
        wr = el + 0.26 * d
        ha = box(0.06, 0.10, 0.08); ha.apply_translation((0, -0.05, 0))
        m.add(ha, "black", wr, (0, 0, s * th))
        if kind != "enemy":
            m.add(box(0.13 * k, 0.07, 0.14), c["gear"], sh + 0.06 * d + (0, 0.02, 0), (0, 0, s * th))
        if kind == "enemy":
            band = box(0.11, 0.05, 0.11)
            m.add(band, "red", sh + 0.16 * d, (0, 0, s * th))
    m.grp = "body"
    m.add(box(0.36 * k, 0.16, 0.21), c["uni"], (0, 0.98, 0))
    m.add(box(0.38 * k, 0.05, 0.23), c["gear"], (0, 1.05, 0))
    m.add(frust(0.34 * k, 0.20, 0.42 * k, 0.23, 0.46), c["uni"], (0, 1.05, 0))
    m.add(frust(0.37 * k, 0.26, 0.43 * k, 0.27, 0.34), c["vest"], (0, 1.12, 0))
    for i in (-1, 0, 1):
        m.add(box(0.09, 0.11, 0.05), c["gear"], (i * 0.11 * k, 1.19, 0.155))
    m.add(box(0.07, 0.13, 0.05), c["gear"], (0.19 * k, 0.86, 0.0))  # thigh holster side
    m.add(cyl(0.055, 0.055, 0.09), c["head"], (0, 1.50, 0))
    m.add(frust(0.15, 0.17, 0.17, 0.19, 0.22), c["head"], (0, 1.57, 0.01))
    if kind == "player":
        m.add(blob(0.125, 0.115, 0.14, cut=-0.3), "olive_dark", (0, 1.72, 0.0))
        m.add(box(0.15, 0.045, 0.03), "black", (0, 1.775, 0.125), (-15, 0, 0))
        m.add(box(0.11, 0.03, 0.01), "glass", (0, 1.775, 0.142), (-15, 0, 0))
        for s in (1, -1):
            m.add(box(0.025, 0.06, 0.05), "black", (s * 0.093, 1.655, -0.02))
        m.add(box(0.28, 0.36, 0.14), "tan_dark", (0, 1.30, -0.20))
        m.add(box(0.20, 0.12, 0.06), "olive_dark", (0, 1.24, -0.29))
        m.add(box(0.012, 0.32, 0.012), "black", (0.11, 1.62, -0.22))
    elif kind == "enemy":
        m.add(box(0.13, 0.035, 0.02), "skin", (0, 1.705, 0.098))
        m.add(box(0.185, 0.065, 0.205), "red_dark", (0, 1.815, 0.01))
        m.add(box(0.165, 0.015, 0.08), "red_dark", (0, 1.79, 0.145))
        m.add(frust(0.21, 0.21, 0.16, 0.17, 0.075), "red", (0, 1.495, 0.005))
        m.add(box(0.26, 0.22, 0.09), "gunmetal", (0, 1.30, -0.165))
    else:
        m.add(blob(0.135, 0.125, 0.15, cut=-0.5), "gunmetal", (0, 1.71, 0.0))
        m.add(frust(0.15, 0.06, 0.17, 0.05, 0.13), "steel", (0, 1.56, 0.105))
        m.add(box(0.15, 0.05, 0.02), "orange", (0, 1.71, 0.125))
        m.add(box(0.34, 0.26, 0.05), "steel", (0, 1.27, 0.17))
        m.add(box(0.34, 0.40, 0.18), "grey_dark", (0, 1.30, -0.23))
        m.add(cyl(0.05, 0.05, 0.30, axis="x", center=True), "steel", (0, 1.54, -0.24))
    return m


# ---------- weapons (origin at top of grip, barrel along +Z) ----------
def cz(r0, r1, ln, z0, y=0.0, x=0.0, n=8):
    m = cyl(r0, r1, ln, n=n, axis="z")
    m.apply_translation((x, y, z0))
    return m


def w_grip(m, col="black", z=-0.04):
    m.add(box(0.035, 0.115, 0.045), col, (0, -0.05, z), (15, 0, 0))
    m.add(box(0.008, 0.007, 0.075), "black", (0, -0.035, z + 0.075))
    m.add(box(0.008, 0.03, 0.007), "black", (0, -0.02, z + 0.11))


def assault_rifle():
    m = Model("weapon_assault_rifle")
    m.add(box(0.045, 0.075, 0.30), "gunmetal", (0, 0.04, 0.06))
    w_grip(m)
    m.add(box(0.028, 0.19, 0.065), "black", (0, -0.085, 0.135), (-12, 0, 0))
    m.add(box(0.05, 0.06, 0.26), "tan_dark", (0, 0.04, 0.34))
    m.add(cz(0.011, 0.011, 0.16, 0.47, 0.04), "black")
    m.add(cz(0.017, 0.017, 0.055, 0.60, 0.04), "gunmetal")
    m.add(box(0.012, 0.045, 0.012), "black", (0, 0.092, 0.45))
    m.add(box(0.025, 0.012, 0.50), "black", (0, 0.083, 0.17))
    m.add(box(0.04, 0.05, 0.10), "black", (0, 0.114, 0.08))
    m.add(box(0.03, 0.03, 0.004), "red", (0, 0.118, 0.131))
    m.add(cz(0.016, 0.016, 0.22, -0.31, 0.045), "black")
    m.add(box(0.04, 0.11, 0.16), "tan_dark", (0, 0.015, -0.27))
    m.add(box(0.042, 0.13, 0.02), "rubber", (0, 0.01, -0.36))
    m.add(box(0.03, 0.09, 0.035), "black", (0, -0.03, 0.33))
    return m


def pistol():
    m = Model("weapon_pistol")
    m.add(box(0.03, 0.038, 0.20), "gunmetal", (0, 0.02, 0.05))
    m.add(box(0.028, 0.025, 0.15), "black", (0, -0.008, 0.045))
    m.add(box(0.03, 0.115, 0.05), "black", (0, -0.065, -0.035), (12, 0, 0))
    m.add(box(0.008, 0.006, 0.055), "black", (0, -0.048, 0.035))
    m.add(box(0.008, 0.03, 0.006), "black", (0, -0.034, 0.06))
    m.add(box(0.012, 0.008, 0.012), "black", (0, 0.043, -0.035))
    m.add(box(0.005, 0.008, 0.01), "white", (0, 0.043, 0.135))
    m.add(cz(0.008, 0.008, 0.012, 0.148, 0.022), "steel")
    return m


def smg():
    m = Model("weapon_smg")
    m.add(box(0.045, 0.07, 0.26), "gunmetal", (0, 0.035, 0.05))
    w_grip(m)
    m.add(box(0.025, 0.22, 0.04), "black", (0, -0.11, 0.11))
    m.add(cz(0.02, 0.02, 0.12, 0.18, 0.035), "black")
    m.add(cz(0.025, 0.025, 0.19, 0.30, 0.035), "grey_dark")
    for s in (1, -1):
        m.add(box(0.008, 0.008, 0.23), "black", (s * 0.02, 0.05, -0.19))
    m.add(box(0.05, 0.11, 0.015), "rubber", (0, 0.025, -0.305))
    m.add(box(0.012, 0.025, 0.02), "black", (0, 0.08, -0.05))
    m.add(box(0.012, 0.025, 0.012), "black", (0, 0.08, 0.16))
    return m


def sniper():
    m = Model("weapon_sniper_rifle")
    m.add(box(0.05, 0.07, 0.34), "gunmetal", (0, 0.035, 0.08))
    w_grip(m)
    m.add(box(0.045, 0.10, 0.30), "olive_dark", (0, 0.015, -0.25))
    m.add(box(0.04, 0.03, 0.16), "black", (0, 0.078, -0.22))
    m.add(box(0.047, 0.12, 0.02), "rubber", (0, 0.012, -0.41))
    m.add(box(0.03, 0.07, 0.08), "black", (0, -0.035, 0.15))
    m.add(box(0.045, 0.05, 0.30), "olive_dark", (0, 0.03, 0.40))
    m.add(cz(0.012, 0.012, 0.55, 0.55, 0.035), "black")
    m.add(box(0.035, 0.03, 0.07), "gunmetal", (0, 0.035, 1.12))
    m.add(cz(0.018, 0.018, 0.30, -0.02, 0.118), "black")
    m.add(cz(0.019, 0.029, 0.04, 0.24, 0.118), "black")
    m.add(cz(0.029, 0.029, 0.07, 0.28, 0.118), "black")
    m.add(cz(0.024, 0.024, 0.06, -0.08, 0.118), "black")
    m.add(cz(0.022, 0.022, 0.004, 0.35, 0.118), "glass")
    for z in (0.03, 0.20):
        m.add(box(0.02, 0.035, 0.025), "gunmetal", (0, 0.085, z))
    for s in (1, -1):
        leg = box(0.012, 0.24, 0.012); leg.apply_translation((0, -0.12, 0))
        m.add(leg, "black", (s * 0.02, 0.01, 0.52), (0, 0, s * 22))
    return m


def grenade():
    m = Model("weapon_frag_grenade")
    m.add(blob(0.03, 0.038, 0.03), "olive", (0, 0.038, 0))
    m.add(cyl(0.0295, 0.0285, 0.006, n=10), "yellow", (0, 0.05, 0))
    m.add(cyl(0.012, 0.012, 0.028), "steel", (0, 0.072, 0))
    m.add(box(0.012, 0.055, 0.004), "steel", (0, 0.072, 0.026), (18, 0, 0))
    m.add(cyl(0.013, 0.013, 0.004, axis="z", center=True), "grey", (0.022, 0.096, 0))
    return m


def launcher():
    m = Model("weapon_rocket_launcher")
    m.add(cz(0.04, 0.04, 0.95, -0.45, 0.06), "olive_dark")
    m.add(cz(0.062, 0.04, 0.12, -0.57, 0.06), "olive_dark")
    m.add(cz(0.047, 0.047, 0.30, -0.33, 0.06), "wood")
    m.add(cz(0.05, 0.068, 0.12, 0.50, 0.06), "olive")
    m.add(cz(0.068, 0.012, 0.22, 0.62, 0.06), "olive")
    m.add(box(0.03, 0.11, 0.04), "black", (0, -0.03, 0.0), (12, 0, 0))
    m.add(box(0.03, 0.10, 0.04), "wood", (0, -0.03, 0.20), (8, 0, 0))
    m.add(box(0.012, 0.07, 0.03), "black", (0, 0.13, 0.10))
    m.add(box(0.03, 0.04, 0.09), "black", (-0.055, 0.10, 0.04))
    return m


def knife():
    m = Model("weapon_combat_knife")
    m.add(box(0.022, 0.03, 0.11), "black", (0, 0, -0.055))
    m.add(box(0.012, 0.06, 0.012), "gunmetal", (0, 0, 0.006))
    blade = hull([(sx * 0.002, y, z) for sx in (-1, 1) for (z, y) in
                  ((0.012, -0.018), (0.012, 0.016), (0.13, 0.016), (0.185, 0.0), (0.14, -0.018))])
    m.add(blade, "steel")
    return m


# ---------- props ----------
def sandbags():
    m = Model("prop_sandbag_wall")
    rng = np.random.default_rng(7)
    bag = blob(0.31, 0.115, 0.18)
    for j in range(3):
        n = 4 if j % 2 == 0 else 3
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.58
            m.add(bag, "sand" if (i + j) % 2 == 0 else "sand_dark",
                  (x + rng.uniform(-0.02, 0.02), 0.10 + j * 0.185, rng.uniform(-0.02, 0.02)),
                  (0, rng.uniform(-7, 7), rng.uniform(-3, 3)))
    return m


def barrier():
    m = Model("prop_concrete_barrier")
    m.add(extr([(-.30, 0), (.30, 0), (.30, .12), (.11, .40), (-.11, .40), (-.30, .12)], 2.0), "concrete")
    m.add(extr([(-.11, .40), (.11, .40), (.08, .85), (-.08, .85)], 2.0), "concrete")
    for x in (-0.6, 0.0, 0.6):
        m.add(box(0.30, 0.14, 0.20), "yellow" if x != 0 else "black", (x, 0.70, 0))
    return m


def crate():
    m = Model("prop_ammo_crate")
    m.add(box(0.90, 0.38, 0.45), "green_crate", (0, 0.19, 0))
    m.add(box(0.92, 0.04, 0.47), "olive_dark", (0, 0.30, 0))
    for sx in (-1, 1):
        m.add(box(0.03, 0.39, 0.47), "olive_dark", (sx * 0.43, 0.195, 0))
        m.add(box(0.02, 0.03, 0.16), "black", (sx * 0.465, 0.22, 0))
        m.add(box(0.05, 0.06, 0.012), "steel", (sx * 0.25, 0.30, 0.236))
    m.add(box(0.30, 0.07, 0.006), "yellow", (0, 0.14, 0.227))
    return m


def barrel():
    m = Model("prop_oil_barrel")
    m.add(cyl(0.29, 0.29, 0.88, n=12), "red_dark")
    for y in (0.0, 0.285, 0.57, 0.855):
        m.add(cyl(0.30, 0.30, 0.03, n=12), "rust", (0, y, 0))
    m.add(cyl(0.04, 0.04, 0.02, n=6), "steel", (0.16, 0.88, 0.0))
    return m


def bunker():
    m = Model("prop_bunker")
    C, D = "concrete", "concrete_dark"
    m.add(box(4.4, 0.06, 3.6), D, (0, 0.03, 0))
    m.add(box(4.4, 1.1, 0.4), C, (0, 0.55, 1.6))
    m.add(box(4.4, 0.5, 0.4), C, (0, 1.95, 1.6))
    for x in (-1.95, 0, 1.95):
        m.add(box(0.5, 0.6, 0.4), C, (x, 1.4, 1.6))
    for s in (1, -1):
        m.add(box(0.4, 2.2, 2.8), C, (s * 2.0, 1.1, 0))
        m.add(box(1.7, 2.2, 0.4), C, (s * 1.35, 1.1, -1.6))
    m.add(box(1.0, 0.3, 0.4), C, (0, 2.05, -1.6))
    m.add(frust(4.9, 4.1, 4.5, 3.7, 0.35), D, (0, 2.2, 0))
    m.add(extr([(1.8, 0), (2.5, 0), (1.8, 1.0)], 4.4), "sand_dark")  # earth berm at the front
    bag = blob(0.31, 0.115, 0.18)
    for i in range(6):
        m.add(bag, "sand" if i % 2 else "sand_dark", ((i - 2.5) * 0.6, 2.65, 1.45), (0, (i * 37) % 11 - 5, 0))
    return m


def wheel(m, pos, r=0.46, w=0.30):
    m.add(cyl(r, r, w, n=10, axis="x", center=True), "rubber", pos)
    m.add(cyl(r * 0.5, r * 0.5, w + 0.03, n=8, axis="x", center=True), "tan_dark", pos)


def mg(m, pos, col="gunmetal"):
    x, y, z = pos
    m.add(box(0.08, 0.10, 0.45), col, (x, y, z))
    m.add(cz(0.022, 0.022, 0.55, z + 0.22, y + 0.01, x), "black")
    m.add(box(0.14, 0.12, 0.16), "olive_dark", (x - 0.11, y - 0.02, z))


def truck():
    m = Model("vehicle_tactical_4x4")
    B, Dk = "tan", "tan_dark"
    for sx in (-1, 1):
        for z in (-1.45, 1.45):
            wheel(m, (sx * 0.95, 0.46, z))
            m.add(box(0.36, 0.08, 1.15), Dk, (sx * 0.95, 0.99, z))
    m.add(box(1.7, 0.35, 4.5), "black", (0, 0.72, 0))
    m.add(box(1.8, 0.50, 4.7), B, (0, 1.125, 0))
    m.add(extr([(1.2, 1.375), (2.35, 1.375), (2.35, 1.47), (1.2, 1.58)], 1.7), B)
    m.add(extr([(-1.0, 1.375), (1.2, 1.375), (0.75, 2.0), (-1.0, 2.0)], 1.8), B)
    m.add(box(1.6, 0.55, 0.02), "glass", (0, 1.715, 0.995), (-35.8, 0, 0))
    for sx in (-1, 1):
        m.add(box(0.02, 0.36, 0.62), "glass", (sx * 0.905, 1.75, 0.30))
        m.add(box(0.02, 0.36, 0.62), "glass", (sx * 0.905, 1.75, -0.50))
        m.add(box(0.06, 0.40, 1.35), B, (sx * 0.87, 1.575, -1.675))
        m.add(box(0.22, 0.12, 0.03), "yellow", (sx * 0.62, 1.40, 2.36))
        m.add(box(0.12, 0.10, 0.03), "red", (sx * 0.75, 1.30, -2.36))
    m.add(box(1.8, 0.40, 0.06), B, (0, 1.575, -2.32))
    m.add(box(1.9, 0.18, 0.16), "black", (0, 0.86, 2.40))
    m.add(box(1.9, 0.16, 0.12), "black", (0, 0.86, -2.40))
    m.add(box(0.9, 0.16, 0.03), "black", (0, 1.25, 2.36))
    m.add(cyl(0.42, 0.42, 0.10, n=10), Dk, (0, 2.0, -0.15))
    m.add(frust(0.7, 0.04, 0.6, 0.04, 0.40), Dk, (0, 2.10, 0.20))
    mg(m, (0, 2.30, 0.30))
    m.add(cyl(0.40, 0.40, 0.24, n=10, axis="z", center=True), "rubber", (0, 1.55, -2.47))
    m.add(box(0.5, 0.25, 0.9), "olive_dark", (0.4, 1.56, -1.6))
    return m


def tank():
    m = Model("vehicle_battle_tank")
    A, Dk = "olive", "olive_dark"
    tr = [(-3.35, 0.55), (-2.85, 0.0), (2.85, 0.0), (3.45, 0.55), (3.3, 0.95), (-3.25, 0.95)]
    for sx in (-1, 1):
        t = extr(tr, 0.62); t.apply_translation((sx * 1.40, 0, 0))
        m.add(t, "rubber")
        for z in np.linspace(-2.5, 2.5, 6):
            m.add(cyl(0.33, 0.33, 0.68, n=8, axis="x", center=True), "gunmetal", (sx * 1.40, 0.36, z))
        for z in (-3.0, 3.05):
            m.add(cyl(0.27, 0.27, 0.68, n=8, axis="x", center=True), "grey_dark", (sx * 1.40, 0.62, z))
        m.add(box(0.06, 0.42, 6.0), Dk, (sx * 1.73, 0.86, -0.1))
        m.add(box(0.14, 0.08, 0.06), "yellow", (sx * 1.2, 1.12, 3.3))
        m.add(cyl(0.2, 0.2, 0.9, n=8, axis="x", center=True), Dk, (sx * 0.75, 1.25, -3.5))
    m.add(box(2.2, 0.7, 6.4), Dk, (0, 0.72, 0))
    m.add(extr([(-3.3, 0.95), (3.5, 0.95), (2.2, 1.45), (-3.3, 1.45)], 3.4), A)
    m.add(box(2.0, 0.06, 1.2), Dk, (0, 1.47, -2.5))
    bot = [(sx * w, 1.45, z) for sx in (-1, 1) for (w, z) in ((1.2, -1.7), (1.3, 0.0), (0.7, 1.3))]
    top = [(sx * w, 2.05, z) for sx in (-1, 1) for (w, z) in ((0.9, -1.5), (1.0, -0.1), (0.5, 0.9))]
    m.add(hull(bot + top), A)
    m.add(box(0.7, 0.42, 0.35), Dk, (0, 1.74, 1.2))
    m.add(cz(0.09, 0.09, 4.3, 1.3, 1.74), Dk)
    m.add(cz(0.125, 0.125, 1.3, 2.6, 1.74), A)
    m.add(cz(0.13, 0.13, 0.32, 5.35, 1.74), "gunmetal")
    m.add(box(1.8, 0.4, 0.5), Dk, (0, 1.72, -1.95))
    m.add(cyl(0.33, 0.33, 0.10, n=8), Dk, (0.45, 2.05, -0.6))
    m.add(cyl(0.28, 0.28, 0.06, n=8), Dk, (-0.45, 2.05, -0.6))
    mg(m, (0.45, 2.30, -0.35))
    m.add(box(0.02, 1.2, 0.02), "black", (-0.7, 2.6, -1.4))
    for sx in (-1, 1):
        for i in range(3):
            m.add(cz(0.05, 0.05, 0.22, 0.30, 1.62 + i * 0.12, sx * (1.14 - i * 0.05)), "gunmetal")
    return m


def helicopter():
    m = Model("vehicle_attack_helicopter")
    A, Dk = "olive", "olive_dark"
    sec = [(-1.8, 0.7, 0.9, 2.3), (-0.5, 1.0, 0.6, 2.5), (1.4, 0.95, 0.6, 2.4), (2.8, 0.45, 0.9, 1.6)]
    m.add(hull([(sx * w, y, z) for (z, w, y0, y1) in sec for sx in (-1, 1) for y in (y0, y1)]), A)
    m.add(hull([(sx * w, y, z) for (z, w, y0, y1) in ((1.42, 0.83, 1.65, 2.46), (2.74, 0.48, 1.3, 1.74)) for sx in (-1, 1) for y in (y0, y1)]), "glass")
    m.add(hull([(sx * w, y, z) for (z, w, y0, y1) in ((-1.7, 0.35, 1.55, 2.25), (-6.3, 0.12, 1.95, 2.25)) for sx in (-1, 1) for y in (y0, y1)]), Dk)
    m.add(hull([(sx * 0.06, y, z) for sx in (-1, 1) for (z, y) in ((-5.6, 2.2), (-6.5, 2.2), (-6.9, 3.4), (-6.3, 3.4))]), A)
    m.add(box(1.8, 0.06, 0.5), Dk, (0, 2.1, -5.6))
    m.add(box(1.1, 0.45, 2.0), Dk, (0, 2.62, -0.4))
    m.add(cyl(0.15, 0.15, 0.3), "gunmetal", (0, 2.8, 0))
    m.add(box(3.2, 0.1, 0.7), Dk, (0, 1.2, 0.2))
    for s in (1, -1):
        m.add(cz(0.2, 0.2, 1.4, -0.5, 0.98, s * 1.45), "grey_dark")
        m.add(cz(0.21, 0.05, 0.3, 0.9, 0.98, s * 1.45), "red_dark")
        m.add(box(0.1, 0.08, 3.4), "gunmetal", (s * 0.95, 0.04, 0.4))
        for z in (-0.6, 1.4):
            m.add(box(0.07, 0.62, 0.07), "gunmetal", (s * 0.92, 0.36, z))
    m.add(cz(0.05, 0.05, 0.8, 2.6, 0.75), "black")
    m.add(box(0.5, 0.12, 0.03), "yellow", (0, 1.9, -3.2), (0, 90, 0))
    m.grp = "rotor"; m.piv["rotor"] = (0, 3.12, 0)
    m.add(cyl(0.25, 0.25, 0.12, center=True), "gunmetal", (0, 3.12, 0))
    m.add(box(0.32, 0.04, 10.4), "gunmetal", (0, 3.14, 0))
    m.add(box(10.4, 0.04, 0.32), "gunmetal", (0, 3.14, 0))
    m.grp = "tail"; m.piv["tail"] = (0.2, 2.9, -6.5)
    m.add(box(0.03, 1.7, 0.16), "gunmetal", (0.2, 2.9, -6.5))
    m.add(box(0.03, 0.16, 1.7), "gunmetal", (0.2, 2.9, -6.5))
    m.grp = "body"
    return m


def plane():
    m = Model("vehicle_strike_plane")
    A, Dk = "grey", "grey_dark"
    sec = [(-5.5, 0.25, 1.5, 2.1), (-2.0, 0.6, 1.2, 2.4), (2.0, 0.6, 1.2, 2.3), (5.2, 0.2, 1.5, 1.9)]
    m.add(hull([(sx * w, y, z) for (z, w, y0, y1) in sec for sx in (-1, 1) for y in (y0, y1)]), A)
    m.add(hull([(sx * 0.4, y, z) for sx in (-1, 1) for (z, y) in ((1.2, 2.3), (3.0, 2.25), (2.6, 2.85), (1.6, 2.9))]), "glass")
    for s in (1, -1):
        m.add(hull([(s * x, y, z) for (x, z0, z1) in ((0.5, -0.8, 1.4), (5.5, -0.9, 0.2)) for z in (z0, z1) for y in (1.55, 1.7)]), A)
        m.add(hull([(s * x, y, z) for (x, z0, z1) in ((0.0, -5.3, -4.3), (2.2, -5.4, -4.8)) for z in (z0, z1) for y in (1.9, 1.98)]), Dk)
        m.add(cz(0.45, 0.45, 2.4, -3.4, 2.5, s * 1.1, n=8), Dk)
        m.add(cz(0.36, 0.36, 0.04, -1.0, 2.5, s * 1.1, n=8), "black")
        m.add(cz(0.18, 0.18, 1.4, -0.5, 1.36, s * 2.8), "olive_dark")
        m.add(cz(0.18, 0.04, 0.3, 0.9, 1.36, s * 2.8), "olive_dark")
        m.add(box(0.1, 1.1, 0.1), "gunmetal", (s * 1.6, 0.75, 0.0))
        m.add(cyl(0.3, 0.3, 0.2, axis="x", center=True), "rubber", (s * 1.6, 0.3, 0.0))
        m.add(box(0.9, 0.03, 0.5), "yellow", (s * 4.6, 1.71, -0.35))
    m.add(hull([(sx * 0.06, y, z) for sx in (-1, 1) for (z, y) in ((-5.5, 2.0), (-4.0, 2.0), (-5.0, 3.6), (-5.6, 3.6))]), Dk)
    m.add(box(0.1, 1.0, 0.1), "gunmetal", (0, 0.8, 3.2))
    m.add(cyl(0.3, 0.3, 0.2, axis="x", center=True), "rubber", (0, 0.3, 3.2))
    m.add(cz(0.06, 0.06, 0.7, 5.1, 1.56), "black")
    return m



BUILDERS = [lambda: soldier("player"), lambda: soldier("enemy"), lambda: soldier("heavy"),
            assault_rifle, smg, pistol, sniper, launcher, grenade, knife,
            sandbags, barrier, crate, barrel, bunker, truck, tank, helicopter, plane]

if __name__ == "__main__":
    info = []
    for b in BUILDERS:
        mo = b()
        me = mo.save()
        ext = me.bounds[1] - me.bounds[0]
        info.append(dict(name=mo.name, triangles=int(len(me.faces)), size_m=[round(float(e), 2) for e in ext]))
        print(info[-1])
    json.dump(info, open(os.path.join(OUT, "info.json"), "w"), indent=1)
