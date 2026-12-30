import { Globe, rampTexture, texture } from "./globe.js";
import { between, cellOf, nameOf, rankOf, sunAt, toGrid } from "./read.js";
import { film, topics } from "./topics.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

// ---- maps -------------------------------------------------------------------------------------
const once = (make) => {
  const kept = new Map();
  return (key) => {
    if (!kept.has(key)) kept.set(key, make(key).catch((e) => { kept.delete(key); throw e; }));   // a failed download can be tried again
    return kept.get(key);
  };
};
async function get(path) {
  const r = await fetch(`data/${path}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r;
}
const picture = async (path) => createImageBitmap(await (await get(path)).blob(), { colorSpaceConversion: "none" });

const map = once(async (file) => {
  const img = await picture(`${file}.webp`);
  const g = new OffscreenCanvas(img.width, img.height).getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const rgba = g.getImageData(0, 0, img.width, img.height).data, px = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < px.length; i++) px[i] = rgba[i * 4];
  return { px, w: img.width, h: img.height, tex: texture(px, img.width, img.height) };
});

const realOf = (t) => t.real ?? ((v) => v ** (t.gamma ?? 1));
const grids = new Map();
function gridOf(t, file, m, mask) {
  if (!grids.has(file)) grids.set(file, toGrid(m.px, m.w, m.h, mask.px, mask.w, mask.h, realOf(t)));
  return grids.get(file);
}

for (const t of topics) {
  const c = el("canvas", { width: 256, height: 1 }), g = c.getContext("2d"), fade = g.createLinearGradient(0, 0, 256, 0);
  t.ramp.forEach((x, i) => fade.addColorStop(i / (t.ramp.length - 1), x));
  g.fillStyle = fade;
  g.fillRect(0, 0, 256, 1);
  t.colours = g.getImageData(0, 0, 256, 1).data;
  t.canvas = c;
}

// ---- state ------------------------------------------------------------------------------------
let globe = null, countries = [], cities = [];
let topic = topics[0], frame = topic.start, place = null, other = null, stop = -1, playing = 0, asked = 0, halves = false;
const by = (id) => topics.find((t) => t.id === id);

async function lookOf(t, i) {
  const [m, mask] = await Promise.all([map(t.frames[i].file), map(t.mask)]);
  t.rampTex ??= rampTexture(t.canvas);
  return {
    tex: m.tex, mask: mask.tex, ramp: t.rampTex, two: t.twoSided, tall: t.tall ?? 0.075,
    clear: [...(t.clear ?? [0, 0.01]), t.solid ? 1 : 0, t.night ? 1 : 0],
  };
}

async function showFrame(i, ms = 700) {
  const t = topic, ticket = ++asked;
  frame = i;
  drawControls();
  try {
    const look = await lookOf(t, i);
    if (ticket !== asked) return;
    if (globe) $("wait").hidden = true;
    globe?.show(look, ms);
    drawReading();
  } catch (e) {
    if (ticket !== asked) return;
    console.error(e);
    $("wait").textContent = "This map did not load. Check your connection, then choose it again.";
    $("wait").hidden = false;
  }
}

function openTopic(t, at = t.start) {
  pause();
  joinHalves();
  topic = t;
  stop = -1;
  document.documentElement.style.setProperty("--a", t.ramp.at(-2));
  $("question").textContent = t.question;
  $("answer").textContent = t.answer;
  $("ramp").style.background = `linear-gradient(90deg, ${t.ramp.join(",")})`;
  $("ramp").classList.toggle("two", !!t.twoSided);
  $("ends").replaceChildren(...t.ends.map((x) => el("span", { textContent: x })));
  $("rule").textContent = t.twoSided ? "Ridges stick out where it is too warm. Dips sink in where it is too cool." : "Taller and brighter always means more.";
  $("care").textContent = t.care;
  Object.assign($("source"), { textContent: t.source.name, href: t.source.url });

  $("kinds").hidden = $("kind-text").hidden = !!t.time || t.frames.length < 2;
  $("kinds").replaceChildren(...(t.time ? [] : t.frames.map((f, i) => el("button", { type: "button", textContent: f.label, onclick: () => { closeStop(); showFrame(i); } }))));
  $("time").hidden = !t.time;
  $("frame").max = t.frames.length - 1;

  $("stops").replaceChildren(...t.stops.map((s, i) => el("div", {},
    el("button", { type: "button", textContent: s.title, onclick: () => openStop(i) }), el("p", { textContent: s.text }))));
  drawStops();
  [...$("topics").children].forEach((b, i) => b.setAttribute("aria-pressed", topics[i] === t));
  globe?.fly(...t.home, 1700);
  showFrame(at, 1500);
  if (t.time) loadRest(t).catch(() => {});
}

// The other months or years, so that play and the bars are ready. One at a time: a map somebody asks for must not wait behind 60 others.
async function loadRest(t) {
  for (const f of t.frames) {
    if (topic !== t) return;
    await map(f.file);
  }
  if (topic === t) drawReading();
}

function openStop(i) {
  pause();
  joinHalves();
  stop = stop === i ? -1 : i;
  drawStops();
  if (stop < 0) return;
  $("stops").children[stop].scrollIntoView({ block: "nearest", behavior: "smooth" });
  const { at, frame: f } = topic.stops[i];
  place = { lon: at[0], lat: at[1] };
  other = null;
  pin();
  globe?.fly(...at);
  showFrame(f, 1400);
}
const closeStop = () => { stop = -1; drawStops(); };

function readPlace(lon, lat, name) {
  place = { lon, lat, name };
  other = null;
  closeStop();
  pin();
  drawReading();
}
function pin() {
  if (!globe) return;
  globe.pins = !place ? [] : other ? [{ ...place, mark: "A" }, { ...other, mark: "B" }] : [place];
  globe.wake();
}

// ---- drawing ----------------------------------------------------------------------------------
function drawStops() {
  [...$("stops").children].forEach((d, i) => {
    d.firstChild.setAttribute("aria-expanded", i === stop);
    d.lastChild.hidden = i !== stop;
  });
}

function drawControls() {
  const f = topic.frames[frame];
  $("frame").value = frame;
  $("frame").setAttribute("aria-valuetext", f.label);
  $("when").textContent = f.label;
  $("kind-text").textContent = f.text ?? "";
  [...$("kinds").children].forEach((b, i) => b.setAttribute("aria-pressed", i === frame));
  [...$("bars").children].forEach((b, i) => b.classList.toggle("now", i === frame));
}

// Everything the page can say about a place on one map.
async function readAt(t, i, p) {
  const used = t.time ? t.frames : [t.frames[i]];
  const [mask, ...maps] = await Promise.all([map(t.mask), ...used.map((f) => map(f.file))]);
  const cell = cellOf(p.lon, p.lat), all = maps.map((m, k) => gridOf(t, used[k].file, m, mask)[cell]), value = t.time ? all[i] : all[0];
  p.name ??= nameOf(countries, cities, p.lon, p.lat);
  if (value === null) return { value, all, text: "No reading here.", nth: null };
  const r = t.rank ? rankOf(gridOf(t, t.frames[i].file), cell) : null;
  // Ranking a place that has none of it would only confuse.
  return { value, all, text: t.say(value, all, r), nth: t.rank && value >= (t.least ?? 0) ? Math.min(100, Math.max(1, Math.ceil(r * 100))) : null };
}

const lineUp = (t, ...nths) => [
  el("div", { className: "line", ariaHidden: "true" }, ...Array.from({ length: 100 }, (_, k) => el("i", { className: nths.includes(k + 1) ? "me" : "" }))),
  el("div", { className: "ends", ariaHidden: "true" }, el("span", { textContent: t.rank[0] }), el("span", { textContent: t.rank[1] })),
];
const key = (textContent, onclick) => el("button", { type: "button", className: "press", textContent, onclick });

let reading = 0;
async function drawReading() {
  if (!place) return;
  const t = topic, i = frame, ticket = ++reading, p = place, q = other;
  const [a, b] = await Promise.all([readAt(t, i, p), q && readAt(t, i, q)]).catch(() => []);
  if (!a || ticket !== reading) return;
  const out = [];
  if (q) {
    for (const [mark, at, r] of [["A", p, a], ["B", q, b]]) out.push(el("p", { className: "pair" }, el("b", { textContent: mark }), el("strong", { textContent: at.name }), el("br"), r.text));
    if (a.nth && b.nth) {
      const [hi, lo] = a.nth >= b.nth ? [p, q] : [q, p];
      out.push(...lineUp(t, a.nth, b.nth), el("p", { className: "rank", textContent: a.nth === b.nth ? `Out of 100 ${t.over}, both are number ${a.nth}.`
        : `Out of 100 ${t.over}, from ${t.rank[0]} to ${t.rank[1]}, ${hi.name} is number ${Math.max(a.nth, b.nth)} and ${lo.name} is number ${Math.min(a.nth, b.nth)}.` }));
    }
  } else {
    out.push(el("h3", { textContent: p.name }), el("p", { className: "verdict", textContent: a.text }));
    if (a.value === null) out.push(el("p", { className: "rank", textContent: t.none }));
    if (a.nth) out.push(...lineUp(t, a.nth), el("p", { className: "rank", textContent: `Line up 100 ${t.over} from ${t.rank[0]} to ${t.rank[1]}: this one is number ${a.nth}.` }));
  }
  if (a.value !== null || b) out.push(el("p", { className: "fine", textContent: `${t.time || t.frames.length > 1 ? t.frames[i].label + ". " : ""}Average over an area about 100 km across.` }));
  out.push(el("div", { className: "do" },
    key("Every map here", everyMap), q ? key("Stop comparing", () => { other = null; pin(); drawReading(); }) : key("Compare", askOther), key("Save picture", savePicture), key("Copy link", copyLink)));
  $("reading").replaceChildren(...out);
  $("reading").dataset.text = a.text;

  // This place through time, one bar a frame, standing over the slider.
  if (!t.time || a.value === null) return $("bars").replaceChildren();
  const known = a.all.map((v) => v ?? 0), hi = Math.max(...known, t.twoSided ? 1 : 0), lo = Math.min(...known, 0), span = hi - lo || 1;
  $("bars").replaceChildren(...known.map((v, k) => {
    const bar = el("i", { className: k === i ? "now" : "" });
    bar.style.setProperty("--t", `${((hi - Math.max(v, 0)) / span) * 100}%`);
    bar.style.setProperty("--h", `${(Math.abs(v) / span) * 100}%`);
    return bar;
  }));
}

async function paintBall(t, ball) {
  const [m, mask] = await Promise.all([map(t.frames[t.start].file), map(t.mask)]);
  const W = 232, H = 116, c = el("canvas", { width: W, height: H }), g = c.getContext("2d"), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = (p) => p.px[Math.floor(((y + 0.5) * p.h) / H) * p.w + Math.floor(((x + 0.5) * p.w) / W)];
    const v = at(m), k = (y * W + x) * 4, on = at(mask) > 127;
    for (let j = 0; j < 3; j++) img.data[k + j] = on ? t.colours[v * 4 + j] : [38, 58, 72][j];
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  ball.style.backgroundImage = `url(${c.toDataURL()})`;
}

// ---- controls ---------------------------------------------------------------------------------
function pause() {
  clearInterval(playing);
  playing = 0;
  $("play").classList.remove("on");
  $("play").setAttribute("aria-label", "Play through time");
}
$("play").onclick = () => {
  if (playing) return pause();
  closeStop();
  $("play").classList.add("on");
  $("play").setAttribute("aria-label", "Pause");
  let loading = false;
  const go = async (i) => { loading = true; await showFrame(i, 600); loading = false; };
  playing = setInterval(() => {
    if (loading) return;                                       // slow connection: wait for the map, do not run ahead of it
    if (frame === topic.frames.length - 1) pause(); else go(frame + 1);
  }, 800);
  go(frame >= topic.frames.length - 2 ? 0 : frame + 1);        // near the end: tell the whole story again
};
$("frame").oninput = (e) => { pause(); closeStop(); showFrame(+e.target.value, 250); };
$("in").onclick = () => globe?.zoom(0.62);
$("out").onclick = () => globe?.zoom(1 / 0.62);
$("home").onclick = () => globe?.fly(...topic.home);

const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
// A typed name to a place: { lon, lat, name, far }, far = a good distance to look from.
function find(text) {
  const q = plain(text.split(",")[0]);
  if (!q) return null;
  const starts = (n) => plain(n).startsWith(q);
  const city = cities.find((c) => plain(c[0]) === q), land = countries.find((c) => plain(c.n) === q);
  const hit = city ?? (land ? null : cities.find((c) => starts(c[0]))), area = land ?? (hit ? null : countries.find((c) => starts(c.n)));
  return hit ? { lon: hit[1], lat: hit[2], name: `${hit[0]}, ${hit[4]}`, far: 1.75 }
    : area ? { lon: area.c[0], lat: area.c[1], name: area.n, far: Math.min(2.8, 1.45 + Math.sqrt(area.a) / 45) } : null;
}
const unknown = "I don't know that one. Try the nearest bigger city, in English.";
$("search").onsubmit = (e) => {
  e.preventDefault();
  if (!$("find").value.trim()) return;
  const p = find($("find").value);
  $("miss").textContent = p ? "" : unknown;
  if (p) { readPlace(p.lon, p.lat, p.name); globe?.fly(p.lon, p.lat, p.far); }
};

// ---- things to do with a place ----------------------------------------------------------------
function flyToBoth(a, b, ms, back = 0) {
  const m = between(a, b);
  if (m.angle > 2) globe?.fly(b.lon, b.lat, 3, ms);        // on opposite sides of the Earth: show the second one
  else globe?.fly(m.lon, m.lat, Math.max(1.6, Math.min(4.5, 1.5 + m.angle * 2)) + back, ms);
}

function askOther() {
  const box = el("input", { autocomplete: "off", placeholder: "Beijing", ariaLabel: "Compare with" }), miss = el("p", { className: "miss", role: "alert" });
  box.setAttribute("list", "towns");
  const form = el("form", {}, el("div", { className: "row" }, box, el("button", { type: "submit", className: "press", textContent: "Compare" })), miss);
  form.onsubmit = (e) => {
    e.preventDefault();
    const p = find(box.value);
    if (!p) return void (miss.textContent = unknown);
    other = p;
    pin();
    flyToBoth(place, other);
    drawReading();
  };
  $("reading").querySelector(".do").replaceWith(form);
  box.focus();
}

async function everyMap() {
  const p = place;
  const rows = await Promise.all(topics.map(async (t) => {
    const i = t === topic ? frame : t.start, r = await readAt(t, i, p).catch(() => null);
    return r && r.value !== null && el("button", { type: "button", onclick: () => { openTopic(t, i); globe?.fly(p.lon, p.lat, 1.9); } }, el("b", { textContent: t.name }), r.text);
  }));
  if (p !== place) return;
  const found = rows.filter(Boolean);
  $("reading").replaceChildren(el("h3", { textContent: p.name }), el("p", { className: "verdict", textContent: `${found.length} of ${topics.length} maps know this place.` }),
    el("div", { className: "facts" }, ...found), el("div", { className: "do" }, key("Back", drawReading)));
}

function savePicture() {
  if (!globe) return;
  const c = globe.photo(), g = c.getContext("2d"), k = c.width / globe.canvas.clientWidth, w = c.width / k, h = c.height / k;
  g.scale(k, k);
  const shade = g.createLinearGradient(0, h - 200, 0, h);
  shade.addColorStop(0, "rgba(7,20,31,0)");
  shade.addColorStop(0.55, "rgba(7,20,31,.9)");
  g.fillStyle = shade;
  g.fillRect(0, h - 200, w, 200);
  g.fillStyle = "#fff";
  g.textAlign = "center";
  const write = (text, y, size, font) => { g.font = `${font.replace("SIZE", `${size}px`)}`; while (g.measureText(text).width > w - 30 && size > 9) g.font = font.replace("SIZE", `${--size}px`); g.fillText(text, w / 2, y); };
  write(other ? `${place.name} and ${other.name}` : place.name, h - 92, 17, '600 SIZE "Atkinson Hyperlegible Next", sans-serif');
  write(other ? topic.question : $("reading").dataset.text, h - 58, 28, '800 SIZE "Bricolage Grotesque", sans-serif');
  write(`${topic.name}, ${topic.frames[frame].label}. Data: NASA. Made with Plain Earth.`, h - 26, 14, '400 SIZE "Atkinson Hyperlegible Next", sans-serif');
  c.toBlob((blob) => {
    const a = el("a", { href: URL.createObjectURL(blob), download: `plain-earth-${topic.id}.png` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    say("Picture saved to your downloads.");
  });
}

async function copyLink() {
  const link = `${location.origin}${location.pathname}#${topic.id}/${frame}/${place.lon.toFixed(2)},${place.lat.toFixed(2)}`;
  try { await navigator.clipboard.writeText(link); say("Link copied. It opens this map at this place."); }
  catch { say(link); }                                       // no clipboard allowed: show it, to copy by hand
}

let quiet = 0;
function say(text, ms = 5000) {
  $("note").textContent = text;
  clearTimeout(quiet);
  if (ms) quiet = setTimeout(() => { $("note").textContent = ""; }, ms);
}

// ---- then and now -----------------------------------------------------------------------------
function joinHalves() {
  if (!halves) return;
  halves = false;
  globe.divide(-1);
  $("divider").hidden = true;
  $("split").setAttribute("aria-pressed", "false");
  $("time").hidden = !topic.time;
}
function moveDivider(x) {
  const at = Math.min(0.95, Math.max(0.05, x));
  $("divider").style.left = `${at * 100}%`;
  $("divider").setAttribute("aria-valuenow", Math.round(at * 100));
  globe.divide(at);
}
$("split").onclick = async () => {
  if (!globe) return;
  if (halves) { joinHalves(); return showFrame(frame, 300); }
  if (!topic.split) openTopic(by("lights"));                  // this map has only one moment
  const t = topic, [a, b] = t.split, ticket = ++asked;
  pause();
  closeStop();
  const looks = await Promise.all([lookOf(t, a), lookOf(t, b)]).catch(() => null);
  if (ticket !== asked) return;
  if (!looks) return say("These maps did not load. Check your connection and try again.");
  frame = b;
  halves = true;
  drawControls();
  drawReading();
  globe.split(...looks);
  $("then").textContent = t.frames[a].label;
  $("now").textContent = t.frames[b].label;
  $("wait").hidden = $("time").hidden = true;
  $("divider").hidden = false;
  $("split").setAttribute("aria-pressed", "true");
  // Start on the middle of the globe, which stands a little right of the middle of the page.
  moveDivider(0.5 + globe.shift[0] / $("stage").clientWidth);
};
$("divider").onpointerdown = (e) => $("divider").setPointerCapture(e.pointerId);
$("divider").onpointermove = (e) => { if ($("divider").hasPointerCapture(e.pointerId)) moveDivider(e.clientX / $("stage").clientWidth); };
$("divider").onkeydown = (e) => {
  const step = { ArrowLeft: -0.03, ArrowRight: 0.03 }[e.key];
  if (step) { e.preventDefault(); moveDivider($("divider").getAttribute("aria-valuenow") / 100 + step); }
};

// ---- day and night ----------------------------------------------------------------------------
let clock = 0;
$("sun").onclick = () => {
  const on = !clock;
  clearInterval(clock);
  clock = on ? setInterval(() => globe?.sun(sunAt(Date.now())), 60000) : 0;
  $("sun").setAttribute("aria-pressed", on);
  if (!globe) return;
  globe.sun(on ? sunAt(Date.now()) : null);
  if (on) say("The dark side is where it is night at this very moment.");
  else say("", 1);
};

// ---- surprise me ------------------------------------------------------------------------------
$("lucky").onclick = () => {
  const all = topics.flatMap((t) => t.stops.map((_, i) => [t, i])).filter(([t, i]) => !(t === topic && i === stop));
  const [t, i] = all[Math.floor(Math.random() * all.length)];
  if (t !== topic) openTopic(t);
  stop = -1;
  openStop(i);
};

// ---- film and game: the globe takes the whole room ----------------------------------------------
let opener = null, closeBig = null;
function big(panel, from, onClose) {
  closeBig?.();
  joinHalves();
  pause();
  opener = from;
  closeBig = () => {
    closeBig = null;
    onClose();
    panel.hidden = true;
    document.body.classList.remove("big");
    settle();
    opener.focus();
  };
  document.body.classList.add("big");
  panel.hidden = false;
  settle();
}
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (closeBig) closeBig();
  else if (halves) $("split").click();
});

let scene = -1, cue = 0, voice = false;
function playScene(i) {
  clearTimeout(cue);
  window.speechSynthesis?.cancel();
  if (i >= film.length) { closeBig(); return say("Now find your own town.", 8000); }
  scene = i;
  const [id, n] = film[i], t = by(id), s = t.stops[n];
  if (t !== topic) openTopic(t);
  stop = -1;
  openStop(n);
  $("film-title").textContent = s.title;
  $("film-text").textContent = s.text;
  $("film-dots").replaceChildren(...film.map((_, k) => el("i", { className: k <= i ? "on" : "" })));
  const next = () => { if (scene === i && closeBig) playScene(i + 1); };
  if (voice && window.speechSynthesis) {
    const u = new SpeechSynthesisUtterance(`${s.title}. ${s.text}`);
    u.lang = "en";
    u.rate = 0.95;
    u.onend = () => { if (scene === i && voice) cue = setTimeout(next, 900); };
    speechSynthesis.speak(u);
    cue = setTimeout(next, 40000);                            // a voice that never reports back must not stop the film
  } else cue = setTimeout(next, 2500 + s.text.split(" ").length * 330);
}
$("watch").onclick = () => {
  scene = 0;
  big($("film"), $("watch"), () => { clearTimeout(cue); window.speechSynthesis?.cancel(); scene = -1; });
  playScene(0);
  $("film-next").focus();
};
$("film-next").onclick = () => playScene(scene + 1);
$("film-end").onclick = $("game-end").onclick = () => closeBig();
$("voice").onclick = () => { voice = !voice; $("voice").setAttribute("aria-pressed", voice); playScene(scene); };

const ROUNDS = 5, nothing = texture(new Uint8Array([0]), 1, 1, false);
let round = 0, points = 0, asking = 0;
async function askQuestion() {
  const kinds = topics.filter((t) => t.ask), t = kinds[(asking + Math.floor(Math.random() * 2)) % kinds.length], ticket = ++asking;
  if (t !== topic) openTopic(t);
  asked++;                                                   // the map would give the answer away: keep it off the globe
  closeStop();
  const i = t.start;
  $("score").textContent = `Question ${round + 1} of ${ROUNDS}. ${points} right so far.`;
  $("ask").textContent = t.ask;
  $("told").textContent = "";
  $("picks").replaceChildren();
  $("game-next").hidden = true;
  const known = cities.filter((c) => c[3] <= 1 || c[0] === "Ulaanbaatar").map((c) => ({ lon: c[1], lat: c[2], name: `${c[0]}, ${c[4]}`, short: c[0] }));
  let pair = null;
  try {
    const read = await Promise.all(known.map((p) => readAt(t, i, p)));
    const usable = known.map((p, k) => ({ ...p, nth: read[k].nth, value: read[k].value })).filter((p) => p.nth);
    // Two cities close enough to see together, and far enough apart in value for a fair question.
    for (let n = 0; n < 4000 && !pair; n++) {
      const [a, b] = [0, 1].map(() => usable[Math.floor(Math.random() * usable.length)]);
      if (a !== b && Math.max(a.value, b.value) > 1.6 * Math.min(a.value, b.value) && Math.abs(a.nth - b.nth) > 4 && between(a, b).angle < 1.3) pair = [a, b];
    }
  } catch { /* a map did not load: told below */ }
  if (ticket !== asking || !closeBig) return;
  if (!pair) return void ($("told").textContent = "The map for this question did not load. Close the game and try again.");
  // Bare Earth while you think; the map rises with the answer.
  asked++;
  globe?.show({ ...(await lookOf(t, i)), tall: 0, mask: nothing }, 500);
  [place, other] = pair;
  pin();
  flyToBoth(...pair, 1300, 0.8);                               // from further back: the question covers part of the view
  const win = pair[0].value > pair[1].value ? 0 : 1;
  $("picks").append(...pair.map((p, k) => el("button", { type: "button", textContent: `${"AB"[k]}: ${p.short}`, onclick: () => {
    if (k === win) points++;
    round++;
    [...$("picks").children].forEach((b, n) => { b.disabled = true; b.className = n === win ? "right" : n === k ? "wrong" : ""; });
    $("told").textContent = `${k === win ? "Right!" : "Not this time."} Out of 100 ${t.over}, from ${t.rank[0]} to ${t.rank[1]}, ${pair[win].short} is number ${pair[win].nth} and ${pair[1 - win].short} is number ${pair[1 - win].nth}.`;
    $("score").textContent = `Question ${round} of ${ROUNDS}. ${points} right so far.`;
    $("game-next").textContent = round === ROUNDS ? "See my score" : "Next question";
    $("game-next").hidden = false;
    $("game-next").focus();
    showFrame(i, 1500);
  } })));
}
$("game-next").onclick = () => {
  if (round > ROUNDS) round = points = 0;                     // play again
  if (round < ROUNDS) return askQuestion();
  $("ask").textContent = `You got ${points} out of ${ROUNDS}.`;
  $("score").textContent = "";
  $("picks").replaceChildren();
  $("told").textContent = points === ROUNDS ? "Perfect. You can read NASA's maps." : points >= 3 ? "Good eye. A few of these are hard to believe." : "The Earth is full of surprises. Look at the maps, then try again.";
  $("game-next").textContent = "Play again";
  round = ROUNDS + 1;
};
$("guess").onclick = () => {
  big($("game"), $("guess"), () => { asking++; showFrame(topic.start, 500); });
  round = points = 0;
  askQuestion();
};
$("hills").oninput = (e) => { if (globe) { globe.boost = +e.target.value; globe.wake(); } };

$("topics").append(...topics.map((t) => el("button", { type: "button", onclick: () => openTopic(t) }, el("span", { className: "ball" }), el("span", { className: "label", textContent: t.name }))));
[...$("topics").children].forEach((b, i) => b.style.setProperty("--i", i));

if (matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) {
  addEventListener("pointermove", (e) => {
    document.documentElement.style.setProperty("--tx", (e.clientX / innerWidth - 0.5).toFixed(3));
    document.documentElement.style.setProperty("--ty", (e.clientY / innerHeight - 0.5).toFixed(3));
  });
}

// ---- start ------------------------------------------------------------------------------------
try {
  globe = new Globe($("globe"), $("names"), {
    onPick: (lon, lat) => readPlace(lon, lat),
    onZoom: (z) => { $("level").style.height = `${Math.round(z * 100)}%`; },
  });
} catch (e) {
  console.error(e);
}
const wide = matchMedia("(min-width: 901px)");
const settle = () => {
  if (!globe) return;
  // Centre the globe in the space the cards leave free.
  const s = $("stage").clientWidth, h = $("stage").clientHeight;
  if (document.body.classList.contains("big")) {
    globe.shift = [0, -h * (scene < 0 ? 0.19 : 0.13)];       // the game card is taller than the film text
    globe.foot = 0;
    return globe.wake();
  }
  globe.shift = wide.matches ? [Math.max(0, (s > 1240 ? 432 : 362) + h * 0.38 - s / 2), -68] : [0, 0];
  globe.foot = wide.matches ? 165 : 0;
  globe.wake();
};
wide.addEventListener("change", settle);
addEventListener("resize", settle);
settle();

const earth = globe ? picture("earth-4k.jpg").then((b) => globe.setEarth(b)) : null;
const names = Promise.all(["countries.json", "cities.json"].map(async (f) => (await get(f)).json())).then(([a, b]) => {
  countries = a;
  cities = b;
  globe?.setPlaces(a, b);
  $("towns").append(...[...b.map((c) => `${c[0]}, ${c[4]}`), ...a.map((c) => c.n)].map((value) => el("option", { value })));
});
// A shared link: #map/frame/lon,lat
const [, id, at, lon, lat] = location.hash.match(/^#(\w+)\/(\d+)\/(-?[\d.]+),(-?[\d.]+)$/) ?? [];
if (by(id)?.frames[at] && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
  topic = by(id);
  openTopic(topic, +at);
  globe?.fly(+lon, +lat, 1.9);
  names.then(() => readPlace(+lon, +lat));
} else openTopic(topic);
if (!globe) {
  $("wait").textContent = "Your browser can't draw the 3D globe. You can still search for a town and read it.";
  $("wait").hidden = false;
}
await Promise.allSettled([earth, names, map(topic.frames[topic.start].file)]);
[...document.querySelectorAll(".ball")].forEach((b, i) => paintBall(topics[i], b).catch(() => {}));
// The sharp Earth for zooming in, once everything else is here, where the graphics card can hold it.
if (globe && globe.renderer.capabilities.maxTextureSize >= 8192 && wide.matches) {
  const sharp = () => picture("earth-8k.jpg").then((b) => globe.setEarth(b)).catch(() => {});
  window.requestIdleCallback ? requestIdleCallback(sharp, { timeout: 4000 }) : setTimeout(sharp, 2000);
}
