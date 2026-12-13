/* ============================================================
   pickups.js — 拾取物
   经验球 / 金币 / 红心 / 法力药水 / 宝箱
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;

  var Pk = {
    list: [],

    clear: function () { this.list.length = 0; },

    spawn: function (x, y, type, value) {
      var ang = M.rand() * M.TAU;
      var spd = M.randRange(20, 60);
      this.list.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        type: type || "xp",
        value: value || 1,
        t: 0,
        bob: M.rand() * 6.28,
        life: 26,
        collected: false,
        magnetized: false
      });
    },

    update: function (dt) {
      var pl = PR.Player;
      var list = this.list;
      var magnetR = pl.stats ? pl.stats.magnet : 26;

      for (var i = list.length - 1; i >= 0; i--) {
        var p = list[i];
        p.t += dt;
        p.life -= dt;

        if (p.life <= 0) { list.splice(i, 1); continue; }

        var dx = pl.x - p.x, dy = pl.y - p.y;
        var d2 = dx * dx + dy * dy;
        var d = Math.sqrt(d2) || 1;

        /* 磁吸：经验球吃范围，金币自动飞，血/蓝药范围小 */
        var range = p.type === "xp" ? magnetR : (p.type === "coin" ? Math.max(70, magnetR) : magnetR * 0.6);
        if (p.type === "coin" && p.t > 1.6) p.magnetized = true;
        if (d < range || p.magnetized) {
          p.magnetized = true;
          var pull = p.type === "coin" ? 260 : 380;
          p.vx = M.damp(p.vx, dx / d * pull, 9, dt);
          p.vy = M.damp(p.vy, dy / d * pull, 9, dt);
        } else {
          p.vx *= Math.pow(0.02, dt);
          p.vy *= Math.pow(0.02, dt);
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;

        /* 拾取 */
        if (d < pl.r + 4 && !pl.dead) {
          this._collect(p);
          list.splice(i, 1);
          continue;
        }

        /* 尾迹 */
        if (p.type === "xp" && M.rand() < dt * 4) {
          PR.FX.play("pickups/xp-orb", p.x, p.y, {});
        }
      }
    },

    _collect: function (p) {
      var g = PR.Game;
      switch (p.type) {
        case "xp":
          PR.Player.addXp(p.value);
          PR.Audio.play("xp", p.x);
          PR.FX.play("pickups/xp-orb", p.x, p.y, {});
          g.xpCollected += p.value;
          break;
        case "coin":
          g.gold += p.value;
          g.addScore(5);
          PR.Audio.play("coin", p.x);
          PR.FX.play("ui/coin-collect", p.x, p.y, { value: p.value });
          /* 飘字合并：连续吃币只出一条，避免数字刷屏 */
          g._coinPending = (g._coinPending || 0) + p.value;
          g._coinT = 0.30;
          break;
        case "heart":
          PR.Player.heal(25);
          PR.Audio.play("heart", p.x);
          PR.FX.play("pickups/heart-pickup", p.x, p.y, {});
          g.floatText(p.x, p.y - 12, "+25 HP", "#ff8a8a");
          break;
        case "mana":
          PR.Player.restoreMana(45);
          PR.Audio.play("pickup", p.x);
          PR.FX.play("pickups/potion", p.x, p.y, {});
          g.floatText(p.x, p.y - 12, "+45 MP", "#8ab8ff");
          break;
        case "chest":
          PR.Audio.play("levelup", p.x);
          PR.FX.play("pickups/chest-open", p.x, p.y, {});
          g.gold += 15;
          g.onChestOpened(p);
          break;
        case "weapon": {
          /* 拾取 = 永久解锁，不自动装备：玩家的 6 槽配装自己说了算 */
          var wp = PR.Weapons.get(p.value);
          var isNew = PR.Save.unlockWeapon(wp.id);
          var bonus = isNew ? 20 : 40;
          g.gold += bonus;
          PR.Audio.play("levelup", p.x);
          PR.FX.play("holy/blessing", p.x, p.y, {});
          g.floatText(p.x, p.y - 14, (isNew ? "解锁 " : "已有 ") + wp.name + " +" + bonus + "G", wp.color);
          g.addScore(30);
          break;
        }
      }
    },

    draw: function (pt) {
      var list = this.list;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        var bob = Math.sin(p.t * 4 + p.bob) * 1.5;
        var x = Math.round(p.x);
        var y = Math.round(p.y + bob);
        var blink = p.life < 4 && Math.floor(p.life * 8) % 2 === 0;

        if (blink) continue;

        switch (p.type) {
          case "xp": {
            var c1 = PAL.get("xp", 3), c2 = PAL.get("xp", 4);
            pt.additive();
            pt.ctx.globalAlpha = 0.28;
            pt.circle(x, y, 4, c1);
            pt.ctx.globalAlpha = 1;
            pt.rect(x - 1, y - 2, 2, 1, c2);
            pt.rect(x - 2, y - 1, 4, 2, c2);
            pt.rect(x - 1, y + 1, 2, 1, c2);
            pt.rect(x, y - 1, 1, 2, "#ffffff");
            pt.normal();
            break;
          }
          case "coin": {
            var spin = Math.abs(Math.cos(p.t * 5));
            var w = Math.max(1, Math.round(5 * spin));
            var g1 = PAL.get("gold", 2), g2 = PAL.get("gold", 4);
            pt.rect(x - Math.floor(w / 2), y - 3, w, 6, g1);
            pt.rect(x - Math.floor(w / 2), y - 3, w, 1, g2);
            pt.rect(x - Math.floor(w / 2), y + 2, w, 1, PAL.get("gold", 1));
            if (w > 2) pt.rect(x, y - 1, 1, 2, PAL.get("gold", 0));
            pt.additive();
            pt.ctx.globalAlpha = 0.2;
            pt.circle(x, y, 5, g2);
            pt.ctx.globalAlpha = 1;
            pt.normal();
            break;
          }
          case "heart": {
            var h1 = PAL.get("blood", 3), h2 = PAL.get("blood", 4);
            pt.rect(x - 3, y - 2, 2, 2, h1);
            pt.rect(x + 1, y - 2, 2, 2, h1);
            pt.rect(x - 3, y - 1, 6, 3, h1);
            pt.rect(x - 2, y + 2, 4, 1, h1);
            pt.rect(x - 1, y + 3, 2, 1, h1);
            pt.rect(x - 2, y - 1, 1, 1, h2);
            pt.rect(x + 1, y - 1, 1, 1, h2);
            pt.additive();
            pt.ctx.globalAlpha = 0.3 + Math.sin(p.t * 6) * 0.15;
            pt.circle(x, y, 7, h2);
            pt.ctx.globalAlpha = 1;
            pt.normal();
            break;
          }
          case "mana": {
            var m1 = PAL.get("mp", 3), m2 = PAL.get("mp", 4);
            pt.rect(x - 1, y - 4, 2, 2, m1);
            pt.rect(x - 2, y - 2, 4, 4, m1);
            pt.rect(x - 1, y + 2, 2, 1, m1);
            pt.rect(x - 1, y - 2, 1, 3, m2);
            pt.additive();
            pt.ctx.globalAlpha = 0.28;
            pt.circle(x, y, 7, m2);
            pt.ctx.globalAlpha = 1;
            pt.normal();
            break;
          }
          case "weapon": {
            var wd = PR.Weapons.get(p.value);
            var wc = wd.color;
            /* 发光底座 */
            pt.additive();
            pt.ctx.globalAlpha = 0.22 + Math.sin(p.t * 4) * 0.12;
            pt.circle(x, y, 11, wc);
            pt.ctx.globalAlpha = 1;
            pt.normal();
            /* 小枪 */
            pt.rect(x - 5, y - 2, 9, 4, wc);
            pt.rect(x + 2, y - 3, 5, 2, "#e8e8ff");
            pt.rect(x - 4, y + 2, 4, 5, wc);
            pt.rect(x - 5, y - 1, 2, 2, "#ffffff");
            break;
          }
          case "chest": {
            var b1 = PAL.get("gold", 1), b2 = PAL.get("gold", 2), b3 = PAL.get("gold", 4);
            pt.rect(x - 6, y - 4, 12, 8, b1);
            pt.rect(x - 6, y - 4, 12, 1, b2);
            pt.rect(x - 6, y + 3, 12, 1, "#2a1a08");
            pt.rect(x - 6, y - 1, 12, 1, b2);
            pt.rect(x - 1, y - 2, 2, 3, b3);
            pt.rect(x - 6, y - 4, 1, 8, b2);
            pt.rect(x + 5, y - 4, 1, 8, b2);
            pt.additive();
            pt.ctx.globalAlpha = 0.25 + Math.sin(p.t * 3) * 0.15;
            pt.circle(x, y, 12, b3);
            pt.ctx.globalAlpha = 1;
            pt.normal();
            break;
          }
        }
      }
    }
  };

  PR.Pickups = Pk;

})(window.PR);
