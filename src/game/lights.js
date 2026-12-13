/* ============================================================
   lights.js — 动态灯光
   竞技场夜晚氛围：火把 / 岩浆 / 弹道 / 爆炸 / 玩家法杖 都发光。
   实现原理：预渲染光斑贴图（径向渐变缓存，按颜色复用），
   每帧在世界层 additive 叠加，数量上限保护性能。
   glow 粒子自动成为光源——所有爆炸/火花零改动接入。
   ============================================================ */
(function (PR) {
  "use strict";

  var L = {
    list: [],
    MAX: 56,
    _sprites: {},     /* 颜色 → 光斑贴图缓存 */

    clear: function () { this.list.length = 0; },

    /* 注册一个光源（世界坐标）。r=半径(世界px) i=强度0~1 */
    add: function (x, y, r, color, i) {
      if (this.list.length >= this.MAX) return;
      this.list.push({ x: x, y: y, r: r, color: color, i: i });
    },

    /* 光斑贴图：中心白热 → 主色 → 透明（headless 无真实 DOM 时返回 null） */
    _sprite: function (color) {
      if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
      var s = this._sprites[color];
      if (s) return s;
      var size = 128;
      var cv = document.createElement("canvas");
      cv.width = size; cv.height = size;
      var c = cv.getContext("2d");
      var g = c.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      g.addColorStop(0, "rgba(255,255,255,0.9)");
      g.addColorStop(0.25, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, size, size);
      this._sprites[color] = cv;
      return cv;
    },

    /* 世界层绘制：Camera 坐标系内调用（restore 之前） */
    draw: function (pt, viewW, viewH) {
      var list = this.list;
      if (list.length === 0) return;
      var c = pt.ctx;
      var cx0 = PR.Camera.x, cy0 = PR.Camera.y;
      pt.additive();
      for (var i = 0; i < list.length; i++) {
        var l = list[i];
        /* 视口剔除：光源完全出屏就不画 */
        if (l.x < cx0 - l.r || l.x > cx0 + viewW + l.r ||
            l.y < cy0 - l.r || l.y > cy0 + viewH + l.r) continue;
        var spr = this._sprite(l.color);
        if (!spr) continue;
        c.globalAlpha = l.i;
        c.drawImage(spr, l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      }
      c.globalAlpha = 1;
      pt.normal();
      this.clear();
    }
  };

  PR.Lights = L;

})(window.PR);
