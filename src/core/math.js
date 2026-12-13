/* ============================================================
   math.js — 数学 / 随机 / 缓动 / 噪声
   ============================================================ */
(function (PR) {
  "use strict";

  var M = {};

  M.TAU = Math.PI * 2;
  M.PI = Math.PI;

  M.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  M.clamp01 = function (v) { return v < 0 ? 0 : (v > 1 ? 1 : v); };
  M.lerp = function (a, b, t) { return a + (b - a) * t; };
  M.mix = M.lerp;

  /* 与帧率无关的指数逼近 */
  M.damp = function (a, b, lambda, dt) {
    return M.lerp(a, b, 1 - Math.exp(-lambda * dt));
  };

  /* 每帧朝目标移动固定量 */
  M.approach = function (a, b, step) {
    if (a < b) return Math.min(a + step, b);
    return Math.max(a - step, b);
  };

  M.sign = function (v) { return v < 0 ? -1 : (v > 0 ? 1 : 0); };
  M.dist = function (ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    return Math.sqrt(dx * dx + dy * dy);
  };
  M.dist2 = function (ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    return dx * dx + dy * dy;
  };
  M.angle = function (ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); };
  M.angleDiff = function (a, b) {
    var d = (b - a) % M.TAU;
    if (d > Math.PI) d -= M.TAU;
    if (d < -Math.PI) d += M.TAU;
    return d;
  };
  M.rotateTowards = function (cur, target, maxStep) {
    var d = M.angleDiff(cur, target);
    if (Math.abs(d) <= maxStep) return target;
    return cur + M.sign(d) * maxStep;
  };

  /* ---------- 随机数（可播种，保证重开一致） ---------- */
  var _seed = 0x2f6e2b1 >>> 0;
  M.setSeed = function (s) { _seed = (s >>> 0) || 1; };

  /* xorshift32 */
  M.rand = function () {
    var x = _seed;
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5;  x >>>= 0;
    _seed = x;
    return x / 4294967296;
  };

  M.randRange = function (a, b) { return a + M.rand() * (b - a); };
  M.randInt = function (a, b) { return Math.floor(a + M.rand() * (b - a + 1)); };
  M.randSign = function () { return M.rand() < 0.5 ? -1 : 1; };
  M.chance = function (p) { return M.rand() < p; };
  M.pick = function (arr) { return arr[Math.floor(M.rand() * arr.length) % arr.length]; };

  M.shuffle = function (arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(M.rand() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  };

  /* 环形随机点 */
  M.randCircle = function (r) {
    var a = M.rand() * M.TAU;
    var d = Math.sqrt(M.rand()) * r;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d };
  };

  /* 高斯近似（3 次均匀平均） */
  M.gauss = function () {
    return (M.rand() + M.rand() + M.rand()) / 1.5 - 1;
  };

  /* ---------- 缓动 ---------- */
  var E = {};
  E.linear = function (t) { return t; };
  E.inQuad = function (t) { return t * t; };
  E.outQuad = function (t) { return t * (2 - t); };
  E.inOutQuad = function (t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; };
  E.outCubic = function (t) { var u = t - 1; return u * u * u + 1; };
  E.inCubic = function (t) { return t * t * t; };
  E.outBack = function (t) {
    var c1 = 1.70158, c3 = c1 + 1, u = t - 1;
    return 1 + c3 * u * u * u + c1 * u * u;
  };
  E.outElastic = function (t) {
    if (t === 0 || t === 1) return t;
    var c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  };
  E.outBounce = function (t) {
    var n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
    if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
    t -= 2.625 / d1; return n1 * t * t + 0.984375;
  };
  E.inOutSine = function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; };
  M.E = E;

  /* ---------- 一维值噪声（用于火焰抖动等） ---------- */
  var perm = new Uint8Array(512);
  (function initPerm() {
    var p = [];
    for (var i = 0; i < 256; i++) p[i] = i;
    var s = 1337;
    for (var j = 255; j > 0; j--) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      var k = s % (j + 1);
      var t = p[j]; p[j] = p[k]; p[k] = t;
    }
    for (var m = 0; m < 512; m++) perm[m] = p[m & 255];
  })();

  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }

  M.noise1 = function (x) {
    var xi = Math.floor(x) & 255;
    var xf = x - Math.floor(x);
    var u = fade(xf);
    var a = perm[xi] / 255;
    var b = perm[xi + 1] / 255;
    return (a + (b - a) * u) * 2 - 1;
  };

  M.fbm1 = function (x, oct) {
    var v = 0, amp = 0.5, f = 1;
    for (var i = 0; i < (oct || 3); i++) {
      v += M.noise1(x * f) * amp;
      f *= 2; amp *= 0.5;
    }
    return v;
  };

  /* 二维值噪声：地面斑驳 / 云雾 */
  function hash2(x, y) {
    var h = perm[(x & 255)] * 374761393 + perm[(y & 255)] * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) & 0xffff) / 65535;
  }

  M.noise2 = function (x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = fade(xf), v = fade(yf);
    var a = hash2(xi, yi);
    var b = hash2(xi + 1, yi);
    var c = hash2(xi, yi + 1);
    var d = hash2(xi + 1, yi + 1);
    return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
  };

  M.fbm2 = function (x, y, oct) {
    var v = 0, amp = 0.5, f = 1;
    for (var i = 0; i < (oct || 3); i++) {
      v += M.noise2(x * f, y * f) * amp;
      f *= 2; amp *= 0.5;
    }
    return v;
  };

  /* ---------- 颜色工具（#rrggbb ↔ rgb） ---------- */
  M.hexToRgb = function (hex) {
    var h = hex.replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  };

  M.rgbToHex = function (r, g, b) {
    r = M.clamp(Math.round(r), 0, 255);
    g = M.clamp(Math.round(g), 0, 255);
    b = M.clamp(Math.round(b), 0, 255);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  };

  M.mixColor = function (c1, c2, t) {
    var a = M.hexToRgb(c1), b = M.hexToRgb(c2);
    return M.rgbToHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
  };

  M.brightness = function (hex) {
    var c = M.hexToRgb(hex);
    return (c.r * 0.299 + c.g * 0.587 + c.b * 0.114) / 255;
  };

  /* 量化到固定色阶，保证像素味 */
  M.quantize = function (hex, steps) {
    steps = steps || 5;
    var c = M.hexToRgb(hex);
    var q = function (v) { return Math.round(v / 255 * (steps - 1)) / (steps - 1) * 255; };
    return M.rgbToHex(q(c.r), q(c.g), q(c.b));
  };

  /* 数组随机取样不重复 */
  M.sample = function (arr, n) {
    var copy = arr.slice();
    M.shuffle(copy);
    return copy.slice(0, n);
  };

  PR.M = M;

})(window.PR);
