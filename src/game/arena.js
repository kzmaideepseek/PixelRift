/* ============================================================
   arena.js — 竞技场
   地面一次性烘焙到离屏 canvas（性能），运行时只叠加动态元素：
   火把、浮尘、符文、天气。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;

  var A = {
    cache: null,
    cacheCtx: null,
    theme: "stone",
    time: 0,
    torches: [],
    ambient: "dust",
    accent: "#6a3fb5",
    bounds: { x0: 16, y0: 18, x1: 944, y1: 522 },
    runePulse: 0,

    /* 动态地面裂纹：重击留下、会蔓延、会淡去，但地面记得打过架 */
    cracks: [],

    /* 场景障碍：石柱，挡子弹和走位，可打碎 */
    obstacles: [],

    /* 危险地形：岩浆池，站上去持续掉血 */
    hazards: [],

    THEMES: {
      stone: {
        /* 偏紫的暗石色阶：和 UI / 弹幕同一套色相，不再像灰白棋盘 */
        floor: ["#151021", "#1d172c", "#272038", "#34294a"],
        accent: "#6a3fb5",
        ambient: "dust",
        torch: "fire"
      },
      fire: {
        floor: ["#1a0e0c", "#241412", "#301a16", "#45241c"],
        accent: "#c22e12",
        ambient: "ember",
        torch: "fire"
      },
      ice: {
        floor: ["#0c1420", "#131e2c", "#1a2838", "#26384c"],
        accent: "#2f7fa8",
        ambient: "snow",
        torch: "ice"
      },
      shadow: {
        floor: ["#0c0812", "#14101c", "#1c1626", "#2a2038"],
        accent: "#5e3478",
        ambient: "void",
        torch: "shadow"
      },
      nature: {
        floor: ["#0e140c", "#151d12", "#1c2718", "#28361f"],
        accent: "#3f6b22",
        ambient: "spore",
        torch: "nature"
      },
      void: {
        floor: ["#0a0610", "#110b18", "#170f20", "#241630"],
        accent: "#8a1a70",
        ambient: "void",
        torch: "shadow"
      }
    },

    init: function () {
      this.cache = document.createElement("canvas");
      this.cache.width = PR.WW;
      this.cache.height = PR.WH;
      this.cacheCtx = this.cache.getContext("2d");
      this.cacheCtx.imageSmoothingEnabled = false;
      this.build("stone");
    },

    /* ---------------- 烘焙地面 ---------------- */
    build: function (themeName) {
      themeName = this.THEMES[themeName] ? themeName : "stone";
      this.theme = themeName;
      var th = this.THEMES[themeName];
      this.accent = th.accent;
      this.ambient = th.ambient;

      this.cracks.length = 0;
      this._buildObstacles();
      this._buildHazards();

      var ctx = this.cacheCtx;
      var W = PR.WW, H = PR.WH;

      /* 夜晚竞技场：地面压暗一档（保持色相，留得住地砖纹理），
         真正的黑暗交给末尾的压暗层与暗角 */
      var f = [];
      for (var fi = 0; fi < th.floor.length; fi++) {
        f.push(M.mixColor("#000000", th.floor[fi], 0.96));
      }

      ctx.fillStyle = f[0];
      ctx.fillRect(0, 0, W, H);

      /* 地砖：16x16，砖缝 + 细微明暗 */
      var TS = 16;
      for (var ty = 0; ty < H / TS + 1; ty++) {
        for (var tx = 0; tx < W / TS + 1; tx++) {
          var x = tx * TS, y = ty * TS;

          /* 每块砖底色连续插值：三档跳色是"棋盘感"的元凶，
             改成噪声连续混色，砖块之间只留微弱明暗起伏。 */
          var tone = M.noise2(tx * 0.9 + 13, ty * 0.9 + 7);
          ctx.fillStyle = M.mixColor(f[0], f[2], M.clamp01((tone - 0.22) / 0.56) * 0.78);
          ctx.fillRect(x, y, TS - 1, TS - 1);

          /* 砖缝：逐像素画，随机断开+错位，不再横平竖直连成棋盘 */
          ctx.fillStyle = M.mixColor(f[0], "#05030a", 0.45);
          for (var vy = 0; vy < TS; vy++) {
            if (M.rand() < 0.18) continue;  /* 缝断了 */
            var jx = x + TS - 1 + (M.rand() < 0.12 ? (M.rand() < 0.5 ? -1 : 0) : 0);
            ctx.fillRect(jx, y + vy, 1, 1);
          }
          for (var vx = 0; vx < TS; vx++) {
            if (M.rand() < 0.18) continue;
            var jy = y + TS - 1 + (M.rand() < 0.12 ? (M.rand() < 0.5 ? -1 : 0) : 0);
            ctx.fillRect(x + vx, jy, 1, 1);
          }

          /* 左上高光边 */
          if (M.noise2(tx * 0.6, ty * 0.6) > 0.58) {
            ctx.fillStyle = f[2];
            ctx.globalAlpha = 0.5;
            ctx.fillRect(x, y, TS - 1, 1);
            ctx.fillRect(x, y, 1, TS - 1);
            ctx.globalAlpha = 1;
          }

          /* 分叉裂纹：从砖面一点发散，带窄分支，像真石头裂开 */
          if (M.rand() < 0.13) {
            var cx = x + 2 + Math.floor(M.rand() * (TS - 4));
            var cy = y + 2 + Math.floor(M.rand() * (TS - 4));
            var dir = M.rand() * M.TAU;
            var segs = 3 + Math.floor(M.rand() * 5);
            var px = cx, py = cy;
            for (var k = 0; k < segs; k++) {
              dir += (M.rand() - 0.5) * 0.9;
              px += Math.round(Math.cos(dir));
              py += Math.round(Math.sin(dir));
              ctx.fillStyle = f[0];
              ctx.fillRect(px, py, 1, 1);
              ctx.fillStyle = f[2];
              ctx.globalAlpha = 0.4;
              ctx.fillRect(px, py - 1, 1, 1);
              ctx.globalAlpha = 1;
              if (k > 0 && M.rand() < 0.35) {
                var bd = dir + (M.rand() < 0.5 ? 1 : -1) * (0.7 + M.rand() * 0.6);
                var bx = px, by = py;
                for (var b = 0; b < 2 + Math.floor(M.rand() * 2); b++) {
                  bd += (M.rand() - 0.5) * 0.5;
                  bx += Math.round(Math.cos(bd));
                  by += Math.round(Math.sin(bd));
                  ctx.fillStyle = f[0];
                  ctx.fillRect(bx, by, 1, 1);
                }
              }
            }
          }
        }
      }

      /* 有机斑驳：4px 网格叠加，打散整块同色的死板感 */
      for (var py = 0; py < H; py += 4) {
        for (var px = 0; px < W; px += 4) {
          var nv = M.fbm2(px * 0.012, py * 0.012, 3);
          if (nv > 0.58) {
            ctx.fillStyle = f[2];
            ctx.globalAlpha = M.clamp01((nv - 0.58) * 1.6) * 0.5;
            ctx.fillRect(px, py, 4, 4);
          } else if (nv < 0.42) {
            ctx.fillStyle = f[0];
            ctx.globalAlpha = M.clamp01((0.42 - nv) * 1.4) * 0.55;
            ctx.fillRect(px, py, 4, 4);
          }
        }
      }
      ctx.globalAlpha = 1;

      /* 零碎石块与苔点 */
      for (var s2 = 0; s2 < 220; s2++) {
        var sx = Math.floor(M.rand() * W);
        var sy = Math.floor(M.rand() * H);
        ctx.fillStyle = M.chance(0.6) ? f[3] : f[0];
        ctx.globalAlpha = 0.25 + M.rand() * 0.35;
        ctx.fillRect(sx, sy, M.randInt(1, 3), 1);
      }
      ctx.globalAlpha = 1;

      /* 中心符文阵（暗刻） */
      this._bakeCenterRune(ctx, f);

      /* 四周墙体 */
      this._bakeWalls(ctx, th);

      /* 实图地面纹理：低透明度叠在程序化地砖上，光感更实但不盖掉像素结构 */
      var tex = PR.Art && PR.Art.get("floor");
      if (tex) {
        ctx.save();
        ctx.globalAlpha = 0.30;
        for (var ty2 = 0; ty2 < H / 512 + 1; ty2++) {
          for (var tx2 = 0; tx2 < W / 512 + 1; tx2++) {
            ctx.drawImage(tex, tx2 * 512, ty2 * 512, 512, 512);
          }
        }
        ctx.restore();
      }

      /* 四角装饰 */
      this._bakeCorners(ctx, th);

      /* 主题色薄雾：把地砖、符文、墙面压回同一个色系。
         之前灰砖 + 紫弹幕像两张贴图硬拼，这层把色调缝起来。 */
      ctx.globalAlpha = 0.055;
      ctx.fillStyle = th.accent;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      var mist = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.62);
      mist.addColorStop(0, th.accent);
      mist.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.055;
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    },

    /* 生成石柱：避开中心出生区和 HUD 角落，彼此不重叠 */
    _buildObstacles: function () {
      this.obstacles.length = 0;
      var b = this.bounds;
      var cx = PR.WW / 2, cy = PR.WH / 2;
      var f = this.THEMES[this.theme].floor;
      var tries = 0;
      /* 世界面积是单屏的 4 倍，石柱按面积补密，否则大地图空荡 */
      var target = 9 + Math.floor(M.rand() * 4);
      while (this.obstacles.length < target && tries < 220) {
        tries++;
        var x = M.randRange(b.x0 + 26, b.x1 - 26);
        var y = M.randRange(b.y0 + 26, b.y1 - 26);
        if (Math.abs(x - cx) < 60 && Math.abs(y - (cy + 30)) < 60) continue; /* 出生点留空 */
        var r = 7 + Math.floor(M.rand() * 4);
        var ok = true;
        for (var i = 0; i < this.obstacles.length; i++) {
          var o = this.obstacles[i];
          var dx = o.x - x, dy = o.y - y;
          if (dx * dx + dy * dy < (o.r + r + 24) * (o.r + r + 24)) { ok = false; break; }
        }
        if (!ok) continue;
        this.obstacles.push({
          x: x, y: y, r: r, hp: 60 + r * 6, maxHp: 60 + r * 6,
          pal: f, flash: 0, dead: false
        });
      }
    },

    /* 危险地形：火/虚空主题才有，避开中心 */
    _buildHazards: function () {
      this.hazards.length = 0;
      if (this.theme !== "fire" && this.theme !== "void") return;
      var b = this.bounds, cx = PR.WW / 2, cy = PR.WH / 2;
      var n = this.theme === "fire" ? 5 : 3;
      for (var i = 0; i < n; i++) {
        var x, y, tries = 0;
        do {
          x = M.randRange(b.x0 + 40, b.x1 - 40);
          y = M.randRange(b.y0 + 40, b.y1 - 40);
          tries++;
        } while (Math.abs(x - cx) < 60 && Math.abs(y - cy) < 60 && tries < 40);
        this.hazards.push({
          x: x, y: y, r: 20 + Math.floor(M.rand() * 10),
          dps: this.theme === "fire" ? 9 : 6,
          tint: this.theme === "fire" ? "#c22e12" : "#8a1a70"
        });
      }
    },

    /* 点是否在危险地形内，返回该地形或 null */
    hazardAt: function (x, y) {
      for (var i = 0; i < this.hazards.length; i++) {
        var h = this.hazards[i];
        var dx = x - h.x, dy = y - h.y;
        if (dx * dx + dy * dy < h.r * h.r) return h;
      }
      return null;
    },

    /* 圆与石柱相交检测，返回被撞的石柱 */
    hitObstacle: function (x, y, r) {
      for (var i = 0; i < this.obstacles.length; i++) {
        var o = this.obstacles[i];
        if (o.dead) continue;
        var dx = o.x - x, dy = o.y - y;
        var rr = o.r + r;
        if (dx * dx + dy * dy < rr * rr) return o;
      }
      return null;
    },

    /* 把圆推出所有石柱（玩家/敌人移动后用） */
    pushOut: function (ent) {
      for (var i = 0; i < this.obstacles.length; i++) {
        var o = this.obstacles[i];
        if (o.dead) continue;
        var dx = ent.x - o.x, dy = ent.y - o.y;
        var d2 = dx * dx + dy * dy;
        var rr = o.r + ent.r;
        if (d2 >= rr * rr) continue;
        var d = Math.sqrt(d2) || 0.001;
        var nx = dx / d, ny = dy / d;
        ent.x = o.x + nx * rr;
        ent.y = o.y + ny * rr;
        /* 消掉朝向石柱的速度分量 */
        var dot = ent.vx * nx + ent.vy * ny;
        if (dot < 0) { ent.vx -= dot * nx; ent.vy -= dot * ny; }
      }
    },

    /* 石柱受击 */
    damageObstacle: function (o, dmg) {
      if (o.dead) return false;
      o.hp -= dmg;
      o.flash = 0.2;
      if (o.hp <= 0) {
        o.dead = true;
        PR.FX.play("spawn/shatter-death", o.x, o.y, { color: "#8a8a9a", color2: "#c8c8d8" });
        PR.Particles.spawn({
          x: o.x, y: o.y, vx: 0, vy: 0, life: 0.4,
          color: "#8a8a9a", size: o.r, glow: false, shape: 2
        });
        PR.Audio.play("hit_heavy", o.x);
        PR.Camera.shake(0.25);
        return true;
      }
      return false;
    },

    _bakeCenterRune: function (ctx, f) {
      /* 磨损的旧刻痕：不是完美几何阵，是被人踩了几百年的残迹 */
      var cx = PR.WW / 2 + 6, cy = PR.WH / 2 - 4;
      ctx.save();
      ctx.fillStyle = f[3];

      /* 断续的圆：半径随角度轻微漂移，缺口 randomly 断开 */
      var arcs = [
        { r: 91, a0: 0.15, a1: 2.4 },
        { r: 92, a0: 2.7, a1: 4.9 },
        { r: 89, a0: 5.2, a1: 6.0 },
        { r: 83, a0: 0.8, a1: 3.1 },
        { r: 84, a0: 3.5, a1: 5.9 }
      ];
      for (var ai = 0; ai < arcs.length; ai++) {
        var arc = arcs[ai];
        for (var a = arc.a0; a < arc.a1; a += 0.02) {
          if (M.rand() < 0.18) continue; /* 缺刻 */
          var wobble = M.noise1(a * 4 + ai * 7) * 2.5;
          var rr = arc.r + wobble;
          ctx.globalAlpha = 0.25 + M.rand() * 0.35;
          ctx.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), 1, 1);
        }
      }

      /* 残缺的三角：三条边只留片段，顶点对不齐 */
      var verts = [
        { x: cx - 4, y: cy - 74 },
        { x: cx + 72, y: cy + 58 },
        { x: cx - 68, y: cy + 52 }
      ];
      for (var i = 0; i < 3; i++) {
        var v0 = verts[i], v1 = verts[(i + 1) % 3];
        for (var s = 0; s < 80; s++) {
          if (M.rand() < 0.3) continue;
          var t = s / 80;
          ctx.globalAlpha = 0.18 + M.rand() * 0.3;
          ctx.fillRect(
            Math.round(M.lerp(v0.x, v1.x, t) + M.noise1(s * 0.3 + i * 10) * 2),
            Math.round(M.lerp(v0.y, v1.y, t) + M.noise1(s * 0.27 + i * 20) * 2),
            1, 1
          );
        }
      }

      /* 散落的短刻痕，不再等分排列 */
      for (var k = 0; k < 26; k++) {
        var ang = M.rand() * M.TAU;
        var rad = 96 + M.rand() * 16;
        var len = 1 + Math.floor(M.rand() * 4);
        ctx.globalAlpha = 0.2 + M.rand() * 0.3;
        for (var j = 0; j < len; j++) {
          ctx.fillRect(
            Math.round(cx + Math.cos(ang) * (rad + j)),
            Math.round(cy + Math.sin(ang) * (rad + j)),
            1, 1
          );
        }
      }
      ctx.restore();
    },

    _bakeWalls: function (ctx, th) {
      var f = th.floor;
      var W = PR.WW, H = PR.WH;
      var T = 14;

      /* 顶部与底部 */
      for (var x = 0; x < W; x++) {
        var h1 = 12 + Math.round(M.noise1(x * 0.4) * 3);
        var h2 = 12 + Math.round(M.noise1(x * 0.37 + 20) * 3);

        ctx.fillStyle = f[0]; ctx.fillRect(x, 0, 1, h1 + 4);
        ctx.fillStyle = f[2]; ctx.fillRect(x, h1, 1, 2);
        ctx.fillStyle = f[1]; ctx.fillRect(x, h1 + 2, 1, 2);

        ctx.fillStyle = f[0]; ctx.fillRect(x, H - h2 - 4, 1, h2 + 4);
        ctx.fillStyle = f[2]; ctx.fillRect(x, H - h2 - 2, 1, 2);
        ctx.fillStyle = f[1]; ctx.fillRect(x, H - h2 - 4, 1, 2);
      }

      /* 左右 */
      for (var y = 0; y < H; y++) {
        var w1 = 12 + Math.round(M.noise1(y * 0.41 + 7) * 3);
        ctx.fillStyle = f[0]; ctx.fillRect(0, y, w1 + 4, 1);
        ctx.fillStyle = f[2]; ctx.fillRect(w1, y, 2, 1);
        ctx.fillStyle = f[1]; ctx.fillRect(w1 + 2, y, 2, 1);

        var w2 = 12 + Math.round(M.noise1(y * 0.39 + 61) * 3);
        ctx.fillStyle = f[0]; ctx.fillRect(W - w2 - 4, y, w2 + 4, 1);
        ctx.fillStyle = f[2]; ctx.fillRect(W - w2 - 2, y, 2, 1);
        ctx.fillStyle = f[1]; ctx.fillRect(W - w2 - 4, y, 2, 1);
      }

      /* 墙体阴影渐变 */
      var grad = ctx.createLinearGradient(0, 0, 0, 34);
      grad.addColorStop(0, "rgba(0,0,0,0.55)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 12, W, 22);

      var grad2 = ctx.createLinearGradient(0, H, 0, H - 26);
      grad2.addColorStop(0, "rgba(0,0,0,0.45)");
      grad2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad2;
      ctx.fillRect(0, H - 26, W, 26);

      var grad3 = ctx.createLinearGradient(0, 0, 30, 0);
      grad3.addColorStop(0, "rgba(0,0,0,0.4)");
      grad3.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad3;
      ctx.fillRect(0, 0, 30, H);

      var grad4 = ctx.createLinearGradient(W, 0, W - 30, 0);
      grad4.addColorStop(0, "rgba(0,0,0,0.4)");
      grad4.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad4;
      ctx.fillRect(W - 30, 0, 30, H);
    },

    _bakeCorners: function (ctx, th) {
      var f = th.floor;
      var spots = [
        { x: 22, y: 26 }, { x: PR.WW - 22, y: 26 },
        { x: 22, y: PR.WH - 26 }, { x: PR.WW - 22, y: PR.WH - 26 },
        { x: PR.WW / 2, y: 26 }, { x: PR.WW / 2, y: PR.WH - 26 }
      ];
      for (var i = 0; i < spots.length; i++) {
        var s = spots[i];
        ctx.fillStyle = f[0];
        ctx.fillRect(s.x - 5, s.y - 5, 10, 10);
        ctx.fillStyle = f[3];
        ctx.fillRect(s.x - 4, s.y - 4, 8, 1);
        ctx.fillRect(s.x - 4, s.y + 3, 8, 1);
        ctx.fillRect(s.x - 4, s.y - 4, 1, 8);
        ctx.fillRect(s.x + 3, s.y - 4, 1, 8);
        ctx.fillStyle = th.accent;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(s.x - 1, s.y - 1, 2, 2);
        ctx.globalAlpha = 1;
      }
    },

    /* ---------------- 运行时 ---------------- */
    setTheme: function (name, force) {
      /* 同一主题不重复烘焙：大地图 4 倍面积，每帧重建会拖垮帧率。
         主题不变时只更新动态元素（裂纹/石柱/岩浆由 build 生成，保留即可）。 */
      if (!this.THEMES[name]) return;
      if (!force && name === this.theme) return;
      this.build(name);
    },

    /* 生成一道会蔓延的动态裂纹。重击/爆炸时调用 */
    crack: function (x, y, opts) {
      opts = opts || {};
      var arms = opts.arms || (4 + Math.floor(M.rand() * 3));
      var maxLen = opts.len || (18 + Math.floor(M.rand() * 14));
      var branches = [];
      for (var i = 0; i < arms; i++) {
        var ang = (i / arms) * M.TAU + M.rand() * 0.5;
        var pts = [];
        var px = x, py = y, dir = ang;
        for (var s = 0; s < maxLen; s++) {
          dir += (M.rand() - 0.5) * 0.45;
          px += Math.cos(dir);
          py += Math.sin(dir);
          pts.push({ x: px, y: py });
        }
        branches.push(pts);
      }
      this.cracks.push({
        x: x, y: y, branches: branches,
        grow: 0, age: 0, life: opts.life || 6.5,
        hot: opts.hot || "#ff9a4a",
        blood: !!opts.blood,
        maxLen: maxLen
      });
      if (this.cracks.length > 18) this.cracks.shift();
    },

    _updateCracks: function (dt) {
      for (var i = this.cracks.length - 1; i >= 0; i--) {
        var c = this.cracks[i];
        c.age += dt;
        c.grow = Math.min(1, c.grow + dt * 3.4);
        if (c.age >= c.life) this.cracks.splice(i, 1);
      }
    },

    update: function (dt) {
      this.time += dt;
      this._updateCracks(dt);
      for (var oi = 0; oi < this.obstacles.length; oi++) {
        var ob = this.obstacles[oi];
        if (ob.flash > 0) ob.flash = Math.max(0, ob.flash - dt);
      }

      /* 环境粒子 */
      var rate = this.ambient === "snow" ? 0.55 : 0.3;
      if (M.rand() < rate) this._spawnAmbient();
    },

    _spawnAmbient: function () {
      var b = this.bounds;
      var Par = PR.Particles;
      switch (this.ambient) {
        case "ember":
          Par.spawn({
            x: M.randRange(b.x0, b.x1), y: b.y1 - M.randRange(0, 20),
            vx: M.randRange(-6, 6), vy: M.randRange(-22, -10),
            life: M.randRange(1.2, 2.4), color: M.pick(["#c22e12", "#f0711c", "#ffd45e"]),
            glow: true, drag: 0.4, size: 1
          });
          break;
        case "snow":
          Par.spawn({
            x: M.randRange(b.x0, b.x1), y: b.y0 - 4,
            vx: M.randRange(-10, 10), vy: M.randRange(14, 26),
            life: M.randRange(4, 7), color: "#e6fbff", glow: true, drag: 0.05, size: 1
          });
          break;
        case "void":
          Par.spawn({
            x: M.randRange(b.x0, b.x1), y: b.y1,
            vx: M.randRange(-4, 4), vy: M.randRange(-16, -5),
            life: M.randRange(1.5, 3), color: M.pick(["#5e3478", "#9a63b8", "#331a4a"]),
            glow: true, drag: 0.2, size: 1
          });
          break;
        case "spore":
          Par.spawn({
            x: M.randRange(b.x0, b.x1), y: M.randRange(b.y0, b.y1),
            vx: M.randRange(-5, 5), vy: M.randRange(-8, 2),
            life: M.randRange(1.6, 3), color: M.pick(["#7cb342", "#d4f57a"]),
            glow: true, drag: 0.3, size: 1
          });
          break;
        default:
          Par.spawn({
            x: M.randRange(b.x0, b.x1), y: M.randRange(b.y0, b.y1),
            vx: M.randRange(-4, 4), vy: M.randRange(-6, -1),
            life: M.randRange(1.8, 3.4), color: "#3a3a52", glow: false, drag: 0.2, size: 1
          });
      }
    },

    draw: function (pt) {
      /* 地面缓存 */
      pt.ctx.drawImage(this.cache, 0, 0);

      /* 动态裂纹：蔓延 → 炽热 → 暗痕 → 消失 */
      for (var ci = 0; ci < this.cracks.length; ci++) {
        var cr = this.cracks[ci];
        var fade = 1 - cr.age / cr.life;
        var grown = Math.floor(cr.maxLen * cr.grow);
        var hotPhase = M.clamp01(1 - cr.age / 1.4);

        if (!cr.blood) {
          pt.additive();
          pt.ctx.globalAlpha = hotPhase * 0.85 * fade;
          for (var bi = 0; bi < cr.branches.length; bi++) {
            var pts = cr.branches[bi];
            for (var pi = 0; pi < grown; pi++) {
              var p = pts[pi];
              if (p.x < 0 || p.x >= PR.WW || p.y < 0 || p.y >= PR.WH) break;
              pt.rect(Math.round(p.x), Math.round(p.y), 1, 1, cr.hot);
            }
          }
          pt.normal();
        }

        /* 暗痕留在地面：血迹用暗红，其余略带余温 */
        pt.ctx.globalAlpha = (cr.blood ? 0.85 : 0.7) * fade;
        for (var bi2 = 0; bi2 < cr.branches.length; bi2++) {
          var pts2 = cr.branches[bi2];
          for (var pj = 0; pj < grown; pj++) {
            var q = pts2[pj];
            if (q.x < 0 || q.x >= PR.WW || q.y < 0 || q.y >= PR.WH) break;
            pt.rect(Math.round(q.x), Math.round(q.y), 1, 1, cr.blood ? "#4a0e12" : "#0a0810");
          }
        }
        pt.ctx.globalAlpha = 1;

        /* 蔓延末端的火星 */
        if (!cr.blood && hotPhase > 0 && cr.grow < 1) {
          for (var ti = 0; ti < cr.branches.length; ti++) {
            var arr = cr.branches[ti];
            var tip = arr[Math.max(0, grown - 1)];
            if (M.rand() < 0.4) {
              PR.Particles.spawn({
                x: tip.x, y: tip.y, vx: M.randRange(-8, 8), vy: M.randRange(-14, -4),
                life: M.randRange(0.2, 0.5), color: cr.hot, glow: true, size: 1
              });
            }
          }
        }
      }

      /* 危险地形：冒泡的岩浆池 / 虚空裂隙 */
      for (var hi = 0; hi < this.hazards.length; hi++) {
        var hz = this.hazards[hi];
        var hx = Math.round(hz.x), hy = Math.round(hz.y);
        var bub = this.time * 2 + hi * 2.3;
        pt.circle(hx, hy, hz.r, "#1a0808");
        pt.circle(hx, hy, hz.r - 3, hz.tint);
        pt.ctx.globalAlpha = 0.35 + 0.25 * Math.sin(bub);
        pt.circle(hx - 2, hy - 2, hz.r - 6, "#ff9a3a");
        pt.ctx.globalAlpha = 1;
        for (var bb = 0; bb < 4; bb++) {
          var ba = bub * 0.7 + bb * 1.6;
          var br = (hz.r - 8) * (0.3 + 0.5 * ((Math.sin(ba) + 1) / 2));
          var bx = hx + Math.cos(ba) * br;
          var by = hy + Math.sin(ba) * br;
          pt.rect(Math.round(bx), Math.round(by), 2, 2, "#ffd45e");
        }
      }

      /* 石柱：顶亮侧暗，带裂纹和受击闪白 */
      for (var oi = 0; oi < this.obstacles.length; oi++) {
        var ob = this.obstacles[oi];
        if (ob.dead) continue;
        var ox = Math.round(ob.x), oy = Math.round(ob.y);
        var dmgRatio = ob.hp / ob.maxHp;
        var flash = ob.flash > 0;

        /* 地面投影 */
        pt.ctx.globalAlpha = 0.35;
        pt.rect(ox - ob.r - 2, oy + 3, ob.r * 2 + 4, 4, "#000000");
        pt.ctx.globalAlpha = 1;

        /* 侧面（暗） */
        pt.circle(ox, oy + 2, ob.r, flash ? "#ffffff" : "#22222e");
        /* 主体 */
        pt.circle(ox, oy, ob.r, flash ? "#f0f0ff" : "#3a3a4a");
        /* 顶面高光 */
        pt.circle(ox - 1, oy - 2, ob.r - 3, flash ? "#ffffff" : "#55556a");
        pt.rect(ox - 3, oy - ob.r + 2, 4, 1, flash ? "#ffffff" : "#77778e");
        /* 受损裂纹：血条过半后显现 */
        if (dmgRatio < 0.65) {
          pt.line(ox - 3, oy - 2, ox + 1, oy + 3, "#1a1a22");
          pt.line(ox + 1, oy + 3, ox + 4, oy + 1, "#1a1a22");
        }
        if (dmgRatio < 0.3) {
          pt.line(ox + 1, oy - 4, ox - 1, oy, "#121218");
        }
      }

      /* 残阵呼吸光：偏移、断续，不再居中完美同心 */
      var pulse = (Math.sin(this.time * 1.6) * 0.5 + 0.5);
      var rx = PR.WW / 2 + 6, ry = PR.WH / 2 - 4;
      pt.additive();
      pt.ctx.globalAlpha = 0.08 + pulse * 0.10;
      for (var seg = 0; seg < 5; seg++) {
        var a0 = seg * 1.3 + 0.2;
        for (var a = a0; a < a0 + 0.8; a += 0.06) {
          var rr = 91 + M.noise1(a * 4 + seg * 7) * 2.5;
          pt.rect(Math.round(rx + Math.cos(a) * rr), Math.round(ry + Math.sin(a) * rr), 1, 1, this.accent);
        }
      }
      pt.ctx.globalAlpha = 1;
      pt.normal();

      /* 火把 */
      this._drawTorches(pt);

      /* 夜晚压暗层：整屏铺暗色，随后 lights.draw 用 additive 光斑把它"打穿"。
         顺序很重要——这一层必须在实体之前画完，实体与光效才不会被压灰。 */
      pt.normal();
      pt.ctx.globalAlpha = 1;
      var vx0 = PR.Camera.x, vy0 = PR.Camera.y;
      pt.ctx.fillStyle = "rgba(6,5,14,0.10)";
      pt.ctx.fillRect(vx0 - 8, vy0 - 8, PR.W + 16, PR.H + 16);

      /* 动态暗角：以玩家为中心向外压暗，火光包裹感 */
      this._drawVignette(pt, vx0, vy0);
    },

    /* 径向暗角（每帧一个渐变，成本可忽略） */
    _drawVignette: function (pt, cx, cy) {
      var ctx = pt.ctx;
      var px = PR.Player.x - cx, py = PR.Player.y - cy;
      var r0 = Math.min(PR.W, PR.H) * 0.42;
      var r1 = Math.max(PR.W, PR.H) * 0.95;
      var g = ctx.createRadialGradient(px, py, r0, px, py, r1);
      g.addColorStop(0, "rgba(4,3,10,0)");
      g.addColorStop(0.65, "rgba(4,3,10,0.10)");
      g.addColorStop(1, "rgba(4,3,10,0.34)");
      ctx.fillStyle = g;
      ctx.fillRect(cx - 8, cy - 8, PR.W + 16, PR.H + 16);
    },

    _drawTorches: function (pt) {
      /* 世界尺度摆位：高低错落、左右不对等，避开出生点与 HUD 角落。
         大地图靠墙 + 中段都有火把，玩家走到哪都有光引路。 */
      var spots = [
        { x: Math.round(PR.WW * 0.29), y: 30 },
        { x: Math.round(PR.WW * 0.73), y: 38 },
        { x: Math.round(PR.WW * 0.06), y: PR.WH - 34 },
        { x: Math.round(PR.WW * 0.91), y: PR.WH - 26 },
        { x: Math.round(PR.WW * 0.48), y: 30 },
        { x: Math.round(PR.WW * 0.18), y: Math.round(PR.WH * 0.52) },
        { x: Math.round(PR.WW * 0.84), y: Math.round(PR.WH * 0.48) },
        { x: Math.round(PR.WW * 0.62), y: PR.WH - 32 }
      ];
      var pal = this.theme === "ice" ? "ice" : (this.theme === "shadow" || this.theme === "void" ? "shadow" : (this.theme === "nature" ? "nature" : "fire"));
      for (var i = 0; i < spots.length; i++) {
        var s = spots[i];
        var t = this.time * 6 + i * 3.7;
        var flick = M.noise1(t) * 0.5 + 0.5;

        /* 火炬底座 */
        pt.rect(s.x - 2, s.y + 2, 4, 8, "#241a12");
        pt.rect(s.x - 1, s.y + 2, 2, 8, "#3a2a1c");
        pt.rect(s.x - 3, s.y + 9, 6, 2, "#1a120c");

        /* 火焰 */
        var h = 5 + flick * 4;
        pt.additive();
        pt.rect(s.x - 2, s.y - h + 3, 4, h, PAL.get(pal, 2));
        pt.rect(s.x - 1, s.y - h, 2, h + 2, PAL.get(pal, 3));
        pt.rect(s.x, s.y - h + 1, 1, 3, PAL.get(pal, 4));
        pt.ctx.globalAlpha = 0.25 + flick * 0.2;
        pt.circle(s.x, s.y - h * 0.4, 9, PAL.get(pal, 2));
        pt.ctx.globalAlpha = 1;
        pt.normal();

        /* 灯光：火把照亮周围一圈地面，闪烁与火焰同步 */
        var lightCol = pal === "fire" ? "rgba(255,140,50,0.85)" :
          pal === "ice" ? "rgba(120,200,255,0.8)" :
          pal === "shadow" ? "rgba(150,80,200,0.7)" : "rgba(120,220,140,0.75)";
        PR.Lights.add(s.x, s.y - 6, 40 + flick * 7, lightCol, 0.26 + flick * 0.09);
      }

      /* 岩浆池发光 */
      for (var hz = 0; hz < this.hazards.length; hz++) {
        var pool = this.hazards[hz];
        var pulse = 0.5 + Math.sin(this.time * 3 + pool.x) * 0.5;
        PR.Lights.add(pool.x, pool.y, pool.r * 2.2,
          pool.tint === "shadow" ? "rgba(120,60,190,0.8)" : "rgba(255,110,30,0.85)",
          0.30 + pulse * 0.10);
      }
    },

    /* 玩家/敌人限制在竞技场内 */
    clampX: function (x, r) {
      return M.clamp(x, this.bounds.x0 + r, this.bounds.x1 - r);
    },
    clampY: function (y, r) {
      return M.clamp(y, this.bounds.y0 + r, this.bounds.y1 - r);
    },
    randomPoint: function (margin) {
      margin = margin || 24;
      return {
        x: M.randRange(this.bounds.x0 + margin, this.bounds.x1 - margin),
        y: M.randRange(this.bounds.y0 + margin, this.bounds.y1 - margin)
      };
    },
    edgePoint: function () {
      var b = this.bounds;
      var side = M.randInt(0, 3);
      if (side === 0) return { x: M.randRange(b.x0, b.x1), y: b.y0 + 4 };
      if (side === 1) return { x: M.randRange(b.x0, b.x1), y: b.y1 - 4 };
      if (side === 2) return { x: b.x0 + 4, y: M.randRange(b.y0, b.y1) };
      return { x: b.x1 - 4, y: M.randRange(b.y0, b.y1) };
    }
  };

  PR.Arena = A;

})(window.PR);
