// The route as a 3D scene: terrain with contour lines, the flight route and an aircraft.
// WebGL2, no libraries. If anything here fails, the static SVG chart stays on the page.
(function () {
  "use strict";

  var root = document.documentElement;
  var stage = document.querySelector(".stage");
  if (!stage) return;
  var canvas = stage.querySelector("canvas.scene");
  var copy = stage.querySelector(".hero-copy");
  var figure = stage.querySelector(".route");
  var list = stage.querySelector(".pts");
  var bar = stage.querySelector(".scene-bar");
  var pauseBtn = stage.querySelector(".scene-pause");

  function useStatic() {
    stage.setAttribute("data-scene", "static");
    if (bar) bar.hidden = true;
  }
  // theme.js sets .gl when WebGL2 exists. The stylesheet needs it for the 3D layout.
  if (!canvas || !copy || !figure || !list || !root.classList.contains("gl")) return useStatic();
  var points = Array.prototype.slice.call(list.children);

  var gl = null;
  try {
    // High-density screens hide stair-stepping by themselves, so they skip multisampling.
    gl = canvas.getContext("webgl2", { antialias: (window.devicePixelRatio || 1) < 2, alpha: false, powerPreference: "low-power" });
  } catch (e) {
    gl = null;
  }
  if (!gl) return useStatic();

  // ---------- World ----------
  // Waypoints: x east, y altitude, z south. The route climbs towards the destination.
  var WP = [
    [-5.4, 0.7, 4.7],
    [-3.6, 1.15, 2.5],
    [-1.3, 1.8, 1.6],
    [0.5, 2.35, -0.4],
    [3.1, 3.2, -1.5],
    [5.6, 4.3, -4.1]
  ];
  var NOW_LEG = 3, NOW_AT = 0.6; // where the aircraft is: 60 % of the way from Microsoft to the MSc
  var HALF = 15; // half size of the terrain patch
  var GRID = 144; // terrain resolution
  var HMAX = 4.6;
  var TARGET = [0.1, 2.0, 0.2];
  var LIGHT = [0.62, 0.62, -0.48];
  var SUN = [0.86, 0, -0.5];

  // How the terrain is shaded in each theme. The colors themselves come from the CSS tokens.
  // An optional `tint` sets the color of the shadows, where the default cool blue does not suit.
  var LOOK = {
    light: { shade: 1.0, contour: 0.55, lattice: 0.34, glow: 0.35, sun: 0.9, fog: 0.019, pulse: 0.5 },
    dark: { shade: 0.9, contour: 0.6, lattice: 0.42, glow: 0.5, sun: 0.5, fog: 0.02, pulse: 0.55 }
  };

  // ---------- Small math ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(a, b, v) { var t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  // Starts and stops with no jolt: speed and acceleration are both zero at the ends.
  function glide(t) { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); }
  // The way a damped spring comes to rest: it leaves gently and arrives without overshoot.
  // Scaled to reach exactly 1 at `end`, so nothing is left to jump when the move is over.
  function settle(t, rate, end) {
    if (t <= 0) return 0;
    if (t >= end) return 1;
    return (1 - (1 + rate * t) * Math.exp(-rate * t)) / (1 - (1 + rate * end) * Math.exp(-rate * end));
  }
  // Speed up, cruise, slow down. `a` and `b` are the shares of the time spent speeding up and slowing down.
  function cruise(t, a, b) {
    t = clamp(t, 0, 1);
    var total = 1 - (a + b) / 2, u;
    if (t < a) { u = t / a; return a * (u * u * u - u * u * u * u / 2) / total; }
    if (t <= 1 - b) return (a / 2 + t - a) / total;
    u = (1 - t) / b;
    return 1 - b * (u * u * u - u * u * u * u / 2) / total;
  }
  function cruiseSpeed(t, a, b) { // 0 at rest, 1 at cruising speed
    if (t <= 0 || t >= 1) return 0;
    return t < a ? smooth(0, 1, t / a) : t <= 1 - b ? 1 : smooth(0, 1, (1 - t) / b);
  }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function dist3(a, b) { return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }

  // Matrices are written into arrays that exist once. Nothing is allocated while the scene runs,
  // so the garbage collector has no reason to interrupt a frame.
  // Perspective with a lens shift (sx, sy): moves the picture without changing the perspective.
  function persp(m, fovy, aspect, near, far, sx, sy) {
    var f = 1 / Math.tan(fovy / 2);
    var nf = 1 / (near - far);
    m[0] = f / aspect;
    m[5] = f;
    m[8] = -sx;
    m[9] = -sy;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
  }
  function lookAt(m, c, e, t) {
    var fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2];
    var fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    var rx = -fz, rz = fx;
    var rl = Math.hypot(rx, rz);
    rx /= rl; rz /= rl;
    var ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    m[0] = rx; m[4] = 0; m[8] = rz; m[12] = -(rx * e[0] + rz * e[2]);
    m[1] = ux; m[5] = uy; m[9] = uz; m[13] = -(ux * e[0] + uy * e[1] + uz * e[2]);
    m[2] = -fx; m[6] = -fy; m[10] = -fz; m[14] = fx * e[0] + fy * e[1] + fz * e[2];
    m[15] = 1;
    c.r[0] = rx; c.r[1] = 0; c.r[2] = rz;
    c.u[0] = ux; c.u[1] = uy; c.u[2] = uz;
    c.f[0] = fx; c.f[1] = fy; c.f[2] = fz;
  }
  function mul(o, a, b) {
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
  }

  // ---------- Terrain ----------
  function hash(ix, iz) {
    var h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, z) {
    var ix = Math.floor(x), iz = Math.floor(z);
    var fx = x - ix, fz = z - iz;
    var u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    var a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z) {
    var s = 0, amp = 0.5, f = 1;
    for (var i = 0; i < 5; i++) {
      s += amp * vnoise(x * f, z * f);
      f *= 2.03;
      amp *= 0.5;
    }
    return s;
  }
  function distToTrack(x, z) {
    var best = 1e9;
    for (var i = 0; i < WP.length - 1; i++) {
      var ax = WP[i][0], az = WP[i][2], bx = WP[i + 1][0], bz = WP[i + 1][2];
      var dx = bx - ax, dz = bz - az;
      var t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      var d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) best = d;
    }
    return best;
  }
  function trackZ(x) {
    if (x <= WP[0][0]) return WP[0][2];
    for (var i = 0; i < WP.length - 1; i++) {
      if (x <= WP[i + 1][0]) return WP[i][2] + (WP[i + 1][2] - WP[i][2]) * (x - WP[i][0]) / (WP[i + 1][0] - WP[i][0]);
    }
    return WP[WP.length - 1][2];
  }
  // A valley under the route, low hills on the near side, a mountain range behind it.
  function height(x, z) {
    var side = z - trackZ(x); // negative: behind the route
    var m = smooth(0.9, 5.6, distToTrack(x, z)) * (0.18 + 0.82 * smooth(2.0, -2.6, side));
    var far = smooth(-2.5, -11, side);
    var base = fbm(x * 0.21 + 3.1, z * 0.21 - 1.7);
    var r = 1 - Math.abs(2 * fbm(x * 0.34 - 7.3, z * 0.34 + 2.9) - 1);
    var hills = Math.max(0, base - 0.3) * 0.75;
    var h = hills * (0.3 + 0.7 * m) + (0.5 * base + 0.9 * r * r) * (3.0 + 1.5 * far) * m * m;
    return Math.min(h, HMAX) + 0.04;
  }

  function buildTerrain() {
    var n = GRID + 1;
    var data = new Float32Array(n * n * 5);
    var hs = new Float32Array(n * n);
    var step = (2 * HALF) / GRID;
    var i, j, k = 0;
    for (j = 0; j < n; j++) {
      for (i = 0; i < n; i++) hs[j * n + i] = height(-HALF + i * step, -HALF + j * step);
    }
    for (j = 0; j < n; j++) {
      for (i = 0; i < n; i++) {
        var hl = hs[j * n + Math.max(i - 1, 0)], hr = hs[j * n + Math.min(i + 1, GRID)];
        var hd = hs[Math.max(j - 1, 0) * n + i], hu = hs[Math.min(j + 1, GRID) * n + i];
        data[k++] = -HALF + i * step;
        data[k++] = hs[j * n + i];
        data[k++] = -HALF + j * step;
        data[k++] = (hr - hl) / (2 * step);
        data[k++] = (hu - hd) / (2 * step);
      }
    }
    var idx = new Uint16Array(GRID * GRID * 6);
    k = 0;
    for (j = 0; j < GRID; j++) {
      for (i = 0; i < GRID; i++) {
        var a = j * n + i, b = a + 1, c = a + n, d = c + 1;
        idx[k++] = a; idx[k++] = c; idx[k++] = b;
        idx[k++] = b; idx[k++] = c; idx[k++] = d;
      }
    }
    return { data: data, idx: idx };
  }

  // ---------- Shaders ----------
  var SKY_LIB = [
    "uniform vec3 uTop, uSky, uGlow, uSunDir;",
    "uniform float uGlowAmt;",
    "vec3 skyColor(vec3 rd) {",
    "  float e = rd.y;",
    "  vec3 c = mix(uSky, uTop, 1.0 - exp(-abs(e) * (e > 0.0 ? 6.5 : 3.0)));",
    "  vec3 hz = normalize(vec3(rd.x, 0.0, rd.z) + 1e-5);",
    "  float s = max(dot(hz, uSunDir), 0.0);",
    "  float g = (0.35 * pow(s, 4.0) + 0.65 * pow(s, 22.0)) * exp(-abs(e) * 7.5);",
    "  return mix(c, uGlow, clamp(uGlowAmt * g, 0.0, 1.0));",
    "}"
  ].join("\n");

  // One triangle that covers the screen.
  var VS_SCREEN = [
    "#version 300 es",
    "precision highp float;",
    "out vec2 vNdc;",
    "void main() {",
    "  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;",
    "  vNdc = p;",
    "  gl_Position = vec4(p, 0.9999, 1.0);", // just inside the far plane, so the sky can be drawn behind the terrain
    "}"
  ].join("\n");
  var FS_SKY = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vNdc;",
    "out vec4 o;",
    "uniform vec3 uRight, uUp, uFwd;",
    "uniform vec2 uTan, uShift;",
    SKY_LIB,
    "void main() {",
    "  vec2 n = vNdc - uShift;",
    "  o = vec4(skyColor(normalize(uFwd + uRight * n.x * uTan.x + uUp * n.y * uTan.y)), 1.0);",
    "}"
  ].join("\n");
  // Keeps the text on the plain page color. The scene fades in around it along a soft curve.
  var FS_SCRIM = [
    "#version 300 es",
    "precision highp float;",
    "out vec4 o;",
    "uniform vec3 uPaper;",
    "uniform vec4 uScrim;", // left edge of the text, x radius, y radius (device pixels), solid share
    "uniform float uResY;",
    "void main() {",
    "  vec2 p = vec2(gl_FragCoord.x, uResY - gl_FragCoord.y);",
    "  float d = length(vec2(max(p.x - uScrim.x, 0.0) / uScrim.y, p.y / uScrim.z));",
    "  o = vec4(uPaper, 1.0 - smoothstep(uScrim.w, 1.0, d));",
    "}"
  ].join("\n");

  var VS_TERRAIN = [
    "#version 300 es",
    "precision highp float;",
    "layout(location = 0) in vec3 aPos;",
    "layout(location = 1) in vec2 aGrad;",
    "uniform mat4 uVP;",
    "uniform float uRise;",
    "out vec3 vPos;",
    "out vec2 vGrad;",
    "out float vH;",
    "void main() {",
    "  vec3 p = vec3(aPos.x, aPos.y * uRise, aPos.z);",
    "  vPos = p;",
    "  vH = aPos.y;",
    "  vGrad = aGrad * uRise;",
    "  gl_Position = uVP * vec4(p, 1.0);",
    "}"
  ].join("\n");
  var FS_TERRAIN = [
    "#version 300 es",
    "precision highp float;",
    "in vec3 vPos;",
    "in vec2 vGrad;",
    "in float vH;",
    "out vec4 o;",
    "uniform vec3 uEye, uLow, uMid, uHigh, uContour, uLattice, uLight, uSunTint, uShadeCol, uCourse;",
    "uniform vec4 uPulse;", // x, z, radius, strength
    "uniform float uHMax, uShade, uContourAmt, uLatticeAmt, uStep, uCell, uHalf, uFog, uSunAmt;",
    SKY_LIB,
    "void main() {",
    "  vec3 n = normalize(vec3(-vGrad.x, 1.0, -vGrad.y));",
    "  float hn = clamp(vH / uHMax, 0.0, 1.0);",
    "  vec3 col = mix(uLow, uMid, smoothstep(0.02, 0.3, hn));",
    "  col = mix(col, uHigh, smoothstep(0.3, 0.85, hn));",
    "  // Light relative to flat ground: the plain keeps its exact color, slopes get shadow or light.",
    "  float rel = dot(n, uLight) - uLight.y;",
    "  col = mix(col, col * uShadeCol, uShade * clamp(-rel * 1.6, 0.0, 1.0));",
    "  col = mix(col, uSunTint, uSunAmt * clamp(rel * 2.4, 0.0, 1.0));",
    "  float slope = length(vGrad);",
    "  float c = vPos.y / uStep;",
    "  float w = max(fwidth(c), 1e-5);",
    "  float line = 1.0 - smoothstep(0.0, 1.25, abs(fract(c - 0.5) - 0.5) / w);",
    "  float c5 = c / 5.0;",
    "  float w5 = max(fwidth(c5), 1e-5);",
    "  float idx = 1.0 - smoothstep(0.0, 2.0, abs(fract(c5 - 0.5) - 0.5) / w5);",
    "  float keep = smoothstep(0.02, 0.09, slope) * smoothstep(0.55, 0.16, w);",
    "  col = mix(col, uContour, uContourAmt * max(line * 0.5, idx) * keep);",
    "  vec2 g = vPos.xz / uCell;",
    "  vec2 gw = max(fwidth(g), vec2(1e-5));",
    "  vec2 gl2 = 1.0 - smoothstep(vec2(0.0), gw * 1.3, abs(fract(g - 0.5) - 0.5));",
    "  float lat = max(gl2.x, gl2.y) * smoothstep(0.5, 0.12, max(gw.x, gw.y));",
    "  col = mix(col, uLattice, uLatticeAmt * lat);",
    "  // A ring that spreads from the aircraft's position, like a radar return.",
    "  float pd = length(vPos.xz - uPulse.xy) - uPulse.z;",
    "  float pw = max(fwidth(pd), 1e-4);",
    "  float ring = (1.0 - smoothstep(0.0, pw * 1.6 + 0.02, abs(pd))) + 0.22 * smoothstep(-1.4, 0.0, pd) * step(pd, 0.0);",
    "  col = mix(col, uCourse, clamp(uPulse.w * ring, 0.0, 1.0));",
    "  vec3 to = vPos - uEye;",
    "  float dist = length(to);",
    "  float edge = smoothstep(0.55, 0.98, length(vPos.xz) / uHalf);",
    "  float fog = 1.0 - exp(-pow(dist * uFog, 2.0));",
    "  col = mix(col, skyColor(to / dist), clamp(max(edge, fog), 0.0, 1.0));",
    "  o = vec4(col, 1.0);",
    "}"
  ].join("\n");

  // Lines are drawn as capsules in screen space, so they keep a constant width in pixels.
  var VS_LINE = [
    "#version 300 es",
    "precision highp float;",
    "layout(location = 0) in vec3 aA;",
    "layout(location = 1) in vec3 aB;",
    "layout(location = 2) in vec2 aCorner;",
    "uniform mat4 uVP;",
    "uniform vec2 uRes;",
    "uniform float uHalfW;",
    "out vec2 vLocal;",
    "out float vLen;",
    "void main() {",
    "  vec4 ca = uVP * vec4(aA, 1.0);",
    "  vec4 cb = uVP * vec4(aB, 1.0);",
    "  if (ca.w < 0.05 || cb.w < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vLocal = vec2(0.0); vLen = 0.0; return; }",
    "  vec2 sa = ca.xy / ca.w * 0.5 * uRes;",
    "  vec2 sb = cb.xy / cb.w * 0.5 * uRes;",
    "  vec2 dir = sb - sa;",
    "  float len = length(dir);",
    "  dir = len > 1e-4 ? dir / len : vec2(1.0, 0.0);",
    "  vec2 nrm = vec2(-dir.y, dir.x);",
    "  float along = mix(-uHalfW, len + uHalfW, aCorner.x);",
    "  vec2 p = sa + dir * along + nrm * aCorner.y * uHalfW;",
    "  float z = mix(ca.z / ca.w, cb.z / cb.w, aCorner.x);",
    "  gl_Position = vec4(p / (0.5 * uRes), z, 1.0);",
    "  vLocal = vec2(along, aCorner.y * uHalfW);",
    "  vLen = len;",
    "}"
  ].join("\n");
  var FS_LINE = [
    "#version 300 es",
    "precision highp float;",
    "in vec2 vLocal;",
    "in float vLen;",
    "out vec4 o;",
    "uniform vec4 uColor;",
    "uniform float uRad, uMode, uPeriod, uOffset;", // mode 0 solid, 1 dotted, 2 glow
    "void main() {",
    "  float dx = max(max(-vLocal.x, vLocal.x - vLen), 0.0);",
    "  float d = length(vec2(dx, vLocal.y));",
    "  float a;",
    "  if (uMode > 1.5) {",
    "    a = exp(-d * d / (uRad * uRad * 0.5));",
    "  } else if (uMode > 0.5) {",
    "    float t = mod(vLocal.x - uOffset, uPeriod) - uPeriod * 0.5;",
    "    a = 1.0 - smoothstep(uRad - 0.7, uRad + 0.7, length(vec2(t, vLocal.y)));",
    "    a *= step(0.0, vLocal.x) * step(vLocal.x, vLen);",
    "  } else {",
    "    a = 1.0 - smoothstep(uRad - 0.7, uRad + 0.7, d);",
    "  }",
    "  if (a < 0.004) discard;",
    "  o = vec4(uColor.rgb, uColor.a * a);",
    "}"
  ].join("\n");

  var VS_MESH = [
    "#version 300 es",
    "precision highp float;",
    "layout(location = 0) in vec3 aPos;",
    "layout(location = 1) in vec3 aCol;",
    "uniform mat4 uMVP;",
    "out vec3 vCol;",
    "void main() { vCol = aCol; gl_Position = uMVP * vec4(aPos, 1.0); }"
  ].join("\n");
  var FS_MESH = [
    "#version 300 es",
    "precision highp float;",
    "in vec3 vCol;",
    "out vec4 o;",
    "void main() { o = vec4(vCol, 1.0); }"
  ].join("\n");

  function program(vs, fs) {
    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link");
    var u = {};
    var n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) {
      var name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p: p, u: u };
  }

  // ---------- The flight path ----------
  // The route is drawn as straight legs between waypoints. The aircraft rounds each corner on a
  // tight arc, too small to see next to the line, so its speed never jumps. Its nose turns over
  // a longer stretch, as an aircraft starts its turn before a fly-by waypoint and rolls out after it.
  var DS = 0.02; // spacing of the stored path, in world units
  var CUT = 0.25; // how far before a waypoint the arc starts
  var path, pathDir, pathBank, pathLen = 0, pathN = 0;
  var sWP = []; // distance along the path at which each waypoint is passed
  var sNow = 0; // distance along the path where the aircraft is today
  var pNow = null;
  var aheadAt = []; // distance from the aircraft, along the legs ahead, to each waypoint still to come
  var aheadLen = 0;

  function buildPath() {
    var raw = [WP[0]], apex = [0], i, k, last = WP.length - 1;
    for (i = 1; i < last; i++) {
      var a = mix3(WP[i], WP[i - 1], CUT / dist3(WP[i], WP[i - 1]));
      var b = mix3(WP[i], WP[i + 1], CUT / dist3(WP[i], WP[i + 1]));
      for (k = 0; k <= 24; k++) {
        var u = k / 24, v = 1 - u;
        if (k === 12) apex[i] = raw.length;
        raw.push([v * v * a[0] + 2 * u * v * WP[i][0] + u * u * b[0], v * v * a[1] + 2 * u * v * WP[i][1] + u * u * b[1], v * v * a[2] + 2 * u * v * WP[i][2] + u * u * b[2]]);
      }
    }
    apex[last] = raw.length;
    raw.push(WP[last]);
    var cum = [0];
    for (i = 1; i < raw.length; i++) cum[i] = cum[i - 1] + dist3(raw[i - 1], raw[i]);
    pathLen = cum[cum.length - 1];
    for (i = 0; i <= last; i++) sWP[i] = cum[apex[i]];
    // Today's position lies on the straight part of its leg.
    pNow = mix3(WP[NOW_LEG], WP[NOW_LEG + 1], NOW_AT);
    sNow = cum[apex[NOW_LEG] + 12] + dist3(raw[apex[NOW_LEG] + 12], pNow);
    if (NOW_LEG === 0) sNow = dist3(WP[0], pNow);
    aheadLen = 0;
    var from = pNow;
    for (i = NOW_LEG + 1; i <= last; i++) {
      aheadLen += dist3(from, WP[i]);
      aheadAt[i] = aheadLen;
      from = WP[i];
    }

    // Resample at an even spacing, so a distance along the path is a plain index.
    pathN = Math.ceil(pathLen / DS) + 1;
    path = new Float32Array(pathN * 3);
    var j = 1;
    for (i = 0; i < pathN; i++) {
      var s = Math.min(i * DS, pathLen);
      while (j < raw.length - 1 && cum[j] < s) j++;
      var f = (s - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]);
      for (k = 0; k < 3; k++) path[i * 3 + k] = raw[j - 1][k] + (raw[j][k] - raw[j - 1][k]) * f;
    }
    // Where the nose points: the direction of travel, averaged over a stretch of the path, twice,
    // so the turn starts and ends softly. From it, how hard the aircraft is turning at each point,
    // which is what makes it roll into a turn and out of it.
    var dir = new Float32Array(pathN * 3), tmp = new Float32Array(pathN * 3), n;
    for (i = 0; i < pathN; i++) {
      var p = Math.max(i - 1, 0) * 3, q = Math.min(i + 1, pathN - 1) * 3;
      var l = Math.hypot(path[q] - path[p], path[q + 1] - path[p + 1], path[q + 2] - path[p + 2]);
      for (k = 0; k < 3; k++) dir[i * 3 + k] = (path[q + k] - path[p + k]) / l;
    }
    function blur(a, b, size, reach) {
      for (var i = 0; i < pathN; i++) {
        for (var c = 0; c < size; c++) {
          var sum = 0;
          for (var m = i - reach; m <= i + reach; m++) sum += a[clamp(m, 0, pathN - 1) * size + c];
          b[i * size + c] = sum / (2 * reach + 1);
        }
      }
    }
    blur(dir, tmp, 3, 16);
    blur(tmp, dir, 3, 16);
    var head = new Float32Array(pathN), turn = new Float32Array(pathN), turn2 = new Float32Array(pathN);
    for (i = 0; i < pathN; i++) head[i] = Math.atan2(dir[i * 3 + 2], dir[i * 3]);
    for (i = 1; i < pathN - 1; i++) {
      var d = head[i + 1] - head[i - 1];
      d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
      turn[i] = d / (2 * DS);
    }
    blur(turn, turn2, 1, 10);
    pathDir = dir;
    pathBank = turn2;
  }
  function pathPos(s, o) {
    var x = clamp(s, 0, pathLen) / DS;
    var i = Math.min(Math.floor(x), pathN - 2), f = x - i;
    i *= 3;
    o[0] = path[i] + (path[i + 3] - path[i]) * f;
    o[1] = path[i + 1] + (path[i + 4] - path[i + 1]) * f;
    o[2] = path[i + 2] + (path[i + 5] - path[i + 2]) * f;
    return o;
  }
  function pathHeading(s, o) {
    var x = clamp(s, 0, pathLen) / DS;
    var i = Math.min(Math.floor(x), pathN - 2), f = x - i;
    i *= 3;
    o[0] = pathDir[i] + (pathDir[i + 3] - pathDir[i]) * f;
    o[1] = pathDir[i + 1] + (pathDir[i + 4] - pathDir[i + 1]) * f;
    o[2] = pathDir[i + 2] + (pathDir[i + 5] - pathDir[i + 2]) * f;
    return o;
  }
  function pathTurn(s) {
    var x = clamp(s, 0, pathLen) / DS;
    var i = Math.min(Math.floor(x), pathN - 2), f = x - i;
    return pathBank[i] + (pathBank[i + 1] - pathBank[i]) * f;
  }
  function routePoint(t) {
    t = clamp(t, 0, WP.length - 1);
    var i = Math.min(Math.floor(t), WP.length - 2), f = t - i;
    return mix3(WP[i], WP[i + 1], f);
  }

  // ---------- Buffers ----------
  var progSky, progScrim, progTerrain, progLine, progMesh;
  var vaoScreen, vaoTerrain, terrainCount;
  var lineStatic, lineRoute, lineAhead, lineHead, plane;
  var ground = []; // the route's track on the terrain, ten points per leg
  var CORNERS = [0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1];

  function lineBatch(maxSegments, dynamic) {
    var vao = gl.createVertexArray();
    var buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, maxSegments * 6 * 8 * 4, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindVertexArray(null);
    return { vao: vao, buf: buf, data: new Float32Array(maxSegments * 6 * 8), n: 0, count: 0 };
  }
  function seg(batch, a, b) {
    var d = batch.data, k = batch.n * 48;
    for (var v = 0; v < 6; v++) {
      d[k++] = a[0]; d[k++] = a[1]; d[k++] = a[2];
      d[k++] = b[0]; d[k++] = b[1]; d[k++] = b[2];
      d[k++] = CORNERS[v * 2]; d[k++] = CORNERS[v * 2 + 1];
    }
    batch.n++;
  }
  function flush(batch) {
    batch.count = batch.n * 6;
    if (batch.n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, batch.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data, 0, batch.n * 48);
    }
    batch.n = 0;
  }

  function setup() {
    progSky = program(VS_SCREEN, FS_SKY);
    progScrim = program(VS_SCREEN, FS_SCRIM);
    progTerrain = program(VS_TERRAIN, FS_TERRAIN);
    progLine = program(VS_LINE, FS_LINE);
    progMesh = program(VS_MESH, FS_MESH);
    vaoScreen = gl.createVertexArray();

    var t = buildTerrain();
    vaoTerrain = gl.createVertexArray();
    gl.bindVertexArray(vaoTerrain);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, t.data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, t.idx, gl.STATIC_DRAW);
    terrainCount = t.idx.length;
    gl.bindVertexArray(null);

    buildPath();
    // Static lines: a drop line under each waypoint, then the route's track on the ground.
    var i;
    for (i = 0; i <= (WP.length - 1) * 10; i++) {
      var p = routePoint(i / 10);
      ground.push([p[0], height(p[0], p[2]) + 0.03, p[2]]);
    }
    lineStatic = lineBatch(WP.length + ground.length - 1, false);
    for (i = 0; i < WP.length; i++) seg(lineStatic, [WP[i][0], height(WP[i][0], WP[i][2]) + 0.02, WP[i][2]], WP[i]);
    for (i = 1; i < ground.length; i++) seg(lineStatic, ground[i - 1], ground[i]);
    flush(lineStatic);
    lineStatic.drops = WP.length * 6;
    lineRoute = lineBatch(WP.length, true);
    lineAhead = lineBatch(WP.length, true);
    lineHead = lineBatch(1, true);

    plane = { vao: gl.createVertexArray(), buf: gl.createBuffer(), count: 9 };
    gl.bindVertexArray(plane.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, plane.buf);
    gl.bufferData(gl.ARRAY_BUFFER, plane.count * 6 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);
  }

  // ---------- Colors from the CSS tokens ----------
  var probe = document.createElement("span");
  probe.className = "scene-probe";
  probe.setAttribute("aria-hidden", "true");
  stage.appendChild(probe);
  function token(name) {
    probe.style.color = "var(--" + name + ")";
    var str = getComputedStyle(probe).color;
    var m = str.match(/[\d.]+/g) || [255, 0, 255];
    var k = str.indexOf("color(") === 0 ? 1 : 255;
    return [m[0] / k, m[1] / k, m[2] / k];
  }
  var TOKENS = ["paper", "ink", "ink-2", "course", "sky", "glow", "t-low", "t-mid", "t-high", "contour", "lattice", "sun"];
  var SHADE_DARK = [0.4, 0.43, 0.56], SHADE_LIGHT = [0.66, 0.7, 0.8];
  var col = {};
  var look = LOOK.light;
  var dark = false;
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  function readColors() {
    for (var i = 0; i < TOKENS.length; i++) col[TOKENS[i]] = token(TOKENS[i]);
    var theme = root.getAttribute("data-theme") || (darkQuery.matches ? "dark" : "light");
    dark = theme === "dark";
    look = LOOK[theme];
    // The aircraft: a small dart, darker underneath, with a fin in the route color.
    var top = col.ink, under = mix3(col.ink, col.paper, 0.45), fin = col.course;
    var P = [
      [0.55, 0, 0], [-0.38, 0, 0.34], [-0.26, 0.02, 0],
      [0.55, 0, 0], [-0.26, 0.02, 0], [-0.38, 0, -0.34],
      [0.1, 0.01, 0], [-0.34, 0.01, 0], [-0.44, 0.24, 0]
    ];
    var C = [top, top, top, under, under, under, fin, fin, fin];
    var data = new Float32Array(P.length * 6);
    for (var v = 0; v < P.length; v++) {
      data.set(P[v], v * 6);
      data.set(C[v], v * 6 + 3);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, plane.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  }

  // ---------- Camera and framing ----------
  var W = 1, H = 1, dpr = 1, quality = 2;
  var wide = false;
  var copyBox = { l: 0, r: 0, b: 0 }; // the hero text, in stage pixels
  var figTop = 0;
  var cam = {
    dist: 26, sx: 0, sy: 0, fov: 0.6,
    proj: new Float32Array(16), view: new Float32Array(16), vp: new Float32Array(16),
    r: new Float32Array(3), u: new Float32Array(3), f: new Float32Array(3), eye: new Float32Array(3)
  };
  var base = { yaw: 0, pitch: 0.4 };
  var user = { yaw: 0, vel: 0, goal: null };
  var turnMin = -0.95, turnMax = 0.95; // how far the view may be turned, in radians. measure() sets it for the screen.
  var TURN_STEP = 0.32; // one press of a turn button
  var SWAY_YAW = 0.09, SWAY_PITCH = 0.018; // the slow drift of the resting view, in radians. measure() sets it for the screen.
  var LOOK_YAW = 0.05, LOOK_PITCH = 0.018; // how far a mouse pointer moves the view
  var gaze = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 }; // the pointer over the scene, -1 to 1: eased value, speed, target
  var scr = WP.map(function () { return [0, 0, 0]; }); // waypoints on screen, this frame
  var rest = WP.map(function () { return [0, 0, 0]; }); // waypoints on screen in the resting view
  var room = WP.map(function () { return 0; }); // how far the drift carries each waypoint sideways
  // Where the drift carries each waypoint, as an offset from its resting place, at the four far corners of the drift.
  var drift = [0, 1, 2, 3].map(function () { return WP.map(function () { return [0, 0]; }); });
  var tmpA = [0, 0, 0], tmpB = [0, 0, 0], tmpC = [0, 0, 0];

  function place(yaw, pitch, dist) {
    var cp = Math.cos(pitch);
    cam.eye[0] = TARGET[0] + dist * cp * Math.sin(yaw);
    cam.eye[1] = TARGET[1] + dist * Math.sin(pitch);
    cam.eye[2] = TARGET[2] + dist * cp * Math.cos(yaw);
    lookAt(cam.view, cam, cam.eye, TARGET);
    persp(cam.proj, cam.fov, W / H, 0.5, 140, cam.sx, cam.sy);
    mul(cam.vp, cam.proj, cam.view);
  }
  function toScreen(p, o) {
    var m = cam.vp;
    var w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    o[0] = ((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * W;
    o[1] = (1 - ((m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5 + 0.5)) * H;
    o[2] = w;
    return o;
  }

  // Where the route may sit: the free part of the stage, whatever its size.
  var rect = { l: 0, r: 1, t: 0, b: 1 };
  var frame = { l: 0, r: 1, t: 0, b: 1 }; // rect, adjusted for the current turn
  var fit = { stale: true, turn: 0 };
  var keepOuts = []; // labels stay clear of these: the hero text, the legend, the controls
  var textRange = document.createRange();
  function measure() {
    var sr = stage.getBoundingClientRect();
    var fr = figure.getBoundingClientRect();
    var cr = copy.getBoundingClientRect();
    W = Math.max(1, Math.round(sr.width));
    H = Math.max(1, Math.round(sr.height));
    wide = W >= 992;
    figTop = fr.top - sr.top;
    // The right edge of the text itself. The blocks around it span the full width.
    var parts = copy.querySelectorAll("h1, .lead, .actions li");
    var left = 1e9, right = 0;
    for (var n = 0; n < parts.length; n++) {
      textRange.selectNodeContents(parts[n]);
      var tr = textRange.getBoundingClientRect();
      left = Math.min(left, tr.left);
      right = Math.max(right, tr.right);
    }
    copyBox.l = left - sr.left;
    copyBox.r = right - sr.left;
    copyBox.b = cr.bottom - sr.top;
    var barH = bar && !bar.hidden ? bar.offsetHeight : 0;
    var pad = wide ? Math.max(30, (W - 1168) / 2 + 10) : parseFloat(getComputedStyle(copy).paddingLeft) + 8;
    rect = wide
      ? { l: pad + 6, r: W - pad - 18, t: 118, b: H - barH - 84 }
      : { l: pad + 6, r: W - pad - 12, t: copyBox.b + 62, b: H - barH - 58 };
    frame = { l: rect.l, r: rect.r, t: rect.t, b: rect.b };
    keepOuts = [];
    if (wide) keepOuts.push([0, 0, copyBox.r + 18, copyBox.b + 12]);
    if (bar && !bar.hidden) {
      for (var c = 0; c < bar.children.length; c++) {
        var br = bar.children[c].getBoundingClientRect();
        keepOuts.push([br.left - sr.left - 6, br.top - sr.top - 4, br.right - sr.left + 6, br.bottom - sr.top + 4]);
      }
    }
    // How far the view may be turned. Seen from the side the route closes up and its labels run
    // out of room, sooner on a narrow screen: a phone gets two presses of "Turn the view right" and
    // one of "Turn the view left". A turn to the right is a negative angle here.
    turnMin = W >= 600 ? -0.95 : -2 * TURN_STEP;
    turnMax = wide ? 0.95 : W >= 600 ? 0.5 : TURN_STEP;
    SWAY_YAW = wide ? 0.09 : 0.065; // a narrow screen has less room for the labels to travel
    cam.fov = (wide ? 30 : 40) * Math.PI / 180;
    base.yaw = (wide ? 6 : -16) * Math.PI / 180;
    base.pitch = (wide ? 13 : 28) * Math.PI / 180;
    cam.dist = 26;
    cam.sx = 0;
    cam.sy = 0;
    fit.stale = true;
    labels.stale = true;
  }

  // Keep the whole route in view from any angle: solve the distance and the lens shift.
  // The answer depends on the angle alone and changes smoothly with it. The edges of the route
  // are soft maxima, so nothing jolts when a different waypoint becomes the outermost one, and
  // the drift of the resting view is a plain orbit on top of it, with no re-framing.
  var SOFT = 5; // pixels
  var box = [0, 0, 0, 0];
  function softBox() {
    var i, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, a = 0, b = 0, c = 0, d = 0;
    for (i = 0; i < WP.length; i++) {
      toScreen(WP[i], scr[i]);
      x0 = Math.min(x0, scr[i][0]); x1 = Math.max(x1, scr[i][0]);
      y0 = Math.min(y0, scr[i][1]); y1 = Math.max(y1, scr[i][1]);
    }
    for (i = 0; i < WP.length; i++) {
      a += Math.exp((x0 - scr[i][0]) / SOFT); b += Math.exp((scr[i][0] - x1) / SOFT);
      c += Math.exp((y0 - scr[i][1]) / SOFT); d += Math.exp((scr[i][1] - y1) / SOFT);
    }
    box[0] = x0 - SOFT * Math.log(a); box[1] = x1 + SOFT * Math.log(b);
    box[2] = y0 - SOFT * Math.log(c); box[3] = y1 + SOFT * Math.log(d);
  }
  function solve(yaw, pitch) {
    var fw = frame.r - frame.l, fh = frame.b - frame.t;
    // Sit low on wide screens: more mountain above the route, less floor below it.
    var cx = (frame.l + frame.r) / 2, cy = frame.t + fh * (wide ? 0.62 : 0.5);
    for (var k = 0; k < 40; k++) {
      place(yaw, pitch, cam.dist);
      softBox();
      cam.sx += (cx - (box[0] + box[1]) / 2) / (W / 2);
      cam.sy -= (cy - (box[2] + box[3]) / 2) / (H / 2);
      var a = fw / Math.max(1, box[1] - box[0]), b = fh / Math.max(1, box[3] - box[2]);
      var scale = Math.pow(Math.pow(a, -20) + Math.pow(b, -20), -0.05); // a soft minimum of the two
      if (Math.abs(scale - 1) < 1e-4) break;
      cam.dist = clamp(cam.dist / (1 + (scale - 1) * 0.9), 8, 90);
    }
  }
  // Solve the view for the angle the visitor has turned it to, and note where the waypoints rest.
  function frameView() {
    // Turned to the right (a negative angle) the route stands up. On wide screens it then moves clear of the text.
    var lean = wide ? smooth(0.05, 0.5, -user.yaw) : 0;
    frame.l = rect.l + Math.max(0, Math.min(copyBox.r + 64, rect.r - 360) - rect.l) * lean;
    var yaw = base.yaw + user.yaw, i;
    solve(yaw, base.pitch);
    place(yaw, base.pitch, cam.dist);
    for (i = 0; i < WP.length; i++) {
      toScreen(WP[i], rest[i]);
      room[i] = 0;
    }
    // The drift swings the view left and right and, at another pace, up and down. Its four corners
    // are as far as it carries anything.
    for (var c = 0; c < 4; c++) {
      place(yaw + (c & 1 ? SWAY_YAW : -SWAY_YAW), base.pitch + (c & 2 ? SWAY_PITCH : -SWAY_PITCH), cam.dist);
      for (i = 0; i < WP.length; i++) {
        toScreen(WP[i], tmpA);
        drift[c][i][0] = tmpA[0] - rest[i][0];
        drift[c][i][1] = tmpA[1] - rest[i][1];
        room[i] = Math.max(room[i], Math.abs(drift[c][i][0]));
      }
    }
    place(yaw, base.pitch, cam.dist);
    fit.turn = user.yaw;
    fit.stale = false;
  }

  function resize() {
    var sr = stage.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, quality);
    var w = Math.max(1, Math.round(sr.width * dpr)), h = Math.max(1, Math.round(sr.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    measure();
  }

  // ---------- Labels ----------
  // The waypoint labels are real text in the page. Each frame they follow their point.
  // A label sits below right or above left of its point, the two sides the route leaves free.
  var labelEls = points.map(function (li) { return li.querySelector(".pt-label"); });
  var labels = { stale: true, time: 0, turn: 0, busy: 0, side: [], max: [], fits: [], on: [], swap: [], order: [5, 4, 0, 3, 2, 1] };

  var EDGE_GIVE = 9; // of the 12 px kept free at the screen edge, how much a label may use when it has no other place
  function labelBox(side, x, y, w, h) {
    return side === "r" ? [x + 13, y + 1, x + 15 + w, y + 3 + h] : [x - 15 - w, y - 5 - h, x - 13, y - 3];
  }
  // Does the label of waypoint i, in this box, come too close to a box in the list? In the resting
  // view a small gap has to stay free. Labels and markers ride on their waypoints, and the drift
  // moves each waypoint by a different amount, so two of them are also tried at the four corners
  // of the drift, where they may come close but must not touch. A box that rides on a waypoint
  // carries its number in b[4]. The others (text, legend, controls) stay where they are.
  function hits(box, i, list) {
    for (var j = 0; j < list.length; j++) {
      var b = list[j], m = b[4];
      if (box[0] < b[2] + 4 && box[2] > b[0] - 4 && box[1] < b[3] + 2 && box[3] > b[1] - 2) return true;
      if (!(m >= 0)) continue;
      for (var c = 0; c < 4; c++) {
        var dx = drift[c][i][0] - drift[c][m][0], dy = drift[c][i][1] - drift[c][m][1];
        if (box[0] + dx < b[2] && box[2] + dx > b[0] && box[1] + dy < b[3] && box[3] + dy > b[1]) return true;
      }
    }
    return false;
  }
  function setLabel(i, side, max) {
    labels.side[i] = side;
    labels.max[i] = max;
    labelEls[i].style.maxWidth = max;
    points[i].classList.toggle("pt-left", side === "l");
  }

  // Choose a side and a width for every label, for the resting view. The labels are laid out
  // for that pose, with room for the drift, so they never hop while the scene moves.
  // Runs on resize and when the visitor turns the view.
  function layoutLabels(now, quick) {
    var pos = rest, i, k, side;
    var options = [], tight = [];
    // What a label measures on each side. `reserve` keeps the room the drift needs free.
    function measureSides(i, reserve) {
      var el = labelEls[i], out = {};
      el.style.maxWidth = "";
      var natural = el.offsetWidth;
      for (var k = 0; k < 2; k++) {
        var side = k ? "l" : "r";
        var space = (side === "r" ? W - 12 - (pos[i][0] + 15) : pos[i][0] - 15 - 12) - reserve;
        if (space < 118) continue;
        var max = space < natural ? Math.floor(space) + "px" : "";
        el.style.maxWidth = max;
        out[side] = { max: max, w: el.offsetWidth, h: el.offsetHeight };
      }
      el.style.maxWidth = labels.max[i] || "";
      return out;
    }
    for (i = 0; i < points.length; i++) {
      options[i] = measureSides(i, room[i]);
      tight[i] = null;
    }
    var placed = keepOuts.slice(), swap = false;
    for (i = 0; i < points.length; i++) labels.swap[i] = null;
    for (k = 0; k < labels.order.length; k++) {
      i = labels.order[k];
      var marks = [];
      for (var m = 0; m < pos.length; m++) if (m !== i) marks.push([pos[m][0] - 8, pos[m][1] - 9, pos[m][0] + 8, pos[m][1] + 7, m]);
      var prefs = i >= 4 ? ["l", "r"] : ["r", "l"];
      // A side where the label fits on its natural width beats one where it has to wrap.
      if (options[i][prefs[0]] && options[i][prefs[0]].max && options[i][prefs[1]] && !options[i][prefs[1]].max) prefs.reverse();
      var pick = null;
      // First with room for the drift. A label that then has no place is tried once more with
      // most of the margin given up: close to the edge for a moment is better than not being
      // shown. It keeps enough room to stay on the screen while the view drifts.
      for (var round = 0; round < 2 && !pick; round++) {
        var opts = round ? (tight[i] = measureSides(i, Math.max(0, room[i] - EDGE_GIVE))) : options[i];
        for (var c = 0; c < 2 && !pick; c++) {
          var o = opts[prefs[c]];
          if (!o) continue;
          var bx = labelBox(prefs[c], pos[i][0], pos[i][1], o.w, o.h);
          bx[4] = i;
          if (bx[1] > 2 && bx[3] < H - 2 && !hits(bx, i, placed) && !hits(bx, i, marks)) pick = { side: prefs[c], o: o, box: bx };
        }
      }
      var fits = !!pick;
      if (!pick) {
        side = options[i][prefs[0]] ? prefs[0] : prefs[1];
        pick = { side: side, o: options[i][side] || { max: "", w: 0, h: 0 }, box: null };
      } else {
        placed.push(pick.box);
      }
      if (labels.fits[i] !== fits) {
        labels.fits[i] = fits;
        points[i].classList.toggle("pt-bare", !fits);
      }
      if (labels.side[i] === pick.side && labels.max[i] === pick.o.max) {
        points[i].classList.remove("pt-swap");
      } else if (quick || labels.side[i] === undefined || !labels.on[i]) {
        setLabel(i, pick.side, pick.o.max);
        points[i].classList.remove("pt-swap");
      } else {
        // A label that changes sides fades out, moves, and fades back in. It never jumps.
        swap = true;
        points[i].classList.add("pt-swap");
        labels.swap[i] = { side: pick.side, max: pick.o.max, at: now + 130 };
      }
    }
    labels.busy = swap ? now + 340 : 0;
    labels.turn = user.yaw;
    labels.time = now;
    labels.stale = false;
  }

  function placeLabels(now, still) {
    if (!labels.stale && now - labels.time > 220 && Math.abs(user.yaw - labels.turn) > 0.06) labels.stale = true;
    if (labels.stale && now >= labels.busy) layoutLabels(now, fixedTime >= 0);
    var snap = window.devicePixelRatio || 1;
    for (var i = 0; i < points.length; i++) {
      var sw = labels.swap[i];
      if (sw && now >= sw.at) {
        setLabel(i, sw.side, sw.max);
        points[i].classList.remove("pt-swap");
        labels.swap[i] = null;
      }
      toScreen(WP[i], scr[i]);
      var x = scr[i][0], y = scr[i][1];
      var on = shown[i] && scr[i][2] > 0 && x > 4 && x < W - 4 && y > 4 && y < H - 4;
      if (labels.on[i] !== on) {
        labels.on[i] = on;
        points[i].classList.toggle("pt-on", on);
      }
      y -= figTop;
      // At rest the text sits on whole pixels and stays crisp. While it moves it follows exactly.
      if (still) { x = Math.round(x * snap) / snap; y = Math.round(y * snap) / snap; }
      points[i].style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0)";
    }
  }

  // ---------- Time and state ----------
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  var introAt = -1; // clock value when the intro started, -1 before it starts
  var introDone = reduce.matches;
  var ringAt = 0; // clock value from which the radar ring counts
  var clock = 0; // seconds of motion time. It slows to a stop when the motion is paused.
  var last = 0;
  var paused = reduce.matches;
  var pace = paused ? 0 : 1; // how fast the clock runs, 0 to 1
  var active = 0; // when someone last moved, scrolled or pressed a key
  var visible = true;
  var seen = false;
  var raf = 0;
  var dragging = false;
  var slow = 0;
  var drawn = 0, readyAt = 0;
  var scrollP = 0, scrollS = 0; // how far the page is scrolled past the scene, and the eased value the camera uses
  var fixedTime = -1, manual = false; // test hooks
  var shown = WP.map(function () { return false; });
  var air = [0, 0, 0], airA = [0, 0, 0], airRoll = 0, airHead = 0;
  var mModel = new Float32Array(16), mMVP = new Float32Array(16);
  mModel[15] = 1;
  var lineS = -1, lineA = -1; // what the route lines were last built for

  // The intro, in seconds: the terrain rises, the aircraft flies the route to where I am today,
  // then the leg ahead is dotted in up to the destination. Everything is a function of time alone.
  var T = { rise: 0.05, riseRate: 4.4, fly0: 0.4, fly1: 3.1, dots: 0.95, cam: 1.9, end: 4.6 };
  var revealT = []; // the moment each waypoint appears
  function introState(t, st) {
    var f = (t - T.fly0) / (T.fly1 - T.fly0);
    st.t = t;
    st.rise = 0.03 + 0.97 * settle(t - T.rise, T.riseRate, T.end - T.rise);
    st.s = sNow * cruise(f, 0.25, 0.4);
    st.speed = cruiseSpeed(f, 0.25, 0.4);
    st.ahead = aheadLen * glide((t - T.fly1 + 0.1) / T.dots);
    var c = 1 - settle(t, T.cam, T.end);
    st.yaw = -0.26 * c;
    st.zoom = 1 - 0.08 * c;
    return st;
  }
  var SETTLED = { t: 1e9, rise: 1, s: 0, speed: 0, ahead: 0, yaw: 0, zoom: 1 };
  var state = { t: 0, rise: 0, s: 0, speed: 0, ahead: 0, yaw: 0, zoom: 1 };
  function timeline() {
    SETTLED.s = sNow;
    SETTLED.ahead = aheadLen;
    function when(test) { // the first moment of the intro at which the test holds
      var lo = 0, hi = T.end, st = {};
      for (var k = 0; k < 32; k++) {
        var mid = (lo + hi) / 2;
        if (test(introState(mid, st))) hi = mid; else lo = mid;
      }
      return hi;
    }
    revealT[0] = 0;
    for (var i = 1; i < WP.length; i++) {
      revealT[i] = i <= NOW_LEG
        ? when(function (st) { return st.s >= sWP[i] - 0.12; })
        : when(function (st) { return st.ahead >= aheadAt[i] - 0.18; });
    }
  }

  function sky(un) {
    gl.uniform3fv(un.uTop, col.paper);
    gl.uniform3fv(un.uSky, col.sky);
    gl.uniform3fv(un.uGlow, col.glow);
    gl.uniform3fv(un.uSunDir, SUN);
    gl.uniform1f(un.uGlowAmt, look.glow);
  }
  function lines(batch, first, count, rgb, alpha, rad, mode, padding) {
    if (!count || alpha <= 0) return;
    var u = progLine.u;
    gl.uniform4f(u.uColor, rgb[0], rgb[1], rgb[2], alpha);
    gl.uniform1f(u.uRad, rad * dpr);
    gl.uniform1f(u.uHalfW, (rad + padding) * dpr);
    gl.uniform1f(u.uMode, mode);
    gl.bindVertexArray(batch.vao);
    gl.drawArrays(gl.TRIANGLES, first, count);
  }

  function draw(now, still) {
    var st = SETTLED;
    if (!introDone) {
      var t = introAt < 0 ? 0 : clock - introAt;
      if (t >= T.end) { introDone = true; ringAt = introAt + T.end; }
      else st = introState(t, state);
    }
    if (fit.stale || fit.turn !== user.yaw) frameView();
    var sp = reduce.matches ? 0 : scrollS;
    var yaw = base.yaw + user.yaw + st.yaw + SWAY_YAW * Math.sin(clock * 0.24) + sp * (wide ? 0.3 : 0.42) + gaze.x * LOOK_YAW;
    var pitch = clamp(base.pitch + SWAY_PITCH * Math.sin(clock * 0.31) + sp * 0.1 - gaze.y * LOOK_PITCH, 0.1, 1.3);
    place(yaw, pitch, cam.dist / (st.zoom * (1 - sp * 0.1)));

    var u, L = look, i;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);

    // The aircraft's place on its path, its heading and how far it leans into the turn.
    pathPos(st.s, air);
    pathHeading(st.s, airA);
    var fx = airA[0], fy = airA[1], fz = airA[2];
    var fl = Math.hypot(fx, fy, fz);
    fx /= fl; fy /= fl; fz /= fl;
    airRoll = clamp(pathTurn(st.s) * 0.42 * st.speed * st.speed, -0.5, 0.5) + (introDone ? 0.045 * Math.sin((clock - ringAt) * 0.9) : 0);
    // Waypoints passed, and how far along the current leg the aircraft is.
    var whole = 0;
    while (whole < WP.length - 2 && st.s >= sWP[whole + 1]) whole++;
    var la = WP[whole], lb = WP[whole + 1];
    var lx = lb[0] - la[0], ly = lb[1] - la[1], lz = lb[2] - la[2];
    var along = whole + clamp(((air[0] - la[0]) * lx + (air[1] - la[1]) * ly + (air[2] - la[2]) * lz) / (lx * lx + ly * ly + lz * lz), 0, 1);
    for (i = 0; i < WP.length; i++) shown[i] = st.t >= revealT[i];

    // Terrain
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(progTerrain.p);
    u = progTerrain.u;
    sky(u);
    gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    gl.uniform1f(u.uRise, st.rise);
    gl.uniform3fv(u.uEye, cam.eye);
    gl.uniform3fv(u.uLow, col["t-low"]);
    gl.uniform3fv(u.uMid, col["t-mid"]);
    gl.uniform3fv(u.uHigh, col["t-high"]);
    gl.uniform3fv(u.uContour, col.contour);
    gl.uniform3fv(u.uLattice, col.lattice);
    gl.uniform3fv(u.uCourse, col.course);
    gl.uniform3fv(u.uLight, LIGHT);
    gl.uniform3fv(u.uSunTint, col.sun);
    gl.uniform3fv(u.uShadeCol, L.tint || (dark ? SHADE_DARK : SHADE_LIGHT));
    // One ring every 7 seconds, spreading from the aircraft like a radar return.
    var beat = introDone ? ((clock - ringAt) % 7) / 2.6 : 9;
    if (beat >= 0 && beat < 1) gl.uniform4f(u.uPulse, air[0], air[2], 0.4 + 9 * easeOut(beat), L.pulse * (1 - beat) * (1 - beat) * smooth(0, 0.06, beat) * pace);
    else gl.uniform4f(u.uPulse, 0, 0, -9, 0);
    gl.uniform1f(u.uHMax, HMAX);
    gl.uniform1f(u.uShade, L.shade);
    gl.uniform1f(u.uContourAmt, L.contour);
    gl.uniform1f(u.uLatticeAmt, L.lattice);
    gl.uniform1f(u.uStep, 0.2);
    gl.uniform1f(u.uCell, 2.0);
    gl.uniform1f(u.uHalf, HALF);
    gl.uniform1f(u.uFog, L.fog);
    gl.uniform1f(u.uSunAmt, L.sun);
    gl.bindVertexArray(vaoTerrain);
    gl.drawElements(gl.TRIANGLES, terrainCount, gl.UNSIGNED_SHORT, 0);

    // Sky, only where no terrain was drawn. That is most of the work of this pass saved.
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.useProgram(progSky.p);
    u = progSky.u;
    sky(u);
    gl.uniform3fv(u.uRight, cam.r);
    gl.uniform3fv(u.uUp, cam.u);
    gl.uniform3fv(u.uFwd, cam.f);
    var th = Math.tan(cam.fov / 2);
    gl.uniform2f(u.uTan, th * W / H, th);
    gl.uniform2f(u.uShift, cam.sx, cam.sy);
    gl.bindVertexArray(vaoScreen);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);

    // Fade to the page color behind the text. Only the part of the canvas the fade can reach is drawn.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(progScrim.p);
    u = progScrim.u;
    gl.uniform3fv(u.uPaper, col.paper);
    gl.uniform1f(u.uResY, canvas.height);
    gl.enable(gl.SCISSOR_TEST);
    // Wide: a quarter ellipse around the text block. Narrow: a band across the full width.
    var sw = canvas.width, sh = Math.ceil((copyBox.b + (wide ? 190 : 76)) * dpr) + 1;
    if (wide) {
      sw = Math.ceil((copyBox.l + (copyBox.r - copyBox.l) * 2.6) * dpr) + 1;
      gl.uniform4f(u.uScrim, copyBox.l * dpr, (copyBox.r - copyBox.l) * 2.6 * dpr, (copyBox.b + 190) * dpr, 0.6);
    } else {
      gl.uniform4f(u.uScrim, 0, 1e9, (copyBox.b + 76) * dpr, (copyBox.b - 8) / (copyBox.b + 76));
    }
    gl.scissor(0, Math.max(0, canvas.height - sh), Math.min(sw, canvas.width), Math.min(sh, canvas.height));
    gl.bindVertexArray(vaoScreen);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);

    // Lines. They only change while the aircraft or the dotted leg moves, so that is when they are rebuilt.
    var track; // how far the track on the ground reaches
    if (st.s !== lineS || st.ahead !== lineA) {
      lineS = st.s;
      lineA = st.ahead;
      for (i = 0; i < whole; i++) seg(lineRoute, WP[i], WP[i + 1]);
      if (dist3(WP[whole], air) > 1e-4) seg(lineRoute, WP[whole], air);
      flush(lineRoute);
      // The leg ahead, as far as it has been dotted in.
      var left = st.ahead, from = air, at = along, end = air;
      for (i = whole + 1; i < WP.length && left > 1e-4; i++) {
        var len = dist3(from, WP[i]), k = Math.min(1, left / len);
        end = k < 1 ? mix3(from, WP[i], k) : WP[i];
        seg(lineAhead, from, end);
        at += (i - at) * k;
        left -= len;
        from = WP[i];
      }
      flush(lineAhead);
      track = Math.max(along, at);
      lineHead.track = track;
      if (track < WP.length - 1 - 1e-4) {
        tmpB[0] = end[0]; tmpB[1] = height(end[0], end[2]) + 0.03; tmpB[2] = end[2];
        seg(lineHead, ground[Math.floor(track * 10 + 1e-6)], tmpB);
      }
      flush(lineHead);
    }
    track = lineHead.track;
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(progLine.p);
    u = progLine.u;
    gl.uniformMatrix4fv(u.uVP, false, cam.vp);
    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform1f(u.uPeriod, 9 * dpr);
    gl.uniform1f(u.uOffset, clock * 16 * dpr);
    var ready = smooth(0.6, 1.0, st.rise);
    lines(lineStatic, lineStatic.drops, Math.floor(track * 10 + 1e-6) * 6, col.course, 0.24 * ready, 1.1, 0, 1.5);
    lines(lineHead, 0, lineHead.count, col.course, 0.24 * ready, 1.1, 0, 1.5);
    // Each drop line fades in with its waypoint.
    for (i = 0; i < WP.length; i++) lines(lineStatic, i * 6, 6, col["ink-2"], 0.55 * ready * smooth(0, 0.45, st.t - revealT[i]), 0.6, 0, 1.5);
    lines(lineRoute, 0, lineRoute.count, col.course, dark ? 0.3 : 0.14, 7, 2, 12);
    lines(lineRoute, 0, lineRoute.count, col.course, 1, 1.5, 0, 1.5);
    lines(lineAhead, 0, lineAhead.count, col.course, 0.95, 1.25, 1, 1.5);

    // Aircraft
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    var rx = -fz, rz = fx, rl = Math.hypot(rx, rz);
    rx /= rl; rz /= rl;
    var ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    // Lean into the turn: the wing on the inside of the turn goes down.
    var cr = Math.cos(airRoll), sr = Math.sin(airRoll);
    var wx = rx * cr - ux * sr, wy = -uy * sr, wz = rz * cr - uz * sr;
    var vx = ux * cr + rx * sr, vy = uy * cr, vz = uz * cr + rz * sr;
    var sc = (wide ? 0.034 : 0.04) * cam.dist;
    var bob = 0.035 * Math.sin(clock * 1.3);
    mModel[0] = fx * sc; mModel[1] = fy * sc; mModel[2] = fz * sc;
    mModel[4] = vx * sc; mModel[5] = vy * sc; mModel[6] = vz * sc;
    mModel[8] = wx * sc; mModel[9] = wy * sc; mModel[10] = wz * sc;
    mModel[12] = air[0]; mModel[13] = air[1] + bob + 0.02; mModel[14] = air[2];
    mul(mMVP, cam.vp, mModel);
    gl.useProgram(progMesh.p);
    gl.uniformMatrix4fv(progMesh.u.uMVP, false, mMVP);
    gl.bindVertexArray(plane.vao);
    gl.drawArrays(gl.TRIANGLES, 0, plane.count);
    gl.bindVertexArray(null);
    airHead = Math.atan2(fz, fx);

    placeLabels(now, still);
    drawn++;
  }

  // ---------- The frame loop ----------
  // Is anyone there? After a minute with no sign of the visitor the scene comes to rest,
  // and the first movement, scroll or key press sets it going again.
  function wanted(now) { return paused || now - active > 60000 ? 0 : 1; }
  function turning() { return dragging || user.goal !== null || user.vel !== 0 || user.yaw > turnMax || user.yaw < turnMin; }
  function looking() {
    var on = paused || reduce.matches ? 0 : 1;
    return Math.abs(gaze.tx * on - gaze.x) > 1e-3 || Math.abs(gaze.ty * on - gaze.y) > 1e-3 || Math.abs(gaze.vx) > 2e-3 || Math.abs(gaze.vy) > 2e-3;
  }
  function animating(now) {
    return !introDone || turning() || looking() || pace > 0 || wanted(now) > 0 || Math.abs(scrollP - scrollS) > 5e-4 || now < labels.busy;
  }
  // Move everything forward by dt seconds.
  function advance(dt, now) {
    var want = wanted(now);
    // The clock itself slows down and speeds up, so pausing never stops anything dead.
    if (pace !== want) {
      pace += (want - pace) * (1 - Math.exp(-dt / 0.16));
      if (Math.abs(want - pace) < 0.002) pace = want;
    }
    clock += dt * (introDone ? pace : 1);
    // The intro waits for a few steady frames, so it never plays while the page is still loading.
    if (introAt < 0 && !introDone && seen && drawn >= 3 && now - readyAt > 140) introAt = clock;
    if (scrollS !== scrollP) {
      scrollS += (scrollP - scrollS) * (1 - Math.exp(-dt * 16));
      if (Math.abs(scrollP - scrollS) < 5e-4) scrollS = scrollP;
    }
    var n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n, i;
    // The view leans a little towards a mouse pointer. Paused motion means this too.
    if (looking()) {
      var on = paused || reduce.matches ? 0 : 1;
      for (i = 0; i < n; i++) {
        gaze.vx += ((gaze.tx * on - gaze.x) * 49 - gaze.vx * 14) * h;
        gaze.vy += ((gaze.ty * on - gaze.y) * 49 - gaze.vy * 14) * h;
        gaze.x += gaze.vx * h;
        gaze.y += gaze.vy * h;
      }
    } else {
      gaze.vx = gaze.vy = 0;
    }
    if (dragging) return;
    var goal = user.goal;
    // Past the limit the view eases back, it does not stop dead.
    if (goal === null && (user.yaw > turnMax || user.yaw < turnMin)) goal = clamp(user.yaw, turnMin, turnMax);
    if (goal !== null) {
      // A critically damped spring: it starts gently, arrives without overshoot, and a new press
      // or a flick of the finger carries its speed over. Small steps keep it exact on slow frames.
      for (i = 0; i < n; i++) {
        user.vel += ((goal - user.yaw) * 110 - user.vel * 21) * h;
        user.yaw += user.vel * h;
      }
      if (Math.abs(goal - user.yaw) < 4e-4 && Math.abs(user.vel) < 4e-3) {
        user.yaw = goal;
        user.vel = 0;
        user.goal = null;
        labels.stale = true;
      }
    } else if (user.vel !== 0) {
      user.yaw += user.vel * dt;
      user.vel *= Math.pow(0.02, dt);
      if (Math.abs(user.vel) < 2e-3) { user.vel = 0; labels.stale = true; }
    }
  }
  function tick(now) {
    raf = 0;
    var busy = !introDone || turning() || looking() || scrollS !== scrollP;
    // Screens faster than 100 Hz: while only the slow drift is left, every other frame is enough.
    if (!busy && last && now - last < 10) {
      raf = requestAnimationFrame(tick);
      return;
    }
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    advance(dt, now);
    var go = visible && !document.hidden && animating(now);
    draw(now, !go);
    go = go || (visible && !document.hidden && now < labels.busy); // a label started to change sides in this frame
    // Step the resolution down when frames keep running long (below about 25 a second) for over a second.
    slow = dt > 0.04 && now - readyAt > 400 ? slow + dt : Math.max(0, slow - dt);
    if (slow > 1.2 && quality > 1) {
      quality = Math.max(1, quality - 0.5);
      slow = 0;
      resize();
    }
    if (go) raf = requestAnimationFrame(tick);
  }
  function request() {
    if (!raf && visible && !document.hidden && fixedTime < 0 && !manual) {
      last = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  function setPaused(v) {
    paused = v;
    if (pauseBtn) {
      pauseBtn.setAttribute("data-state", v ? "paused" : "playing");
      pauseBtn.querySelector(".vh").textContent = v ? "Play motion" : "Pause motion";
    }
    active = performance.now();
    request();
  }
  function endIntro() {
    if (introDone) return;
    introDone = true;
    ringAt = clock;
  }
  function fail() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    visible = false;
    useStatic();
  }

  // ---------- Start ----------
  // The heavy part (shaders, terrain) runs after the first paint, so the text never waits for it.
  function start() {
    try {
      setup();
      timeline();
      if (bar) bar.hidden = false;
      readColors();
      resize();
      active = readyAt = performance.now();
      draw(readyAt, true);
      if (gl.getError() !== gl.NO_ERROR) throw new Error("gl");
    } catch (err) {
      return fail();
    }
    stage.setAttribute("data-scene", "ready");
    setPaused(paused);

    canvas.addEventListener("webglcontextlost", function (ev) {
      ev.preventDefault();
      fail();
    });

    // Redraw in the same frame as the resize, so the canvas never shows an empty frame.
    function refit() {
      resize();
      draw(performance.now(), fixedTime >= 0 || manual || !animating(performance.now()));
      request();
    }
    if (window.ResizeObserver) new ResizeObserver(refit).observe(stage);
    else window.addEventListener("resize", refit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);

    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) request();
      }).observe(stage);
      // The intro waits until enough of the scene is on screen to be seen.
      new IntersectionObserver(function (entries, io) {
        if (entries[0].intersectionRatio >= 0.3) {
          seen = true;
          io.disconnect();
          request();
        }
      }, { threshold: [0.3] }).observe(figure);
    } else {
      seen = true;
    }
    // Coming back to the tab counts as a sign that someone is there.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) active = performance.now();
      request();
    });
    function wake() {
      var asleep = !paused && performance.now() - active > 60000;
      active = performance.now();
      if (asleep) request();
    }
    ["pointermove", "pointerdown", "keydown", "touchstart", "wheel"].forEach(function (name) {
      window.addEventListener(name, wake, { passive: true });
    });
    function readScroll() {
      var p = clamp(window.scrollY / Math.max(1, H), 0, 1);
      if (Math.abs(p - scrollP) > 0.002 || (p === 0 && scrollP !== 0)) {
        scrollP = p;
        request();
      }
    }
    window.addEventListener("scroll", function () {
      wake();
      readScroll();
    }, { passive: true });
    readScroll();
    scrollS = scrollP;

    function recolor() {
      readColors();
      if (fixedTime >= 0 || manual) draw(performance.now(), true); else if (raf) return; else { draw(performance.now(), true); request(); }
    }
    new MutationObserver(recolor).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    darkQuery.addEventListener("change", recolor);
    reduce.addEventListener("change", function () {
      if (reduce.matches) {
        endIntro();
        setPaused(true);
      }
    });

    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        endIntro();
        setPaused(!paused);
      });
    }
    Array.prototype.forEach.call(stage.querySelectorAll("[data-turn]"), function (btn) {
      btn.addEventListener("click", function () {
        user.goal = clamp((user.goal === null ? user.yaw : user.goal) + Number(btn.getAttribute("data-turn")) * TURN_STEP, turnMin, turnMax);
        active = performance.now();
        request();
      });
    });

    // Drag to turn the scene. Vertical swipes still scroll the page (touch-action: pan-y in CSS).
    var px = 0, pt = 0, pid = null;
    stage.addEventListener("pointerdown", function (ev) {
      var t = ev.target;
      if (ev.button || !(t === canvas || figure.contains(t)) || (t.closest && t.closest("button, a"))) return;
      dragging = true;
      pid = ev.pointerId;
      px = ev.clientX;
      pt = ev.timeStamp;
      user.vel = 0;
      user.goal = null;
      stage.classList.add("is-dragging");
      request();
    });
    // A mouse pointer over the scene tilts the view a little towards it.
    stage.addEventListener("pointermove", function (ev) {
      if (ev.pointerType !== "mouse") return;
      gaze.tx = clamp(ev.clientX / Math.max(1, window.innerWidth) * 2 - 1, -1, 1);
      gaze.ty = clamp(ev.clientY / Math.max(1, window.innerHeight) * 2 - 1, -1, 1);
      request();
    });
    stage.addEventListener("pointerleave", function () {
      gaze.tx = gaze.ty = 0;
      request();
    });
    window.addEventListener("pointermove", function (ev) {
      if (!dragging || ev.pointerId !== pid) return;
      var dyaw = -(ev.clientX - px) / Math.max(320, W) * 3.2;
      // Resistance past the limit.
      if ((user.yaw > turnMax && dyaw > 0) || (user.yaw < turnMin && dyaw < 0)) dyaw *= 0.25;
      user.yaw += dyaw;
      // The speed of the hand, averaged over the last few moves, becomes the glide on release.
      var v = clamp(dyaw / (Math.max(1, ev.timeStamp - pt) / 1000), -3, 3);
      user.vel += (v - user.vel) * 0.5;
      px = ev.clientX;
      pt = ev.timeStamp;
    });
    function endDrag(ev) {
      if (!dragging || ev.pointerId !== pid) return;
      dragging = false;
      stage.classList.remove("is-dragging");
      if (ev.timeStamp - pt > 120) user.vel = 0;
      labels.stale = true;
      request();
    }
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);

    // Test hooks, off unless a test harness sets window.__sceneTest before this script runs.
    // at(seconds, turnDegrees) renders one exact moment: seconds of intro, or a settled frame after it.
    // manual() hands the clock to the harness: step(dt) then runs the same code as a live frame.
    if (window.__sceneTest) {
      var simNow = 0;
      window.__scene = {
        at: function (seconds, turn) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          fixedTime = seconds;
          introAt = 0;
          clock = seconds;
          introDone = seconds >= T.end;
          ringAt = T.end;
          pace = paused ? 0 : 1;
          user.yaw = (turn || 0) * Math.PI / 180;
          user.vel = 0;
          user.goal = null;
          scrollS = scrollP = clamp(window.scrollY / Math.max(1, H), 0, 1);
          gaze.x = gaze.y = gaze.vx = gaze.vy = gaze.tx = gaze.ty = 0;
          labels.time = -1e9; // no wall-clock throttle here: frames are rendered out of real time
          labels.busy = 0;
          draw(0, false);
          return stage.getAttribute("data-scene");
        },
        manual: function (restart) {
          if (raf) cancelAnimationFrame(raf);
          raf = 0;
          manual = true;
          fixedTime = -1;
          simNow = performance.now();
          if (restart) {
            introAt = -1; introDone = reduce.matches; clock = 0; drawn = 0; readyAt = simNow; active = simNow;
            user.yaw = 0; user.vel = 0; user.goal = null; pace = paused ? 0 : 1;
          }
        },
        step: function (dt) {
          simNow += dt * 1000;
          scrollP = clamp(window.scrollY / Math.max(1, H), 0, 1);
          if (!window.__sceneAway) active = simNow;
          advance(dt, simNow);
          draw(simNow, !animating(simNow));
        },
        probe: function () {
          var a = toScreen(air, tmpA), ax = a[0], ay = a[1];
          tmpC[0] = air[0] + Math.cos(airHead) * 0.3; tmpC[1] = air[1]; tmpC[2] = air[2] + Math.sin(airHead) * 0.3;
          var h = toScreen(tmpC, tmpA);
          return {
            wp: WP.map(function (p) { var q = toScreen(p, [0, 0, 0]); return [q[0], q[1]]; }),
            air: [ax, ay], head: Math.atan2(h[1] - ay, h[0] - ax), roll: airRoll, dist: cam.dist, sx: cam.sx, sy: cam.sy,
            turn: user.yaw, pace: pace, clock: clock, look: [gaze.x, gaze.y], intro: introDone ? -1 : introAt < 0 ? 0 : clock - introAt,
            on: labels.on.slice(), side: labels.side.slice(), scroll: scrollS
          };
        },
        info: function () { return { W: W, H: H, dpr: dpr, dist: cam.dist, quality: quality, paused: paused, wide: wide, frames: drawn, end: T.end, reveal: revealT.slice(), room: room.slice(), turnMin: turnMin, turnMax: turnMax, turnStep: TURN_STEP, animating: animating(manual ? simNow : performance.now()) }; }
      };
    }

    request();
  }

  stage.setAttribute("data-scene", "loading"); // tells theme.js that the scene is on its way
  requestAnimationFrame(function () { setTimeout(start, 0); });
})();
