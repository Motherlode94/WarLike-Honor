"""Software z-buffer preview of the exported GLBs (reads the files back, so it checks the export too)."""
import sys, os, json, math
import numpy as np, trimesh
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")
S = 2


def render(path, size=420, yaw=35, pitch=18):
    sc = trimesh.load(path, force="mesh", process=False)
    V = np.asarray(sc.vertices); F = np.asarray(sc.faces)
    tex = np.asarray(sc.visual.material.baseColorTexture.convert("RGB"))
    uv = np.asarray(sc.visual.uv)
    th, tw = tex.shape[:2]
    fu = uv[F].mean(axis=1)
    col = tex[np.clip(((1 - fu[:, 1]) * th).astype(int), 0, th - 1), np.clip((fu[:, 0] * tw).astype(int), 0, tw - 1)].astype(float)
    ya, pi = math.radians(-yaw), math.radians(pitch)
    Ry = np.array([[math.cos(ya), 0, math.sin(ya)], [0, 1, 0], [-math.sin(ya), 0, math.cos(ya)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(pi), -math.sin(pi)], [0, math.sin(pi), math.cos(pi)]])
    P = V @ (Rx @ Ry).T
    tri = P[F]
    n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    L = np.array([0.35, 0.75, 0.56]); L /= np.linalg.norm(L)
    shade = 0.42 + 0.58 * np.clip(n @ L, 0, 1)
    W = size * S
    lo, hi = P[:, :2].min(0), P[:, :2].max(0)
    sc_ = (W * 0.86) / max(hi - lo)
    c = (lo + hi) / 2
    X = (tri[:, :, 0] - c[0]) * sc_ + W / 2
    Y = W / 2 - (tri[:, :, 1] - c[1]) * sc_
    Z = tri[:, :, 2]
    img = np.full((W, W, 3), (232, 230, 224), float)
    zb = np.full((W, W), -1e9)
    for i in range(len(F)):
        if n[i, 2] <= 0:
            continue
        x, y, z = X[i], Y[i], Z[i]
        x0, x1 = max(int(x.min()), 0), min(int(x.max()) + 1, W - 1)
        y0, y1 = max(int(y.min()), 0), min(int(y.max()) + 1, W - 1)
        if x1 < x0 or y1 < y0:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if abs(d) < 1e-9:
            continue
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
        g = 1 - a - b
        zz = a * z[0] + b * z[1] + g * z[2]
        sub = zb[y0:y1 + 1, x0:x1 + 1]
        mk = (a >= 0) & (b >= 0) & (g >= 0) & (zz > sub)
        sub[mk] = zz[mk]
        img[y0:y1 + 1, x0:x1 + 1][mk] = col[i] * shade[i]
    im = Image.fromarray(img.clip(0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    return im


def sheet(names, out, cols, size=420, **kw):
    rows = math.ceil(len(names) / cols)
    sh = Image.new("RGB", (cols * size, rows * (size + 28)), (232, 230, 224))
    dr = ImageDraw.Draw(sh)
    for i, nme in enumerate(names):
        im = render(f"{OUT}/{nme}.glb", size, **kw)
        x, y = (i % cols) * size, (i // cols) * (size + 28)
        sh.paste(im, (x, y))
        dr.text((x + 10, y + size + 6), nme, fill=(40, 40, 40))
    sh.save(out)


if __name__ == "__main__":
    info = json.load(open(os.path.join(OUT, "info.json")))
    names = [i["name"] for i in info]
    grp = sys.argv[1] if len(sys.argv) > 1 else "all"
    if grp == "all":
        sheet(names, os.path.join(OUT, "apercu_modeles.png"), 6, 330)
    else:
        sel = [n for n in names if n.startswith(grp)]
        sheet(sel, os.path.join(OUT, f"apercu_{grp}.png"), int(sys.argv[2]) if len(sys.argv) > 2 else 4,
              yaw=float(sys.argv[3]) if len(sys.argv) > 3 else 35)
