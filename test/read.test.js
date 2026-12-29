import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { between, cellOf, countryAt, km, nameOf, rankOf, sunAt, toGrid } from "../src/read.js";
import { film, topics } from "../src/topics.js";

const load = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const countries = load("countries.json"), cities = load("cities.json");

test("a picture becomes one mean a degree, and unread places stay empty", () => {
  const w = 720, h = 360, px = new Uint8Array(w * h).fill(51), mask = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { px[y * w + x] = x ? 255 : 0; mask[y * w + x + 2] = 0; }
  const g = toGrid(px, w, h, mask, w, h, (v) => v * 10);
  assert.equal(g[0], 5);
  assert.equal(g[1], null);
  assert.ok(Math.abs(g[2] - 2) < 1e-9);
  assert.equal(rankOf(g, 2), 0);
  assert.ok(rankOf(g, 0) > 0.999);
});

test("cells: edges and the date line", () => {
  assert.equal(cellOf(-180, 90), 0);
  assert.equal(cellOf(180, 90), 0);
  assert.equal(cellOf(179.9, -90), 360 * 180 - 1);
});

test("places get the name a person would use", () => {
  assert.equal(countryAt(countries, 106.9, 47.9), "Mongolia");
  assert.equal(countryAt(countries, 178, -17.8), "Fiji");
  assert.equal(countryAt(countries, -175, 66.5), "Russia");      // Russia past the date line
  assert.equal(countryAt(countries, 0, -89), "Antarctica");
  assert.equal(countryAt(countries, -30, 0), null);
  assert.equal(nameOf(countries, cities, 106.9, 47.9), "Ulaanbaatar, Mongolia");
  assert.match(nameOf(countries, cities, -30, 0), /^At sea, [\d,]+ km from /);
  assert.ok(Math.abs(km(0, 0, 0, 90) - 10007) < 10);
});

test("every map the topics name exists, and every stop points at a real frame", () => {
  for (const t of topics) {
    for (const f of [t.mask, ...t.frames.map((x) => x.file)]) assert.ok(existsSync(new URL(`../public/data/${f}.webp`, import.meta.url)), f);
    for (const s of t.stops) assert.ok(t.frames[s.frame], `${t.id}: ${s.title}`);
    assert.ok(t.frames[t.start]);
  }
});

test("the Sun stands where it should", () => {
  const june = sunAt(Date.UTC(2026, 5, 21, 12)), dec = sunAt(Date.UTC(2026, 11, 21, 18));
  assert.ok(Math.abs(june.lon) < 1 && Math.abs(june.lat - 23.4) < 0.1, JSON.stringify(june));
  assert.ok(Math.abs(dec.lon + 90) < 1 && Math.abs(dec.lat + 23.4) < 0.1, JSON.stringify(dec));
});

test("halfway, also over the date line", () => {
  const m = between({ lon: 170, lat: 0 }, { lon: -170, lat: 0 });
  assert.ok(Math.abs(Math.abs(m.lon) - 180) < 1e-6 && Math.abs(m.angle - 0.349) < 0.001);
});

test("the film and then-and-now point at things that exist", () => {
  for (const [id, n] of film) assert.ok(topics.find((t) => t.id === id).stops[n], `${id} ${n}`);
  for (const t of topics) if (t.split) for (const f of t.split) assert.ok(t.frames[f]);
});
