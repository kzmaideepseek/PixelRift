/* ============================================================
   projectiles.js — 抛射物与延迟法术
   玩家子弹 / 敌人子弹 / 陨石（延迟落点）
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;

  var Pj = {
    pBullets: [],
    eBullets: [],
    meteors: [],

    clear: function () {
      this.pBullets.length = 0;
      this.eBullets.length = 0;
      this.meteors.length = 0;
    },

    /* ---------------- 玩家子弹 ---------------- */
    spawnPlayer: function (o) {
      o.hitSet = [];
      o.t = 0;
      o.trailT = 0;
      this.pBullets.push(o);
      return o;
    },

    /* ---------------- 敌人子弹 ---------------- */
    spawnEnemy: function (o) {
      o.t = 0;
      this.eBullets.push(o);
      return o;
    },

    /* ---------------- 陨石 ---------------- */
    meteor: function (x, y, r, dmg) {
      this.meteors.push({
        x: x, y: y, r: r, dmg: dmg,
        t: 0, delay: 0.6, done: false
      });
      PR.FX.play("arcane/rune-circle", x, y, { r: r * 0.7, life: 0.6, color: PAL.get("fire", 4) });
    },

    /* ---------------- 更新 ---------------- */
    update: function (dt) {
      this._updatePlayerBullets(dt);
      this._updateEnemyBullets(dt);
      this._updateMeteors(dt);
    },

    _updatePlayerBullets: function (dt) {
      var arr = this.pBullets;
      var grid = PR.Enemies._ensureGrid();
      var b = PR.Arena.bounds;

      /* 拖尾发射器：抽出来给节流逻辑复用 */
      function spawnTrail(p) {
        PR.Particles.spawn({
          x: p.x + M.randRange(-1, 1), y: p.y + M.randRange(-1, 1),
          vx: -p.vx * 0.06 + M.randRange(-8, 8),
          vy: -p.vy * 0.06 + M.randRange(-8, 8),
          life: p.big ? 0.34 : 0.22,
          color: M.chance(0.4) ? "#ffffff" : p.color,
          glow: true, drag: 3, size: p.big ? 2 : 1
        });
      }

      for (var i = arr.length - 1; i >= 0; i--) {
        var p = arr[i];
        p.t += dt;
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        /* 拖尾：按弹型分密度；粒子池吃紧时自动降级，优先保帧率 */
        p.trailT -= dt;
        if (p.trailT <= 0 && p.style !== "pellet") {
          var pcap = PR.Particles.max || 2400;
          var busy = PR.Particles.live > pcap * 0.65;
          if (busy) {
            /* 池子紧张：只有大弹/火焰维持拖尾，普通弹直接跳过 */
            p.trailT = 0.09;
            if (!p.big && p.style !== "jet") { /* 跳过本次拖尾 */ }
            else spawnTrail(p);
          } else {
            p.trailT = p.big ? 0.012 : (p.style === "jet" ? 0.05 : (p.style === "bolt" ? 0.026 : 0.02));
            spawnTrail(p);
          }
        }

        /* 出界 */
        if (p.x < b.x0 - 4 || p.x > b.x1 + 4 || p.y < b.y0 - 4 || p.y > b.y1 + 4 || p.life <= 0) {
          if (p.explode) this._explode(p);
          arr.splice(i, 1);
          continue;
        }

        /* 石柱碰撞：子弹被挡下并损伤石柱 */
        var stone = PR.Arena.hitObstacle(p.x, p.y, p.r);
        if (stone && (!p.hitSet || p.hitSet.indexOf(stone) < 0)) {
          if (p.hitSet) p.hitSet.push(stone);
          PR.Arena.damageObstacle(stone, p.dmg);
          PR.FX.play("impacts/hit-spark", p.x, p.y, { ang: Math.atan2(p.vy, p.vx), color: "#c8c8d8" });
          PR.Audio.play("hit_light", p.x);
          if (!p.pierce || p.pierce <= 0) {
            if (p.explode) this._explode(p);
            arr.splice(i, 1);
            continue;
          }
        }

        /* 碰撞（网格粗筛 + 精确距离，hitSet/pierce/explode 不动） */
        var hit = false;
        var candidates = grid.query(p.x, p.y, p.r + 24);
        for (var j = 0; j < candidates.length; j++) {
          var e = candidates[j];
          if (e.dead || p.hitSet.indexOf(e) >= 0) continue;
          var dx = e.x - p.x, dy = e.y - p.y;
          var rr = e.r + p.r;
          if (dx * dx + dy * dy <= rr * rr) {
            p.hitSet.push(e);

            var crit = M.chance(PR.Player.stats.crit);
            var dmg = p.dmg * (crit ? PR.Player.stats.critMul : 1);
            var ang = Math.atan2(p.vy, p.vx);

            PR.Enemies.damage(e, dmg, p.element, {
              crit: crit, dir: ang, knock: p.big ? 110 : 45,
              color: p.color
            });

            /* 吸血 */
            if (PR.Player.stats.lifesteal > 0) {
              PR.Player.heal(dmg * PR.Player.stats.lifesteal);
            }

            /* 元素附加 */
            if (p.element === "fire" && M.chance(0.5)) PR.Enemies.applyStatus(e, "burn", 2.5);
            if (p.element === "ice" && M.chance(0.4)) PR.Enemies.applyStatus(e, "slow", 1.6);
            if (p.element === "poison" && M.chance(0.6)) PR.Enemies.applyStatus(e, "poison", 4);
            if (PR.Player.stats.toxic > 0 && M.chance(PR.Player.stats.toxic)) {
              PR.Enemies.applyStatus(e, "poison", 4);
            }
            /* 焰流：每发都挂燃烧，越贴脸烧得越久 */
            if (p.burnHit > 0) PR.Enemies.applyStatus(e, "burn", p.burnHit);

            /* 分裂弹：命中炸成两枚半伤小弹，只分裂一层防止无限增殖 */
            if (p.split > 0 && (p.gen || 0) < 1) {
              for (var si = 0; si < p.split; si++) {
                var sa = ang + (si % 2 === 0 ? -0.42 : 0.42);
                this.spawnPlayer({
                  x: p.x, y: p.y,
                  vx: Math.cos(sa) * 210, vy: Math.sin(sa) * 210,
                  dmg: p.dmg * 0.5, element: p.element,
                  r: Math.max(2, p.r - 1), life: 0.45,
                  pierce: 0, knock: 30, color: p.color, style: "echo",
                  burnHit: p.burnHit || 0, split: 0, gen: 1,
                  fromPlayer: true
                });
              }
              PR.FX.play("arcane/mana-burst", p.x, p.y, {});
            }

            if (p.explode) {
              this._explode(p);
              hit = true;
              break;
            }

            if (p.pierce > 0) {
              p.pierce--;
              PR.FX.play("impacts/hit-spark", p.x, p.y, { ang: ang, color: p.color });
            } else {
              PR.FX.play("impacts/hit-spark", p.x, p.y, { ang: ang, color: p.color });
              hit = true;
              break;
            }
          }
        }
        if (hit) arr.splice(i, 1);
      }
    },

    _explode: function (p) {
      var o = p.explode;
      PR.FX.play("explosions/big-explosion", p.x, p.y, { scale: p.big ? 1 : 0.7 });
      PR.FX.play("fire/fire-ring", p.x, p.y, { r: o.r });
      PR.Audio.play("explode", p.x);
      PR.Camera.shake(0.5);
      PR.Camera.stop(0.03);
      PR.Game.areaDamage(p.x, p.y, o.r, o.dmg, o.element, { burn: o.burn, color: p.color });
    },

    _updateEnemyBullets: function (dt) {
      var arr = this.eBullets;
      var pl = PR.Player;
      var b = PR.Arena.bounds;

      for (var i = arr.length - 1; i >= 0; i--) {
        var p = arr[i];
        p.t += dt;
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (M.rand() < dt * 30) {
          PR.Particles.spawn({
            x: p.x, y: p.y, vx: 0, vy: 0, life: 0.2,
            color: p.color, glow: true, drag: 4, size: 1
          });
        }

        if (p.x < b.x0 - 8 || p.x > b.x1 + 8 || p.y < b.y0 - 8 || p.y > b.y1 + 8 || p.life <= 0) {
          arr.splice(i, 1);
          continue;
        }

        if (!pl.dead) {
          var dx = pl.x - p.x, dy = pl.y - p.y;
          var rr = pl.r + p.r;
          if (dx * dx + dy * dy <= rr * rr) {
            pl.hurt(p.dmg);
            /* 冰弹：命中附加减速（冰碑的控场手段） */
            if (p.slow) pl.slowT = Math.max(pl.slowT || 0, 1.6);
            PR.FX.play("impacts/hit-spark", p.x, p.y, { ang: Math.atan2(p.vy, p.vx), color: p.color });
            arr.splice(i, 1);
          }
        }
      }
    },

    _updateMeteors: function (dt) {
      var arr = this.meteors;
      for (var i = arr.length - 1; i >= 0; i--) {
        var m = arr[i];
        m.t += dt;

        /* 下落拖尾 */
        if (m.t < m.delay && M.rand() < dt * 40) {
          PR.Particles.spawn({
            x: m.x + M.randRange(-m.r * 0.5, m.r * 0.5),
            y: m.y - 90 + M.rand() * 20,
            vx: M.randRange(-6, 6), vy: M.randRange(120, 200),
            life: 0.4, color: PAL.get("fire", 4), glow: true, drag: 0.4, size: 2
          });
        }

        if (m.t >= m.delay) {
          PR.FX.play("fire/meteor", m.x, m.y, {});
          PR.Audio.play("explode", m.x);
          PR.Camera.shake(1.1);
          PR.Camera.stop(0.09);
          PR.Camera.punchIn(0.03);
          PR.Game.areaDamage(m.x, m.y, m.r, m.dmg, "fire", { burn: true, knock: 160 });
          arr.splice(i, 1);
        }
      }
    },

    /* ---------------- 绘制 ---------------- */
    draw: function (pt) {
      var i;

      /* 陨石预警圈 */
      pt.normal();
      for (i = 0; i < this.meteors.length; i++) {
        var m = this.meteors[i];
        var prog = M.clamp01(m.t / m.delay);
        PR.Lights.add(m.x, m.y, m.r * 1.4, "rgba(255,120,30,0.9)", 0.28 + prog * 0.20);
        pt.additive();
        pt.ctx.globalAlpha = 0.35 + prog * 0.4;
        pt.ring(m.x, m.y, m.r * (1 - prog * 0.15), PAL.get("fire", 3), 1);
        pt.ring(m.x, m.y, m.r * (1 - prog * 0.15) * 0.6, PAL.get("fire", 2), 1);
        /* 内圈填充（闪烁） */
        if (Math.floor(m.t * 20) % 2 === 0) {
          pt.ctx.globalAlpha = 0.10;
          pt.circle(m.x, m.y, m.r * 0.55, PAL.get("fire", 3));
        }
        pt.ctx.globalAlpha = 1;
        pt.normal();

        /* 下落的陨石本体 */
        var fallY = m.y - 90 * (1 - prog);
        pt.additive();
        pt.circle(m.x, fallY, 4, PAL.get("fire", 4));
        pt.circle(m.x, fallY, 2, "#ffffff");
        pt.ctx.globalAlpha = 0.3;
        pt.circle(m.x, fallY, 8, PAL.get("fire", 3));
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* 玩家子弹：四种武器四种弹道外观 */
      pt.additive();
      for (i = 0; i < this.pBullets.length; i++) {
        var p = this.pBullets[i];
        var r = p.r;
        var ang = Math.atan2(p.vy, p.vx);
        var st = p.style || "orb";

        if (st === "lance") {
          /* 狙击：贯穿长光束 */
          pt.thickLine(p.x - Math.cos(ang) * 22, p.y - Math.sin(ang) * 22, p.x, p.y, p.color, 1);
          pt.ctx.globalAlpha = 0.5;
          pt.thickLine(p.x - Math.cos(ang) * 12, p.y - Math.sin(ang) * 12, p.x, p.y, "#ffffff", 0);
          pt.ctx.globalAlpha = 1;
        } else if (st === "bolt") {
          /* 连弩：短箭 + 细拖尾 */
          pt.thickLine(p.x - Math.cos(ang) * 9, p.y - Math.sin(ang) * 9, p.x, p.y, p.color, 0);
          pt.rect(p.x - 1, p.y - 1, 2, 2, "#ffffff");
        } else if (st === "pellet") {
          /* 散弹：小铁丸，无光晕 */
          pt.circle(p.x, p.y, r, p.color);
          pt.rect(p.x - 1, p.y - 1, 1, 1, "#ffffff");
        } else if (st === "jet") {
          /* 焰流：短火舌，前端亮、尾部暗，随速度方向拉长 */
          var jl = 4 + (p.t * 26);
          pt.ctx.globalAlpha = 0.55;
          pt.circle(p.x - Math.cos(ang) * jl, p.y - Math.sin(ang) * jl, r + 2.5, PAL.get("fire", 2));
          pt.ctx.globalAlpha = 1;
          pt.circle(p.x, p.y, r + 1.2, PAL.get("fire", 3));
          pt.circle(p.x, p.y, Math.max(1, r - 0.5), PAL.get("fire", 4));
          pt.rect(p.x - 1, p.y - 1, 2, 2, "#fff6c0");
        } else if (st === "echo") {
          /* 虚空回响：双环魔法弹，小弹是残影 */
          pt.ctx.globalAlpha = 0.45;
          pt.ring(p.x, p.y, r + 3, p.color, 0);
          pt.ctx.globalAlpha = 1;
          pt.circle(p.x, p.y, r, p.color);
          pt.circle(p.x, p.y, Math.max(1, r - 1.4), "#f0e4ff");
        } else {
          /* 奥术飞弹：魔法球 + 光晕 */
          pt.ctx.globalAlpha = 0.30;
          pt.circle(p.x, p.y, r + 2, p.color);
          pt.ctx.globalAlpha = 1;
          pt.circle(p.x, p.y, r, p.color);
          pt.circle(p.x, p.y, Math.max(1, r - 1.6), "#ffffff");
        }

        /* 弹道光源：狙击更亮更大，散弹丸不发光 */
        if (st === "lance") PR.Lights.add(p.x, p.y, 30, p.color, 0.30);
        else if (st === "orb") PR.Lights.add(p.x, p.y, 22, p.color, 0.22);
        else if (st === "bolt") PR.Lights.add(p.x, p.y, 14, p.color, 0.16);
      }

      /* 敌人子弹 */
      for (i = 0; i < this.eBullets.length; i++) {
        var q = this.eBullets[i];
        if (q.kind === "arrow") {
          pt.normal();
          var a = q.ang || Math.atan2(q.vy, q.vx);
          var x0 = q.x - Math.cos(a) * 5;
          var y0 = q.y - Math.sin(a) * 5;
          pt.thickLine(x0, y0, q.x, q.y, q.color, 0);
          pt.rect(q.x - 1, q.y - 1, 2, 2, "#ffffff");
          pt.additive();
        } else {
          pt.ctx.globalAlpha = 0.35;
          pt.circle(q.x, q.y, q.r + 2, q.color);
          pt.ctx.globalAlpha = 1;
          pt.circle(q.x, q.y, q.r, q.color);
          pt.circle(q.x, q.y, Math.max(1, q.r - 1.5), "#ffffff");
        }
      }
      pt.ctx.globalAlpha = 1;
      pt.normal();
    }
  };

  PR.Projectiles = Pj;

})(window.PR);
