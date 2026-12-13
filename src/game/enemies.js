/* ============================================================
   enemies.js — 敌人
   史莱姆 / 蝙蝠 / 骷髅弓手 / 眼球法师 / 幽灵 / 裂隙之主（Boss）
   每种都有独立 AI、动画与死亡演出。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;

  var E = {
    list: [],
    _grid: null,

    /* 元素反应：两种状态叠加时触发的额外效果 */
    REACTIONS: {
      overload:     { name: "超载", color: "#ffd45e", r: 48, dmg: 34 },
      steam:        { name: "蒸汽爆破", color: "#c0f4ff", r: 38, dmg: 20 },
      superconduct: { name: "超导", color: "#b8f8ff", r: 0, dmg: 0 },
      toxicburn:    { name: "毒燃", color: "#d4f57a", r: 0, dmg: 0 },
      /* v6 新增两种：毒+雷、毒+冰 */
      toxicShock:   { name: "静电毒爆", color: "#b8f0a0", r: 44, dmg: 30 },
      frostbite:    { name: "霜蚀", color: "#a8e8ff", r: 0, dmg: 0 }
    },

    /* 精英词缀：让"更大更肉"变成真正不同的战斗单位 */
    MODS: {
      rage:     { name: "狂暴", tag: "RAGE", color: "#ff4a3a" },
      shield:   { name: "护盾", tag: "SHLD", color: "#4a8cf0" },
      volatile: { name: "爆裂", tag: "VOLT", color: "#ffb830" },
      swift:    { name: "迅捷", tag: "SWFT", color: "#7ad8f0" }
    },

    clear: function () {
      this.list.length = 0;
    },

    /* 惰性创建空间网格（O(n²) → O(n+k) 的关键） */
    _ensureGrid: function () {
      if (!this._grid) this._grid = new PR.Grid(this.list, PR.WW || 960, PR.WH || 540);
      return this._grid;
    },

    /* 网格脏标记：spawn/clear 后索引立即失效，查询前必须重建。
       否则"同一帧内先刷怪、后判定"的路径（近战/范围伤害）会漏目标。 */
    _syncGrid: function () {
      var g = this._ensureGrid();
      if (this._dirty) { g.rebuild(); this._dirty = false; }
      return g;
    },

    /* ---------------- 类型表 ---------------- */
    TYPES: {
      slime: {
        name: "史莱姆", hp: 26, speed: 34, dmg: 8, r: 7, xp: 3, gold: 1,
        pal: "slime", contact: true, mass: 1
      },
      bat: {
        name: "吸血蝠", hp: 16, speed: 74, dmg: 6, r: 5, xp: 3, gold: 1,
        pal: "bat", contact: true, mass: 0.7
      },
      skeleton: {
        name: "骷髅弓手", hp: 34, speed: 40, dmg: 7, r: 6, xp: 5, gold: 2,
        pal: "skeleton", contact: false, mass: 1.1, ranged: true
      },
      eye: {
        name: "眼球法师", hp: 30, speed: 46, dmg: 9, r: 6, xp: 6, gold: 3,
        pal: "eye", contact: false, mass: 0.9, ranged: true
      },
      ghost: {
        name: "游魂", hp: 28, speed: 50, dmg: 10, r: 6, xp: 5, gold: 2,
        pal: "ghost", contact: true, mass: 0.6, phase: true
      },
      charger: {
        name: "冲锋兽", hp: 46, speed: 32, dmg: 14, r: 8, xp: 7, gold: 3,
        pal: "charger", contact: true, mass: 2.4
      },
      bomber: {
        name: "自爆蜂", hp: 14, speed: 96, dmg: 0, r: 5, xp: 4, gold: 2,
        pal: "bomber", contact: false, mass: 0.5
      },
      cynosure: {
        name: "冰碑", hp: 120, speed: 0, dmg: 8, r: 11, xp: 14, gold: 5,
        pal: "cynosure", contact: false, mass: 4, ranged: true
      },
      mirror: {
        name: "裂影", hp: 44, speed: 58, dmg: 12, r: 7, xp: 8, gold: 3,
        pal: "mirror", contact: true, mass: 0.8
      },
      boss: {
        name: "裂隙之主", hp: 1300, speed: 26, dmg: 16, r: 18, xp: 60, gold: 40,
        pal: "boss", contact: true, mass: 6, boss: true
      }
    },

    /* ---------------- 生成 ---------------- */
    spawn: function (type, x, y, opt) {
      opt = opt || {};
      var T = this.TYPES[type];
      if (!T) return null;

      /* 波次只提供温和的基线压力；主要强度交给实时战力自适应，
         否则 waveScale 和 adapt 双乘，后期会突然变成城墙。 */
      var waveScale = 1 + (PR.Game.wave - 1) * 0.12;
      var diff = PR.Game.diff();
      /* 敌人数值跟着玩家当前综合实力走（含武器/法术/伙伴/生存） */
      var adapt = (PR.Game.adaptiveMul && PR.Game.adaptiveMul()) || { hp: 1, dmg: 1 };
      /* 主线关卡：选关页「强度 ×N」在这里真正生效，动态部分已收窄 */
      var campMul = (PR.Game.campaignMul && PR.Game.campaignMul()) || 1;
      var hp = T.hp * waveScale * diff.hp * (opt.hpMul || 1) * adapt.hp * campMul;
      /* 后期小幅提速：第 8 波 +10%，蝙蝠接近玩家速度，逼迫用冲刺 */
      var speedScale = 1 + Math.min(0.10, (PR.Game.wave - 1) * 0.015);

      var e = {
        type: type,
        x: x, y: y,
        /* 实测击杀节奏用：记录出生时刻，死了算真实存活时长 */
        bornT: PR.Game.playTime || 0,
        vx: 0, vy: 0,
        r: T.r,
        hp: hp, maxHp: hp,
        speed: T.speed * speedScale,
        dmg: T.dmg * (1 + (PR.Game.wave - 1) * 0.04) * diff.dmg * adapt.dmg * campMul,
        xp: T.xp,
        gold: T.gold,
        pal: T.pal,
        contact: T.contact,
        mass: T.mass,
        elite: !!opt.elite,
        boss: !!T.boss,

        flash: 0,
        hitT: 0,
        knockX: 0, knockY: 0,
        animT: M.rand() * 10,
        facing: 1,
        alpha: 1,
        dead: false,
        spawnT: 0.45,
        contactCd: 0,
        state: "idle",
        stateT: 0,
        cd: M.randRange(0.4, 1.4),
        phase: 1,
        phaseT: 0,
        attackIdx: 0,
        telegraph: 0,
        target: { x: 0, y: 0 },
        status: {
          burn: 0, burnTick: 0, burnDpsMul: 1,
          freeze: 0, poison: 0, poisonTick: 0,
          slow: 0, shock: 0, vulnerable: 0
        },
        reactCd: 0,
        scale: 1,
        wobble: M.rand() * 6.28
      };

      if (e.elite) {
        e.hp *= 2.2;
        e.maxHp = e.hp;
        e.dmg *= 1.35;
        e.xp = Math.round(e.xp * 2.5);
        e.gold = Math.round(e.gold * 3);
        e.r *= 1.25;
        e.scale = 1.4;
        e.speed *= 0.92;

        /* 随机词缀 */
        e.mod = M.pick(["rage", "shield", "volatile", "swift"]);
        if (e.mod === "rage") e.speed *= 1.5;
        else if (e.mod === "shield") {
          e.shield = e.hp * 0.5;
          e.maxShield = e.shield;
        } else if (e.mod === "swift") e.cd *= 0.45;
      }

      if (e.boss) {
        /* Boss 用自己的波次曲线（增长比小怪慢），但必须保留难度 / 自适应 / 主线倍率。
           早期版本直接 `e.hp = T.hp * (1 + wave*0.05)` 覆盖掉了上面算好的 hp，
           导致难度设置和主线倍率对 Boss 完全无效（轻松/硬核/主线 1 关/15 关血量一模一样）。 */
        var bossWave = 1 + (PR.Game.wave - 1) * 0.05;
        e.hp = T.hp * bossWave * diff.hp * (opt.hpMul || 1) * adapt.hp * campMul;
        e.maxHp = e.hp;
        e.r = T.r;
      }

      this.list.push(e);
      this._dirty = true;
      return e;
    },

    /* 存活数：不算已死但还没被 update 清理掉的尸体。
       HUD 的"剩余"和波次结束判定都该用它，否则会出现"显示还有敌人"的假象。 */
    aliveCount: function () {
      var n = 0;
      for (var i = 0; i < this.list.length; i++) {
        if (!this.list[i].dead) n++;
      }
      return n;
    },

    /* 小地图红点：只给"活着 + 已成形 + 在界内"的敌人。
       以前直接遍历 list，成形中的敌人和越界敌人都会画上去，
       玩家会看到地图上有红点但场上看不见。 */
    minimapDots: function () {
      var out = [];
      var b = PR.Arena.bounds;
      for (var i = 0; i < this.list.length; i++) {
        var e = this.list[i];
        if (!e || e.dead) continue;
        if (e.spawnT > 0.35) continue;              /* 还在传送门里成形 */
        if (e.x < b.x0 || e.x > b.x1 || e.y < b.y0 || e.y > b.y1) continue;
        out.push({ x: e.x, y: e.y, elite: !!e.elite });
      }
      return out;
    },

    /* 看门狗：小怪长时间原地不动且离玩家很远（卡在石柱/角落里），
       挪到玩家附近重新成形，避免"最后一个敌人找不到、这波永远结束不了"。 */
    watchdog: function (dt) {
      var p = PR.Player;
      if (!p) return;
      var b = PR.Arena.bounds;
      for (var i = 0; i < this.list.length; i++) {
        var e = this.list[i];
        if (!e || e.dead || e.boss) continue;
        if (e.spawnT > 0) { e._stuckT = 0; e._lastX = e.x; e._lastY = e.y; continue; }
        var moved = Math.abs(e.x - (e._lastX === undefined ? e.x : e._lastX)) +
                    Math.abs(e.y - (e._lastY === undefined ? e.y : e._lastY));
        if (moved < 3) e._stuckT = (e._stuckT || 0) + dt;
        else { e._stuckT = 0; e._lastX = e.x; e._lastY = e.y; }
        var dist = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
        var oob = (e.x < b.x0 || e.x > b.x1 || e.y < b.y0 || e.y > b.y1);
        if (oob || (e._stuckT > 6 && dist > 240)) {
          var ang = M.rand() * Math.PI * 2;
          var rad = 170 + M.rand() * 60;
          e.x = M.clamp(p.x + Math.cos(ang) * rad, b.x0 + 24, b.x1 - 24);
          e.y = M.clamp(p.y + Math.sin(ang) * rad, b.y0 + 24, b.y1 - 24);
          e.spawnT = 0.3;
          e._stuckT = 0;
          e._lastX = e.x; e._lastY = e.y;
          if (PR.FX) PR.FX.play("spawn/spawn-portal", e.x, e.y, { r: 12 });
        }
      }
    },

    /* ---------------- 更新 ---------------- */
    update: function (dt) {
      var p = PR.Player;
      var list = this.list;
      this._ensureGrid().rebuild();
      this._dirty = false;

      for (var i = list.length - 1; i >= 0; i--) {
        var e = list[i];
        if (e.dead) { list.splice(i, 1); continue; }

        e.animT += dt;
        e.flash = Math.max(0, e.flash - dt * 6);
        e.hitT = Math.max(0, e.hitT - dt);
        e.contactCd = Math.max(0, e.contactCd - dt);
        e.reactCd = Math.max(0, e.reactCd - dt);
        e.spawnT = Math.max(0, e.spawnT - dt);

        /* 受击挤压回弹：被打瞬间鼓一圈，再弹回基准（打击感性价比之王） */
        var baseScale = e.elite ? 1.4 : 1;
        if (e.scale > baseScale) {
          e.scale += (baseScale - e.scale) * Math.min(1, dt * 9);
          if (e.scale < baseScale + 0.002) e.scale = baseScale;
        } else if (e.scale < baseScale) {
          e.scale = baseScale;
        }

        this._status(e, dt);

        var frozen = e.status.freeze > 0;

        if (e.spawnT > 0) {
          /* 出场硬直 */
          e.alpha = 1 - e.spawnT / 0.45;
          if (M.rand() < dt * 30) {
            PR.FX.play("spawn/spawn-portal", e.x + M.randRange(-6, 6), e.y + M.randRange(-6, 6), { r: 6 });
          }
          continue;
        }
        e.alpha = 1;

        if (!frozen) {
          if (e.boss) this._updateBoss(e, dt, p);
          else this._updateAI(e, dt, p);
        }

        /* 击退衰减 */
        e.knockX *= Math.pow(0.0015, dt);
        e.knockY *= Math.pow(0.0015, dt);

        var mvx = e.vx + e.knockX;
        var mvy = e.vy + e.knockY;
        if (frozen) { mvx *= 0.05; mvy *= 0.05; }

        e.x += mvx * dt;
        e.y += mvy * dt;

        /* 边界 */
        var b = PR.Arena.bounds;
        if (e.x < b.x0 + e.r) { e.x = b.x0 + e.r; e.vx = Math.abs(e.vx) * 0.4; }
        if (e.x > b.x1 - e.r) { e.x = b.x1 - e.r; e.vx = -Math.abs(e.vx) * 0.4; }
        if (e.y < b.y0 + e.r) { e.y = b.y0 + e.r; e.vy = Math.abs(e.vy) * 0.4; }
        if (e.y > b.y1 - e.r) { e.y = b.y1 - e.r; e.vy = -Math.abs(e.vy) * 0.4; }

        /* 石柱挡路 */
        PR.Arena.pushOut(e);

        /* 与玩家碰撞 */
        if (e.contact && !p.dead) {
          var dx = p.x - e.x, dy = p.y - e.y;
          var rr = e.r + p.r;
          if (dx * dx + dy * dy < rr * rr) {
            if (e.contactCd <= 0) {
              p.hurt(e.dmg);
              e.contactCd = 0.7;
              var a = Math.atan2(dy, dx);
              e.knockX -= Math.cos(a) * 90;
              e.knockY -= Math.sin(a) * 90;
              if (p.stats.thorns > 0) {
                this.damage(e, p.stats.thorns, "physical", {});
              }
            }
          }
        }

        /* 敌人之间简单排斥，避免叠成一坨 */
        this._separate(e, dt);
      }

      /* 卡角落/越界的小怪会被拉回玩家附近，避免这波永远结束不了 */
      this.watchdog(dt);
    },

    _separate: function (e, dt) {
      if (e.boss) return;
      var near = this._ensureGrid().query(e.x, e.y, e.r + 24);
      for (var i = 0; i < near.length; i++) {
        var o = near[i];
        if (o === e || o.dead) continue;
        var dx = o.x - e.x, dy = o.y - e.y;
        var rr = e.r + o.r;
        var d2 = dx * dx + dy * dy;
        if (d2 > 0.001 && d2 < rr * rr) {
          var d = Math.sqrt(d2);
          var push = (rr - d) / rr * 90 * dt;
          e.x -= dx / d * push;
          e.y -= dy / d * push;
        }
      }
    },

    /* ---------------- 状态效果 ---------------- */
    _status: function (e, dt) {
      var s = e.status;

      if (s.burn > 0) {
        s.burn -= dt;
        s.burnTick -= dt;
        if (M.rand() < dt * 14) PR.FX.play("status/burning", e.x, e.y, {});
        if (s.burnTick <= 0) {
          s.burnTick = 0.5;
          var bd = 3 * (PR.Player.stats ? PR.Player.stats.burn : 1) * (s.burnDpsMul || 1);
          this.damage(e, bd, "fire", { silent: true, dot: true });
        }
      }
      if (s.poison > 0) {
        s.poison -= dt;
        s.poisonTick -= dt;
        if (M.rand() < dt * 8) PR.FX.play("status/poisoned", e.x, e.y, {});
        if (s.poisonTick <= 0) {
          s.poisonTick = 0.7;
          this.damage(e, 2.4, "poison", { silent: true, dot: true });
        }
      }
      if (s.freeze > 0) {
        s.freeze -= dt;
        if (M.rand() < dt * 6) PR.FX.play("status/frozen", e.x, e.y, {});
      }
      if (s.slow > 0) s.slow -= dt;
      if (s.shock > 0) s.shock -= dt;
      if (s.vulnerable > 0) s.vulnerable -= dt;
      if (s.burn <= 0) s.burnDpsMul = 1;
    },

    applyStatus: function (e, kind, duration) {
      if (!e || e.dead) return;
      PR.FXBind.onStatus(e, kind);
      var s = e.status;
      if (kind === "burn") {
        s.burn = Math.max(s.burn, duration);
        s.burnTick = Math.min(s.burnTick || 0.5, 0.2);
      } else if (kind === "freeze") {
        s.freeze = Math.max(s.freeze, duration);
      } else if (kind === "poison") {
        s.poison = Math.max(s.poison, duration);
        s.poisonTick = Math.min(s.poisonTick || 0.7, 0.3);
      } else if (kind === "slow") {
        s.slow = Math.max(s.slow, duration);
      } else if (kind === "shock") {
        s.shock = Math.max(s.shock, duration);
      }

      this._tryReact(e, kind);
    },

    /* 元素反应：燃烧 + 冰 / 雷，毒 + 火。
       判定与施加顺序无关——「先冰后火」和「先火后冰」都算蒸汽爆破。
       早期版本只看 incoming 与已有状态的固定组合，导致 8 种叠加顺序里
       只有 4 种生效（先放冰霜新星再放火球这种最自然的连招反而没反应）。 */
    _tryReact: function (e, incoming) {
      var s = e.status;
      if (e.reactCd > 0 || e.dead) return false;

      /* 参与反应的元素：本次施加的 + 身上已有的，两两配对 */
      var hasBurn = incoming === "burn" || s.burn > 0;
      var hasFreeze = incoming === "freeze" || s.freeze > 0;
      var hasShock = incoming === "shock" || s.shock > 0;
      var hasPoison = incoming === "poison" || s.poison > 0;

      var kind = null;
      if (hasBurn && hasShock) kind = "overload";
      else if (hasBurn && hasFreeze) kind = "steam";
      else if (hasFreeze && hasShock) kind = "superconduct";
      else if (hasBurn && hasPoison) kind = "toxicburn";
      else if (hasPoison && hasShock) kind = "toxicShock";
      else if (hasPoison && hasFreeze) kind = "frostbite";
      /* 同元素自我叠加不算反应（单一元素时上面所有组合都不成立） */
      if (!kind) return false;

      var def = this.REACTIONS[kind];
      e.reactCd = 1.4;
      PR.Achievements.unlock("elementalist");

      if (kind === "overload") {
        PR.Game.areaDamage(e.x, e.y, def.r, def.dmg, "fire", { knock: 150 });
        PR.FX.play("explosions/plasma-explosion", e.x, e.y, {});
        PR.Audio.play("explode", e.x);
        PR.Camera.shake(0.6);
        PR.Camera.punchIn(0.02);
        s.burn = 0; s.shock = 0;
      } else if (kind === "steam") {
        PR.Game.areaDamage(e.x, e.y, def.r, def.dmg, "ice", { knock: 90 });
        PR.FX.play("ice/frost-nova", e.x, e.y, { r: def.r });
        PR.Audio.play("ice", e.x);
        PR.Camera.shake(0.3);
        s.burn = 0; s.freeze = 0;
      } else if (kind === "superconduct") {
        s.freeze = Math.max(s.freeze, 2.2);
        s.vulnerable = 2.5;
        PR.FX.play("lightning/thunderclap", e.x, e.y, {});
        PR.Audio.play("thunder", e.x);
        s.shock = 0;
      } else if (kind === "toxicburn") {
        s.burnDpsMul = 2.2;
        s.burn = Math.max(s.burn, 5);
        PR.FX.play("nature/poison-cloud", e.x, e.y, {});
        PR.Audio.play("poison", e.x);
      } else if (kind === "toxicShock") {
        PR.Game.areaDamage(e.x, e.y, def.r, def.dmg, "lightning", { knock: 110 });
        s.poison = Math.max(s.poison, 2.5);
        s.poisonTick = Math.min(s.poisonTick || 0.7, 0.3);
        PR.FX.play("lightning/thunderclap", e.x, e.y, {});
        PR.Audio.play("thunder", e.x);
        s.shock = 0;
      } else if (kind === "frostbite") {
        s.freeze = Math.max(s.freeze, 1.6);
        s.vulnerable = Math.max(s.vulnerable, 2.0);
        s.poison = Math.max(s.poison, 4);
        s.poisonTick = Math.min(s.poisonTick || 0.7, 0.25);
        PR.FX.play("ice/ice-shatter", e.x, e.y, {});
        PR.Audio.play("ice", e.x);
        s.shock = 0;
      }

      PR.Game.floatText(e.x, e.y - e.r - 16, def.name + "!", def.color);
      return true;
    },

    /* ---------------- 普通 AI ---------------- */
    _updateAI: function (e, dt, p) {
      var dx = p.x - e.x, dy = p.y - e.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dx / dist, ny = dy / dist;
      var spd = e.speed * (e.status.slow > 0 ? 0.55 : 1);

      switch (e.type) {
        case "slime": {
          e.stateT -= dt;
          if (e.state === "idle") {
            e.vx *= 0.9; e.vy *= 0.9;
            if (e.stateT <= 0) {
              e.state = "hop";
              e.stateT = 0.34;
              e.vx = nx * spd * 2.6;
              e.vy = ny * spd * 2.6;
              PR.Particles.burst(e.x, e.y + 5, 3, { speed: 22, color: ["#3a3a52"], life: 0.3, size: 1 });
            }
          } else {
            e.vx *= Math.pow(0.06, dt);
            e.vy *= Math.pow(0.06, dt);
            if (e.stateT <= 0) { e.state = "idle"; e.stateT = M.randRange(0.5, 0.9); }
          }
          e.facing = nx > 0 ? 1 : -1;
          break;
        }

        case "bat": {
          var wob = Math.sin(e.animT * 9) * 0.9;
          var tx = nx * Math.cos(wob) - ny * Math.sin(wob);
          var ty = nx * Math.sin(wob) + ny * Math.cos(wob);
          e.vx = M.damp(e.vx, tx * spd, 6, dt);
          e.vy = M.damp(e.vy, ty * spd, 6, dt);
          /* 靠近时绕圈 */
          if (dist < 40) {
            e.vx = M.damp(e.vx, -ny * spd * 1.2, 4, dt);
            e.vy = M.damp(e.vy, nx * spd * 1.2, 4, dt);
          }
          e.facing = e.vx > 0 ? 1 : -1;
          break;
        }

        case "skeleton": {
          e.cd -= dt;
          if (dist > 150) {
            e.vx = M.damp(e.vx, nx * spd, 5, dt);
            e.vy = M.damp(e.vy, ny * spd, 5, dt);
          } else if (dist < 100) {
            e.vx = M.damp(e.vx, -nx * spd * 0.8, 5, dt);
            e.vy = M.damp(e.vy, -ny * spd * 0.8, 5, dt);
          } else {
            /* 绕圈 */
            e.vx = M.damp(e.vx, -ny * spd * 0.9, 4, dt);
            e.vy = M.damp(e.vy, nx * spd * 0.9, 4, dt);
          }
          e.facing = nx > 0 ? 1 : -1;
          if (e.cd <= 0 && dist < 200) {
            e.cd = 1.9;
            e.telegraph = 0.35;
            PR.Game.spawnEnemyBullet({
              x: e.x, y: e.y - 4,
              vx: nx * 130, vy: ny * 130,
              dmg: e.dmg, r: 3, life: 3.0,
              color: PAL.get("steel", 4), kind: "arrow", ang: Math.atan2(dy, dx)
            });
            PR.Audio.play("arrow", e.x);
          }
          break;
        }

        case "eye": {
          e.cd -= dt;
          /* 保持距离 */
          var want = 130;
          var force = (dist - want) * 1.4;
          e.vx = M.damp(e.vx, nx * force * 0.5 + -ny * spd * 0.5, 3, dt);
          e.vy = M.damp(e.vy, ny * force * 0.5 + nx * spd * 0.5, 3, dt);
          e.facing = nx > 0 ? 1 : -1;
          if (e.cd <= 0) {
            e.cd = 2.6;
            e.state = "burst";
            e.stateT = 3;
          }
          if (e.state === "burst") {
            e.stateT -= dt;
            if (e.stateT <= 0) {
              e.state = "idle";
              for (var k = 0; k < 3; k++) {
                var a2 = Math.atan2(dy, dx) + (k - 1) * 0.22;
                PR.Game.spawnEnemyBullet({
                  x: e.x, y: e.y,
                  vx: Math.cos(a2) * 115, vy: Math.sin(a2) * 115,
                  dmg: e.dmg, r: 3, life: 2.4,
                  color: PAL.get("eye", 4), kind: "orb"
                });
              }
              PR.Audio.play("shoot", e.x);
              PR.FX.play("projectiles/magic-missile", e.x, e.y, { ang: Math.atan2(dy, dx), color: PAL.get("eye", 4) });
            }
          }
          break;
        }

        case "charger": {
          e.stateT -= dt;
          if (e.state === "idle") {
            e.vx = M.damp(e.vx, nx * spd, 4, dt);
            e.vy = M.damp(e.vy, ny * spd, 4, dt);
            if (dist < 120 && e.stateT <= 0) {
              e.state = "telegraph";
              e.stateT = 0.65;
              PR.Audio.play("ui_bad", e.x);
            }
          } else if (e.state === "telegraph") {
            /* 蓄力：原地抖动，锁定方向 */
            e.vx *= 0.85; e.vy *= 0.85;
            e.facing = nx > 0 ? 1 : -1;
            if (M.rand() < dt * 24) {
              PR.FX.play("lightning/spark-arc", e.x + M.randRange(-8, 8), e.y + M.randRange(-8, 8), {});
            }
            if (e.stateT <= 0) {
              e.state = "charge";
              e.stateT = 0.5;
              e.chargeAng = Math.atan2(dy, dx);
              PR.Audio.play("dash", e.x);
            }
          } else if (e.state === "charge") {
            e.vx = Math.cos(e.chargeAng) * 300;
            e.vy = Math.sin(e.chargeAng) * 300;
            if (M.rand() < dt * 40) {
              PR.Particles.spawn({
                x: e.x, y: e.y + 4, vx: M.randRange(-20, 20), vy: M.randRange(-20, 0),
                life: 0.35, color: PAL.eget("charger", 2), glow: false, drag: 2, size: 2
              });
            }
            if (e.stateT <= 0) { e.state = "recover"; e.stateT = 0.85; }
          } else {
            e.vx *= 0.9; e.vy *= 0.9;
            if (e.stateT <= 0) { e.state = "idle"; e.stateT = 0.4; }
          }
          break;
        }

        case "bomber": {
          /* 自爆蜂：贴脸后进入 0.5 秒引信，闪烁 telegraph 再炸 */
          if (e.state === "fuse") {
            e.stateT -= dt;
            e.vx *= 0.86; e.vy *= 0.86;
            if (M.rand() < dt * 44) {
              PR.FX.play("lightning/spark-arc", e.x + M.randRange(-7, 7), e.y + M.randRange(-7, 7), {});
            }
            if (e.stateT <= 0) {
              PR.Game.areaDamage(e.x, e.y, 40, 12 * (1 + (PR.Game.wave - 1) * 0.05), "fire",
                { knock: 150, burn: true });
              PR.FX.play("explosions/small-explosion", e.x, e.y, {});
              PR.Audio.play("explode", e.x);
              PR.Camera.shake(0.55);
              PR.Camera.stop(0.03);
              this.kill(e, { noReward: true });
            }
          } else {
            e.vx = M.damp(e.vx, nx * spd, 5, dt);
            e.vy = M.damp(e.vy, ny * spd, 5, dt);
            if (dist < 30) {
              e.state = "fuse";
              e.stateT = 0.5;
              PR.Audio.play("ui_bad", e.x);
            }
          }
          e.facing = nx > 0 ? 1 : -1;
          break;
        }

        case "cynosure": {
          /* 冰碑：原地不动，隔着场地砸冰弹；高血量高经验 */
          e.vx = 0; e.vy = 0;
          e.cd -= dt;
          if (e.cd <= 0 && dist < 360) {
            e.cd = M.randRange(1.9, 2.6);
            var ba = Math.atan2(dy, dx);
            PR.Game.spawnEnemyBullet({
              x: e.x, y: e.y,
              vx: Math.cos(ba) * 135, vy: Math.sin(ba) * 135,
              dmg: e.dmg, r: 4, life: 3.0,
              color: PAL.get("ice", 4), kind: "orb", slow: true
            });
            PR.FX.play("ice/frost-nova", e.x, e.y, { r: 10 });
            PR.Audio.play("ice", e.x);
          }
          break;
        }

        case "ghost": {
          /* 呼吸式虚化：淡出时免疫 */          e.alpha = 0.25 + 0.75 * (Math.sin(e.animT * 1.7) * 0.5 + 0.5);
          e.invuln = e.alpha < 0.45;
          e.vx = M.damp(e.vx, nx * spd * 0.7, 2.2, dt);
          e.vy = M.damp(e.vy, ny * spd * 0.7, 2.2, dt);
          e.facing = nx > 0 ? 1 : -1;
          if (M.rand() < dt * 5) PR.FX.play("status/frozen", e.x, e.y, {});
          break;
        }

        case "mirror": {
          /* 裂影：贴身压迫 + 周期性瞬移到玩家侧后方，逼玩家不断改朝向 */
          e.cd -= dt;
          if (e.cd <= 0) {
            e.cd = M.randRange(2.0, 2.8);
            var ba2 = Math.atan2(dy, dx) + (M.rand() < 0.5 ? 1 : -1) * M.randRange(1.4, 2.4);
            var bd = M.randRange(52, 82);
            var tx2 = p.x + Math.cos(ba2) * bd;
            var ty2 = p.y + Math.sin(ba2) * bd;
            PR.FX.play("arcane/blink-in", e.x, e.y, {});
            e.x = M.clamp(tx2, PR.Arena.bounds.x0 + e.r, PR.Arena.bounds.x1 - e.r);
            e.y = M.clamp(ty2, PR.Arena.bounds.y0 + e.r, PR.Arena.bounds.y1 - e.r);
            e.vx = 0; e.vy = 0;
            e.blink = 0.5;
            PR.FX.play("arcane/blink-in", e.x, e.y, {});
            PR.Audio.play("dash", e.x);
          }
          e.blink = Math.max(0, (e.blink || 0) - dt);
          e.vx = M.damp(e.vx, nx * spd * (dist < 28 ? -0.6 : 1.25), 5, dt);
          e.vy = M.damp(e.vy, ny * spd * (dist < 28 ? -0.6 : 1.25), 5, dt);
          e.facing = nx > 0 ? 1 : -1;
          break;
        }
      }
    },

    /* ---------------- BOSS ---------------- */
    _updateBoss: function (e, dt, p) {
      var dx = p.x - e.x, dy = p.y - e.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dx / dist, ny = dy / dist;
      e.facing = nx > 0 ? 1 : -1;

      e.phaseT += dt;
      e.stateT -= dt;

      /* 阶段切换：血量 66% / 33% */
      var hpFrac = e.hp / e.maxHp;
      var newPhase = hpFrac > 0.66 ? 1 : (hpFrac > 0.33 ? 2 : 3);
      if (newPhase !== e.phase) {
        e.phase = newPhase;
        PR.FXBind.onBossPhase(e);
        e.state = "roar";
        e.stateT = 1.1;
        PR.Audio.play("boss", e.x);
        PR.FX.play("explosions/big-explosion", e.x, e.y, { scale: 1.4 });
        PR.FX.play("arcane/rune-circle", e.x, e.y, { r: e.r * 2.4, life: 0.9, color: "#ff5ac8" });
        PR.Camera.shake(1.0);
        PR.Camera.stop(0.10);
        PR.Game.slowmo(0.55, 0.40);
        PR.Game.floatText(e.x, e.y - 40, "阶段 " + e.phase, "#e04ab0");
        /* 换阶段带小弟：把"单挑 Boss"变成"清场 + 躲 Boss" */
        if (e.phase >= 2) {
          var adds = e.phase === 3 ? 4 : 3;
          for (var ai = 0; ai < adds; ai++) {
            var aa = (ai / adds) * M.TAU + M.rand() * 0.5;
            var addE = this.spawn(e.phase === 3 ? "bomber" : "bat",
              e.x + Math.cos(aa) * 62, e.y + Math.sin(aa) * 62, {});
            if (addE) {
              addE.spawnT = 0.28;
              PR.FX.play("spawn/spawn-portal", addE.x, addE.y, { r: addE.r + 8 });
            }
          }
        }

        /* 阶段横幅：借用波次横幅的非 Boss 样式（顶部窄带），不做全屏黑边 */
        PR.Waves.banner = {
          t: 0, life: 1.9,
          name: e.phase === 3 ? "最 后 的 疯 狂" : "裂 隙 撕 裂",
          sub: "裂 隙 之 主 · 第 " + e.phase + " 阶段",
          boss: false
        };
      }

      switch (e.state) {
        case "roar":
          e.vx *= 0.9; e.vy *= 0.9;
          if (e.stateT <= 0) { e.state = "idle"; e.stateT = 0.6; }
          break;

        case "charge": {
          if (e.stateT > 0.4) {
            /* 蓄力：锁定玩家 */
            e.target.x = p.x; e.target.y = p.y;
            e.vx *= 0.9; e.vy *= 0.9;
            if (M.rand() < dt * 30) {
              PR.FX.play("lightning/spark-arc", e.x + M.randRange(-14, 14), e.y + M.randRange(-14, 14), {});
            }
          } else {
            var ca = Math.atan2(e.target.y - e.y, e.target.x - e.x);
            e.vx = Math.cos(ca) * 260;
            e.vy = Math.sin(ca) * 260;
            if (M.rand() < dt * 40) {
              PR.FX.play("arcane/blink-in", e.x, e.y, {});
            }
          }
          if (e.stateT <= 0) { e.state = "idle"; e.stateT = 0.9; }
          break;
        }

        case "spray": {
          e.vx *= 0.94; e.vy *= 0.94;
          e.telegraph -= dt;
          if (e.telegraph <= 0) {
            e.telegraph = e.phase >= 3 ? 0.10 : 0.16;
            var base = e.animT * 2.2;
            var n = e.phase >= 3 ? 14 : 10;
            for (var i = 0; i < n; i++) {
              var a = base + (i / n) * M.TAU;
              PR.Game.spawnEnemyBullet({
                x: e.x + Math.cos(a) * 12, y: e.y + Math.sin(a) * 12,
                vx: Math.cos(a) * 95, vy: Math.sin(a) * 95,
                dmg: e.dmg * 0.7, r: 3, life: 3.2,
                color: PAL.get("boss", 4), kind: "orb"
              });
            }
            PR.Audio.play("shoot_big", e.x);
          }
          if (e.stateT <= 0) { e.state = "idle"; e.stateT = 0.8; }
          break;
        }

        case "summon": {
          e.vx *= 0.92; e.vy *= 0.92;
          if (e.stateT <= 0) {
            e.state = "idle"; e.stateT = 1.0;
            var n2 = 2 + e.phase;
            for (var s = 0; s < n2; s++) {
              var ang = M.rand() * M.TAU;
              var px = M.clamp(e.x + Math.cos(ang) * 40, PR.Arena.bounds.x0 + 10, PR.Arena.bounds.x1 - 10);
              var py = M.clamp(e.y + Math.sin(ang) * 40, PR.Arena.bounds.y0 + 10, PR.Arena.bounds.y1 - 10);
              var t = M.pick(["slime", "bat", "ghost"]);
              var ne = PR.Enemies.spawn(t, px, py, {});
              if (ne) ne.spawnT = 0.3;
              PR.FX.play("spawn/spawn-portal", px, py, { r: 12 });
            }
            PR.Audio.play("portal", e.x);
          }
          break;
        }

        case "beam": {
          e.vx *= 0.95; e.vy *= 0.95;
          e.telegraph -= dt;
          if (e.telegraph <= 0 && e.stateT > 0) {
            e.telegraph = 0.06;
            var ba = Math.atan2(dy, dx) + Math.sin(e.animT * 3) * 0.5;
            PR.FX.play("lightning/chain-lightning", e.x, e.y, {
              x2: e.x + Math.cos(ba) * 200, y2: e.y + Math.sin(ba) * 200
            });
            PR.Game.spawnEnemyBullet({
              x: e.x + Math.cos(ba) * 16, y: e.y + Math.sin(ba) * 16,
              vx: Math.cos(ba) * 190, vy: Math.sin(ba) * 190,
              dmg: e.dmg * 0.8, r: 4, life: 1.4,
              color: PAL.get("boss", 4), kind: "orb", pierce: 2
            });
            PR.Audio.play("zap", e.x);
          }
          if (e.stateT <= 0) { e.state = "idle"; e.stateT = 0.7; }
          break;
        }

        default: {
          /* 游走 */
          var orbit = Math.sin(e.animT * 0.8);
          var wantD = 90;
          var force2 = (dist - wantD) * 1.2;
          e.vx = M.damp(e.vx, nx * force2 * 0.4 - ny * 30 * orbit, 3, dt);
          e.vy = M.damp(e.vy, ny * force2 * 0.4 + nx * 30 * orbit, 3, dt);

          if (e.stateT <= 0) {
            /* 选下一个招式 */
            e.attackIdx = (e.attackIdx + 1) % 4;
            var pick = e.attackIdx;
            if (pick === 0) { e.state = "spray"; e.stateT = 1.6; e.telegraph = 0.3; }
            else if (pick === 1) { e.state = "charge"; e.stateT = 1.0; }
            else if (pick === 2) { e.state = "summon"; e.stateT = 0.6; }
            else { e.state = "beam"; e.stateT = 1.2; e.telegraph = 0.25; }
            e.attackIdx = (pick + 1) % 4;
          }
        }
      }
    },

    /* ---------------- 受伤 / 死亡 ---------------- */
    damage: function (e, amount, element, opt) {
      if (!e || e.dead) return 0;
      opt = opt || {};
      if (e.type === "ghost" && e.invuln && !opt.dot) {
        /* 虚化时闪避 */
        if (!opt.silent) {
          PR.FX.play("impacts/shield-block", e.x, e.y, {});
        }
        return 0;
      }

      var dmg = amount;
      if (e.status.freeze > 0) dmg *= 1.15;
      if (e.status.vulnerable > 0) dmg *= 1.3;

      /* 护盾词缀：先吃护盾，破盾前不掉血 */
      if (e.shield > 0) {
        var absorbed = Math.min(e.shield, dmg);
        e.shield -= absorbed;
        dmg -= absorbed;
        PR.FX.play("impacts/shield-block", e.x, e.y, {});
        if (M.chance(0.35)) {
          PR.FX.dmg(e.x, e.y - e.r - 9, Math.round(absorbed), { color: "#4a8cf0" });
        }
        if (e.shield <= 0) {
          PR.FX.play("ice/ice-shatter", e.x, e.y, {});
          PR.Audio.play("ice_shatter", e.x);
        }
      }

      e.hp -= dmg;
      e.flash = 1;
      e.hitT = 0.12;

      /* 挤压：受击瞬间鼓一圈，update 里回弹 */
      var cap = e.elite ? 1.75 : 1.35;
      e.scale = Math.min(cap, e.scale + 0.22);

      if (!opt.silent) {
        var crit = !!opt.crit;
        var col = crit ? PAL.get("gold", 4) : (opt.color || "#ffffff");
        /* 护盾完全吸收时 dmg 已扣到 0，飘白色「0」会让玩家以为打空了。
           护盾吸收量在前面的分支里已有蓝色飘字（35% 概率），这里只显示真实掉血。 */
        if (dmg > 0) PR.FX.dmg(e.x, e.y - e.r - 2, dmg, { crit: crit, color: col });
        if (crit) {
          PR.FX.play("impacts/crit-hit", e.x, e.y, { color: PAL.get("gold", 4) });
          PR.Audio.play("crit", e.x);
          PR.Camera.stop(0.045);
          PR.Camera.shake(0.22);
        } else {
          PR.FX.play("impacts/hit-spark", e.x, e.y, { color: opt.color });
          PR.Audio.play("hit", e.x);
        }
        /* 击退 */
        if (opt.dir != null) {
          var kb = (opt.knock || 60) / e.mass;
          e.knockX += Math.cos(opt.dir) * kb;
          e.knockY += Math.sin(opt.dir) * kb;
        }
      }

      if (e.hp <= 0) this.kill(e, opt);
      return dmg;
    },

    kill: function (e, opt) {
      if (e.dead) return;
      e.dead = true;
      opt = opt || {};

      var g = PR.Game;
      g.addScore(e.boss ? 2000 : (e.elite ? 150 : 40));
      g.onEnemyKilled(e);

      /* 地面血迹：尸体倒下的地方留一块暗痕 */
      if (!e.boss && M.chance(0.32)) {
        PR.Arena.crack(e.x, e.y, {
          len: 8 + Math.floor(M.rand() * 7), arms: 3 + Math.floor(M.rand() * 3),
          hot: "#8a1820", blood: true, life: 9
        });
      }

      /* 精英亡语：爆裂 */
      if (e.mod === "volatile") {
        PR.Game.scheduleExplosion(e.x, e.y, 46, 13 * (1 + (PR.Game.wave - 1) * 0.06), 0.55);
        PR.FX.play("arcane/rune-circle", e.x, e.y, { r: 22, life: 0.55, color: "#ffb830" });
        PR.Audio.play("ui_bad", e.x);
      }

      /* 死亡演出 */
      if (e.boss) {
        PR.FX.play("explosions/nuke", e.x, e.y, {});
        PR.Audio.play("explode", e.x);
        PR.Camera.shake(1.5);
        g.hitstop(0.35);
        /* 击杀演出：先顿帧、再拖慢，最后连续爆炸把节奏拉满 */
        g.slowmo(0.30, 1.05);
        for (var i = 0; i < 6; i++) {
          (function (self, idx) {
            setTimeout(function () {
              if (PR.Game.state !== PR.STATE.PLAYING) return;
              PR.FX.play("explosions/big-explosion", e.x + M.randRange(-30, 30), e.y + M.randRange(-30, 30), { scale: 0.8 });
              PR.Audio.play("explode", e.x);
            }, idx * 130);
          })(e, i);
        }
      } else if (e.type === "skeleton" || e.type === "eye") {
        PR.FX.play("spawn/shatter-death", e.x, e.y, {
          color: PAL.eget(e.pal, 3), color2: PAL.eget(e.pal, 4)
        });
        PR.Audio.play("hit_heavy", e.x);
      } else if (e.type === "ghost") {
        PR.FX.play("spawn/disintegrate", e.x, e.y, { color: PAL.get("ghost", 4) });
        PR.Audio.play("hit", e.x);
      } else {
        PR.FX.play("spawn/shatter-death", e.x, e.y, {
          color: PAL.eget(e.pal, 2), color2: PAL.eget(e.pal, 4)
        });
        PR.Audio.play("hit_heavy", e.x);
      }

      /* 死亡碎块：带重力的像素块飞溅，砸回地面（非发光，不占灯光预算） */
      if (!e.boss) {
        var chunkA = PAL.eget(e.pal, 2);
        var chunkB = PAL.eget(e.pal, 3);
        var chunkN = e.elite ? 9 : 5;
        for (var ci = 0; ci < chunkN; ci++) {
          PR.Particles.spawn({
            x: e.x + M.randRange(-3, 3), y: e.y + M.randRange(-3, 3),
            vx: M.randRange(-85, 85), vy: M.randRange(-135, -40),
            life: M.randRange(0.35, 0.72), size: M.randInt(1, 2),
            color: M.chance(0.22) ? "#ffffff" : (M.chance(0.5) ? chunkA : chunkB),
            grav: 260, drag: 0.8, glow: false, shape: 0
          });
        }
      }

      /* 自爆/无奖励死亡：演出照放，但不掉经验金币 */
      if (opt.noReward) return;

      /* 掉落：经验球 + 金币（控制数量，避免满屏垃圾） */
      var xp = e.xp;
      var orbs = Math.min(4, 1 + Math.floor(xp / 4));
      for (var k = 0; k < orbs; k++) {
        g.spawnXp(e.x + M.randRange(-6, 6), e.y + M.randRange(-6, 6), Math.ceil(xp / orbs));
      }
      var coinCount = e.gold >= 4 ? 2 : 1;
      for (var c = 0; c < coinCount; c++) {
        g.spawnPickup(e.x + M.randRange(-8, 8), e.y + M.randRange(-8, 8), "coin", Math.ceil(e.gold / coinCount));
      }
      if (M.chance(e.boss ? 1 : 0.10)) g.spawnPickup(e.x, e.y, "heart");
      if (M.chance(e.boss ? 1 : 0.09)) g.spawnPickup(e.x, e.y, "mana");

      if (e.elite && !e.boss) {
        g.spawnPickup(e.x, e.y, "chest");
        /* 精英有 22% 概率掉武器：战斗中的意外之喜 */
        if (M.chance(0.22)) {
          var drop = PR.Weapons.random(PR.Player.weapon);
          g.spawnPickup(e.x + M.randRange(-10, 10), e.y + M.randRange(-10, 10), "weapon", drop.id);
        }
      }
      /* Boss 战利品：永久解锁到商城，绝不自动换掉玩家配好的 6 槽 */
      if (e.boss) {
        var bossDrop = PR.Weapons.random(PR.Player.weapon);
        var isNew = PR.Save.unlockWeapon(bossDrop.id);
        var bonus = isNew ? 30 : 50;
        g.gold += bonus;
        g.floatText(e.x, e.y - 20, (isNew ? "解锁 " : "已有 ") + bossDrop.name + " +" + bonus + "G", bossDrop.color);
        PR.Audio.play("coin", e.x);
        /* 无伤 Boss 成就：在击杀瞬间判定并复位，避免 Boss 死后继续误计 */
        if (g._bossFight && g._bossHitTaken === 0) PR.Achievements.unlock("bossBane");
        g._bossFight = false;
      }
    },

    /* ---------------- 绘制 ---------------- */
    draw: function (pt) {
      var list = this.list;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (e.dead) continue;
        this._drawOne(pt, e);
      }
    },

    _drawOne: function (pt, e) {
      var x = Math.round(e.x);
      var y = Math.round(e.y);
      var s = e.scale;

      /* 影子 */
      pt.normal();
      pt.ctx.globalAlpha = 0.32 * e.alpha;
      pt.rect(x - Math.round(e.r * 0.8), y + Math.round(e.r * 0.75), Math.round(e.r * 1.6), 2, "#05050a");

      /* 敌对光环：任何主题下都能一眼认出"这是敌人" */
      pt.ctx.globalAlpha = 0.20 * e.alpha;
      pt.ring(x, y + Math.round(e.r * 0.8), Math.round(e.r * 1.05), e.boss ? "#ff3060" : "#ff7a4a", 1);
      pt.ctx.globalAlpha = e.alpha;

      switch (e.type) {
        case "slime": this._drawSlime(pt, e, x, y); break;
        case "bat": this._drawBat(pt, e, x, y); break;
        case "skeleton": this._drawSkeleton(pt, e, x, y); break;
        case "eye": this._drawEye(pt, e, x, y); break;
        case "ghost": this._drawGhost(pt, e, x, y); break;
        case "charger": this._drawCharger(pt, e, x, y); break;
        case "bomber": this._drawBomber(pt, e, x, y); break;
        case "cynosure": this._drawCynosure(pt, e, x, y); break;
        case "mirror": this._drawMirror(pt, e, x, y); break;
        case "boss": this._drawBoss(pt, e, x, y); break;
      }

      /* 受击白闪 */
      if (e.flash > 0.02) {
        pt.additive();
        pt.ctx.globalAlpha = e.flash * 0.85 * e.alpha;
        pt.rect(x - e.r, y - e.r, e.r * 2, e.r * 2, "#ffffff");
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* 冰冻覆盖 */
      if (e.status.freeze > 0) {
        pt.additive();
        pt.ctx.globalAlpha = 0.35;
        pt.rect(x - e.r - 1, y - e.r - 1, e.r * 2 + 2, e.r * 2 + 2, PAL.get("ice", 3));
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* 状态色点：燃烧 / 冰冻 / 中毒 / 感电 / 易伤
         玩家看得见状态，才会主动去凑元素反应 */
      var dots = [];
      if (e.status.burn > 0) dots.push("#ff6a2a");
      if (e.status.freeze > 0) dots.push("#7ad8f0");
      if (e.status.poison > 0) dots.push("#9ff04a");
      if (e.status.shock > 0) dots.push("#ffe45e");
      if (e.status.vulnerable > 0) dots.push("#ff6ad8");
      for (var di = 0; di < dots.length; di++) {
        pt.rect(Math.round(x - dots.length * 1.5 + di * 3), y - Math.round(e.r) - 13, 2, 2, dots[di]);
      }

      pt.ctx.globalAlpha = 1;

      /* 血条 */
      if (e.hp < e.maxHp && !e.boss) {
        var w = Math.max(10, e.r * 2 + 2);
        var hx = x - Math.round(w / 2);
        var hy = y - e.r - 7;
        pt.rect(hx - 1, hy - 1, w + 2, 4, "#05050a");
        pt.rect(hx, hy, w, 2, "#2a0a0a");
        var frac = M.clamp01(e.hp / e.maxHp);
        var hc = frac > 0.5 ? "#3fae74" : (frac > 0.25 ? "#d0a828" : "#c81e28");
        pt.rect(hx, hy, Math.ceil(w * frac), 2, hc);
      }

      /* 精英光环：颜色即词缀 */
      if (e.elite && !e.boss) {
        var info = this.MODS[e.mod];
        var ringCol = info ? info.color : PAL.get("gold", 4);
        pt.additive();
        var pl = 0.4 + Math.sin(e.animT * 4) * 0.2;
        pt.ctx.globalAlpha = pl * 0.65;
        pt.ring(x, y, e.r + 3, ringCol, 1);
        pt.ctx.globalAlpha = pl * 0.25;
        pt.ring(x, y, e.r + 5, ringCol, 1);
        pt.ctx.globalAlpha = 1;
        pt.normal();

        /* 词缀常驻显示：玩家必须能一眼看出精英的危险类型 */
        if (info) {
          var blink = e.spawnT > 0 || Math.sin(e.animT * 3) > -0.7;
          if (blink) pt.textC(info.tag, x, y - e.r - 17, info.color, 1, "#05050a");
        }
      }

      /* 护盾条 */
      if (e.shield > 0 && e.shield < e.maxShield) {
        var sw = Math.max(10, e.r * 2 + 2);
        var sx0 = x - Math.round(sw / 2);
        var sy0 = y - e.r - 10;
        pt.rect(sx0 - 1, sy0 - 1, sw + 2, 3, "#05050a");
        pt.rect(sx0, sy0, Math.ceil(sw * M.clamp01(e.shield / e.maxShield)), 1, "#4a8cf0");
      }
    },

    _drawSlime: function (pt, e, x, y) {
      var c1 = PAL.eget("slime", 1);
      var c2 = PAL.eget("slime", 2);
      var c3 = PAL.eget("slime", 3);
      var c4 = PAL.eget("slime", 4);
      var ink = "#04120a";

      var hop = e.state === "hop" ? 1 : 0;
      var sq = hop ? 0.82 : 1.08;
      var h = Math.round(11 * e.scale * sq);
      var w = Math.round(13 * e.scale / sq);
      var r = Math.max(3, Math.round(w / 2));
      var cy = y + Math.round(h / 2) - r;

      /* 描边 */
      pt.circle(x, cy, r + 1, ink);
      pt.rect(x - r - 1, cy, w + 2, Math.round(h / 2) + 1, ink);
      /* 本体 */
      pt.circle(x, cy, r, c2);
      pt.rect(x - r, cy, w, Math.round(h / 2), c2);
      /* 受光 */
      pt.circle(x - 1, cy - 2, Math.max(1, r - 3), c3);
      pt.circle(x - 2, cy - 3, 2, c4);
      /* 底部阴影 */
      pt.rect(x - r + 1, y + Math.round(h / 2), w - 2, 1, c1);

      /* 眼睛 */
      var ex = e.facing;
      pt.rect(x - 3 + ex, cy - 1, 2, 3, "#06120a");
      pt.rect(x + 1 + ex, cy - 1, 2, 3, "#06120a");
      pt.rect(x - 3 + ex, cy - 1, 1, 1, "#ffffff");
      pt.rect(x + 1 + ex, cy - 1, 1, 1, "#ffffff");

      /* 高光 */
      pt.rect(x - 4, cy - 4, 2, 1, "#c8ffdc");
    },

    _drawBat: function (pt, e, x, y) {
      var c1 = PAL.eget("bat", 1);
      var c2 = PAL.eget("bat", 2);
      var c3 = PAL.eget("bat", 3);
      var c4 = PAL.eget("bat", 4);
      var ink = "#0a0410";
      var flap = Math.sin(e.animT * 22);
      var wy = Math.round(flap * 3);
      var spread = 4 + Math.round(Math.abs(flap) * 2);

      /* 描边 */
      pt.rect(x - 9, y - 3 + wy, 9 + spread, 4, ink);
      pt.rect(x + 1, y - 3 + wy, 8 + spread, 4, ink);
      pt.rect(x - 4, y - 4, 8, 8, ink);

      /* 翅膀 */
      pt.rect(x - 8, y - 2 + wy, 4 + spread - 4, 2, c2);
      pt.rect(x - 7, y - 1 + wy, 3 + spread - 4, 1, c1);
      pt.rect(x + 4, y - 2 + wy, 4 + spread - 4, 2, c2);
      pt.rect(x + 4, y - 1 + wy, 3 + spread - 4, 1, c1);

      /* 身体 */
      pt.rect(x - 3, y - 3, 6, 7, c3);
      pt.rect(x - 2, y - 2, 4, 5, c2);
      pt.rect(x - 2, y - 3, 3, 1, c4);
      /* 耳朵 */
      pt.rect(x - 3, y - 6, 1, 3, c4);
      pt.rect(x + 2, y - 6, 1, 3, c4);
      /* 眼睛 */
      pt.rect(x - 2, y - 1, 1, 2, "#ff4a4a");
      pt.rect(x + 1, y - 1, 1, 2, "#ff4a4a");
      /* 牙 */
      pt.rect(x - 1, y + 3, 1, 1, "#ffffff");
      pt.rect(x + 1, y + 3, 1, 1, "#ffffff");
    },

    _drawSkeleton: function (pt, e, x, y) {
      var c1 = PAL.eget("skeleton", 1);
      var c2 = PAL.eget("skeleton", 2);
      var c3 = PAL.eget("skeleton", 3);
      var c4 = PAL.eget("skeleton", 4);
      var ink = "#0a0a08";
      var walk = Math.round(Math.sin(e.animT * 8) * 1.2);

      /* 描边 */
      pt.rect(x - 4, y - 12, 8, 18, ink);

      /* 腿 */
      pt.rect(x - 2, y + 2, 1, 4 + walk, c3);
      pt.rect(x + 1, y + 2, 1, 4 - walk, c3);
      /* 肋骨 */
      pt.rect(x - 3, y - 4, 6, 6, c2);
      pt.rect(x - 2, y - 3, 4, 1, c4);
      pt.rect(x - 2, y - 1, 4, 1, c4);
      pt.rect(x - 2, y + 1, 4, 1, c4);
      /* 头骨 */
      pt.rect(x - 3, y - 11, 6, 5, c3);
      pt.rect(x - 3, y - 11, 6, 1, c4);
      pt.rect(x - 2, y - 10, 2, 2, ink);
      pt.rect(x + 1, y - 10, 2, 2, ink);
      pt.rect(x - 2, y - 10, 1, 1, "#ff4040");
      pt.rect(x + 1, y - 10, 1, 1, "#ff4040");
      pt.rect(x - 2, y - 7, 4, 1, c1);
      /* 弓 */
      var bx = x + (e.facing > 0 ? 5 : -5);
      pt.arc(bx, y - 3, 6, e.facing > 0 ? -1.2 : Math.PI - 1.2, e.facing > 0 ? 1.2 : Math.PI + 1.2, c4, 1);
      pt.line(bx, y - 9, bx, y + 3, c3);
    },

    _drawEye: function (pt, e, x, y) {
      var c1 = PAL.eget("eye", 2);
      var c2 = PAL.eget("eye", 3);
      var c3 = PAL.eget("eye", 4);
      var bob = Math.round(Math.sin(e.animT * 3) * 1.5);
      var yy = y + bob;

      /* 触须 */
      for (var i = 0; i < 4; i++) {
        var a = e.animT * 2 + i * 1.57;
        pt.line(x, yy + 4, x + Math.cos(a) * 6, yy + 7 + Math.sin(a) * 3, c2);
      }
      /* 眼球 */
      pt.circle(x, yy, 6.4, "#140008");
      pt.circle(x, yy, 5, c1);
      pt.circle(x, yy, 4.2, c2);
      /* 虹膜 */
      var lookX = e.facing * 1.5;
      pt.circle(x + lookX, yy, 2.6, "#ffffff");
      pt.circle(x + lookX, yy, 1.5, c3);
      pt.rect(x + lookX - 1, yy - 1, 1, 2, "#0a0008");
      /* 血丝 */
      pt.rect(x - 4, yy - 2, 1, 1, "#c03060");
      pt.rect(x + 3, yy + 2, 1, 1, "#c03060");
      /* 高光 */
      pt.rect(x - 3, yy - 4, 2, 1, "#ffd0e0");
    },

    _drawCharger: function (pt, e, x, y) {
      var c1 = PAL.eget("charger", 1);
      var c2 = PAL.eget("charger", 2);
      var c3 = PAL.eget("charger", 3);
      var c4 = PAL.eget("charger", 4);
      var ink = "#0a0204";

      var tele = e.state === "telegraph";
      var shake = tele ? Math.round(Math.sin(e.animT * 60) * 1.5) : 0;
      var xx = x + shake;
      var gallop = Math.round(Math.sin(e.animT * 14) * 1.5);

      /* 描边 */
      pt.rect(xx - 8, y - 5, 16, 12, ink);
      pt.rect(xx - 6, y - 9, 12, 5, ink);

      /* 腿 */
      pt.rect(xx - 5, y + 5, 3, 3 + gallop, ink);
      pt.rect(xx + 2, y + 5, 3, 3 - gallop, ink);
      pt.rect(xx - 5, y + 5, 2, 2, c1);
      pt.rect(xx + 2, y + 5, 2, 2, c1);

      /* 身体 */
      pt.rect(xx - 7, y - 4, 14, 10, c2);
      pt.rect(xx - 6, y - 5, 12, 2, c3);
      pt.rect(xx - 7, y + 5, 14, 1, c1);

      /* 背脊 */
      pt.rect(xx - 4, y - 7, 2, 2, c4);
      pt.rect(xx, y - 8, 2, 3, c4);
      pt.rect(xx + 3, y - 7, 2, 2, c4);

      /* 头 */
      var hx = xx + e.facing * 6;
      pt.rect(hx - 3, y - 3, 7, 7, c3);
      pt.rect(hx - 3, y - 3, 7, 1, c4);
      /* 角 */
      pt.rect(hx - 4, y - 7, 2, 4, c4);
      pt.rect(hx + 3, y - 7, 2, 4, c4);
      pt.rect(hx - 5, y - 8, 1, 2, "#ffe0d0");
      pt.rect(hx + 4, y - 8, 1, 2, "#ffe0d0");
      /* 眼 */
      var eyeC = tele ? "#ffffff" : "#ff3020";
      pt.rect(hx + e.facing * 1, y - 1, 2, 2, eyeC);
      /* 鼻息 */
      if (tele) {
        pt.additive();
        pt.ctx.globalAlpha = 0.5 + Math.sin(e.animT * 30) * 0.3;
        pt.circle(hx + e.facing * 4, y + 2, 3, "#ff5040");
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* 蓄力预警圈 */
      if (tele) {
        pt.additive();
        var t2 = 1 - e.stateT / 0.65;
        pt.ctx.globalAlpha = 0.5 * (1 - t2);
        pt.ring(x, y + 6, 10 + t2 * 16, "#ff3020", 1);
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }
    },

    /* 自爆蜂：黄黑条纹的胖蜂，引信期整只闪红 */
    _drawBomber: function (pt, e, x, y) {
      var c1 = PAL.eget("bomber", 1);
      var c2 = PAL.eget("bomber", 2);
      var c3 = PAL.eget("bomber", 3);
      var c4 = PAL.eget("bomber", 4);
      var ink = "#140802";

      var fuse = e.state === "fuse";
      /* 引信闪烁频率随倒计时加快 */
      var blink = fuse && Math.floor(e.animT * (14 + (0.5 - e.stateT) * 40)) % 2 === 0;
      var body = blink ? "#ffffff" : c2;
      var wing = Math.sin(e.animT * 40) * 2;

      /* 描边 + 身体 */
      pt.rect(x - 5, y - 4, 10, 9, ink);
      pt.rect(x - 4, y - 4, 8, 8, body);
      /* 黄黑条纹 */
      pt.rect(x - 4, y - 2, 8, 1, fuse ? "#ffd0d0" : c3);
      pt.rect(x - 4, y + 1, 8, 1, fuse ? "#ffd0d0" : c3);
      /* 翅膀 */
      pt.ctx.globalAlpha = 0.65;
      pt.rect(x - 6, y - 6 + wing, 4, 2, "#dff4ff");
      pt.rect(x + 2, y - 6 - wing, 4, 2, "#dff4ff");
      pt.ctx.globalAlpha = 1;
      /* 尾针 */
      pt.rect(x - 1, y + 5, 2, 3, ink);
      pt.rect(x - 1, y + 5, 1, 2, c4);
      /* 眼 */
      pt.rect(x - 2 + e.facing, y - 2, 2, 2, fuse ? "#ff2010" : "#2a1004");
      /* 腹部核心：爆炸源 */
      pt.additive();
      pt.ctx.globalAlpha = fuse ? 0.55 + Math.sin(e.animT * 50) * 0.35 : 0.22;
      pt.circle(x, y + 2, fuse ? 4 : 3, c4);
      pt.ctx.globalAlpha = 1;
      pt.normal();

      /* 引信预警圈：跟着倒计时收紧 */
      if (fuse) {
        var t2 = 1 - e.stateT / 0.5;
        pt.additive();
        pt.ctx.globalAlpha = 0.55 * (1 - t2 * 0.5);
        pt.ring(x, y, 34 - t2 * 18, "#ff6a2a", 1);
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }
    },

    /* 冰碑：一块插在地上的冰晶碑，受击后裂纹变多 */
    _drawCynosure: function (pt, e, x, y) {
      var c1 = PAL.eget("cynosure", 1);
      var c2 = PAL.eget("cynosure", 2);
      var c3 = PAL.eget("cynosure", 3);
      var c4 = PAL.eget("cynosure", 4);
      var frac = e.hp / e.maxHp;

      /* 地面霜环 */
      pt.ctx.globalAlpha = 0.35;
      pt.circle(x, y + 8, 13, c1);
      pt.ctx.globalAlpha = 1;

      /* 碑体：上窄下宽的多边形（用矩形叠出像素棱角） */
      pt.rect(x - 9, y + 2, 18, 7, "#0a1a28");
      pt.rect(x - 8, y - 2, 16, 5, c1);
      pt.rect(x - 6, y - 8, 12, 7, c1);
      pt.rect(x - 4, y - 13, 8, 6, c1);

      pt.rect(x - 7, y - 1, 14, 3, c2);
      pt.rect(x - 5, y - 7, 10, 5, c2);
      pt.rect(x - 3, y - 12, 6, 5, c2);

      /* 高光棱面 */
      pt.rect(x - 6, y - 6, 2, 9, c3);
      pt.rect(x - 3, y - 11, 2, 8, c3);
      pt.rect(x + 1, y - 4, 2, 6, c3);

      /* 核心：脉动的冰蓝光点 */
      pt.additive();
      pt.ctx.globalAlpha = 0.55 + Math.sin(e.animT * 3) * 0.25;
      pt.circle(x, y - 2, 5, c4);
      pt.ctx.globalAlpha = 1;
      pt.rect(x - 1, y - 4, 2, 4, "#ffffff");
      pt.normal();

      /* 裂纹：越残越碎 */
      if (frac < 0.7) {
        pt.rect(x + 2, y - 9, 1, 5, "#0a1a28");
        pt.rect(x + 3, y - 4, 1, 4, "#0a1a28");
      }
      if (frac < 0.35) {
        pt.rect(x - 4, y - 10, 1, 6, "#0a1a28");
        pt.rect(x - 5, y - 4, 1, 5, "#0a1a28");
      }
    },

    /* 裂影：菱形暗紫身体 + 一道贯穿的裂隙，瞬移后短暂发光 */
    _drawMirror: function (pt, e, x, y) {
      var c1 = PAL.eget("mirror", 1);
      var c2 = PAL.eget("mirror", 2);
      var c3 = PAL.eget("mirror", 3);
      var c4 = PAL.eget("mirror", 4);

      /* 瞬移残影：闪现后 0.5 秒内身体拖一层半透明轮廓 */
      if (e.blink > 0) {
        pt.ctx.globalAlpha = e.blink * 0.55;
        pt.rect(x - 5, y - 7, 10, 13, c2);
        pt.ctx.globalAlpha = 1;
      }

      pt.rect(x - 4, y - 6, 8, 12, c1);
      pt.rect(x - 6, y - 4, 12, 8, c1);
      pt.rect(x - 3, y - 8, 6, 16, c2);
      pt.rect(x - 5, y - 6, 10, 12, c2);
      pt.rect(x - 3, y - 6, 6, 10, c1);

      /* 裂隙：从左上斜穿到右下，随呼吸闪 */
      var pulse = Math.sin(e.animT * 5) * 0.5 + 0.5;
      pt.rect(x - 3, y - 4, 2, 2, c3);
      pt.rect(x - 1, y - 2, 2, 2, c3);
      pt.rect(x + 1, y, 2, 2, c3);
      pt.rect(x + 3, y + 2, 2, 2, c3);
      pt.additive();
      pt.ctx.globalAlpha = 0.45 + pulse * 0.35;
      pt.circle(x, y - 1, 2, c4);
      pt.ctx.globalAlpha = 1;
      pt.normal();
      pt.rect(x - 1, y - 5, 2, 1, "#ffffff");
    },

    _drawGhost: function (pt, e, x, y) {      var c1 = PAL.eget("ghost", 2);
      var c2 = PAL.eget("ghost", 3);
      var c3 = PAL.eget("ghost", 4);
      var wave = Math.sin(e.animT * 4);
      pt.ctx.globalAlpha = e.alpha;

      /* 描边 */
      pt.rect(x - 5, y - 6, 10, 10, "#08101c");
      pt.rect(x - 6, y - 4, 12, 6, "#08101c");

      /* 身体 */
      pt.rect(x - 4, y - 5, 8, 8, c1);
      pt.rect(x - 5, y - 3, 10, 5, c1);
      pt.rect(x - 3, y + 3, 6, 2, c1);
      /* 下摆波浪 */
      for (var i = 0; i < 4; i++) {
        var off = Math.round(Math.sin(e.animT * 6 + i) * 1.5);
        pt.rect(x - 4 + i * 2, y + 5 + off, 2, 2, c1);
      }
      /* 高光 */
      pt.rect(x - 3, y - 4, 3, 1, c3);
      pt.rect(x - 4, y - 2, 1, 2, c2);
      /* 眼睛 */
      pt.rect(x - 2, y - 2, 2, 2, "#0a0e1a");
      pt.rect(x + 1, y - 2, 2, 2, "#0a0e1a");
      pt.rect(x - 2, y - 2, 1, 1, "#ffffff");
      pt.rect(x + 1, y - 2, 1, 1, "#ffffff");
      /* 嘴 */
      pt.rect(x - 1, y + 1, 2, 1, "#0a0e1a");

      pt.ctx.globalAlpha = 1;
    },

    _drawBoss: function (pt, e, x, y) {
      var c0 = PAL.eget("boss", 0);
      var c1 = PAL.eget("boss", 1);
      var c2 = PAL.eget("boss", 2);
      var c3 = PAL.eget("boss", 3);
      var c4 = PAL.eget("boss", 4);
      var t = e.animT;

      /* 地面法阵 */
      pt.additive();
      pt.ctx.globalAlpha = 0.25 + Math.sin(t * 2) * 0.1;
      pt.ring(x, y + 12, 26, c3, 1);
      pt.ring(x, y + 12, 20, c2, 1);
      pt.ctx.globalAlpha = 1;
      pt.normal();

      /* 触须 */
      for (var i = 0; i < 7; i++) {
        var a = (i / 7) * M.TAU + t * 0.5;
        var len = 16 + Math.sin(t * 2.4 + i) * 5;
        var px = x, py = y + 6;
        for (var s = 0; s < 4; s++) {
          var ang = a + Math.sin(t * 3 + i + s * 0.4) * 0.4;
          px += Math.cos(ang) * (len / 4);
          py += Math.sin(ang) * (len / 4) * 0.8 + 1.6;
          pt.rect(px - 1, py, 3 - s * 0.4, 2, s < 2 ? c2 : c1);
        }
      }

      /* 主体 */
      pt.circle(x, y, 17, c1);
      pt.circle(x, y - 1, 15, c2);
      pt.circle(x - 3, y - 4, 10, c3);

      /* 巨眼 */
      pt.circle(x, y - 2, 8, "#0e0410");
      pt.circle(x, y - 2, 7, c4);
      pt.circle(x, y - 2, 5, "#ffffff");
      var look = Math.sin(t * 1.4) * 2;
      pt.circle(x + look, y - 2, 3, c0);
      pt.circle(x + look, y - 2, 1.6, c4);
      pt.rect(x + look - 1, y - 4, 1, 2, "#ffffff");

      /* 冠角 */
      pt.rect(x - 12, y - 16, 2, 6, c2);
      pt.rect(x + 10, y - 16, 2, 6, c2);
      pt.rect(x - 13, y - 18, 1, 3, c4);
      pt.rect(x + 12, y - 18, 1, 3, c4);

      /* 牙齿 */
      for (var k = 0; k < 5; k++) {
        pt.rect(x - 8 + k * 4, y + 6, 2, 3, "#fff0f8");
      }

      /* 阶段光晕 */
      pt.additive();
      pt.ctx.globalAlpha = 0.16 + Math.sin(t * 3) * 0.06;
      pt.circle(x, y, 24, e.phase >= 3 ? "#ff2060" : c4);
      pt.ctx.globalAlpha = 1;
      pt.normal();

      /* 蓄力预警 */
      if (e.state === "charge" && e.stateT > 0.4) {
        pt.additive();
        pt.ctx.globalAlpha = 0.5;
        pt.ring(x, y, 22 + Math.sin(t * 20) * 2, "#ff4060", 1);
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }
    },

    /* 存活数量（不含 boss） */
    countAlive: function () {
      var n = 0;
      for (var i = 0; i < this.list.length; i++) {
        if (!this.list[i].dead && !this.list[i].boss) n++;
      }
      return n;
    },

    getBoss: function () {
      for (var i = 0; i < this.list.length; i++) {
        if (this.list[i].boss && !this.list[i].dead) return this.list[i];
      }
      return null;
    },

    nearest: function (x, y, maxDist) {
      var qr = (maxDist == null ? 1100 : maxDist) + 24;
      var candidates = this._ensureGrid().query(x, y, qr);
      var best = null, bestD = maxDist == null ? 1e9 : maxDist * maxDist;
      for (var i = 0; i < candidates.length; i++) {
        var e = candidates[i];
        if (e.dead) continue;
        var d = M.dist2(x, y, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      return best;
    },

    /* 范围内的敌人 */
    inRadius: function (x, y, r) {
      var out = [];
      var r2 = r * r;
      var candidates = this._syncGrid().query(x, y, r + 24);
      for (var i = 0; i < candidates.length; i++) {
        var e = candidates[i];
        if (e.dead) continue;
        if (M.dist2(x, y, e.x, e.y) <= r2 + e.r * e.r) out.push(e);
      }
      return out;
    }
  };

  PR.Enemies = E;

})(window.PR);
