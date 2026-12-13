/* ============================================================
   fxlib.js — 特效库
   命名与分类严格对应 pixelfx 的 244 特效目录（CATALOG.md）：
   fire / explosions / ice / lightning / melee / impacts /
   projectiles / spawn / arcane / holy / shadow / status /
   nature / ui / pickups / transitions
   每个特效都是纯程序化绘制，没有任何图片资源。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;
  var Par = PR.Particles;

  function C(name, i) { return PAL.get(name, i); }
  function R(a, b) { return M.randRange(a, b); }
  function RI(a, b) { return M.randInt(a, b); }

  var FX = {
    shapes: [],
    numbers: [],
    table: {},
    ids: [],

    init: function () {
      this.shapes.length = 0;
      this.numbers.length = 0;
      this._flashSlot.a = 0;
      this._flashSlot.t = 0;
      this._flashCd = 0;
    },

    /* ---------------- 形状系统 ---------------- */
    /* 激战时特效形状可能爆炸式叠加（每个 FX 会 add 多个 shape），
       无上限会让 additive 过曝成一片白——这就是"花一下"的根因。
       硬上限 + 淘汰最旧：保留最新鲜的视觉反馈。 */
    MAX_SHAPES: 220,

    add: function (s) {
      s.t = 0;
      s.life = s.life || 0.4;
      if (this.shapes.length >= this.MAX_SHAPES) {
        /* 淘汰最旧的：找剩余寿命最短的那个删掉 */
        var worst = 0, worstLife = Infinity;
        for (var i = 0; i < this.shapes.length; i++) {
          var rem = this.shapes[i].life - this.shapes[i].t;
          if (rem < worstLife) { worstLife = rem; worst = i; }
        }
        this.shapes.splice(worst, 1);
      }
      this.shapes.push(s);
      return s;
    },

    ring: function (x, y, r0, r1, life, color, opt) {
      opt = opt || {};
      return this.add({
        kind: "ring", x: x, y: y, r0: r0, r1: r1,
        life: life, color: color, thick: opt.thick || 1,
        glow: opt.glow !== false, below: opt.below, ease: opt.ease || "outQuad"
      });
    },

    slash: function (x, y, ang, r, spread, life, color, opt) {
      opt = opt || {};
      return this.add({
        kind: "slash", x: x, y: y, ang: ang, r: r, spread: spread,
        life: life, color: color, thick: opt.thick || 2, glow: opt.glow !== false,
        below: opt.below
      });
    },

    beam: function (x0, y0, x1, y1, life, color, opt) {
      opt = opt || {};
      var pts = [];
      var segs = opt.segs || 8;
      var jag = opt.jag == null ? 6 : opt.jag;
      for (var i = 0; i <= segs; i++) {
        var t = i / segs;
        var px = M.lerp(x0, x1, t);
        var py = M.lerp(y0, y1, t);
        if (i > 0 && i < segs) {
          px += R(-jag, jag);
          py += R(-jag, jag);
        }
        pts.push({ x: px, y: py });
      }
      return this.add({
        kind: "beam", pts: pts, life: life, color: color,
        thick: opt.thick || 1, glow: opt.glow !== false, below: opt.below
      });
    },

    pillar: function (x, y, w, h, life, colors, opt) {
      opt = opt || {};
      return this.add({
        kind: "pillar", x: x, y: y, w: w, h: h, life: life,
        colors: colors, glow: opt.glow !== false, below: opt.below
      });
    },

    /* 全屏闪光：全局唯一槽位，绝不叠加。
       旧实现每个特效都 push 一个全屏 flash 形状，激战时十几个叠在一起，
       亮度逐帧跳变 = 频闪瞎眼。现在只保留一个槽 + 冷却 + 透明度上限。 */
    _flashSlot: { c: "#ffffff", a: 0, t: 0, life: 0.12 },
    _flashCd: 0,
    FLASH_CD: 0.22,
    FLASH_ALPHA: 0.16,

    flash: function (color, life, alpha) {
      var slot = this._flashSlot;
      life = life || 0.12;
      if (alpha == null) alpha = 0.5;
      /* 冷却期内的闪光只允许"变强"，不重置计时，杜绝逐帧重触发 */
      if (this._flashCd > 0) {
        if (alpha > slot.a) {
          slot.c = color;
          slot.a = Math.min(this.FLASH_ALPHA, alpha * 0.35);
        }
        return slot;
      }
      this._flashCd = this.FLASH_CD;
      slot.c = color;
      slot.a = Math.min(this.FLASH_ALPHA, alpha * 0.4);
      slot.t = 0;
      slot.life = Math.min(0.16, life);
      return slot;
    },

    rune: function (x, y, r, life, color, opt) {
      opt = opt || {};
      return this.add({
        kind: "rune", x: x, y: y, r: r, life: life, color: color,
        spin: opt.spin == null ? 1.6 : opt.spin, glow: true, below: true
      });
    },

    spikes: function (x, y, count, radius, life, color, opt) {
      opt = opt || {};
      var list = [];
      for (var i = 0; i < count; i++) {
        var a = (i / count) * M.TAU + R(-0.2, 0.2);
        var d = R(radius * 0.25, radius);
        list.push({
          x: x + Math.cos(a) * d,
          y: y + Math.sin(a) * d,
          h: R(8, 18),
          delay: R(0, 0.1)
        });
      }
      return this.add({
        kind: "spikes", list: list, life: life || 0.4, color: color,
        below: opt.below, glow: opt.glow
      });
    },

    /* ---------------- 伤害数字 ---------------- */
    dmg: function (x, y, value, opt) {
      opt = opt || {};
      /* 飘字上限：激战时几十个伤害同时飘会糊成一片 */
      if (this.numbers.length >= 60) this.numbers.shift();
      var txt = String(Math.max(1, Math.round(value)));
      this.numbers.push({
        x: x + R(-3, 3), y: y - 6,
        vy: opt.crit ? -46 : -30,
        vx: R(-8, 8),
        life: opt.crit ? 0.9 : 0.62,
        max: opt.crit ? 0.9 : 0.62,
        txt: txt,
        color: opt.color || "#ffffff",
        crit: !!opt.crit,
        scale: opt.crit ? 2 : 1
      });
      if (this.numbers.length > 60) this.numbers.shift();
    },

    /* ---------------- 更新 ---------------- */
    update: function (dt) {
      var i;
      /* 全屏闪光：冷却推进 + 淡出 */
      if (this._flashCd > 0) this._flashCd = Math.max(0, this._flashCd - dt);
      var fs = this._flashSlot;
      if (fs.a > 0) {
        fs.t += dt;
        if (fs.t >= fs.life) { fs.a = 0; fs.t = 0; }
      }
      for (i = this.shapes.length - 1; i >= 0; i--) {
        var s = this.shapes[i];
        s.t += dt;
        if (s.t >= s.life) this.shapes.splice(i, 1);
      }
      for (i = this.numbers.length - 1; i >= 0; i--) {
        var n = this.numbers[i];
        n.life -= dt;
        if (n.life <= 0) { this.numbers.splice(i, 1); continue; }
        n.x += n.vx * dt;
        n.y += n.vy * dt;
        n.vy += 130 * dt;
        n.vx *= 0.96;
      }
    },

    /* ---------------- 绘制 ---------------- */
    drawBelow: function (pt) { this._draw(pt, true); },
    drawAbove: function (pt) {
      this._draw(pt, false);
      this._drawNumbers(pt);
    },

    _draw: function (pt, below) {
      var list = this.shapes;
      /* 全屏闪光画在世界之上、HUD 之下（只画一次） */
      if (!below) {
        var fs = this._flashSlot;
        if (fs.a > 0) {
          var ft = M.clamp01(fs.t / fs.life);
          var cam = PR.Camera || { x: 0, y: 0 };
          pt.additive();
          pt.ctx.globalAlpha = (1 - ft) * fs.a;
          pt.ctx.fillStyle = fs.c;
          pt.ctx.fillRect(cam.x, cam.y, PR.W, PR.H);
          pt.ctx.globalAlpha = 1;
        }
      }
      for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!!s.below !== below) continue;
        var t = M.clamp01(s.t / s.life);
        if (s.glow) pt.additive(); else pt.normal();

        switch (s.kind) {
          case "ring": {
            var e = M.E[s.ease] ? M.E[s.ease](t) : t;
            var r = M.lerp(s.r0, s.r1, e);
            var a = 1 - t;
            pt.ctx.globalAlpha = a;
            pt.ring(s.x, s.y, r, s.color, s.thick);
            if (s.thick > 1) {
              pt.ctx.globalAlpha = a * 0.35;
              pt.ring(s.x, s.y, Math.max(0, r - s.thick), s.color, 1);
            }
            pt.ctx.globalAlpha = 1;
            break;
          }
          case "slash": {
            var prog = M.E.outCubic(Math.min(1, t * 2.4));
            var a0 = s.ang - s.spread / 2;
            var a1 = a0 + s.spread * prog;
            pt.ctx.globalAlpha = 1 - t * 0.85;
            pt.arc(s.x, s.y, s.r, a0, a1, s.color, s.thick);
            pt.ctx.globalAlpha = (1 - t) * 0.5;
            pt.arc(s.x, s.y, s.r - s.thick, a0, a1, s.color, 1);
            pt.ctx.globalAlpha = 1;
            break;
          }
          case "beam": {
            pt.ctx.globalAlpha = 1 - t * 0.9;
            for (var k = 0; k < s.pts.length - 1; k++) {
              pt.thickLine(s.pts[k].x, s.pts[k].y, s.pts[k + 1].x, s.pts[k + 1].y, s.color, s.thick - 1);
            }
            pt.ctx.globalAlpha = (1 - t) * 0.4;
            for (var k2 = 0; k2 < s.pts.length - 1; k2++) {
              pt.thickLine(s.pts[k2].x, s.pts[k2].y, s.pts[k2 + 1].x, s.pts[k2 + 1].y, s.color, s.thick);
            }
            pt.ctx.globalAlpha = 1;
            break;
          }
          case "pillar": {
            var cols = s.colors;
            var fade = 1 - t;
            var w = s.w * (0.6 + 0.4 * Math.min(1, t * 5));
            /* 竖向分段淡出 + 收窄：光柱顶端散开，不再是一条硬边实心柱 */
            var SEG = 10;
            var segH = s.h / SEG;
            for (var ci = 0; ci < cols.length; ci++) {
              var cw = w * (1 - ci / cols.length * 0.72);
              for (var sg = 0; sg < SEG; sg++) {
                var st = sg / SEG;
                var k = 1 - st * 0.55;
                pt.ctx.globalAlpha = fade * (0.35 + ci * 0.2) * (1 - st * 0.78);
                pt.rect(s.x - cw * k / 2, s.y - s.h + st * s.h, cw * k, segH + 1, cols[ci]);
              }
            }
            pt.ctx.globalAlpha = 1;
            break;
          }
          /* flash 已改为全局单槽绘制（见 _draw 顶部），此处不再处理 */
          case "rune": {
            pt.ctx.globalAlpha = (1 - t) * 0.9;
            var rr = s.r * (0.5 + 0.5 * M.E.outBack(Math.min(1, t * 3)));
            pt.ring(s.x, s.y, rr, s.color, 1);
            pt.ring(s.x, s.y, rr * 0.72, s.color, 1);
            var ang = s.t * s.spin;
            for (var q = 0; q < 6; q++) {
              var aa = ang + (q / 6) * M.TAU;
              pt.px(s.x + Math.cos(aa) * rr, s.y + Math.sin(aa) * rr, s.color);
              pt.line(
                s.x + Math.cos(aa) * rr * 0.72, s.y + Math.sin(aa) * rr * 0.72,
                s.x + Math.cos(aa + 1.05) * rr, s.y + Math.sin(aa + 1.05) * rr,
                s.color
              );
            }
            pt.ctx.globalAlpha = 1;
            break;
          }
          case "spikes": {
            for (var si = 0; si < s.list.length; si++) {
              var sp = s.list[si];
              var lt = M.clamp01((s.t - sp.delay) / (s.life * 0.5));
              if (lt <= 0) continue;
              var grow = M.E.outBack(lt);
              var hgt = sp.h * grow * (1 - Math.max(0, t - 0.6) * 2);
              if (hgt <= 0) continue;
              pt.ctx.globalAlpha = 1;
              pt.rect(sp.x - 1, sp.y - hgt, 2, hgt, s.color);
              pt.rect(sp.x, sp.y - hgt, 1, hgt, "#ffffff");
            }
            pt.ctx.globalAlpha = 1;
            break;
          }
        }
      }
      pt.normal();
      pt.ctx.globalAlpha = 1;
    },

    _drawNumbers: function (pt) {
      pt.normal();
      for (var i = 0; i < this.numbers.length; i++) {
        var n = this.numbers[i];
        var t = 1 - n.life / n.max;
        var a = t < 0.7 ? 1 : (1 - (t - 0.7) / 0.3);
        pt.ctx.globalAlpha = a;
        pt.textC(n.txt, n.x, n.y, n.color, n.scale, "#0a0710");
        pt.ctx.globalAlpha = 1;
      }
    },

    /* ============================================================
       特效表：id → 发射器
       ============================================================ */
    play: function (id, x, y, o) {
      var fn = this.table[id];
      if (!fn) {
        if (PR.DEBUG && console && console.warn) console.warn("未知特效: " + id);
        return false;
      }
      fn(x, y, o || {});
      return true;
    },

    reg: function (id, fn) {
      this.table[id] = fn;
      this.ids.push(id);
    }
  };

  /* ============================================================
     FIRE · 火焰
     ============================================================ */
  FX.reg("fire/fireball", function (x, y, o) {
    var p = PAL.list.fire;
    Par.burst(x, y, 14, { speed: 70, color: [p[2], p[3], p[4]], life: 0.42, glow: true, drag: 3, size: [1, 2] });
    Par.burst(x, y, 6, { speed: 34, color: [p[1], p[2]], life: 0.7, glow: false, drag: 1.4, size: 2 });
    FX.ring(x, y, 2, 16, 0.22, p[4], { thick: 2 });
    FX.flash(p[3], 0.08, 0.18);
  });

  FX.reg("fire/meteor", function (x, y, o) {
    var p = PAL.list.fire;
    FX.pillar(x, y, 26, 90, 0.5, [p[1], p[2], p[3], p[4]]);
    FX.ring(x, y, 4, 78, 0.5, p[4], { thick: 3 });
    FX.ring(x, y, 4, 52, 0.34, p[3], { thick: 2 });
    Par.burst(x, y, 46, { speed: 160, color: [p[2], p[3], p[4]], life: 0.8, glow: true, drag: 1.6, grav: 40, size: [1, 3] });
    Par.burst(x, y, 24, { speed: 90, color: [p[1], p[2]], life: 1.3, glow: false, drag: 0.9, grav: -22, size: [2, 4] });
    FX.flash(p[3], 0.16, 0.45);
  });

  FX.reg("fire/fire-ring", function (x, y, o) {
    var p = PAL.list.fire;
    var r = o.r || 60;
    FX.ring(x, y, 6, r, 0.45, p[3], { thick: 3 });
    FX.ring(x, y, 6, r * 0.7, 0.35, p[4], { thick: 1 });
    for (var i = 0; i < 26; i++) {
      var a = (i / 26) * M.TAU;
      Par.spawn({
        x: x + Math.cos(a) * 8, y: y + Math.sin(a) * 8,
        vx: Math.cos(a) * R(90, 150), vy: Math.sin(a) * R(90, 150),
        life: R(0.3, 0.55), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 3.4, size: [1, 2]
      });
    }
  });

  FX.reg("fire/flame-pillar", function (x, y, o) {
    var p = PAL.list.fire;
    var h = o.h || 46;
    FX.pillar(x, y, o.w || 16, h, 0.55, [p[1], p[2], p[3], p[4]]);
    for (var i = 0; i < 20; i++) {
      Par.spawn({
        x: x + R(-7, 7), y: y - R(0, h),
        vx: R(-14, 14), vy: R(-70, -30),
        life: R(0.3, 0.7), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 1.6, size: [1, 2]
      });
    }
  });

  FX.reg("fire/fire-tornado", function (x, y, o) {
    var p = PAL.list.fire;
    for (var i = 0; i < 34; i++) {
      var t = i / 34;
      var a = t * 10;
      var rad = 6 + t * 22;
      Par.spawn({
        x: x + Math.cos(a) * rad, y: y - t * 50,
        vx: -Math.sin(a) * 60, vy: -40 - t * 30,
        life: R(0.4, 0.8), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 0.6, size: [1, 2]
      });
    }
  });

  FX.reg("fire/campfire", function (x, y, o) {
    var p = PAL.list.fire;
    for (var i = 0; i < 3; i++) {
      Par.spawn({
        x: x + R(-3, 3), y: y - R(0, 4),
        vx: R(-6, 6), vy: R(-26, -14),
        life: R(0.4, 0.8), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 1.2, size: [1, 2]
      });
    }
  });

  /* ============================================================
     EXPLOSIONS · 爆炸
     ============================================================ */
  FX.reg("explosions/small-explosion", function (x, y, o) {
    var p = PAL.list.fire;
    FX.ring(x, y, 2, 22, 0.26, p[4], { thick: 2 });
    Par.burst(x, y, 12, { speed: 90, color: [p[2], p[3], p[4]], life: 0.4, glow: true, drag: 2.6, size: [1, 2] });
    Par.burst(x, y, 6, { speed: 40, color: [p[1], p[2]], life: 0.7, glow: false, drag: 1.2, size: 2 });
  });

  FX.reg("explosions/big-explosion", function (x, y, o) {
    var p = PAL.list.fire;
    var s = o.scale || 1;
    FX.ring(x, y, 4, 46 * s, 0.42, p[4], { thick: 3 });
    FX.ring(x, y, 2, 30 * s, 0.3, "#ffffff", { thick: 2 });
    Par.burst(x, y, 40, { speed: 150 * s, color: [p[2], p[3], p[4]], life: 0.7, glow: true, drag: 2, size: [1, 3] });
    Par.burst(x, y, 20, { speed: 70 * s, color: [p[1], p[2]], life: 1.2, glow: false, drag: 0.8, grav: -18, size: [2, 4] });
    FX.flash(p[3], 0.1, 0.3);
    if (PR.Camera) PR.Camera.shake(0.55 * s);
  });

  FX.reg("explosions/cartoon-pow", function (x, y, o) {
    var p = PAL.list.gold;
    for (var i = 0; i < 10; i++) {
      var a = (i / 10) * M.TAU;
      FX.add({
        kind: "spikes", life: 0.32,
        list: [{ x: x + Math.cos(a) * 12, y: y + Math.sin(a) * 12, h: 10, delay: 0 }],
        color: p[4]
      });
    }
    FX.ring(x, y, 3, 26, 0.28, "#ffffff", { thick: 2 });
    FX.dmg(x, y - 10, o.value || 10, { crit: true, color: p[4] });
  });

  FX.reg("explosions/plasma-explosion", function (x, y, o) {
    var p = PAL.list.neon;
    FX.ring(x, y, 3, 40, 0.4, p[4], { thick: 2 });
    FX.ring(x, y, 8, 26, 0.26, "#ffffff", { thick: 1 });
    Par.burst(x, y, 34, { speed: 140, color: [p[2], p[3], p[4]], life: 0.6, glow: true, drag: 2.2, size: [1, 2], shape: 1 });
    FX.flash(p[3], 0.09, 0.22);
  });

  FX.reg("explosions/nuke", function (x, y, o) {
    var p = PAL.list.fire;
    FX.ring(x, y, 6, 140, 0.9, "#ffffff", { thick: 4 });
    FX.ring(x, y, 6, 110, 0.7, p[4], { thick: 3 });
    FX.ring(x, y, 6, 80, 0.55, p[3], { thick: 2 });
    FX.pillar(x, y, 40, 120, 0.9, [p[1], p[2], p[3], "#ffffff"]);
    Par.burst(x, y, 90, { speed: 220, color: [p[2], p[3], p[4]], life: 1.1, glow: true, drag: 1.4, size: [1, 4] });
    Par.burst(x, y, 40, { speed: 110, color: [p[0], p[1]], life: 2.0, glow: false, drag: 0.6, grav: -30, size: [3, 6] });
    FX.flash("#fff3d0", 0.3, 0.75);
    if (PR.Camera) PR.Camera.shake(1.4);
  });

  FX.reg("explosions/implosion", function (x, y, o) {
    var p = PAL.list.shadow;
    for (var i = 0; i < 26; i++) {
      var a = M.rand() * M.TAU;
      var d = R(30, 46);
      Par.spawn({
        x: x + Math.cos(a) * d, y: y + Math.sin(a) * d,
        vx: -Math.cos(a) * d * 3.2, vy: -Math.sin(a) * d * 3.2,
        life: 0.3, color: M.pick([p[2], p[3], p[4]]), glow: true, drag: 0.2, size: [1, 2]
      });
    }
    FX.ring(x, y, 40, 2, 0.3, p[3], { thick: 2 });
  });

  FX.reg("explosions/smoke-bomb", function (x, y, o) {
    var p = PAL.list.steel;
    Par.burst(x, y, 26, { speed: 60, color: [p[1], p[2], p[3]], life: 1.4, glow: false, drag: 1.6, size: [3, 5] });
    FX.ring(x, y, 2, 34, 0.5, p[3], { thick: 1 });
  });

  /* ============================================================
     ICE · 冰霜
     ============================================================ */
  FX.reg("ice/frost-nova", function (x, y, o) {
    var p = PAL.list.ice;
    var r = o.r || 62;
    FX.ring(x, y, 4, r, 0.5, p[4], { thick: 3 });
    FX.ring(x, y, 4, r * 0.68, 0.4, p[3], { thick: 2 });
    for (var i = 0; i < 20; i++) {
      var a = (i / 20) * M.TAU + R(-0.1, 0.1);
      var d = R(r * 0.35, r);
      Par.spawn({
        x: x + Math.cos(a) * d, y: y + Math.sin(a) * d,
        vx: Math.cos(a) * R(30, 80), vy: Math.sin(a) * R(30, 80) - 20,
        life: R(0.4, 0.9), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 2.2, grav: 30, size: [1, 2]
      });
    }
    FX.spikes(x, y, 7, r * 0.8, 0.5, p[4]);
  });

  FX.reg("ice/ice-spikes", function (x, y, o) {
    var p = PAL.list.ice;
    FX.spikes(x, y, o.count || 6, o.r || 26, 0.55, p[4], { below: false });
    Par.burst(x, y, 10, { speed: 70, color: [p[2], p[3], p[4]], life: 0.5, glow: true, drag: 2.4, grav: 50, size: [1, 2] });
  });

  FX.reg("ice/ice-shatter", function (x, y, o) {
    var p = PAL.list.ice;
    for (var i = 0; i < 22; i++) {
      var a = M.rand() * M.TAU;
      Par.spawn({
        x: x, y: y,
        vx: Math.cos(a) * R(40, 130), vy: Math.sin(a) * R(40, 130) - 30,
        life: R(0.4, 0.9), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 1.2, grav: 160, size: [1, 2]
      });
    }
    FX.ring(x, y, 3, 20, 0.25, p[4], { thick: 1 });
  });

  FX.reg("ice/freeze", function (x, y, o) {
    var p = PAL.list.ice;
    FX.add({
      kind: "rune", x: x, y: y, r: o.r || 14, life: 0.6, color: p[3], spin: -2.4, glow: true
    });
    Par.burst(x, y, 12, { speed: 26, color: [p[3], p[4]], life: 0.8, glow: true, drag: 3, size: 1 });
  });

  FX.reg("ice/blizzard-vortex", function (x, y, o) {
    var p = PAL.list.ice;
    for (var i = 0; i < 40; i++) {
      var t = i / 40;
      var a = t * 12;
      Par.spawn({
        x: x + Math.cos(a) * (8 + t * 26), y: y - t * 40,
        vx: -Math.sin(a) * 80, vy: -20,
        life: R(0.5, 1.0), color: M.pick([p[2], p[3], p[4]]), glow: true, drag: 0.8, size: 1
      });
    }
  });

  /* ============================================================
     LIGHTNING · 闪电
     ============================================================ */
  FX.reg("lightning/chain-lightning", function (x, y, o) {
    var p = PAL.list.neon;
    var tx = o.x2 == null ? x + 40 : o.x2;
    var ty = o.y2 == null ? y : o.y2;
    FX.beam(x, y, tx, ty, 0.22, p[4], { thick: 2, jag: 7, segs: 7 });
    FX.beam(x, y, tx, ty, 0.16, "#ffffff", { thick: 1, jag: 4, segs: 7 });
    Par.burst(tx, ty, 10, { speed: 80, color: [p[3], p[4]], life: 0.32, glow: true, drag: 3, size: 1 });
  });

  FX.reg("lightning/lightning-strike", function (x, y, o) {
    var p = PAL.list.neon;
    FX.beam(x + R(-6, 6), y - 200, x, y, 0.3, p[4], { thick: 3, jag: 9, segs: 12 });
    FX.beam(x + R(-4, 4), y - 200, x, y, 0.24, "#ffffff", { thick: 1, jag: 5, segs: 12 });
    FX.ring(x, y, 2, 34, 0.34, p[4], { thick: 2 });
    Par.burst(x, y, 22, { speed: 120, color: [p[2], p[3], p[4]], life: 0.5, glow: true, drag: 2.4, size: [1, 2], shape: 1 });
    FX.flash(p[3], 0.1, 0.22);
  });

  FX.reg("lightning/spark-arc", function (x, y, o) {
    var p = PAL.list.neon;
    for (var i = 0; i < 8; i++) {
      var a = M.rand() * M.TAU;
      FX.beam(x, y, x + Math.cos(a) * R(8, 22), y + Math.sin(a) * R(8, 22), 0.14, p[4], { thick: 1, jag: 3, segs: 3 });
    }
  });

  FX.reg("lightning/thunderclap", function (x, y, o) {
    var p = PAL.list.neon;
    FX.ring(x, y, 4, 70, 0.5, p[4], { thick: 3 });
    FX.ring(x, y, 4, 44, 0.34, "#ffffff", { thick: 2 });
    Par.burst(x, y, 30, { speed: 170, color: [p[3], p[4]], life: 0.55, glow: true, drag: 2.6, size: 1, shape: 1 });
    FX.flash(p[4], 0.14, 0.4);
    if (PR.Camera) PR.Camera.shake(0.9);
  });

  FX.reg("lightning/ball-lightning", function (x, y, o) {
    var p = PAL.list.neon;
    FX.add({ kind: "rune", x: x, y: y, r: 10, life: 0.4, color: p[4], spin: 4, glow: true });
    Par.burst(x, y, 16, { speed: 40, color: [p[3], p[4]], life: 0.5, glow: true, drag: 4, size: 1 });
  });

  /* ============================================================
     MELEE · 近战
     ============================================================ */
  FX.reg("melee/sword-slash", function (x, y, o) {
    var ang = o.ang == null ? 0 : o.ang;
    FX.slash(x, y, ang, o.r || 22, o.spread || 1.9, 0.22, "#ffffff", { thick: 2 });
    FX.slash(x, y, ang, (o.r || 22) - 3, o.spread || 1.9, 0.3, o.color || PAL.get("arcane", 3), { thick: 1 });
    Par.burst(x + Math.cos(ang) * 14, y + Math.sin(ang) * 14, 6, {
      speed: 90, dir: ang, spread: 1.2, color: ["#ffffff", o.color || "#c9a8ff"], life: 0.25, glow: true, drag: 4, size: 1
    });
  });

  FX.reg("melee/spin-slash", function (x, y, o) {
    var col = o.color || PAL.get("arcane", 4);
    FX.slash(x, y, 0, o.r || 26, M.TAU * 0.9, 0.3, col, { thick: 2 });
    FX.ring(x, y, 4, o.r || 26, 0.25, col, { thick: 1 });
    Par.burst(x, y, 14, { speed: 110, color: [col, "#ffffff"], life: 0.3, glow: true, drag: 3, size: 1, shape: 1 });
  });

  FX.reg("melee/thrust", function (x, y, o) {
    var ang = o.ang || 0;
    var len = 24;
    var col = o.color || PAL.get("arcane", 4);
    FX.beam(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, 0.14, "#ffffff", { thick: 2, jag: 1, segs: 3 });
    FX.ring(x + Math.cos(ang) * len * 0.55, y + Math.sin(ang) * len * 0.55, 2, 9, 0.16, col, { thick: 1 });
    Par.burst(x + Math.cos(ang) * len, y + Math.sin(ang) * len, 6, {
      speed: 80, dir: ang, spread: 0.9, color: ["#ffffff", col], life: 0.22, glow: true, drag: 4, size: 1
    });
  });

  FX.reg("melee/heavy-cleave", function (x, y, o) {
    var ang = o.ang || 0;
    FX.slash(x, y, ang, (o.r || 30) + 4, 1.5, 0.3, "#ffffff", { thick: 3 });
    FX.slash(x, y, ang, o.r || 30, 1.5, 0.42, o.color || PAL.get("blood", 3), { thick: 2 });
    FX.shapes[FX.shapes.length - 1].below = false;
  });

  /* ============================================================
     IMPACTS · 打击
     ============================================================ */
  FX.reg("impacts/hit-spark", function (x, y, o) {
    var col = o.color || "#ffffff";
    Par.burst(x, y, 7, { speed: 90, dir: o.ang || 0, spread: 1.6, color: [col, "#ffffff"], life: 0.22, glow: true, drag: 4, size: 1, shape: 1 });
    FX.add({ kind: "ring", x: x, y: y, r0: 1, r1: 7, life: 0.14, color: col, thick: 1, glow: true });
  });

  FX.reg("impacts/crit-hit", function (x, y, o) {
    var col = o.color || PAL.get("gold", 4);
    for (var i = 0; i < 4; i++) {
      var a = (i / 4) * M.TAU + 0.4;
      FX.beam(x, y, x + Math.cos(a) * 16, y + Math.sin(a) * 16, 0.2, col, { thick: 1, jag: 2, segs: 3 });
    }
    FX.ring(x, y, 2, 14, 0.24, "#ffffff", { thick: 2 });
    Par.burst(x, y, 14, { speed: 130, color: [col, "#ffffff"], life: 0.35, glow: true, drag: 3, size: 1, shape: 1 });
  });

  FX.reg("impacts/ground-slam", function (x, y, o) {
    var p = PAL.list.steel;
    FX.ring(x, y, 3, 50, 0.4, p[4], { thick: 3, below: true });
    FX.spikes(x, y, 8, 30, 0.45, p[3], { below: true });
    Par.burst(x, y, 24, { speed: 130, color: [p[2], p[3], p[4]], life: 0.5, glow: false, drag: 2.6, grav: 160, size: [1, 2] });
    if (PR.Camera) PR.Camera.shake(0.7);
  });

  FX.reg("impacts/parry", function (x, y, o) {
    FX.ring(x, y, 2, 20, 0.26, "#ffffff", { thick: 2 });
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * M.TAU;
      FX.beam(x, y, x + Math.cos(a) * 18, y + Math.sin(a) * 18, 0.18, PAL.get("holy", 4), { thick: 1, jag: 2, segs: 2 });
    }
    FX.flash("#ffffff", 0.06, 0.16);
  });

  FX.reg("impacts/shield-block", function (x, y, o) {
    var p = PAL.list.ice;
    FX.add({ kind: "rune", x: x, y: y, r: 16, life: 0.3, color: p[4], spin: 3, glow: true });
    FX.ring(x, y, 10, 18, 0.22, p[3], { thick: 2 });
  });

  FX.reg("impacts/hit-flash", function (x, y, o) {
    Par.burst(x, y, 4, { speed: 40, color: ["#ffffff"], life: 0.12, glow: true, drag: 5, size: 2 });
  });

  /* ============================================================
     PROJECTILES · 抛射物（枪口/飞行轨迹）
     ============================================================ */
  FX.reg("projectiles/magic-missile", function (x, y, o) {
    var col = o.color || PAL.get("arcane", 4);
    Par.burst(x, y, 6, { speed: 70, dir: o.ang || 0, spread: 0.7, color: [col, "#ffffff"], life: 0.24, glow: true, drag: 4, size: 1 });
    FX.ring(x, y, 1, 6, 0.12, col, { thick: 1 });
  });

  FX.reg("projectiles/arrow", function (x, y, o) {
    Par.burst(x, y, 4, { speed: 50, dir: (o.ang || 0) + Math.PI, spread: 0.5, color: [PAL.get("steel", 4)], life: 0.18, glow: false, drag: 5, size: 1 });
  });

  FX.reg("projectiles/laser-bolt", function (x, y, o) {
    var col = o.color || PAL.get("neon", 4);
    FX.beam(x, y, x - Math.cos(o.ang || 0) * 10, y - Math.sin(o.ang || 0) * 10, 0.1, col, { thick: 1, jag: 0, segs: 2 });
    Par.burst(x, y, 3, { speed: 40, color: [col], life: 0.16, glow: true, drag: 5, size: 1 });
  });

  FX.reg("projectiles/plasma-shot", function (x, y, o) {
    var col = o.color || PAL.get("neon", 3);
    FX.ring(x, y, 1, 9, 0.16, col, { thick: 2 });
    Par.burst(x, y, 5, { speed: 55, color: [col, "#ffffff"], life: 0.2, glow: true, drag: 4, size: 1 });
  });

  FX.reg("projectiles/homing-missile", function (x, y, o) {
    var col = PAL.get("fire", 3);
    Par.burst(x, y, 6, { speed: 50, dir: (o.ang || 0) + Math.PI, spread: 1.0, color: [col, PAL.get("fire", 4)], life: 0.3, glow: true, drag: 2.4, size: 1 });
  });

  FX.reg("projectiles/muzzle-pistol", function (x, y, o) {
    FX.ring(x, y, 1, 8, 0.1, "#fff3c0", { thick: 2 });
    Par.burst(x, y, 5, { speed: 90, dir: o.ang || 0, spread: 0.8, color: ["#ffffff", PAL.get("fire", 4)], life: 0.16, glow: true, drag: 5, size: 1 });
  });

  /* ============================================================
     SPAWN & DEATH · 生成与消亡
     ============================================================ */
  FX.reg("spawn/poof", function (x, y, o) {
    var p = PAL.list.steel;
    Par.burst(x, y, 14, { speed: 50, color: [p[2], p[3], p[4]], life: 0.5, glow: false, drag: 2.4, size: [2, 3] });
    FX.ring(x, y, 2, 16, 0.3, p[3], { thick: 1 });
  });

  FX.reg("spawn/shatter-death", function (x, y, o) {
    var col = o.color || "#ffffff";
    var col2 = o.color2 || col;
    for (var i = 0; i < 18; i++) {
      var a = M.rand() * M.TAU;
      Par.spawn({
        x: x + R(-4, 4), y: y + R(-4, 4),
        vx: Math.cos(a) * R(30, 110), vy: Math.sin(a) * R(30, 110) - 40,
        life: R(0.5, 1.0), color: M.chance(0.5) ? col : col2,
        glow: false, drag: 0.9, grav: 220, size: [1, 3]
      });
    }
    FX.ring(x, y, 2, 14, 0.2, col, { thick: 1 });
  });

  FX.reg("spawn/soul-rise", function (x, y, o) {
    var p = PAL.list.holy;
    for (var i = 0; i < 10; i++) {
      Par.spawn({
        x: x + R(-5, 5), y: y + R(-4, 4),
        vx: R(-8, 8), vy: R(-50, -20),
        life: R(0.8, 1.4), color: M.pick([p[3], p[4]]), glow: true, drag: 1.2, size: 1
      });
    }
  });

  FX.reg("spawn/spawn-portal", function (x, y, o) {
    var p = PAL.list.shadow;
    FX.rune(x, y, o.r || 16, 0.7, p[4], { spin: -1.4 });
    Par.burst(x, y, 16, { speed: 40, color: [p[2], p[3], p[4]], life: 0.7, glow: true, drag: 2.6, size: 1 });
    FX.ring(x, y, 16, 2, 0.5, p[3], { thick: 2 });
  });

  FX.reg("spawn/summon-rise", function (x, y, o) {
    var p = PAL.list.nature;
    FX.spikes(x, y, 5, 14, 0.5, p[3], { below: true });
    Par.burst(x, y, 12, { speed: 70, color: [p[2], p[3]], life: 0.5, glow: false, drag: 2.4, grav: 150, size: [1, 2] });
  });

  FX.reg("spawn/dissolve-burn", function (x, y, o) {
    var p = PAL.list.fire;
    for (var i = 0; i < 16; i++) {
      Par.spawn({
        x: x + R(-7, 7), y: y + R(-7, 7),
        vx: R(-10, 10), vy: R(-40, -12),
        life: R(0.4, 0.9), color: M.pick([p[2], p[3], p[4]]), glow: true, drag: 1.6, size: [1, 2]
      });
    }
  });

  FX.reg("spawn/disintegrate", function (x, y, o) {
    var col = o.color || PAL.get("arcane", 4);
    for (var i = 0; i < 20; i++) {
      Par.spawn({
        x: x + R(-6, 6), y: y + R(-6, 6),
        vx: R(-12, 12), vy: R(-45, -5),
        life: R(0.5, 1.1), color: col, glow: true, drag: 1.2, size: 1
      });
    }
  });

  FX.reg("spawn/coin-drop", function (x, y, o) {
    var p = PAL.list.gold;
    Par.burst(x, y, 6, { speed: 40, color: [p[3], p[4]], life: 0.4, glow: true, drag: 2, grav: 90, size: 1 });
  });

  /* ============================================================
     ARCANE · 奥术
     ============================================================ */
  FX.reg("arcane/arcane-orb", function (x, y, o) {
    var p = PAL.list.arcane;
    FX.add({ kind: "rune", x: x, y: y, r: o.r || 12, life: 0.5, color: p[4], spin: 2.2, glow: true });
    Par.burst(x, y, 12, { speed: 30, color: [p[3], p[4]], life: 0.6, glow: true, drag: 3, size: 1 });
  });

  FX.reg("arcane/magic-circle-cast", function (x, y, o) {
    var p = PAL.list.arcane;
    FX.rune(x, y, o.r || 26, 0.9, p[4], { spin: 1.2 });
    FX.rune(x, y, (o.r || 26) * 0.6, 0.7, p[3], { spin: -2 });
    Par.burst(x, y, 18, { speed: 60, color: [p[3], p[4]], life: 0.8, glow: true, drag: 1.6, size: 1 });
  });

  FX.reg("arcane/mana-burst", function (x, y, o) {
    var p = PAL.list.arcane;
    FX.ring(x, y, 3, 44, 0.4, p[4], { thick: 2 });
    Par.burst(x, y, 28, { speed: 140, color: [p[2], p[3], p[4]], life: 0.6, glow: true, drag: 2.2, size: 1, shape: 1 });
  });

  FX.reg("arcane/blink-in", function (x, y, o) {
    var p = PAL.list.arcane;
    FX.rune(x, y, 14, 0.35, p[4], { spin: 5 });
    Par.burst(x, y, 16, { speed: 70, color: [p[3], p[4]], life: 0.4, glow: true, drag: 4, size: 1 });
  });

  FX.reg("arcane/star-fall", function (x, y, o) {
    var p = PAL.list.arcane;
    for (var i = 0; i < 8; i++) {
      var sx = x + R(-40, 40);
      FX.beam(sx, y - 90, sx + R(-6, 6), y + R(-10, 10), 0.5, p[4], { thick: 1, jag: 2, segs: 6 });
      Par.spawn({ x: sx, y: y, vx: R(-20, 20), vy: R(-40, -10), life: 0.6, color: p[4], glow: true, drag: 1.6, size: 1 });
    }
    FX.ring(x, y, 4, 50, 0.5, p[3], { thick: 2 });
  });

  FX.reg("arcane/rune-circle", function (x, y, o) {
    FX.rune(x, y, o.r || 20, o.life || 1.0, o.color || PAL.get("arcane", 4), { spin: 1 });
  });

  FX.reg("arcane/time-stop", function (x, y, o) {
    FX.flash("#c9d8ff", 0.35, 0.35);
    FX.ring(x, y, 2, 160, 0.9, "#ffffff", { thick: 3 });
    if (PR.Camera) PR.Camera.shake(0.6);
  });

  /* ============================================================
     HOLY · 神圣
     ============================================================ */
  FX.reg("holy/blessing", function (x, y, o) {
    var p = PAL.list.holy;
    FX.add({ kind: "rune", x: x, y: y, r: o.r || 18, life: 0.8, color: p[4], spin: 1.4, glow: true });
    Par.burst(x, y, 14, { speed: 34, color: [p[3], p[4]], life: 1.0, glow: true, drag: 1.4, size: 1 });
  });

  FX.reg("holy/heal", function (x, y, o) {
    var p = PAL.list.holy;
    for (var i = 0; i < 14; i++) {
      Par.spawn({
        x: x + R(-8, 8), y: y + R(-6, 6),
        vx: R(-6, 6), vy: R(-40, -16),
        life: R(0.5, 1.0), color: M.pick([p[3], p[4]]), glow: true, drag: 1.6, size: 1
      });
    }
    FX.ring(x, y, 4, 18, 0.4, p[4], { thick: 1 });
  });

  FX.reg("holy/holy-pillar", function (x, y, o) {
    var p = PAL.list.holy;
    FX.pillar(x, y, 22, 120, 0.7, [p[1], p[2], p[3], "#ffffff"]);
    FX.ring(x, y, 4, 26, 0.5, p[4], { thick: 2, below: true });
    Par.burst(x, y, 20, { speed: 50, color: [p[3], p[4]], life: 1.0, glow: true, drag: 1.2, size: 1 });
    FX.flash(p[4], 0.12, 0.3);
  });

  FX.reg("holy/divine-shield", function (x, y, o) {
    var p = PAL.list.holy;
    FX.add({ kind: "rune", x: x, y: y, r: o.r || 16, life: 0.5, color: p[4], spin: 1.5, glow: true });
    FX.ring(x, y, 12, 18, 0.35, p[4], { thick: 2 });
  });

  FX.reg("holy/sunburst", function (x, y, o) {
    var p = PAL.list.holy;
    FX.ring(x, y, 4, 80, 0.55, p[4], { thick: 3 });
    for (var i = 0; i < 12; i++) {
      var a = (i / 12) * M.TAU;
      FX.beam(x, y, x + Math.cos(a) * 70, y + Math.sin(a) * 70, 0.4, p[3], { thick: 1, jag: 1, segs: 4 });
    }
    Par.burst(x, y, 30, { speed: 120, color: [p[3], p[4]], life: 0.7, glow: true, drag: 1.8, size: 1 });
    FX.flash("#fff8dc", 0.16, 0.4);
  });

  /* ============================================================
     SHADOW · 暗影
     ============================================================ */
  FX.reg("shadow/shadow-tendrils", function (x, y, o) {
    var p = PAL.list.shadow;
    for (var i = 0; i < 6; i++) {
      var a = (i / 6) * M.TAU + R(-0.3, 0.3);
      var len = R(14, 26);
      FX.beam(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 0.5, p[3], { thick: 2, jag: 4, segs: 5 });
    }
    FX.add({ kind: "rune", x: x, y: y, r: 14, life: 0.5, color: p[4], spin: -3, glow: true });
  });

  FX.reg("shadow/void-orb", function (x, y, o) {
    var p = PAL.list.shadow;
    for (var i = 0; i < 18; i++) {
      var a = M.rand() * M.TAU;
      var d = R(24, 40);
      Par.spawn({
        x: x + Math.cos(a) * d, y: y + Math.sin(a) * d,
        vx: -Math.cos(a) * d * 2.6, vy: -Math.sin(a) * d * 2.6,
        life: 0.34, color: M.pick([p[3], p[4]]), glow: true, drag: 0.4, size: 1
      });
    }
    FX.ring(x, y, 26, 2, 0.34, p[4], { thick: 2 });
  });

  FX.reg("shadow/life-steal", function (x, y, o) {
    var p = PAL.list.blood;
    var tx = o.x2 == null ? x : o.x2;
    var ty = o.y2 == null ? y : o.y2;
    FX.beam(x, y, tx, ty, 0.4, p[3], { thick: 2, jag: 5, segs: 8 });
    Par.burst(tx, ty, 8, { speed: 50, color: [p[3], p[4]], life: 0.5, glow: true, drag: 2, size: 1 });
  });

  FX.reg("shadow/dark-explosion", function (x, y, o) {
    var p = PAL.list.shadow;
    FX.ring(x, y, 3, 40, 0.45, p[4], { thick: 3 });
    Par.burst(x, y, 26, { speed: 110, color: [p[2], p[3], p[4]], life: 0.7, glow: true, drag: 1.8, size: [1, 2] });
    Par.burst(x, y, 10, { speed: 60, color: [p[0], p[1]], life: 1.1, glow: false, drag: 1.0, grav: -14, size: 3 });
    FX.flash(p[2], 0.1, 0.3);
  });

  FX.reg("shadow/curse", function (x, y, o) {
    var p = PAL.list.shadow;
    FX.add({ kind: "rune", x: x, y: y, r: 16, life: 0.7, color: p[4], spin: -1.2 });
    Par.burst(x, y, 12, { speed: 30, color: [p[2], p[3]], life: 0.9, glow: true, drag: 1.4, size: 1 });
  });

  /* ============================================================
     STATUS · 状态
     ============================================================ */
  FX.reg("status/burning", function (x, y, o) {
    var p = PAL.list.fire;
    for (var i = 0; i < 2; i++) {
      Par.spawn({
        x: x + R(-4, 4), y: y + R(-3, 3),
        vx: R(-8, 8), vy: R(-40, -18),
        life: R(0.25, 0.5), color: M.pick([p[2], p[3], p[4]]), glow: true, drag: 1.4, size: 1
      });
    }
  });

  FX.reg("status/poisoned", function (x, y, o) {
    var p = PAL.list.poison;
    Par.spawn({
      x: x + R(-4, 4), y: y + R(-3, 3),
      vx: R(-4, 4), vy: R(-18, -8),
      life: R(0.4, 0.8), color: M.pick([p[3], p[4]]), glow: true, drag: 1, size: 1
    });
  });

  FX.reg("status/frozen", function (x, y, o) {
    var p = PAL.list.ice;
    Par.spawn({
      x: x + R(-5, 5), y: y + R(-5, 5),
      vx: R(-3, 3), vy: R(-10, -2),
      life: R(0.4, 0.8), color: M.pick([p[3], p[4]]), glow: true, drag: 1, size: 1
    });
  });

  FX.reg("status/stunned", function (x, y, o) {
    var p = PAL.list.holy;
    for (var i = 0; i < 2; i++) {
      var a = M.rand() * M.TAU;
      Par.spawn({
        x: x + Math.cos(a) * 7, y: y - 10 + Math.sin(a) * 3,
        vx: Math.cos(a) * 6, vy: -6, life: 0.5, color: p[4], glow: true, drag: 1, size: 1
      });
    }
  });

  FX.reg("status/bleeding", function (x, y, o) {
    var p = PAL.list.blood;
    Par.spawn({
      x: x + R(-3, 3), y: y + R(-3, 3),
      vx: R(-20, 20), vy: R(10, 40), life: R(0.3, 0.6),
      color: M.pick([p[2], p[3]]), glow: false, drag: 0.6, grav: 180, size: 1
    });
  });

  /* ============================================================
     NATURE · 自然
     ============================================================ */
  FX.reg("nature/poison-cloud", function (x, y, o) {
    var p = PAL.list.poison;
    for (var i = 0; i < 20; i++) {
      Par.spawn({
        x: x + R(-14, 14), y: y + R(-10, 10),
        vx: R(-16, 16), vy: R(-24, -4),
        life: R(0.8, 1.6), color: M.pick([p[2], p[3], p[4]]),
        glow: true, drag: 1.2, size: [2, 3], fade: 1
      });
    }
    FX.ring(x, y, 4, 30, 0.6, p[3], { thick: 1, below: true });
  });

  FX.reg("nature/earth-spike", function (x, y, o) {
    var p = PAL.list.nature;
    FX.spikes(x, y, o.count || 7, o.r || 30, 0.6, p[3], { below: false });
    Par.burst(x, y, 16, { speed: 80, color: [p[1], p[2], p[3]], life: 0.6, glow: false, drag: 1.8, grav: 200, size: [1, 2] });
    if (PR.Camera) PR.Camera.shake(0.35);
  });

  FX.reg("nature/thorns", function (x, y, o) {
    var p = PAL.list.nature;
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * M.TAU;
      FX.beam(x, y, x + Math.cos(a) * R(14, 26), y + Math.sin(a) * R(14, 26), 0.4, p[3], { thick: 1, jag: 5, segs: 4 });
    }
  });

  FX.reg("nature/healing-bloom", function (x, y, o) {
    var p = PAL.list.nature;
    for (var i = 0; i < 10; i++) {
      var a = (i / 10) * M.TAU;
      Par.spawn({
        x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6,
        vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 10,
        life: R(0.5, 1.0), color: M.pick([p[3], p[4]]), glow: true, drag: 2, size: 1
      });
    }
    FX.ring(x, y, 3, 22, 0.5, p[4], { thick: 1 });
  });

  /* ============================================================
     UI · 界面（世界层）
     ============================================================ */
  FX.reg("ui/level-up", function (x, y, o) {
    var p = PAL.list.gold;
    FX.pillar(x, y, 24, 140, 0.8, [p[1], p[2], p[3], "#ffffff"]);
    FX.ring(x, y, 4, 60, 0.7, p[4], { thick: 3, below: true });
    for (var i = 0; i < 26; i++) {
      var a = M.rand() * M.TAU;
      Par.spawn({
        x: x, y: y,
        vx: Math.cos(a) * R(50, 140), vy: Math.sin(a) * R(50, 140) - 60,
        life: R(0.6, 1.2), color: M.pick([p[3], p[4]]), glow: true, drag: 1.2, size: [1, 2]
      });
    }
    FX.flash(p[4], 0.2, 0.35);
  });

  FX.reg("ui/coin-collect", function (x, y, o) {
    var p = PAL.list.gold;
    Par.burst(x, y, 8, { speed: 70, color: [p[3], p[4]], life: 0.4, glow: true, drag: 3, size: 1 });
    FX.dmg(x, y - 4, o.value || 1, { color: p[4] });
  });

  FX.reg("ui/heart-lost", function (x, y, o) {
    var p = PAL.list.blood;
    for (var i = 0; i < 12; i++) {
      Par.spawn({
        x: x, y: y, vx: R(-70, 70), vy: R(-70, -10),
        life: R(0.4, 0.8), color: M.pick([p[2], p[3]]), glow: false, drag: 1.2, grav: 180, size: [1, 2]
      });
    }
  });

  /* ============================================================
     PICKUPS · 拾取物
     ============================================================ */
  FX.reg("pickups/xp-orb", function (x, y, o) {
    var p = PAL.list.xp;
    Par.spawn({ x: x, y: y, vx: R(-6, 6), vy: R(-14, -4), life: 0.35, color: p[4], glow: true, drag: 2, size: 1 });
  });

  FX.reg("pickups/heart-pickup", function (x, y, o) {
    var p = PAL.list.blood;
    FX.ring(x, y, 2, 14, 0.35, p[4], { thick: 1 });
    Par.burst(x, y, 8, { speed: 50, color: [p[3], p[4]], life: 0.45, glow: true, drag: 3, size: 1 });
  });

  FX.reg("pickups/potion", function (x, y, o) {
    var p = PAL.list.water;
    Par.burst(x, y, 10, { speed: 50, color: [p[3], p[4]], life: 0.5, glow: true, drag: 2.4, size: 1 });
  });

  FX.reg("pickups/loot-beam", function (x, y, o) {
    var p = PAL.list.gold;
    FX.pillar(x, y, 6, 90, 1.2, [p[1], p[2], p[3], p[4]], { glow: true });
  });

  FX.reg("pickups/chest-open", function (x, y, o) {
    var p = PAL.list.gold;
    FX.pillar(x, y, 8, 70, 0.9, [p[1], p[2], p[3], "#ffffff"]);
    Par.burst(x, y, 24, { speed: 110, color: [p[3], p[4]], life: 0.9, glow: true, drag: 1.6, grav: 60, size: [1, 2] });
    FX.ring(x, y, 3, 30, 0.5, p[4], { thick: 2, below: true });
  });

  /* ============================================================
     TRANSITIONS · 转场（由 game 层驱动 alpha，这里只做粒子）
     ============================================================ */
  FX.reg("transitions/pixel-dissolve", function (x, y, o) {
    var p = PAL.list.arcane;
    var cam = PR.Camera || { x: 0, y: 0 };
    for (var i = 0; i < 30; i++) {
      Par.spawn({
        x: R(cam.x, cam.x + PR.W), y: R(cam.y, cam.y + PR.H),
        vx: 0, vy: R(-10, 10),
        life: R(0.4, 1.0), color: M.pick([p[2], p[3], p[4]]), glow: true, drag: 1, size: [1, 2]
      });
    }
  });

  FX.reg("transitions/glitch-wipe", function (x, y, o) {
    FX.flash("#ff40c0", 0.08, 0.25);
    if (PR.Camera) PR.Camera.shake(0.3);
  });

  FX.reg("transitions/crt-off", function (x, y, o) {
    FX.flash("#ffffff", 0.1, 0.6);
  });

  PR.FX = FX;

})(window.PR);
