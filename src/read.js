// Reading the maps: which place is this, how much is here, and how does it compare. No drawing, no page.

const RAD = Math.PI / 180;

// A picture (one byte a pixel) to a 360 x 180 grid of means, one cell a degree. null = NASA has no reading.
export function toGrid(px, w, h, mask, mw, mh, real) {
  const grid = new Array(360 * 180).fill(null);
  const table = Float64Array.from({ length: 256 }, (_, i) => real(i / 255));
  for (let r = 0; r < 180; r++) {
    for (let c = 0; c < 360; c++) {
      let sum = 0, n = 0, all = 0;
      for (let y = Math.floor((r * h) / 180); y < ((r + 1) * h) / 180; y++) {
        const my = Math.min(mh - 1, Math.floor(((y + 0.5) * mh) / h));
        for (let x = Math.floor((c * w) / 360); x < ((c + 1) * w) / 360; x++) {
          all++;
          if (mask[my * mw + Math.min(mw - 1, Math.floor(((x + 0.5) * mw) / w))] < 128) continue;
          sum += table[px[y * w + x]];
          n++;
        }
      }
      if (n >= all / 4) grid[r * 360 + c] = sum / n;
    }
  }
  return grid;
}

export const cellOf = (lon, lat) =>
  Math.min(179, Math.max(0, Math.floor(90 - lat))) * 360 + ((Math.floor(lon + 180) % 360) + 360) % 360;

// 0..1: the share of the map, by area, that has less than this cell.
export function rankOf(grid, cell) {
  let less = 0, all = 0;
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === null) continue;
    const a = Math.cos((89.5 - Math.floor(i / 360)) * RAD);
    all += a;
    if (grid[i] < grid[cell]) less += a;
  }
  return less / all;
}

export function km(lon1, lat1, lon2, lat2) {
  const s = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 +
    Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

// Even-odd test. Rings are flat [lon, lat, ...] in hundredths of a degree and may run past 180.
export function countryAt(countries, lon, lat) {
  const y = lat * 100;
  for (const c of countries) {
    let inside = false;
    for (const x of [lon * 100, lon * 100 - 36000, lon * 100 + 36000]) {
      for (const r of c.r) {
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          if (r[i + 1] > y !== r[j + 1] > y && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
        }
      }
    }
    if (inside) return c.n;
  }
  return null;
}

// A name a person would use for this point.
export function nameOf(countries, cities, lon, lat) {
  const country = countryAt(countries, lon, lat);
  let best = null, d = Infinity;
  for (const c of cities) {
    if (country && c[4] !== country && !c[4].includes(country)) continue;
    const k = km(lon, lat, c[1], c[2]);
    if (k < d) { d = k; best = c; }
  }
  const far = `${(Math.round(d / 50) * 50).toLocaleString("en")} km from ${best?.[0]}`;
  if (country) return d < 40 ? `${best[0]}, ${country}` : d < 300 ? `Near ${best[0]}, ${country}` : country;
  return d < 40 ? `${best[0]}, ${best[4]}` : `At sea, ${far}`;
}

// The point halfway between two places, and how far apart they are as an angle in radians.
export function between(a, b) {
  const xyz = (p) => [Math.cos(p.lat * RAD) * Math.cos(p.lon * RAD), Math.cos(p.lat * RAD) * Math.sin(p.lon * RAD), Math.sin(p.lat * RAD)];
  const [x, y, z] = xyz(a).map((v, i) => v + xyz(b)[i]);
  return { lon: Math.atan2(y, x) / RAD, lat: Math.atan2(z, Math.hypot(x, y)) / RAD, angle: km(a.lon, a.lat, b.lon, b.lat) / 6371 };
}

// The place on Earth with the Sun straight overhead (the Astronomical Almanac's short formula, good to 0.1 degree or so).
export function sunAt(date) {
  const d = date / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, tilt = 23.439 * RAD;
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const lon = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l)) / RAD - (18.697374558 + 24.06570982441908 * d) * 15;
  return { lon: ((((lon + 180) % 360) + 360) % 360) - 180, lat: Math.asin(Math.sin(tilt) * Math.sin(l)) / RAD };
}
