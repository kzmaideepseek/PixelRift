/* ============================================================
   particles.js — 对象池粒子系统
   所有特效的底层燃料。支持普通 / 叠加发光两种混合模式。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var MAX = 2400;

  var P = {
    pool: [],
    free: [],
    live: 0,
    max: MAX,

    init: function () {
      this.pool.length = 0;
      this.free.length = 0;
      for (var i = 0; i < MAX; i++) {
        this.pool.push({
          active: false,
          x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0,
          life: 0, max: 1,
          size: 1, w: 1, h: 1,
          color: "#fff", color2: null,
          drag: 0, grav: 0,
          glow: false,
          shape: 0,        /* 0 方块 1 拖尾线段 2 圆点 3 十字 */
          fade: 1,         /* 1 线性淡出 0 不淡 2 末段快闪 */
          spin: 0, rot: 0,
          layer: 0
        });
        this.free.push(i);
      }
      this.live = 0;
    },

    _get: function () {
      if (this.free.length === 0) return null;
      var idx = this.free.pop();
      var p = this.pool[idx];
      p.active = true;
      this.live++;
      return p;
    },

    spawn: function (o) {
      var p = this._get();
      if (!p) return null;
      p.x = o.x || 0;
      p.y = o.y || 0;
      p.vx = o.vx || 0;
      p.vy = o.vy || 0;
      p.ax = o.ax || 0;
      p.ay = o.ay || 0;
      p.life = o.life || 0.5;
      p.max = p.life;
      p.size = o.size || 1;
      p.w = o.w || p.size;
      p.h = o.h || p.size;
      p.color = o.color || "#ffffff";
      p.color2 = o.color2 || null;
      p.drag = o.drag || 0;
      p.grav = o.grav || 0;
      p.glow = !!o.glow;
      p.shape = o.shape || 0;
      p.fade = o.fade == null ? 1 : o.fade;
      p.spin = o.spin || 0;
      p.rot = o.rot || 0;
      p.layer = o.layer || 0;
      return p;
    },

    /* 环形爆发 */
    burst: function (x, y, count, o) {
      o = o || {};
      var speed = o.speed == null ? 60 : o.speed;
      var spread = o.spread == null ? M.TAU : o.spread;
      var dir = o.dir == null ? 0 : o.dir;
      for (var i = 0; i < count; i++) {
        var a = dir + (M.rand() - 0.5) * spread;
        var s = speed * (0.35 + M.rand() * 0.85);
        var life = (o.life || 0.5) * (0.6 + M.rand() * 0.8);
        this.spawn({
          x: x + (M.rand() - 0.5) * (o.jitter || 0),
          y: y + (M.rand() - 0.5) * (o.jitter || 0),
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: life,
          size: o.size == null ? 1 : (Array.isArray(o.size) ? M.randRange(o.size[0], o.size[1]) : o.size),
          color: Array.isArray(o.color) ? M.pick(o.color) : (o.color || "#fff"),
          drag: o.drag == null ? 2.2 : o.drag,
          grav: o.grav || 0,
          glow: o.glow,
          shape: o.shape || 0,
          fade: o.fade == null ? 1 : o.fade,
          layer: o.layer || 0
        });
      }
    },

    /* 单个粒子沿路径拖尾 */
    trail: function (x, y, vx, vy, color, life, size, glow) {
      this.spawn({
        x: x, y: y, vx: vx, vy: vy,
        life: life || 0.25, color: color, size: size || 1,
        drag: 3.5, glow: glow !== false, fade: 1
      });
    },

    update: function (dt) {
      var pool = this.pool;
      for (var i = 0; i < pool.length; i++) {
        var p = pool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.free.push(i);
          this.live--;
          continue;
        }
        p.vx += p.ax * dt;
        p.vy += p.ay * dt;
        p.vy += p.grav * dt;
        if (p.drag > 0) {
          var d = 1 - p.drag * dt;
          if (d < 0) d = 0;
          p.vx *= d;
          p.vy *= d;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
      }
    },

    draw: function (pt) {
      var pool = this.pool;

      /* 普通层 */
      pt.normal();
      for (var i = 0; i < pool.length; i++) {
        var p = pool[i];
        if (!p.active || p.glow) continue;
        this._drawOne(pt, p);
      }

      /* 发光层（叠加） */
      pt.additive();
      for (var j = 0; j < pool.length; j++) {
        var q = pool[j];
        if (!q.active || !q.glow) continue;
        this._drawOne(pt, q);
        /* 大发光粒子自动成为光源（灯光系统零改动接入所有爆炸/火花） */
        if (q.size >= 2 && q.life > 0.05) {
          PR.Lights.add(q.x, q.y, q.size * 6, q.color, 0.18);
        }
      }
      pt.normal();
    },

    _drawOne: function (pt, p) {
      var t = p.life / p.max;
      var a = 1;
      if (p.fade === 1) a = t;
      else if (p.fade === 2) a = t > 0.75 ? 1 : t / 0.75;

      var color = p.color;
      if (p.color2) color = M.mixColor(p.color2, p.color, t);

      if (a < 0.98) {
        pt.ctx.globalAlpha = a;
      }

      if (p.shape === 1) {
        /* 速度拖尾线段 */
        var len = Math.min(6, Math.sqrt(p.vx * p.vx + p.vy * p.vy) * 0.02);
        pt.thickLine(p.x - p.vx * 0.012, p.y - p.vy * 0.012, p.x, p.y, color, p.size > 1 ? 1 : 0);
      } else if (p.shape === 2) {
        pt.circle(p.x, p.y, p.size, color);
      } else if (p.shape === 3) {
        var s = p.size;
        pt.rect(p.x - s, p.y, s * 2 + 1, 1, color);
        pt.rect(p.x, p.y - s, 1, s * 2 + 1, color);
      } else {
        var w = p.w, h = p.h;
        if (p.size > 1 && p.shape === 0) {
          w = Math.max(1, Math.round(w));
          h = Math.max(1, Math.round(h));
        }
        pt.rect(p.x, p.y, w, h, color);
      }

      if (a < 0.98) pt.ctx.globalAlpha = 1;
    },

    clear: function () {
      for (var i = 0; i < this.pool.length; i++) {
        if (this.pool[i].active) {
          this.pool[i].active = false;
          this.free.push(i);
        }
      }
      this.live = 0;
    }
  };

  PR.Particles = P;

})(window.PR);
