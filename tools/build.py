"""Turn NASA's coloured pictures back into plain numbers, one grey picture per map (black 0, white 255).

    py -3 tools/build.py [lights air sea lightning dust elnino geo]     (no names = everything)

Every map is a flat world map: 180 W at the left edge, 90 N at the top. `*-mask.webp` is white where
NASA has a reading. src/topics.js says what 0 and 255 mean for each topic.
Inputs in tools/raw (not in git): maps/ = the pictures of the Hearth project, bm8k.jpg = NASA Blue Marble,
countries-50m.json = world-atlas, places.geojson = Natural Earth. City lights and El Nino read NASA's films themselves;
the sea downloads NASA's daily maps into sst/ by itself.
"""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from functools import cache
from pathlib import Path
from urllib.request import urlopen

import cv2
import numpy as np

HERE = Path(__file__).parent
RAW, OUT = HERE / "raw", HERE.parent / "public" / "data"
LIGHTS = Path("D:/EarthJukebox/resources/01_NightLights/nightlights_flat_series_and_change_wZooms_13_EIC_2160p30_h265.mp4")
FILM = Path("D:/EarthJukebox/push-ej/data/eic/09_SST_Anomaly")
GIBS = ("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&SRS=EPSG:4326"
        "&LAYERS=GHRSST_L4_MUR_Sea_Surface_Temperature&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024&FORMAT=image/png&TIME=")


def load(name):
    """One of the maps as float R, G, B."""
    a = cv2.imread(str(RAW / "maps" / f"{name}.webp")).astype(np.float32)
    return a[..., 2], a[..., 1], a[..., 0]


def save(name, v, width=2048, q=86):
    OUT.mkdir(parents=True, exist_ok=True)
    a = np.rint(np.clip(v, 0, 1) * 255).astype(np.uint8)
    if a.shape[1] != width:
        a = cv2.resize(a, (width, width // 2), interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(OUT / f"{name}.webp"), a, [cv2.IMWRITE_WEBP_QUALITY, q])


def wrap_blur(a, sigma):
    """Gaussian blur that joins the left and right edges of the map."""
    p = int(sigma * 4) + 1
    return cv2.GaussianBlur(np.pad(a, ((0, 0), (p, p)), mode="wrap"), (0, 0), sigma)[:, p:-p]


def fill(v, ok, sigma):
    """Fill the gaps from their neighbours, so that a gap never pulls its edges towards zero."""
    out = np.where(ok, v, np.nan)
    while np.isnan(out).any() and sigma < 400:
        w = wrap_blur(ok.astype(np.float32), sigma)
        near = wrap_blur(np.where(ok, v, 0).astype(np.float32), sigma) / np.maximum(w, 1e-6)
        out = np.where(np.isnan(out) & (w > 0.02), near, out)
        sigma *= 3
    return np.nan_to_num(out)


def area(h):
    return np.cos(np.radians(90 - (np.arange(h) + 0.5) * 180 / h))[:, None]


def land(w=2048):
    img = np.zeros((w // 2, w), np.uint8)
    for c in countries():
        for ring in c["r"]:
            pts = np.array(ring, float).reshape(-1, 2) / 100
            for turn in (-360, 0, 360):         # rings over the date line run past 180 degrees
                px = np.stack([(pts[:, 0] + turn + 180) * w / 360, (90 - pts[:, 1]) * w / 360], 1)
                cv2.fillPoly(img, [np.rint(px).astype(np.int32)], 255)
    return img > 0


def lights():
    """Read NASA's 4K film. Its left half is one world, 3840 x 2160, with 168.65 W at the left edge."""
    cap = cv2.VideoCapture(str(LIGHTS))
    starts = (0, 15, 33, 51, 69, 86, 104, 122, 139, 157, 175, 193, 211)       # the frame where each year begins
    disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))
    first, i = None, 0
    for year, (a, b) in enumerate(zip(starts, starts[1:]), 2012):
        shots = []
        while i < b:
            i += 1
            good = cap.grab()
            assert good, f"the film ends at frame {i}"
            if a + 6 <= i <= a + 10:                                          # the middle of the year's stretch
                shots.append(cap.retrieve()[1][:, :3840])
        img = np.median(np.stack(shots), axis=0).astype(np.float32)
        img = np.roll(img, round((180 - 168.65) / 360 * 3840), axis=1)
        b_, g, r = img[..., 0], img[..., 1], img[..., 2]
        lum = 0.299 * r + 0.587 * g + 0.114 * b_
        # City lights are small and bright; deserts and ice change slowly, so subtract the local background.
        extra = np.clip(lum - cv2.morphologyEx(lum, cv2.MORPH_OPEN, disc) - 6, 0, None)
        # Lamps are yellowish; snow and ice, which also shine at small scale, are grey. Judged area by area.
        warm = wrap_blur((r - b_) * extra, 8) / (wrap_blur(extra * lum, 8) + 1)
        v = np.clip(extra / 200, 0, 1) * np.clip((warm - 0.06) / 0.08, 0, 1)
        total = float((v * area(2160))[360:1800].sum())
        first = first or total
        print("lights", year, "total vs 2012:", round(total / first, 3))
        a_ = cv2.resize(np.sqrt(v), (3072, 1536), interpolation=cv2.INTER_AREA)
        save(f"lights-{year}", a_, 3072)
    ok = land()
    ok[853:] = False                    # Antarctica: ice looks like light
    ok[:85] = False
    save("lights-mask", ok.astype(float))


def air():
    for kind in ("pm", "co"):           # cream or yellow -> orange -> brown or red -> dark
        r, g, _ = load(f"06_air_quality_{kind}")
        v = np.clip((1 - (0.6 * g + 0.4 * r) / 255) / 0.85, 0, 1).astype(np.float32)
        # NASA drew thin dark coastlines on the map: closing them would raise smoke, opening removes them.
        v = cv2.morphologyEx(v, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        v = wrap_blur(v, 1.5)
        print("air", kind, "min/median/99%/max", np.percentile(v, [0, 50, 99, 100]).round(3))
        save(f"air-{kind}", v)
    save("air-mask", np.ones((1024, 2048)), 256)


def sea_day(day):
    """One day of NASA/JPL's satellite sea temperatures (MUR), 0 to 32 degrees C. NaN on land and ice."""
    file = RAW / "sst" / f"{day}.png"
    if not file.exists():
        with urlopen(GIBS + day, timeout=120) as r:
            data = r.read()
        assert data.startswith(b"\x89PNG"), f"{day}: NASA's server sent an error, run this again"
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(data)
    a = cv2.imread(str(file), cv2.IMREAD_UNCHANGED).astype(np.int32)
    t = sea_key()[a[..., 2] << 16 | a[..., 1] << 8 | a[..., 0]]
    return np.where(a[..., 3] > 0, t, np.nan)


@cache
def sea_key():
    """NASA's own key: every colour is a step of 0.15 degrees."""
    file = RAW / "sst" / "key.xml"
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(urlopen("https://gibs.earthdata.nasa.gov/colormaps/v1.3/GHRSST_Sea_Surface_Temperature.xml", timeout=60).read())
    key = np.full(1 << 24, np.nan, np.float32)
    steps = file.read_text(encoding="utf-8").split('title="Sea Surface Temperature"')[1].split("</Entries>")[0]
    for r, g, b, lo, hi in re.findall(r'rgb="(\d+),(\d+),(\d+)"[^>]*? value="\[([^,]*),([^)]*)\)"', steps):
        ends = [float(x) for x in (lo, hi) if "INF" not in x]
        key[int(r) << 16 | int(g) << 8 | int(b)] = sum(ends) / len(ends)
    return key


def sea():
    """Five years, each month the mean of three days."""
    names = [f"{y}-{m:02d}" for y in range(2022, 2027) for m in range(1, 13)]
    # On 24 to 26 August 2025 NASA's map falls back to a blurred long-term average, so take the 22nd.
    days = lambda n: [f"{n}-{d}" for d in ("05", "15", "22" if n == "2025-08" else "25")]

    def month(n):
        a = np.stack([sea_day(d) for d in days(n)])
        seen = np.isfinite(a).sum(0)
        return np.where(seen > 1, np.nansum(a, 0) / np.maximum(seen, 1), np.nan).astype(np.float32)

    sea_key()
    with ThreadPoolExecutor(4) as pool:
        temps = list(pool.map(month, names))
        ok = (sum(np.isfinite(t).astype(np.uint8) for t in temps) >= 30) & ~land()     # open water at least half the time

        def write(n, t):
            t = np.where(ok & np.isnan(t), 0, t)                     # frozen over this month
            small = lambda x: cv2.resize(x.astype(np.float32), (1024, 512), interpolation=cv2.INTER_AREA)
            w = small(ok)
            save(f"sea-{n}", fill(small(np.where(ok, t, 0)) / np.maximum(w, 1e-6), w > 0.01, 3) / 32, 1024)
            return round(float((np.where(ok, t, 0) * area(1024)).sum() / (ok * area(1024)).sum()), 2)

        print("sea means", dict(zip(names, pool.map(write, names, temps))))
    save("sea-mask", ok.astype(float))


def lightning():
    total = 0
    for i in range(1, 15):
        r, g, b = load(f"07_lightning_part-{i:02d}")
        total = total + np.clip(((r + g) / 2 - b - 25) / 150, 0, 1)
    v = wrap_blur(total.astype(np.float32), 5)
    v = v / np.percentile(v, 99.9)
    lat = 90 - (np.arange(1024) + 0.5) * 180 / 1024
    ok = np.repeat((np.abs(lat) < 54)[:, None], 2048, 1)
    for name, la, lo in (("Kinshasa", -4.3, 15.3), ("Lake Maracaibo", 9.7, -71.5), ("Kisangani", 0.5, 25.2), ("Dhaka", 23.8, 90.4),
                         ("Miami", 25.8, -80.2), ("Ulaanbaatar", 47.9, 106.9), ("mid Pacific", -20, -120), ("Sahara", 24, 10)):
        print("lightning", name, round(float(v[int((90 - la) / 180 * 1024), int((lo + 180) / 360 * 2048)]), 3))
    y, x = np.unravel_index(np.argmax(v * ok), v.shape)
    print("lightning max at", 90 - y * 180 / 1024, x * 360 / 2048 - 180)
    save("lightning-all", np.sqrt(np.clip(v, 0, 1)), 1024)
    save("lightning-mask", ok.astype(float), 1024)


def dust():
    solid = land()
    near = cv2.dilate(solid.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    rule = {"black-carbon": lambda r, g, b: r - (g + b) / 2, "dust": lambda r, g, b: (r + b) / 2 - g,
            "sulfate": lambda r, g, b: g - np.maximum(r, b), "sea-salt": lambda r, g, b: (r + g + b) / 3}
    for k, f in rule.items():
        v = f(*load(f"03_aerosols_{k}"))
        base = np.percentile(v, 50) if k != "sea-salt" else np.percentile(v[~solid], 5)
        v = np.clip(v - base - 6, 0, None)
        if k == "sea-salt":
            v[near] = 0                                              # NASA's grey land would read as salt
        v = wrap_blur(v.astype(np.float32), 1.2)
        v /= np.percentile(v, 99.95)
        y, x = np.unravel_index(np.argmax(wrap_blur(v, 15)), v.shape)
        print("dust", k, "thickest near", round(90 - y * 180 / 1024), round(x * 360 / 2048 - 180))
        save(f"dust-{k}", np.sqrt(np.clip(v, 0, 1)))
    lat = 90 - (np.arange(1024) + 0.5) * 180 / 1024
    save("dust-mask", np.repeat(((lat > -60) & (lat < 74))[:, None], 2048, 1).astype(float), 1024)   # polar ice is not dust


def elnino():
    """Read NASA's film day by day and average each month (SVS 5176: day 0 is 18 May 2024)."""
    sys.path.insert(0, "D:/EarthJukebox/push-ej/backend")
    from eic.pipeline.tracks.sst_anomaly import H, W, bar_colours, box_mean, lookup_table, read_day
    _, lab, values = bar_colours(cv2.imread(str(FILM / "colorbar.jpg")), (129, 248, 896, 263), -4, 4)
    lut = lookup_table(lab, values, 14)
    start = date(2024, 5, 18)
    cap = cv2.VideoCapture(str(next(FILM.glob("*.mp4"))))
    i = (date(2025, 1, 1) - start).days
    cap.set(cv2.CAP_PROP_POS_FRAMES, i)
    months, acc = {}, {}
    while True:
        good, frame = cap.read()
        if not good:
            break
        d = start + timedelta(days=i)
        i += 1
        if d.day % 2 == 0:              # every second day is plenty for a monthly mean
            continue
        _, v = read_day(frame, lut, (0, 0.895, 0.148, 1.0))
        m = acc.setdefault(f"{d.year}-{d.month:02d}", [np.zeros((H, W)), np.zeros((H, W)), 0])
        m[0] += np.nan_to_num(v)
        m[1] += np.isfinite(v)
        m[2] += 1
    box, seen = {}, None
    for name, (s, n, days) in acc.items():
        ok = n >= days / 2
        t = np.where(ok, s / np.maximum(n, 1), np.nan)
        box[name] = [days, box_mean(t, ((-5, 5), (-170, -120)))]
        seen = ok if seen is None else seen & ok
        save(f"elnino-{name}", (fill(np.nan_to_num(t), ok, 4) + 4) / 8, 1024)
    save("elnino-mask", seen.astype(float), 1440)
    print("elnino days read, degrees in the El Nino box:", box)


_countries = None


def countries():
    """world-atlas TopoJSON to [{n: name, r: rings of lon, lat x 100, c: label point, a: size}]."""
    global _countries
    if _countries:
        return _countries
    topo = json.loads((RAW / "countries-50m.json").read_text(encoding="utf-8"))
    (sx, sy), (tx, ty) = topo["transform"]["scale"], topo["transform"]["translate"]
    arcs = [np.cumsum(np.array(a), axis=0) * (sx, sy) + (tx, ty) for a in topo["arcs"]]
    out = []
    for g in topo["objects"]["countries"]["geometries"]:
        polys = g.get("arcs", [])
        polys = [polys] if g["type"] == "Polygon" else polys
        rings, best = [], (0, None)
        for poly in polys:
            for h, ids in enumerate(poly):
                pts = np.concatenate([(arcs[k] if k >= 0 else arcs[~k][::-1])[(1 if j else 0):] for j, k in enumerate(ids)])
                pts[:, 0] = np.unwrap(pts[:, 0], period=360)     # no jump from 180 to -180
                if abs(pts[-1, 0] - pts[0, 0]) > 180:            # Antarctica goes right round: close it over the pole
                    pts = np.vstack([pts, [pts[-1, 0], -90], [pts[0, 0], -90], pts[0]])
                x, y = pts[:-1].T
                x2, y2 = pts[1:].T
                cross = x * y2 - x2 * y
                A = cross.sum() / 2
                if h == 0 and abs(A) > best[0]:
                    best = (abs(A), [((x + x2) * cross).sum() / (6 * A), ((y + y2) * cross).sum() / (6 * A)])
                rings.append(np.rint(pts * 100).astype(int).ravel().tolist())
        if best[1]:
            la = best[1][1]
            out.append({"n": g["properties"]["name"], "r": rings, "c": [round(float(c), 2) for c in best[1]],
                        "a": round(float(best[0] * np.cos(np.radians(la))), 1)})
    _countries = out
    return out


def geo():
    OUT.mkdir(parents=True, exist_ok=True)
    dump = lambda name, d: (OUT / name).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    dump("countries.json", countries())
    cities = [[p["name"], round(p["longitude"], 2), round(p["latitude"], 2), p["scalerank"], p["adm0name"], p["pop_max"]]
              for p in (f["properties"] for f in json.loads((RAW / "places.geojson").read_text(encoding="utf-8"))["features"])]
    cities.sort(key=lambda c: (c[3], -c[5]))
    dump("cities.json", cities)
    bm = cv2.imread(str(RAW / "bm8k.jpg"))
    cv2.imwrite(str(OUT / "earth-8k.jpg"), bm, [cv2.IMWRITE_JPEG_QUALITY, 82])
    cv2.imwrite(str(OUT / "earth-4k.jpg"), cv2.resize(bm, (4096, 2048), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 82])
    print("geo", len(countries()), "countries", len(cities), "cities", bm.shape)


if __name__ == "__main__":
    for step in sys.argv[1:] or ["geo", "lights", "air", "sea", "lightning", "dust", "elnino"]:
        globals()[step]()
