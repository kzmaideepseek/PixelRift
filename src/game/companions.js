/* ============================================================
   companions.js — 伙伴系统：僚机 + 魔弹
   僚机：账号商城买图纸带来开局那架，局内升级卡再加；
         绕玩家公转，自动锁定最近敌人开火。
   魔弹：获得后每隔一段时间在身边召唤一圈追踪炮弹，
         自动扑向附近敌人并小范围爆炸；强化卡只有获得后才抽得到。
   两套系统都进对局快照，读档后继续干活。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;

  var DRONE_COLORS = ["#7ad8f0", "#ffe888", "#c88aff"];
  var ORB_COLOR = "#c8a8ff";

  var C = {
    drones: [],
    orbs: [],
    orbLevel: 0,
    dronePower: 0,     /* 僚机伤害/射速强化层数 */
    orbPower: 0,       /* 魔弹强化层数 */
    syncLevel: 0,      /* 协同阵列：两个伙伴一起变强 */
    orbT: 0,
    resonanceT: 30,    /* 伙伴共鸣：两套系统都在时定期齐射 */

    /* ---------------- 生命周期 ---------------- */
    reset: function () {
      this.drones = [];
      this.orbs = [];
      this.dronePower = 0;
      this.orbPower = 0;
      this.syncLevel = 0;
      var owned = (PR.Save && PR.Save.data && PR.Save.data.companions) || {};
      var n = Math.max(0, Math.min(3, parseInt(owned.drone, 10) || 0));
      for (var i = 0; i < n; i++) this.addDrone(true);
      this.orbLevel = Math.max(0, Math.min(2, parseInt(owned.orb, 10) || 0));
      this.orbT = this.orbLevel > 0 ? this.interval() : 0;
      this.resonanceT = 30;
    },

    interval: function () {
      return Math.max(0.9, 2.8 - this.orbPower * 0.28);
    },

    orbCount: function () {
      return Math.min(9, 2 + this.orbLevel + Math.floor(this.orbPower / 2));
    },

    hasOrb: function () { return this.orbLevel > 0; },
    droneCount: function () { return this.drones.length; },
    hasCompanion: function () { return this.drones.length > 0 || this.orbLevel > 0; },

    /* ---------------- 获得 / 强化 ---------------- */
    addDrone: function (silent) {
      if (this.drones.length >= 6) return false;
      var i = this.drones.length;
      this.drones.push({ ang: -Math.PI / 2 + i * 2.1, cd: 0.25 + i * 0.12, x: 0, y: 0, flash: 0 });
      if (!silent) {
        PR.Audio.play("ui_ok", 0);
        PR.FX.play("arcane/magic-circle-cast", PR.Player.x, PR.Player.y, { r: 26 });
        PR.Game.floatText(PR.Player.x, PR.Player.y - 30, "僚机就位！", DRONE_COLORS[i % 3]);
        PR.Achievements.unlock("droneBuddy");
        if (this.hasOrb()) PR.Achievements.unlock("companionArmy");
      }
      return true;
    },

    addOrb: function (silent) {
      if (this.orbLevel <= 0) this.orbLevel = 1;
      else this.orbLevel = Math.min(4, this.orbLevel + 1);
      this.orbT = Math.min(this.orbT, 0.4);
      if (!silent) {
        PR.Audio.play("levelup", 0);
        PR.FX.play("arcane/rune-circle", PR.Player.x, PR.Player.y, { r: 30 });
        PR.Game.floatText(PR.Player.x, PR.Player.y - 32, "魔弹契约！", ORB_COLOR);
        PR.Achievements.unlock("orbMaster");
        if (this.droneCount() > 0) PR.Achievements.unlock("companionArmy");
      }
      return true;
    },

    powerDrone: function () { this.dronePower++; },
    powerOrb: function () { this.orbPower++; },
    powerSync: function () { this.syncLevel++; },

    /* 伙伴共鸣：两套系统同时在场时的组合奖励，立刻来一轮齐射 */
    resonance: function () {
      var p = PR.Player;
      for (var i = 0; i < this.drones.length; i++) this.drones[i].cd = 0;
      if (this.orbLevel > 0) this.spawnOrbWave();
      this.resonanceT = Math.max(18, 30 - this.syncLevel * 4);
      PR.FX.play("arcane/magic-circle-cast", p.x, p.y, { r: 42 });
      PR.FX.play("explosions/firework-burst" in PR.FX.table ? "explosions/firework-burst" : "holy/sunburst", p.x, p.y - 16, {});
      PR.Audio.play("levelup", p.x);
      PR.Camera.shake(0.25);
      PR.Game.floatText(p.x, p.y - 38, "伙伴共鸣 · 齐射！", "#ffe888");
      PR.Achievements.unlock("companionArmy");
    },

    /* ---------------- 召唤魔弹环 ---------------- */
    spawnOrbWave: function () {
      var p = PR.Player;
      var n = this.orbCount();
      var base = (PR.Game.stateT || 0) * 1.7;
      for (var i = 0; i < n; i++) {
        var a = base + i * Math.PI * 2 / n;
        var r = 22 + M.randRange(-3, 3);
        this.orbs.push({
          x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r,
          vx: 0, vy: 0, life: 4.6, target: null, spin: a, r: 3
        });
      }
      PR.FX.play("arcane/rune-circle", p.x, p.y, { r: 34, color: ORB_COLOR });
      PR.Audio.play("shoot_big", p.x);
    },

    /* ---------------- 每帧 ---------------- */
    update: function (dt) {
      if (!PR.Game || PR.Game.state !== PR.STATE.PLAYING) return;
      var p = PR.Player;
      if (!p || p.dead) return;

      var mul = p.stats.damage * (1 + this.syncLevel * 0.20);

      /* 僚机 + 魔弹同时在场：定期齐射 */
      if (this.hasCompanion()) {
        this.resonanceT -= dt;
        if (this.resonanceT <= 0) this.resonance();
      }

      /* 僚机：绕圈 + 自瞄开火 */
      for (var i = 0; i < this.drones.length; i++) {
        var d = this.drones[i];
        d.ang += dt * (1.25 + i * 0.07);
        var orbit = 28 + i * 4;
        d.x = p.x + Math.cos(d.ang) * orbit;
        d.y = p.y + Math.sin(d.ang) * orbit - 4;
        d.flash = Math.max(0, d.flash - dt * 4);
        d.cd -= dt;
        if (d.cd > 0) continue;
        var e = PR.Game.nearestEnemy(d.x, d.y, 280);
        if (!e) continue;
        var a = Math.atan2(e.y - d.y, e.x - d.x);
        var dmg = (11 + this.dronePower * 5) * mul;
        PR.Game.spawnBullet({
          x: d.x, y: d.y,
          vx: Math.cos(a) * 330, vy: Math.sin(a) * 330,
          dmg: dmg, element: "arcane", r: 2, life: 0.85,
          pierce: 0, knock: 20, color: DRONE_COLORS[i % 3], style: "bolt",
          trail: "arcane", fromPlayer: true, companion: true
        });
        PR.FX.play("arcane/arcane-orb", d.x, d.y, { r: 4 });
        d.flash = 1;
        d.cd = Math.max(0.16, 0.62 - this.dronePower * 0.06);
      }

      /* 魔弹：定时召唤 → 追踪 → 命中爆炸 */
      if (this.orbLevel > 0) {
        this.orbT -= dt;
        if (this.orbT <= 0) {
          this.orbT = this.interval();
          this.spawnOrbWave();
        }
        for (var oi = this.orbs.length - 1; oi >= 0; oi--) {
          var o = this.orbs[oi];
          o.life -= dt;
          o.spin += dt * 5;
          if (o.life <= 0) { this.orbs.splice(oi, 1); continue; }
          if (!o.target || o.target.dead || M.dist(o.x, o.y, o.target.x, o.target.y) > 320) {
            o.target = PR.Game.nearestEnemy(o.x, o.y, 320);
          }
          if (o.target) {
            var ta = Math.atan2(o.target.y - o.y, o.target.x - o.x);
            var sp = 190 + this.orbPower * 14;
            o.vx = M.damp(o.vx, Math.cos(ta) * sp, 6, dt);
            o.vy = M.damp(o.vy, Math.sin(ta) * sp, 6, dt);
          } else {
            o.vx = M.damp(o.vx, 0, 4, dt);
            o.vy = M.damp(o.vy, 0, 4, dt);
          }
          o.x += o.vx * dt;
          o.y += o.vy * dt;

          if (o.target && !o.target.dead &&
              M.dist(o.x, o.y, o.target.x, o.target.y) < o.target.r + 5) {
            var dmg2 = (20 + this.orbLevel * 8 + this.orbPower * 9) * mul;
            PR.Game.areaDamage(o.x, o.y, 20 + this.orbPower * 2, dmg2, "arcane", { knock: 60 });
            PR.FX.play("explosions/plasma-explosion", o.x, o.y, { scale: 0.6 });
            PR.Audio.play("explode", o.x);
            this.orbs.splice(oi, 1);
          }
        }
      }
    },

    /* ---------------- 绘制（世界层） ---------------- */
    draw: function (pt) {
      if (!PR.Game || PR.Game.state === PR.STATE.TITLE) return;
      var i, d;
      pt.normal();
      for (i = 0; i < this.drones.length; i++) {
        d = this.drones[i];
        var col = DRONE_COLORS[i % 3];
        var x = Math.round(d.x), y = Math.round(d.y);
        PR.Lights.add(x, y, 32, col, 0.22 + d.flash * 0.2);
        pt.ctx.globalAlpha = 0.35;
        pt.rect(x - 1, y + 5, 2, 2, "#05050a");
        pt.ctx.globalAlpha = 1;
        /* 菱形机体 + 两侧推进翼 */
        pt.rect(x - 3, y - 3, 6, 6, "#181428");
        pt.rect(x - 2, y - 4, 4, 8, col);
        pt.rect(x - 5, y - 1, 2, 2, col);
        pt.rect(x + 3, y - 1, 2, 2, col);
        pt.rect(x - 1, y - 1, 2, 2, "#ffffff");
        if (d.flash > 0) {
          pt.additive();
          pt.ctx.globalAlpha = d.flash * 0.7;
          pt.circle(x, y, 7, col);
          pt.ctx.globalAlpha = 1;
          pt.normal();
        }
      }
      for (i = 0; i < this.orbs.length; i++) {
        var o = this.orbs[i];
        var ox = Math.round(o.x), oy = Math.round(o.y);
        pt.additive();
        pt.ctx.globalAlpha = Math.min(1, o.life / 1.2) * 0.85;
        pt.circle(ox, oy, 3, ORB_COLOR);
        pt.ctx.globalAlpha *= 0.35;
        pt.circle(ox, oy, 6, "#7a5ac8");
        pt.ring(ox, oy, 5 + Math.sin(o.spin) * 1.5, "#e8d8ff", 1);
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }
    },

    /* ---------------- 快照 / 读档 ---------------- */
    snapshot: function () {
      var ds = [];
      for (var i = 0; i < this.drones.length; i++) {
        var d = this.drones[i];
        ds.push({ ang: d.ang, cd: d.cd });
      }
      var os = [];
      for (var j = 0; j < this.orbs.length; j++) {
        var o = this.orbs[j];
        os.push({ x: o.x, y: o.y, vx: o.vx, vy: o.vy, life: o.life, spin: o.spin });
      }
      return {
        drones: ds, orbs: os, orbLevel: this.orbLevel,
        dronePower: this.dronePower, orbPower: this.orbPower,
        syncLevel: this.syncLevel, orbT: this.orbT,
        resonanceT: this.resonanceT
      };
    },

    restore: function (s) {
      if (!s || typeof s !== "object") return;
      this.drones = [];
      this.orbs = [];
      if (Array.isArray(s.drones)) {
        for (var i = 0; i < s.drones.length; i++) {
          var d = s.drones[i];
          this.drones.push({
            ang: d.ang || 0, cd: d.cd || 0,
            x: PR.Player.x, y: PR.Player.y, flash: 0
          });
        }
      }
      if (Array.isArray(s.orbs)) {
        for (var j = 0; j < s.orbs.length; j++) {
          var o = s.orbs[j];
          this.orbs.push({
            x: o.x, y: o.y, vx: o.vx || 0, vy: o.vy || 0,
            life: o.life || 2, target: null, spin: o.spin || 0, r: 3
          });
        }
      }
      this.orbLevel = s.orbLevel || 0;
      this.dronePower = s.dronePower || 0;
      this.orbPower = s.orbPower || 0;
      this.syncLevel = s.syncLevel || 0;
      this.orbT = s.orbT || this.interval();
      this.resonanceT = s.resonanceT || 30;
    }
  };

  PR.Companions = C;

})(window.PR);
