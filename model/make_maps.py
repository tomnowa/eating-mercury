"""Builds every planet map from open sources. Only needed to change the maps.

Download into one folder, then run `python model/make_maps.py FOLDER`:

  venus_topo.tif   https://planetarymaps.usgs.gov/mosaic/Venus_Magellan_Topography_Global_4641m_v02.tif
  mola4.img        https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg004/megt90n000cb.img
  2k_mars.jpg      https://www.solarsystemscope.com/textures/download/2k_mars.jpg
  2k_mercury.jpg   https://www.solarsystemscope.com/textures/download/2k_mercury.jpg
  earth-blue-marble.jpg, earth-topology.png   three-globe npm package, example/img (NASA Blue Marble)

Maps put longitude 0 in the middle. Height textures are ranked by area, so a
shader can flood exactly x% of a planet by comparing the pixel with x.
"""

import sys
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1])
TEX = ROOT / "public/textures"
DATA = ROOT / "model/data"
W, H = 1440, 720


def cos_lat(h, w):
    lat = np.radians(90 - (np.arange(h) + 0.5) * 180 / h)
    return np.repeat(np.cos(lat)[:, None], w, 1)


def fill_gaps(a, good):
    """Smoothly bridge holes in the radar coverage."""
    out = np.where(good, a, np.nan)
    best = np.full(a.shape, a[good].mean())
    for s in (80, 40, 20, 10, 5, 2.5):
        mode = ("nearest", "wrap")
        wt = gaussian_filter(good.astype(float), s, mode=mode)
        val = gaussian_filter(np.where(good, a, 0), s, mode=mode) / np.maximum(wt, 1e-9)
        best = np.where(wt > 0.02, val, best)
    return np.where(good, out, best)


def rank_by_area(a):
    w = cos_lat(*a.shape).ravel()
    order = np.argsort(a.ravel(), kind="stable")
    r = np.empty(order.size)
    r[order] = np.cumsum(w[order]) / w.sum()
    return r.reshape(a.shape)


def resize(a, w, h):
    return np.array(Image.fromarray(a.astype(np.float32)).resize((w, h), Image.BICUBIC))


def save(name, a, q=88):
    Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).save(TEX / name, quality=q)


def save_heights(name, a):
    Image.fromarray(np.uint16(np.round(a + 32768))).save(DATA / name)


def venus():
    t = tifffile.imread(SRC / "venus_topo.tif")
    good = t > -32768
    block = lambda x: x.reshape(1024, 4, 2048, 4).sum((1, 3))
    n = block(good.astype(float))
    small = block(np.where(good, t, 0).astype(float)) / np.maximum(n, 1)
    ok = n >= 8
    print("Venus: measured share of the surface", round(float((ok * cos_lat(1024, 2048)).sum() / cos_lat(1024, 2048).sum()), 3))
    h = fill_gaps(small, ok)
    save_heights("venus_height.png", resize(h, W, H))
    r = rank_by_area(h)
    save("venus-height.jpg", r)
    # colour: basalt plains to pale highlands, grained by the relief itself
    grain = h - gaussian_filter(h, 6, mode=("nearest", "wrap"))
    grain = np.clip(grain / (3 * np.std(grain)), -1, 1)
    lo, mid, hi = (np.array(c) / 255 for c in ((92, 66, 48), (150, 112, 80), (214, 184, 146)))
    x = np.clip((h + 900) / 5200, 0, 1)[..., None]
    c = np.where(x < 0.4, lo + (mid - lo) * x / 0.4, mid + (hi - mid) * (x - 0.4) / 0.6)
    save("venus-colour.jpg", c * (1 + 0.28 * grain[..., None]), 85)


def mars():
    m = np.fromfile(SRC / "mola4.img", ">i2").reshape(H, W).astype(float)
    m = np.roll(m, W // 2, 1)
    save_heights("mars_height.png", m)
    save("mars-height.jpg", rank_by_area(np.clip(zoom(m, (1024 / H, 2048 / W), order=3, mode="grid-wrap"), m.min(), m.max())))
    Image.open(SRC / "2k_mars.jpg").save(TEX / "mars-colour.jpg", quality=84)


def others():
    m = Image.open(SRC / "2k_mercury.jpg")
    m.save(TEX / "mercury-colour.jpg", quality=80)
    m.convert("L").resize((1024, 512), Image.LANCZOS).save(TEX / "mercury-height.jpg", quality=80)
    Image.open(SRC / "earth-blue-marble.jpg").convert("RGB").resize((2048, 1024), Image.LANCZOS).save(TEX / "earth-colour.jpg", quality=82)
    Image.open(SRC / "earth-topology.png").convert("L").resize((1024, 512), Image.LANCZOS).save(TEX / "earth-height.jpg", quality=82)


if __name__ == "__main__":
    TEX.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    venus()
    mars()
    others()
