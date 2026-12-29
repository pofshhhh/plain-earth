// The globe: NASA's Blue Marble with one map raised on top of it. Brighter and taller = more.
import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  LineSegments, Mesh, PerspectiveCamera, Points, RedFormat, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry,
  Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const RAD = Math.PI / 180;
const NEAR = 1.2, FAR = 5.4;                 // camera distance from the centre; the globe's radius is 1
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const turn = (x) => ((((x + 180) % 360) + 360) % 360) - 180;

const toXYZ = (lon, lat, r = 1, out = new Vector3()) =>
  out.set(r * Math.cos(lat * RAD) * Math.sin(lon * RAD), r * Math.sin(lat * RAD), r * Math.cos(lat * RAD) * Math.cos(lon * RAD));

// Shared by the surface and the borders, so that borders climb the relief with it.
const HEIGHT = `
uniform sampler2D uPrev, uCur, uMask, uMaskPrev;
uniform float uMix, uSplit, uWide, uTall, uTallPrev, uTwo, uTwoPrev;
float side = 1.0;                      // 0 = the earlier map, 1 = the map on show
float shape(float v, float two) { return two > 0.5 ? (v - 0.5) * 2.0 : v; }
float heightAt(vec2 uv, float lod) {
  // Height eases down to nothing at the edge of the readings, so coastlines stay clean.
  float a = shape(textureLod(uPrev, uv, lod).r, uTwoPrev) * smoothstep(0.5, 1.0, textureLod(uMaskPrev, uv, lod + 2.0).r) * uTallPrev;
  float b = shape(textureLod(uCur, uv, lod).r, uTwo) * smoothstep(0.5, 1.0, textureLod(uMask, uv, lod + 2.0).r) * uTall;
  return mix(a, b, side);
}
vec2 uvOf(vec2 ll) { return vec2(ll.x / 360.0 + 0.5, 0.5 - ll.y / 180.0); }
vec3 dirOf(vec2 ll) { vec2 r = radians(ll); return vec3(cos(r.y) * sin(r.x), sin(r.y), cos(r.y) * cos(r.x)); }
// Then and now: left of the divider shows the earlier map. x runs 0 to 1 across the picture.
float sideAt(float x) { return uSplit < 0.0 ? uMix : step(uSplit, x); }`;

const SURFACE_V = `${HEIGHT}
attribute vec2 ll;
varying vec2 vLL;
void main() {
  vLL = ll;
  vec4 flat_ = projectionMatrix * modelViewMatrix * vec4(dirOf(ll), 1.0);
  side = sideAt(flat_.x / flat_.w * 0.5 + 0.5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(dirOf(ll) * (1.0 + heightAt(uvOf(ll), 1.0)), 1.0);
}`;

const SURFACE_F = `${HEIGHT}
uniform sampler2D uEarth, uRamp, uRampPrev;
uniform vec4 uClear, uClearPrev;      // values where the colour starts and is full; z = solid; w = night
uniform vec3 uCam, uLight;
uniform vec4 uSun;                     // where the Sun stands; w = show day and night
varying vec2 vLL;
vec4 paint(sampler2D map, sampler2D mask, sampler2D ramp, vec2 uv, vec4 c, float two) {
  float v = texture2D(map, uv).r;
  float a = two > 0.5 ? smoothstep(0.02, 0.22, abs(v - 0.5)) * 0.62 + 0.34 : max(c.z, smoothstep(c.x, c.y, v));
  return vec4(texture2D(ramp, vec2(v * 0.992 + 0.004, 0.5)).rgb, a * 0.96 * smoothstep(0.35, 0.65, texture2D(mask, uv).r));
}
void main() {
  side = sideAt(gl_FragCoord.x / uWide);
  vec2 uv = uvOf(vLL);
  vec3 n = dirOf(vLL);
  vec3 view = normalize(uCam - n);
  vec3 earth = texture2D(uEarth, uv).rgb;
  float night = mix(uClearPrev.w, uClear.w, side);
  float grey = dot(earth, vec3(0.3, 0.6, 0.1));
  earth = mix(vec3(grey), earth, 0.72) * mix(0.86, 0.3, night);

  // The relief's own slope, so that ridges catch the light and throw shade.
  float d = 1.0 / 900.0, k = max(0.25, cos(radians(vLL.y)));
  float e = heightAt(uv + vec2(d, 0.0), 1.0) - heightAt(uv - vec2(d, 0.0), 1.0);
  float s = heightAt(uv + vec2(0.0, d * 2.0), 1.0) - heightAt(uv - vec2(0.0, d * 2.0), 1.0);
  vec3 east = normalize(vec3(cos(radians(vLL.x)), 0.0, -sin(radians(vLL.x))));
  vec3 north = cross(n, east);
  vec3 bump = normalize(n - clamp(e / (4.0 * 3.14159 * d * k), -2.0, 2.0) * east + clamp(s / (4.0 * 3.14159 * d), -2.0, 2.0) * north);

  vec4 a = paint(uPrev, uMaskPrev, uRampPrev, uv, uClearPrev, uTwoPrev);
  vec4 b = paint(uCur, uMask, uRamp, uv, uClear, uTwo);
  vec4 data = vec4(mix(a.rgb, b.rgb, side), mix(a.a, b.a, side));

  float sun = max(0.0, dot(bump, uLight));
  // Day and night, if asked for: the dark side dims, but city lights are what stays bright there.
  float day = mix(1.0, mix(0.3, 1.0, smoothstep(-0.10, 0.10, dot(n, uSun.xyz))), uSun.w);
  vec3 col = mix(earth * (0.5 + 0.75 * sun) * day * mix(1.0, 1.9, night * uSun.w), data.rgb * (0.56 + 0.56 * sun) * mix(day, 1.0, night), data.a);
  col += pow(max(0.0, dot(reflect(-uLight, bump), view)), 24.0) * 0.10 * data.a;
  float rim = pow(1.0 - max(0.0, dot(n, view)), 3.0);
  col = mix(col, vec3(0.50, 0.74, 0.92), rim * 0.55);
  gl_FragColor = vec4(col, 1.0);
}`;

const LINE_V = `${HEIGHT}
attribute vec2 ll;
uniform vec3 uCam;
varying float vShow;
void main() {
  vec3 n = dirOf(ll);
  vShow = smoothstep(0.0, 0.12, dot(n, normalize(uCam - n)));   // gone before the horizon
  vec4 flat_ = projectionMatrix * modelViewMatrix * vec4(n, 1.0);
  side = sideAt(flat_.x / flat_.w * 0.5 + 0.5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(n * (1.001 + heightAt(uvOf(ll), 1.0)), 1.0);
}`;
const LINE_F = `uniform float uInk; varying float vShow;
void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, vShow * uInk); }`;

const AIR_V = `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const AIR_F = `uniform vec3 uCam, uLight; varying vec3 vP;
void main() {
  // How close the line of sight passes to the globe's edge.
  vec3 ray = normalize(vP - uCam);
  float miss = length(cross(uCam, ray));
  float glow = pow(clamp(1.0 - (miss - 1.0) / 0.17, 0.0, 1.0), 3.2);
  float side = 0.45 + 0.55 * smoothstep(-0.6, 0.9, dot(normalize(vP), uLight));
  gl_FragColor = vec4(vec3(0.42, 0.72, 0.95) * glow * side, 1.0);
}`;

const STAR_V = `attribute float size; varying float vA;
void main() { vA = size; gl_PointSize = 1.0 + size * 2.2; gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); }`;
const STAR_F = `varying float vA; void main() { gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * (0.15 + 0.6 * vA), 1.0); }`;

function surface(across, down) {
  const g = new BufferGeometry(), ll = new Float32Array((across + 1) * (down + 1) * 2), idx = new Uint32Array(across * down * 6);
  for (let r = 0, i = 0; r <= down; r++) for (let c = 0; c <= across; c++) { ll[i++] = (360 * c) / across - 180; ll[i++] = 90 - (180 * r) / down; }
  for (let r = 0, i = 0; r < down; r++) for (let c = 0; c < across; c++) {
    const a = r * (across + 1) + c, b = a + across + 1;
    idx.set([a, b, a + 1, b, b + 1, a + 1], i); i += 6;
  }
  g.setAttribute("ll", new BufferAttribute(ll, 2));
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
}

export function texture(px, w, h, mips = true) {
  const t = new DataTexture(px, w, h, RedFormat);
  t.wrapS = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.generateMipmaps = mips;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

export class Globe {
  constructor(canvas, overlay, { onPick, onZoom }) {
    this.canvas = canvas;
    this.ink = overlay.getContext("2d");
    this.onZoom = onZoom;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setClearColor(0x07141f);
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(32, 1, 0.02, 60);
    toXYZ(-160, 14, 5.4, this.camera.position);

    const blank = texture(new Uint8Array([0]), 1, 1, false);
    this.u = {
      uEarth: { value: null }, uCam: { value: this.camera.position }, uLight: { value: new Vector3(0, 1, 0) }, uMix: { value: 1 }, uSplit: { value: -1 }, uWide: { value: 1 }, uSun: { value: [0, 0, 1, 0] }, uInk: { value: 0.34 },
      uCur: { value: blank }, uMask: { value: blank }, uRamp: { value: null }, uTall: { value: 0 }, uTwo: { value: 0 }, uClear: { value: [0, 1, 0, 0] },
      uPrev: { value: blank }, uMaskPrev: { value: blank }, uRampPrev: { value: null }, uTallPrev: { value: 0 }, uTwoPrev: { value: 0 }, uClearPrev: { value: [0, 1, 0, 0] },
    };
    this.tall = this.tallPrev = 0;
    const mat = (vertexShader, fragmentShader, more) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.u, ...more });

    const ball = new Mesh(surface(640, 320), mat(SURFACE_V, SURFACE_F));
    this.borders = new LineSegments(new BufferGeometry(), mat(LINE_V, LINE_F, { transparent: true, depthTest: false }));
    const air = new Mesh(new SphereGeometry(1.2, 96, 64), mat(AIR_V, AIR_F, { side: BackSide, blending: AdditiveBlending, transparent: true, depthWrite: false }));
    const stars = new BufferGeometry(), at = [], size = [];
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 1600; i++) {
      const p = toXYZ(rnd() * 360, Math.asin(rnd() * 2 - 1) / RAD, 40);
      at.push(p.x, p.y, p.z); size.push(rnd() ** 6);
    }
    stars.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
    stars.setAttribute("size", new BufferAttribute(new Float32Array(size), 1));
    const sky = new Points(stars, mat(STAR_V, STAR_F, { depthWrite: false }));
    [sky, air, ball, this.borders].forEach((o, i) => { o.frustumCulled = false; o.renderOrder = i; this.scene.add(o); });

    const c = (this.controls = new OrbitControls(this.camera, canvas));
    Object.assign(c, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: NEAR, maxDistance: FAR, minPolarAngle: 0.12, maxPolarAngle: Math.PI - 0.12 });
    this.spin = !this.still.matches;
    c.addEventListener("start", () => { this.spin = false; this.flight = null; });
    c.addEventListener("change", () => this.wake());

    let down = null;
    canvas.addEventListener("pointerdown", (e) => { down = e.isPrimary ? [e.clientX, e.clientY] : null; });
    canvas.addEventListener("pointerup", (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const hit = this.pick(e.clientX, e.clientY);
      if (hit) onPick(hit.lon, hit.lat);
    });
    canvas.addEventListener("dblclick", (e) => {
      const hit = this.pick(e.clientX, e.clientY);
      if (hit) this.fly(hit.lon, hit.lat, Math.max(NEAR, 1 + (this.distance - 1) * 0.45), 700);
    });
    canvas.addEventListener("keydown", (e) => {
      const step = 18 * (this.distance - 1), v = this.view, k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (k) this.fly(v.lon + k[0], v.lat + k[1], this.distance, 250);
      else if (e.key === "+" || e.key === "=") this.zoom(0.7);
      else if (e.key === "-") this.zoom(1 / 0.7);
      else if (e.key === "Enter") onPick(v.lon, v.lat);
      else return;
      e.preventDefault();
    });
    canvas.addEventListener("webglcontextrestored", () => this.wake());
    new ResizeObserver(() => this.wake()).observe(canvas);
    document.fonts?.ready.then(() => this.wake());

    this.labels = [];
    this.pins = [];                         // { lon, lat, mark } mark = a letter, or nothing
    this.boost = 1;                         // the reader's own choice of hill height
    this.shift = [0, 0];
    this.foot = 0;                          // a strip at the bottom that belongs to the menu: no names there
    this.last = performance.now();
    this.awake = 0;
    this.renderer.setAnimationLoop((now) => this.tick(now));
  }

  wake() { this.awake = 2; }
  get distance() { return this.camera.position.length(); }
  get view() {
    const p = this.camera.position;
    return { lon: Math.atan2(p.x, p.z) / RAD, lat: Math.asin(p.y / p.length()) / RAD };
  }

  setEarth(image) {
    const t = new Texture(image);
    t.flipY = false;
    t.wrapS = RepeatWrapping;
    t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    t.needsUpdate = true;
    this.u.uEarth.value?.dispose();
    this.u.uEarth.value = t;
    this.wake();
  }

  setPlaces(countries, cities) {
    const seg = [];
    for (const { r } of countries) for (const ring of r) {
      for (let i = 2; i < ring.length; i += 2) {
        const a = [ring[i - 2] / 100, ring[i - 1] / 100], b = [ring[i] / 100, ring[i + 1] / 100];
        if (a[1] > -89 && b[1] > -89) seg.push(...a, ...b);
      }
    }
    this.borders.geometry.setAttribute("ll", new BufferAttribute(new Float32Array(seg), 2));
    this.borders.geometry.setDrawRange(0, seg.length / 2);
    // Big countries first, then cities by importance: the first label to claim a spot keeps it.
    this.labels = [
      ...countries.map((c) => ({ name: c.n, at: toXYZ(c.c[0], c.c[1]), wide: Math.sqrt(c.a), land: true })).sort((a, b) => b.wide - a.wide),
      ...cities.map((c) => ({ name: c[0], at: toXYZ(c[1], c[2]), rank: c[3] })),
    ];
    this.wake();
  }

  // Raise a new map; the one on show sinks as it rises. look: { tex, mask, ramp, tall, two, clear }
  show(look, ms = 900) {
    const u = this.u;
    for (const k of ["Cur", "Mask", "Ramp", "Two", "Clear"]) u[k === "Cur" ? "uPrev" : `u${k}Prev`].value = u[`u${k}`].value;
    u.uRampPrev.value ??= look.ramp;
    this.tallPrev = this.tall;
    this.tall = look.tall;
    u.uCur.value = look.tex; u.uMask.value = look.mask; u.uRamp.value = look.ramp; u.uTwo.value = look.two ? 1 : 0; u.uClear.value = look.clear;
    u.uMix.value = 0;
    this.rise = { from: performance.now(), ms: this.still.matches ? 1 : ms };
    this.wake();
  }

  // Both sides of the divider at once: `then` on the left, `now` on the right.
  split(then, now) {
    this.show(then, 1);
    this.show(now, 1);
    this.rise = null;
    this.u.uMix.value = 1;
    this.divide(0.5);
  }
  divide(x) { this.u.uSplit.value = x; this.wake(); }
  sun(at) { this.u.uSun.value = at ? [...toXYZ(at.lon, at.lat), 1] : [0, 0, 1, 0]; this.wake(); }

  // The picture on screen as one flat canvas, names included.
  photo() {
    this.wake();
    this.tick(performance.now());
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    g.drawImage(this.canvas, 0, 0);
    g.drawImage(this.ink.canvas, 0, 0);
    return c;
  }

  fly(lon, lat, dist = this.distance, ms = 1500) {
    this.spin = false;
    const v = this.view;
    this.flight = { lon0: v.lon, lat0: v.lat, d0: this.distance, dLon: turn(lon - v.lon), lat1: clamp(lat, -80, 80), d1: clamp(dist, NEAR, FAR), from: performance.now(), ms: this.still.matches ? 1 : ms };
    this.wake();
  }
  zoom(by) {
    const v = this.flight ? { lon: this.flight.lon0 + this.flight.dLon, lat: this.flight.lat1 } : this.view;
    this.fly(v.lon, v.lat, 1 + ((this.flight?.d1 ?? this.distance) - 1) * by, 450);
  }

  pick(x, y) {
    const r = this.canvas.getBoundingClientRect();
    const o = this.camera.position;
    const d = new Vector3(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0.5).unproject(this.camera).sub(o).normalize();
    const b = o.dot(d), q = b * b - o.lengthSq() + 1;
    if (q < 0) return null;
    const p = d.multiplyScalar(-b - Math.sqrt(q)).add(o);
    return { lon: Math.atan2(p.x, p.z) / RAD, lat: Math.asin(clamp(p.y, -1, 1)) / RAD };
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    const size = this.renderer.getSize(new Vector2());
    if (size.x !== w || size.y !== h || this.renderer.getPixelRatio() !== dpr) {
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.ink.canvas.width = w * dpr;
      this.ink.canvas.height = h * dpr;
    }
    this.camera.aspect = w / h;
    // Narrow screens: widen the view so the whole globe still fits.
    this.camera.fov = 32 * Math.max(1, Math.min(1.7, (h * 0.98) / (w - Math.abs(this.shift[0]) * 2)));
    this.camera.setViewOffset(w, h, -this.shift[0], -this.shift[1], w, h);
    return [w, h, dpr];
  }

  tick(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.canvas.clientWidth) return;
    if (this.flight) {
      const f = this.flight, t = clamp((now - f.from) / f.ms, 0, 1), e = t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2;
      // Rise a little on a long trip, so the ground does not rush by.
      const hop = Math.sin(Math.PI * e) * Math.min(0.9, Math.abs(f.dLon) / 160) * Math.max(0, 3.4 - Math.max(f.d0, f.d1));
      toXYZ(f.lon0 + f.dLon * e, f.lat0 + (f.lat1 - f.lat0) * e, f.d0 + (f.d1 - f.d0) * e + hop, this.camera.position);
      if (t === 1) this.flight = null;
      this.wake();
    } else if (this.spin && !document.hidden) {
      const v = this.view;
      toXYZ(v.lon + dt * 2.2, v.lat, this.distance, this.camera.position);
      this.wake();
    }
    if (this.rise) {
      const t = clamp((now - this.rise.from) / this.rise.ms, 0, 1);
      this.u.uMix.value = t * t * (3 - 2 * t);
      if (t === 1) this.rise = null;
      this.wake();
    }
    const high = this.distance - 1;
    this.controls.rotateSpeed = clamp(high * 0.42, 0.06, 1);
    this.controls.zoomSpeed = clamp((high / this.distance) * 1.7, 0.25, 1.2);
    this.controls.update();
    if (this.awake <= 0) return;            // nothing moved: leave the last picture up and the laptop cool
    this.awake--;
    // Close up, the relief must not reach the camera.
    const low = clamp(high / 1.4, 0.12, 1) * this.boost;
    this.u.uTall.value = this.tall * low;
    this.u.uTallPrev.value = this.tallPrev * low;
    this.u.uInk.value = clamp(0.5 - high * 0.09, 0.2, 0.46);
    const [w, h, dpr] = this.resize();
    this.u.uWide.value = this.canvas.width;
    // The light stays over the viewer's left shoulder, so shade always means slope.
    this.u.uLight.value.set(-0.62, 0.58, 0.72).normalize().applyQuaternion(this.camera.quaternion);
    this.renderer.render(this.scene, this.camera);
    this.write(w, h, dpr);
    this.onZoom(clamp((FAR - this.distance) / (FAR - NEAR), 0, 1));
  }

  // Names and the pin, on a flat canvas above the globe.
  write(w, h, dpr) {
    const g = this.ink, cam = this.camera.position, p = new Vector3();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const perDeg = (h / 2 / Math.tan((this.camera.fov / 2) * RAD) / (this.distance - 1)) * RAD;
    const rank = perDeg < 9 ? 0 : perDeg < 16 ? 1 : perDeg < 26 ? 3 : perDeg < 45 ? 5 : 8;
    const lift = 1 + this.u.uTall.value * 0.35;
    const spot = (at) => {
      if (at.dot(cam) < 1.06) return null;
      p.copy(at).multiplyScalar(lift).project(this.camera);
      const x = ((p.x + 1) / 2) * w, y = ((1 - p.y) / 2) * h;
      return x < 0 || y < 0 || x > w || y > h - this.foot ? null : [x, y];
    };
    const taken = [];
    const free = (b) => !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]) && taken.push(b);
    g.lineJoin = "round";
    g.textBaseline = "middle";
    g.strokeStyle = "rgba(4,14,23,.82)";
    for (const pin of this.pins) {
      const s = spot(toXYZ(pin.lon, pin.lat, 1, new Vector3()));
      if (s && pin.mark) {
        g.fillStyle = "#fff"; g.lineWidth = 4; g.beginPath(); g.arc(s[0], s[1], 13, 0, 7); g.stroke(); g.fill();
        g.fillStyle = "#0b1d2a"; g.textAlign = "center"; g.font = '700 16px "Atkinson Hyperlegible Next", sans-serif'; g.fillText(pin.mark, s[0], s[1] + 1); g.textAlign = "left";
        taken.push([s[0] - 16, s[1] - 16, s[0] + 16, s[1] + 16]);
      } else if (s) {
        g.lineWidth = 5; g.beginPath(); g.arc(s[0], s[1], 9, 0, 7); g.stroke();
        g.save(); g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.stroke(); g.restore();
        taken.push([s[0] - 14, s[1] - 14, s[0] + 14, s[1] + 14]);
      }
    }
    g.lineWidth = 3.5;
    let count = 0;
    for (const l of this.labels) {
      if (count > 70) break;
      if (l.land ? l.wide * perDeg < 46 : l.rank > rank) continue;
      const s = spot(l.at);
      if (!s) continue;
      const size = l.land ? 13 : 12.5;
      g.font = l.land ? `600 ${size}px "Atkinson Hyperlegible Next", sans-serif` : `400 ${size}px "Atkinson Hyperlegible Next", sans-serif`;
      const wide = g.measureText(l.name).width, x = l.land ? s[0] - wide / 2 : s[0] + 7;
      if (!free([x - 6, s[1] - 9, x + wide + 6, s[1] + 9])) continue;
      count++;
      g.fillStyle = l.land ? "rgba(255,255,255,.95)" : "rgba(225,238,248,.92)";
      if (!l.land) { g.beginPath(); g.arc(s[0], s[1], 2.4, 0, 7); g.stroke(); g.fill(); }
      g.strokeText(l.name, x, s[1]);
      g.fillText(l.name, x, s[1]);
    }
  }
}

export const rampTexture = (canvas) => {
  const t = new Texture(canvas);
  t.magFilter = t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};
