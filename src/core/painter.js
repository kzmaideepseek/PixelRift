/* ============================================================
   painter.js — 像素绘制原语
   所有绘制都吸附到整数像素网格，保证放大后是干净的方块。
   附带一套 3x5 微型点阵字体（世界内文字 / 伤害数字）。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  /* ---------------- 3x5 点阵字体 ---------------- */
  var FONT = {
    "A": ["111", "101", "111", "101", "101"],
    "B": ["110", "101", "110", "101", "110"],
    "C": ["011", "100", "100", "100", "011"],
    "D": ["110", "101", "101", "101", "110"],
    "E": ["111", "100", "110", "100", "111"],
    "F": ["111", "100", "110", "100", "100"],
    "G": ["011", "100", "101", "101", "011"],
    "H": ["101", "101", "111", "101", "101"],
    "I": ["111", "010", "010", "010", "111"],
    "J": ["001", "001", "001", "101", "010"],
    "K": ["101", "101", "110", "101", "101"],
    "L": ["100", "100", "100", "100", "111"],
    "M": ["101", "111", "111", "101", "101"],
    "N": ["101", "111", "111", "111", "101"],
    "O": ["111", "101", "101", "101", "111"],
    "P": ["111", "101", "111", "100", "100"],
    "Q": ["111", "101", "101", "111", "001"],
    "R": ["111", "101", "110", "101", "101"],
    "S": ["011", "100", "010", "001", "110"],
    "T": ["111", "010", "010", "010", "010"],
    "U": ["101", "101", "101", "101", "111"],
    "V": ["101", "101", "101", "101", "010"],
    "W": ["101", "101", "111", "111", "101"],
    "X": ["101", "101", "010", "101", "101"],
    "Y": ["101", "101", "010", "010", "010"],
    "Z": ["111", "001", "010", "100", "111"],
    "0": ["111", "101", "101", "101", "111"],
    "1": ["010", "110", "010", "010", "111"],
    "2": ["111", "001", "111", "100", "111"],
    "3": ["111", "001", "111", "001", "111"],
    "4": ["101", "101", "111", "001", "001"],
    "5": ["111", "100", "111", "001", "111"],
    "6": ["111", "100", "111", "101", "111"],
    "7": ["111", "001", "010", "010", "010"],
    "8": ["111", "101", "111", "101", "111"],
    "9": ["111", "101", "111", "001", "111"],
    "+": ["000", "010", "111", "010", "000"],
    "-": ["000", "000", "111", "000", "000"],
    "!": ["010", "010", "010", "000", "010"],
    ".": ["000", "000", "000", "000", "010"],
    ",": ["000", "000", "000", "010", "100"],
    ":": ["000", "010", "000", "010", "000"],
    "/": ["001", "001", "010", "100", "100"],
    "*": ["000", "101", "010", "101", "000"],
    "?": ["111", "001", "011", "000", "010"],
    "'": ["010", "010", "000", "000", "000"],
    "x": ["000", "101", "010", "101", "000"],
    "%": ["101", "001", "010", "100", "101"],
    " ": ["000", "000", "000", "000", "000"]
  };

  var P = {
    ctx: null,
    canvas: null,
    blend: "source-over",
    _alpha: 1,
    _tx: 0,
    _ty: 0,

    init: function (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.ctx.imageSmoothingEnabled = false;
      this.ctx.textBaseline = "top";
    },

    /* ---------- 状态 ---------- */
    setBlend: function (mode) {
      if (this.blend !== mode) {
        this.blend = mode;
        this.ctx.globalCompositeOperation = mode;
      }
    },
    additive: function () { this.setBlend("lighter"); },
    normal: function () { this.setBlend("source-over"); },
    setAlpha: function (a) { this.ctx.globalAlpha = a; },
    reset: function () {
      this.setBlend("source-over");
      this.ctx.globalAlpha = 1;
    },

    /* ---------- 基础 ---------- */
    clear: function (color) {
      var c = this.ctx;
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
      c.fillStyle = color || "#05050a";
      c.fillRect(0, 0, PR.W, PR.H);
      this.blend = "source-over";
    },

    px: function (x, y, color) {
      this.ctx.fillStyle = color;
      this.ctx.fillRect(x | 0, y | 0, 1, 1);
    },

    rect: function (x, y, w, h, color) {
      if (w <= 0 || h <= 0) return;
      this.ctx.fillStyle = color;
      this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    },

    /* 描边矩形（1px 线宽，内描边） */
    box: function (x, y, w, h, color) {
      x = Math.round(x); y = Math.round(y);
      w = Math.round(w); h = Math.round(h);
      if (w <= 0 || h <= 0) return;
      this.ctx.fillStyle = color;
      this.ctx.fillRect(x, y, w, 1);
      this.ctx.fillRect(x, y + h - 1, w, 1);
      this.ctx.fillRect(x, y, 1, h);
      this.ctx.fillRect(x + w - 1, y, 1, h);
    },

    /* 带阴影的凸起面板 */
    panel: function (x, y, w, h, fill, light, dark) {
      this.rect(x, y, w, h, fill);
      this.rect(x, y, w, 1, light);
      this.rect(x, y, 1, h, light);
      this.rect(x, y + h - 1, w, 1, dark);
      this.rect(x + w - 1, y, 1, h, dark);
    },

    /* Bresenham 直线 */
    line: function (x0, y0, x1, y1, color) {
      x0 = Math.round(x0); y0 = Math.round(y0);
      x1 = Math.round(x1); y1 = Math.round(y1);
      var dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
      var dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
      var err = dx + dy, e2;
      var ctx = this.ctx;
      ctx.fillStyle = color;
      var guard = 0;
      while (guard++ < 2000) {
        ctx.fillRect(x0, y0, 1, 1);
        if (x0 === x1 && y0 === y1) break;
        e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    },

    /* 粗线（按半径扩成方块） */
    thickLine: function (x0, y0, x1, y1, color, r) {
      r = r || 1;
      x0 = Math.round(x0); y0 = Math.round(y0);
      x1 = Math.round(x1); y1 = Math.round(y1);
      var dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
      var dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
      var err = dx + dy, e2;
      var ctx = this.ctx;
      ctx.fillStyle = color;
      var guard = 0;
      while (guard++ < 2000) {
        ctx.fillRect(x0 - r, y0 - r, r * 2 + 1, r * 2 + 1);
        if (x0 === x1 && y0 === y1) break;
        e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    },

    /* 实心像素圆 */
    circle: function (cx, cy, r, color) {
      if (r <= 0) { this.px(cx, cy, color); return; }
      var ctx = this.ctx;
      ctx.fillStyle = color;
      cx = Math.round(cx); cy = Math.round(cy);
      var r2 = r * r;
      var ri = Math.ceil(r);
      for (var y = -ri; y <= ri; y++) {
        var span = Math.floor(Math.sqrt(Math.max(0, r2 - y * y)));
        if (span <= 0 && Math.abs(y) > r) continue;
        ctx.fillRect(cx - span, cy + y, span * 2 + 1, 1);
      }
    },

    /* 像素圆环 */
    ring: function (cx, cy, r, color, thickness) {
      thickness = thickness || 1;
      var ctx = this.ctx;
      ctx.fillStyle = color;
      cx = Math.round(cx); cy = Math.round(cy);
      var rIn = Math.max(0, r - thickness);
      var ri = Math.ceil(r);
      for (var y = -ri; y <= ri; y++) {
        var y2 = y * y;
        if (y2 > r * r) continue;
        var outer = Math.floor(Math.sqrt(r * r - y2));
        var inner = y2 < rIn * rIn ? Math.floor(Math.sqrt(rIn * rIn - y2)) : -1;
        if (inner < 0) {
          ctx.fillRect(cx - outer, cy + y, outer * 2 + 1, 1);
        } else {
          ctx.fillRect(cx - outer, cy + y, outer - inner, 1);
          ctx.fillRect(cx + inner + 1, cy + y, outer - inner, 1);
        }
      }
    },

    /* 扇形环（用于刀光 / 冲击波） */
    arc: function (cx, cy, r, a0, a1, color, thickness) {
      thickness = thickness || 1;
      var steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r * 0.9));
      var ctx = this.ctx;
      ctx.fillStyle = color;
      for (var i = 0; i <= steps; i++) {
        var a = a0 + (a1 - a0) * (i / steps);
        var ca = Math.cos(a), sa = Math.sin(a);
        for (var t = 0; t < thickness; t++) {
          var rr = r - t;
          ctx.fillRect(Math.round(cx + ca * rr), Math.round(cy + sa * rr), 1, 1);
        }
      }
    },

    /* 有序抖动填充（1/2 棋盘） */
    ditherRect: function (x, y, w, h, c1, c2, mode) {
      x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
      this.rect(x, y, w, h, c1);
      var ctx = this.ctx;
      ctx.fillStyle = c2;
      var step = mode === 2 ? 2 : 1;
      for (var j = 0; j < h; j += step) {
        for (var i = (j / step) % 2 === 0 ? 0 : 1; i < w; i += 2) {
          ctx.fillRect(x + i, y + j, 1, 1);
        }
      }
    },

    /* 半透明覆盖整屏（不用 globalAlpha 抖动，保持像素味） */
    overlay: function (color, alpha) {
      var ctx = this.ctx;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, PR.W, PR.H);
      ctx.globalAlpha = 1;
    },

    /* ---------- 文字 ---------- */
    glyph: function (ch, x, y, color, scale) {
      var g = FONT[ch] || FONT[ch.toUpperCase()];
      if (!g) return;
      var ctx = this.ctx;
      ctx.fillStyle = color;
      scale = scale || 1;
      for (var r = 0; r < 5; r++) {
        var row = g[r];
        for (var c = 0; c < 3; c++) {
          if (row.charCodeAt(c) === 49) {
            ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
          }
        }
      }
    },

    textW: function (str, scale) {
      scale = scale || 1;
      return str.length * 4 * scale - scale;
    },

    /* 带描边阴影的点阵文字 */
    text: function (str, x, y, color, scale, shadow) {
      scale = scale || 1;
      x = Math.round(x); y = Math.round(y);
      str = String(str);
      if (shadow) {
        for (var i = 0; i < str.length; i++) {
          this.glyph(str[i], x + i * 4 * scale + scale, y + scale, shadow, scale);
        }
      }
      for (var j = 0; j < str.length; j++) {
        this.glyph(str[j], x + j * 4 * scale, y, color, scale);
      }
    },

    textC: function (str, cx, y, color, scale, shadow) {
      scale = scale || 1;
      var w = this.textW(String(str), scale);
      this.text(str, cx - w / 2, y, color, scale, shadow);
    },

    /* 抖动文字（故障感） */
    textJitter: function (str, x, y, color, scale, amt, seed) {
      scale = scale || 1;
      for (var i = 0; i < str.length; i++) {
        var ox = Math.round(M.noise1(seed + i * 3.1) * amt);
        var oy = Math.round(M.noise1(seed * 2.3 + i * 5.7) * amt);
        this.glyph(str[i], x + i * 4 * scale + ox, y + oy, color, scale);
      }
    }
  };

  /* 暴露点阵字库，供高清 UI 层复用 */
  P.FONT = FONT;

  PR.Painter = P;

})(window.PR);
