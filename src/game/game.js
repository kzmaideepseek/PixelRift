/* ============================================================
   game.js — 主状态机与全局粘合层
   title → playing ⇄ levelup / paused → dead / victory
   以及所有跨模块的公共 API（伤害区域、连锁、掉落、顿帧…）
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;
  var In = PR.Input;

  var Game = {
    state: PR.STATE.BOOT,

    /* 运行数据 */
    wave: 1,
    score: 0,
    best: 0,
    newRecord: false,
    gold: 0,
    kills: 0,
    playTime: 0,
    combo: 0,
    bestCombo: 0,
    comboTimer: 0,
    xpCollected: 0,

    timeScale: 1,
    slowT: 0,
    slowTarget: 1,
    startDelay: 0,
    deathTimer: 0,
    victoryTimer: 0,
    stateT: 0,

    toasts: [],
    milestone: null,
    achievement: null,
    nextMilestone: 25,
    pendingLevelUps: 0,
    levelCards: [],

    /* 延迟事件（亡语爆炸等） */
    delayed: [],

    /* 波间商店 */
    shopOffers: [],
    shopIndex: 0,
    shopFlash: 0,

    menuIndex: 0,
    pauseIndex: 0,
    showStats: false,
    difficulty: 1,
    galleryIndex: 0,

    /* 主菜单项已迁移到 DOM 路由（router.js），canvas 不再维护菜单数组 */

    /* ---------------- 初始化 ---------------- */
    init: function () {
      PR.Achievements.init();
      PR.Save.load();
      if (PR.SaveSlots) PR.SaveSlots.load();
      PR.Arena.init();
      PR.Particles.init();
      PR.FX.init();
      PR.Enemies.clear();
      PR.Projectiles.clear();
      PR.Pickups.clear();
      PR.Camera.reset();
      PR.Player.reset();
      PR.Waves.reset();

      try {
        this.best = parseInt(localStorage.getItem("pixelrift.best") || "0", 10) || 0;
      } catch (e) { this.best = 0; }

      try {
        var d = parseInt(localStorage.getItem("pixelrift.difficulty") || "1", 10);
        this.difficulty = (d >= 0 && d < PR.DIFFICULTY.length) ? d : 1;
      } catch (e) { this.difficulty = 1; }

      this.state = PR.STATE.TITLE;
      this.stateT = 0;
      this.menuIndex = 0;

      /* DOM 页面路由：绑定事件并进入主菜单（headless 无 DOM 时安全降级） */
      if (PR.Router) {
        PR.Router.init();
        PR.Router.go("menu");
      }
    },

    /* ---------------- 从存档续玩 ---------------- */
    resumeRun: function () {
      var r = PR.Save.data && PR.Save.data.run;
      if (!r) { this.startRun(); return; }
      this.startRun();   /* 先走标准初始化，再按快照覆写 */
      PR.Save.restore(r);
      PR.Save.snapshot();
      this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + 44, "已载入进度 · 第 " + r.wave + " 波", "#a8ffe8");
    },

    /* ---------------- 开始一局 ---------------- */
    startRun: function (weaponId, ctx) {
      ctx = ctx || { mode: "endless" };
      if (weaponId && PR.Save && PR.Save.data && PR.Save.data.settings) {
        PR.Save.data.settings.weapon = weaponId;
      }
      PR.Particles.clear();
      PR.FX.init();
      PR.Enemies.clear();
      PR.Projectiles.clear();
      PR.Pickups.clear();
      PR.Camera.reset();
      PR.Player.reset();
      if (PR.Companions) PR.Companions.reset();   /* 账号图纸带来的僚机/魔弹 */
      PR.Camera.snap(PR.Player.x, PR.Player.y);
      /* 难度：轻松档送 30 血 */
      var bonus = this.diff().bonusHp;
      if (bonus) { PR.Player.maxHp += bonus; PR.Player.hp += bonus; }
      PR.Upgrades.reset();
      PR.Summon.reset();
      PR.Waves.reset();
      PR.Waves.total = 8;   /* 主线选关会改成 3，这里复位 */
      PR.Waves.mode = "endless";
      this.mode = "endless";
      this.stage = 1;

      /* 账号永久强化：生命/伤害/移速，逐级叠加 */
      var perks = (PR.Save.data && PR.Save.data.perks) || { hp: 0, dmg: 0, spd: 0 };
      if (perks.hp) {
        PR.Player.maxHp += perks.hp * 10;
        PR.Player.hp = PR.Player.maxHp;
      }
      if (perks.dmg) PR.Player.stats.damage *= 1 + perks.dmg * 0.04;
      if (perks.spd) PR.Player.stats.moveSpeed *= 1 + perks.spd * 0.03;

      /* 主线：直接用上下文里的关卡 */
      if (ctx.mode === "campaign") {
        var st = Math.max(1, ctx.stage || 1);
        this.mode = "campaign";
        this.stage = st;
        PR.Waves.mode = "campaign";
        PR.Waves.stage = st;
        PR.Waves.total = 3;
        PR.Waves.endless = false;
        this._campaignBanner = st;
      }

      this.wave = 1;
      this.campaignClear = false;
      this.score = 0;
      this.newRecord = false;
      this.gold = 0;
      this.kills = 0;
      this.playTime = 0;
      this.combo = 0;
      this.bestCombo = 0;
      this.comboTimer = 0;
      this.xpCollected = 0;
      this.toasts = [];
      this.milestone = null;
      this.achievement = null;
      this.nextMilestone = 25;
      /* 成就追踪：一次性重置，避免上局残留误触发 */
      this._flamerKills = 0;
      this._stimKills = 0;
      this._shieldAbsorbed = 0;
      this._bossHitTaken = 0;
      this._bossFight = false;
      this._levelPeak = 1;
      this.delayed = [];
      this.pendingLevelUps = 0;
      this.timeScale = 1;
      this.slowT = 0;
      this.deathTimer = 0;
      this.victoryTimer = 0;
      this.startDelay = 1.1;
      this._coinPending = 0;
      this._coinT = 0;
      this._hbT = 0;
      this._flamerKills = 0;

      PR.Arena.setTheme("stone", true);   /* 每局重新生成石柱/岩浆布局 */
      this._power0 = this.power();        /* 开局基准战力：动态难度的参照系 */
      this._adapt = { hp: 1, dmg: 1, ttkMul: 1 };  /* 战力倍率 + 实测击杀节奏倍率 */
      this._adaptT = 0;
      this._ttkSamples = [];
      this.state = PR.STATE.PLAYING;
      this.stateT = 0;

      PR.Audio.init();
      PR.Audio.startMusic("battle");
      PR.FX.play("transitions/pixel-dissolve", 0, 0, {});
      PR.FX.play("arcane/magic-circle-cast", PR.Player.x, PR.Player.y, { r: 30 });
      PR.Save.snapshot();   /* 开局即建立可续玩快照 */

      /* 开局即离开 DOM 页面：任何入口（主菜单/续玩/重开/调试）都不会
         把菜单盖在战斗画面上——之前 auto=play 截图就翻在这 */
      if (PR.Router && PR.Router.go) PR.Router.go("game");
    },

    /* ============================================================
       公共 API
       ============================================================ */
    spawnBullet: function (o) {
      o.fromPlayer = true;
      return PR.Projectiles.spawnPlayer(o);
    },

    spawnEnemyBullet: function (o) {
      return PR.Projectiles.spawnEnemy(o);
    },

    spawnXp: function (x, y, value) {
      PR.Pickups.spawn(x, y, "xp", value || 1);
    },

    spawnPickup: function (x, y, type, value) {
      var v = value || 1;
      if (type === "coin" && !value) v = M.randInt(1, 2);
      PR.Pickups.spawn(x, y, type, v);
    },

    nearestEnemy: function (x, y, maxDist) {
      return PR.Enemies.nearest(x, y, maxDist);
    },

    enemiesInRadius: function (x, y, r) {
      return PR.Enemies.inRadius(x, y, r);
    },

    /* 范围伤害 */
    areaDamage: function (x, y, r, dmg, element, opt) {
      opt = opt || {};
      var list = PR.Enemies.inRadius(x, y, r);
      var hitCount = 0;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        var crit = M.chance(PR.Player.stats.crit);
        var d = dmg * (crit ? PR.Player.stats.critMul : 1);
        var ang = Math.atan2(e.y - y, e.x - x);
        PR.Enemies.damage(e, d, element, {
          crit: crit,
          dir: ang,
          knock: opt.knock || 70,
          color: opt.color,
          silent: false
        });
        if (opt.burn) PR.Enemies.applyStatus(e, "burn", 3);
        if (opt.freeze) PR.Enemies.applyStatus(e, "freeze", opt.freeze);
        if (opt.poison) PR.Enemies.applyStatus(e, "poison", 4);
        hitCount++;
      }
      if (hitCount > 0 && PR.Player.stats.lifesteal > 0) {
        PR.Player.heal(dmg * PR.Player.stats.lifesteal * 0.4);
      }
      /* 地面记住这次爆炸：半径越大裂纹越长 */
      if (r >= 30) {
        var hot = element === "fire" ? "#ff7a3a" : (element === "ice" ? "#8ad8ff" :
          (element === "lightning" ? "#c8a8ff" : (element === "poison" ? "#a8e05a" : "#ffd45e")));
        PR.Arena.crack(x, y, { len: Math.round(r * 0.9), arms: 5 + Math.floor(r / 30), hot: hot });
        /* 石屑弹起，带重力砸回地面 */
        var chips = 3 + Math.floor(r / 24);
        var chipCol = element === "ice" ? "#8ad8ff" : (element === "fire" ? "#6a4a3a" : "#4a4458");
        for (var ci = 0; ci < chips; ci++) {
          var ca = M.rand() * M.TAU;
          var cs = M.randRange(30, 90);
          PR.Particles.spawn({
            x: x, y: y, vx: Math.cos(ca) * cs, vy: Math.sin(ca) * cs - 40,
            grav: 220, drag: 0.6, life: M.randRange(0.5, 0.9),
            color: chipCol, size: M.randInt(1, 2), glow: false, shape: 0
          });
        }
      }
      return hitCount;
    },

    /* 连锁闪电：从起点依次跳向最近的未命中敌人 */
    chainLightning: function (x, y, range, jumps, dmg) {
      var used = [];
      var px = x, py = y;
      var total = jumps;

      for (var j = 0; j < total; j++) {
        var best = null, bestD = range * range;
        var list = PR.Enemies.list;
        for (var i = 0; i < list.length; i++) {
          var e = list[i];
          if (e.dead || used.indexOf(e) >= 0) continue;
          var d2 = M.dist2(px, py, e.x, e.y);
          if (d2 < bestD) { bestD = d2; best = e; }
        }
        if (!best) break;

        PR.FX.play("lightning/chain-lightning", px, py, { x2: best.x, y2: best.y });
        PR.Audio.play("zap", best.x);

        var crit = M.chance(PR.Player.stats.crit);
        PR.Enemies.damage(best, dmg * (crit ? PR.Player.stats.critMul : 1), "lightning", {
          crit: crit,
          dir: Math.atan2(best.y - py, best.x - px),
          knock: 40,
          color: PAL.get("neon", 4)
        });
        PR.Enemies.applyStatus(best, "shock", 1.5);

        used.push(best);
        px = best.x;
        py = best.y;
        dmg *= 0.82;
      }

      if (used.length === 0) {
        /* 没目标也要有表现 */
        PR.FX.play("lightning/spark-arc", x, y, {});
      }
    },

    callMeteor: function (x, y, r, dmg) {
      PR.Projectiles.meteor(x, y, r, dmg);
    },

    addScore: function (n) {
      PR.FXBind.onPickup(PR.Player);
      var mul = 1 + Math.floor(this.combo / 10) * 0.25;
      this.score += Math.round(n * mul);
    },

    floatText: function (x, y, text, color) {
      /* 同一条消息 0.35 秒内不重复叠加 */
      for (var i = 0; i < this.toasts.length; i++) {
        var t = this.toasts[i];
        if (t.text === text && t.max - t.life < 0.35) return;
      }
      this.toasts.push({ text: text, color: color, life: 1.3, max: 1.3, x: x, y: y });
      if (this.toasts.length > 3) this.toasts.shift();
    },

    hitstop: function (t) {
      PR.Camera.stop(t);
    },

    /* 延迟爆炸（精英怪亡语） */
    scheduleExplosion: function (x, y, r, dmg, delay) {
      this.delayed.push({
        kind: "explosion", x: x, y: y,
        r: r || 40, dmg: dmg || 12,
        t: 0, delay: delay || 0.55
      });
    },

    _updateDelayed: function (dt) {
      var arr = this.delayed;
      for (var i = arr.length - 1; i >= 0; i--) {
        var d = arr[i];
        d.t += dt;

        /* 预警圈 */
        if (d.kind === "explosion" && d.t < d.delay && M.rand() < dt * 20) {
          PR.FX.play("lightning/spark-arc", d.x + M.randRange(-8, 8), d.y + M.randRange(-8, 8), {});
        }

        if (d.t >= d.delay) {
          PR.FX.play("explosions/big-explosion", d.x, d.y, { scale: d.r / 46 });
          PR.Audio.play("explode", d.x);
          PR.Camera.shake(0.5);
          this.areaDamage(d.x, d.y, d.r, d.dmg, "fire", { knock: 120 });
          arr.splice(i, 1);
        }
      }
    },

    slowmo: function (scale, dur) {
      this.timeScale = scale;
      this.slowT = dur;
    },

    comboBreak: function () {
      this.combo = 0;
      this.comboTimer = 0;
    },

    onEnemyKilled: function (e) {
      /* 实测 TTK 样本：Boss 不算（它本来就该活得久），小怪才用来校准难度 */
      if (!e.boss && !e.elite && e.type !== "cynosure" && e.bornT != null) {
        var lived = Math.max(0.05, this.playTime - e.bornT);
        if (!this._ttkSamples) this._ttkSamples = [];
        this._ttkSamples.push(lived);
        if (this._ttkSamples.length > 24) this._ttkSamples.shift();
      }
      PR.FXBind.onKill(e);
      this.kills++;
      PR.Save.onKill(e.type);
      this.combo++;
      this.comboTimer = 2.2;
      PR.FXBind.onDamage(e, null, null);
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;

      PR.Achievements.unlock("firstBlood");
      if (this.combo >= 10) PR.Achievements.unlock("combo10");
      if (this.combo >= 25) PR.Achievements.unlock("combo25");
      if (this.combo >= 50) PR.Achievements.unlock("combo50");
      if (this.combo >= 75) PR.Achievements.unlock("combo75");
      if (e.elite && !e.boss) PR.Achievements.unlock("eliteHunter");
      if (this.kills >= 100) PR.Achievements.unlock("slayer");
      if (this.kills >= 300) PR.Achievements.unlock("century");

      /* 血契词条：每次击杀回血 */
      if (PR.Player.stats && PR.Player.stats.killHeal > 0 && !PR.Player.dead) {
        PR.Player.heal(PR.Player.stats.killHeal);
      }

      /* 焰流专精成就：单局用喷射器刷满 50 杀 */
      if (PR.Player.weapon === "flamer") {
        this._flamerKills = (this._flamerKills || 0) + 1;
        if (this._flamerKills >= 50) PR.Achievements.unlock("flameLord");
      }

      if (this.combo > 0 && this.combo % 10 === 0) {
        this.floatText(PR.Player.x, PR.Player.y - 34, "连击 x" + this.combo + "!", "#f0c040");
        PR.Audio.play("ui_ok", 0);
      }

      /* 每 15 连击：裂隙共鸣，回蓝 + 小治疗 */
      if (this.combo > 0 && this.combo % 15 === 0) {
        PR.Player.restoreMana(18);
        PR.Player.heal(6);
        PR.FX.play("arcane/mana-burst", PR.Player.x, PR.Player.y, {});
        PR.FX.play("holy/blessing" in PR.FX.table ? "holy/blessing" : "holy/heal", PR.Player.x, PR.Player.y, {});
        this.floatText(PR.Player.x, PR.Player.y - 46, "裂隙共鸣", "#a97ae8");
        PR.Camera.punchIn(0.02);
      }

      /* 击杀里程碑：25/50/100/150/200，给金币（喂抽卡）+ 回蓝 + 演出 */
      if (this.kills >= this.nextMilestone) {
        var tier = this.nextMilestone;
        var reward = tier <= 50 ? 25 : (tier <= 100 ? 50 : 75);
        this.gold += reward;
        PR.Save.data.gold += reward;   /* 金币同步账号资产 */
        PR.Save.save();
        PR.Player.restoreMana(24);
        this.milestone = { text: "击杀里程碑 " + tier, sub: "+" + reward + " 金币 · 回复法力", t: 0, life: 2.4 };
        PR.FX.play("holy/sunburst", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("levelup", 0);
        PR.Camera.shake(0.18);
        this.nextMilestone = tier < 50 ? 50 : (tier < 100 ? 100 : (tier < 150 ? 150 : (tier < 200 ? 200 : tier + 100)));
      }
    },

    onLevelUp: function () {
      this.pendingLevelUps++;
      PR.Audio.play("levelup", PR.Player.x);
      PR.FX.play("ui/level-up", PR.Player.x, PR.Player.y, {});
      PR.Camera.punchIn(0.03);
      PR.Camera.shake(0.4);
    },

    onChestOpened: function (p) {
      var u = PR.Upgrades.randomApply(PR.Player);
      if (u) {
        this.floatText(p.x, p.y - 20, "获得：" + u.name, "#ffe888");
        PR.FX.play("holy/sunburst", p.x, p.y, {});
      } else {
        this.floatText(p.x, p.y - 20, "+50 金币", "#f0c040");
        this.gold += 50;
      }
    },

    onPlayerDead: function () {
      this.deathTimer = 1.4;
      this.slowmo(0.25, 1.2);
      PR.FXBind.onPlayerDead(PR.Player);
      PR.Audio.stopMusic();
      setTimeout(function () {
        if (PR.Game.state === PR.STATE.PLAYING) PR.Audio.play("gameover", 0);
      }, 500);
    },

    onVictory: function () {
      if (this.state === PR.STATE.VICTORY) return;
      this.victoryTimer = 2.2;
      this.slowmo(0.3, 1.6);
      PR.Audio.stopMusic();
      PR.Audio.play("victory", 0);
      /* 烟花放在当前视口对应的世界范围内，保证结算时看得见 */
      var vx = PR.Camera.x, vy = PR.Camera.y;
      for (var i = 0; i < 5; i++) {
        PR.FX.play("explosions/firework-burst" in PR.FX.table ? "explosions/firework-burst" : "holy/sunburst",
          vx + M.randRange(80, PR.W - 80), vy + M.randRange(60, PR.H - 80), {});
      }
      PR.FX.play("holy/sunburst", vx + PR.W / 2, vy + PR.H / 2, {});
    },

    diff: function () { return PR.DIFFICULTY[this.difficulty] || PR.DIFFICULTY[1]; },

    /* 主线关卡强度倍率：选关页显示的「强度 ×N」在这里真正生效。
       无尽/普通模式返回 1，避免和无尽自适应（adaptiveMul）叠加。 */
    campaignMul: function () {
      if (this.mode !== "campaign") return 1;
      var st = this.STAGES && this.STAGES[(this.stage || 1) - 1];
      return st ? st.mul : 1;
    },

    /* ---------------- 实时战力评估（敌人强度自适应） ----------------
       旧版用固定 8/0.30 估算普攻、固定 spellBase 估算法术，而且把血量按
       ×2 计进战力——结果堆血的敌人变硬、堆伤害的反而没反应，后期就是割韭菜。
       现在读真实武器/武器等级/技能参数/暴击/伙伴输出/有效生命，每帧都能跟着变。 */
    power: function () {
      var p = PR.Player, s = p.stats;
      var wp = PR.Weapons.get(p.weapon);
      var wl = 1 + Math.max(0, (p.weaponLv || 1) - 1) * 0.10;
      var critMul = 1 + s.crit * Math.max(1, s.critMul - 1);

      /* 普攻：实际武器伤害 × 弹数 × 穿透覆盖 × 武器等级 ÷ 实际攻击间隔 */
      var count = (wp.count || 1) + (s.multishot || 0);
      var pierce = 1 + Math.min(6, (wp.pierce || 0) + (s.pierce || 0)) * 0.22;
      var gunDps = (wp.dmg || 10) * count * pierce * wl / Math.max(0.06, (wp.cd || 0.3) / Math.max(0.2, s.atkSpeed));
      if (wp.kind === "melee") gunDps *= 1.5;   /* 扇形一次打多只 */
      gunDps *= critMul;

      /* 法术：读技能参数里的真实 dmg，范围技能按多目标折算 */
      var spellDps = 0;
      for (var i = 0; i < p.spells.length; i++) {
        var sp = p.spells[i];
        var d = (sp.p && sp.p.dmg) || 24;
        if (sp.beh === "chain") d *= 1 + (s.chainBonus || 0) * 0.3;
        var area = (sp.p && (sp.p.radius || sp.p.r)) ? 1.7 : 1;
        spellDps += d * area * s.damage * s.spellPower / Math.max(0.4, sp.cd * s.cdr) * critMul;
      }

      /* 伙伴：把它们的持续输出也计入战力，否则买了僚机敌人毫无反应 */
      var allyDps = 0;
      var C = PR.Companions;
      if (C) {
        var dn = C.droneCount();
        if (dn) {
          var dcd = Math.max(0.16, 0.62 - C.dronePower * 0.06);
          allyDps += dn * (11 + C.dronePower * 5) / dcd * s.damage;
        }
        if (C.hasOrb()) {
          allyDps += C.orbCount() * (20 + C.orbLevel * 8 + C.orbPower * 9) / C.interval() * s.damage;
        }
      }

      /* 有效生命：吸血、临时护盾、复活都折算进去（但不让血量主导战力） */
      var ehp = p.maxHp * (1 + Math.min(0.6, s.lifesteal) * 1.2) +
        (p.tempShield || 0) + (p.reviveReady ? 60 : 0);

      return gunDps + spellDps * 0.35 + allyDps * 0.7 + ehp * 1.1;
    },

    /* 目标倍率：战力比越高敌人越硬，0.85 次幂让成长收益递减但不封死。
       ratio=1→×1.0，ratio=4→×3.5，ratio=10→×8.1（仍跟得上神装）。 */
    adaptTarget: function (ratio) {
      var over = Math.max(0, ratio - 1);
      return {
        /* 不再封顶 10 倍：战力真到几百倍时，10 倍血量照样被秒 */
        hp: M.clamp(1 + 0.9 * Math.pow(over, 0.85), 0.85, 100),
        dmg: M.clamp(1 + 0.55 * Math.pow(over, 0.60), 0.7, 4.0)
      };
    },

    adaptiveMul: function () {
      var a = this._adapt || { hp: 1, dmg: 1 };
      /* 濒死保护：血线低于 30% 时敌人伤害打七五折，
         既不把难度砍没，也给翻盘留口气——"刺激但不太难"的关键。 */
      var mercy = PR.Player && PR.Player.maxHp > 0 &&
        PR.Player.hp / PR.Player.maxHp < 0.3 ? 0.75 : 1;
      /* 实测 TTK 反馈：只要还在秒杀就继续加血，直到击杀节奏回到正常区间。
         这与战力估算叠加，专治"估算偏低 / 10 倍封顶还是秒杀"。 */
      return { hp: a.hp * (a.ttkMul || 1), dmg: a.dmg * mercy };
    },

    /* 每 0.35 秒向目标倍率缓动一小步：升级瞬间敌人不会"啪"地变厚，
       但几秒内就能追上，玩家能明确感到"我变强了，对手也变强了"。 */
    updateAdaptation: function (dt) {
      if (this.state !== PR.STATE.PLAYING) return;
      this._adaptT = (this._adaptT || 0) - dt;
      if (this._adaptT > 0) return;
      this._adaptT = 0.35;
      if (!this._adapt) this._adapt = { hp: 1, dmg: 1 };
      var base = this._power0 || this.power();
      var target = this.adaptTarget(this.power() / Math.max(1, base));
      /* 主线有固定关卡强度，动态部分收窄到 ±35%，免得把关卡设计冲掉 */
      if (this.mode === "campaign") {
        target.hp = M.clamp(target.hp, 0.75, 1.35);
        target.dmg = M.clamp(target.dmg, 0.8, 1.3);
      }
      this._adapt.hp += (target.hp - this._adapt.hp) * 0.32;
      this._adapt.dmg += (target.dmg - this._adapt.dmg) * 0.32;

      /* TTK 反馈环：看最近 24 只普通小怪存活时间的【下四分位数】。
         旧版用平均值，结果冰碑/精英这些活得久的把均值抬起来，
         屏幕上一片片秒杀却判定"节奏正常"——这正是截图里 ×7 还秒杀的原因。
         现在只要最快的那 25% 仍在 1.5 秒内死，就继续加码；>4 秒才往回松。
         上限 500 只是防数值溢出的技术阀，实际体验等于不封顶。 */
      var samples = (this._ttkSamples || []).slice().sort(function (a, b) { return a - b; });
      if (samples.length >= 5) {
        var q25 = samples[Math.floor(samples.length * 0.25)];
        if (q25 < 1.5) this._adapt.ttkMul = Math.min(500, (this._adapt.ttkMul || 1) * 1.18);
        else if (q25 > 4.0) this._adapt.ttkMul = Math.max(0.35, (this._adapt.ttkMul || 1) * 0.94);
      }
    },

    setDifficulty: function (i) {
      if (i < 0 || i >= PR.DIFFICULTY.length) return;
      this.difficulty = i;
      try { localStorage.setItem("pixelrift.difficulty", String(i)); } catch (e) { }
    },

    saveBest: function () {
      this.newRecord = this.score > this.best;
      if (this.newRecord) {
        this.best = this.score;
        try { localStorage.setItem("pixelrift.best", String(this.best)); } catch (e) { }
      }
    },

    /* ============================================================
       主更新
       ============================================================ */
    update: function (dt) {
      this.stateT += dt;

      /* 密集存档：战斗中每 30s 自动落一次对局快照 */
      if (this.state === PR.STATE.PLAYING) {
        this.updateAdaptation(dt);
        this._saveAcc = (this._saveAcc || 0) + dt;
        if (this._saveAcc >= 30) { this._saveAcc = 0; PR.Save.snapshot(); }
      }

      /* 时间缩放 */
      if (this.slowT > 0) {
        this.slowT -= dt;
        if (this.slowT <= 0) this.timeScale = 1;
      } else if (this.timeScale !== 1) {
        this.timeScale = M.damp(this.timeScale, 1, 4, dt);
        if (Math.abs(this.timeScale - 1) < 0.02) this.timeScale = 1;
      }

      PR.Camera.update(dt);

      /* 全局按键 */
      if (In.pressed("KeyM")) {
        var muted = PR.Audio.toggleMute();
        this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + 30, muted ? "静音" : "声音开启", "#8a8ab0");
      }

      switch (this.state) {
        case PR.STATE.TITLE: this._updateTitle(dt); break;
        case PR.STATE.PLAYING: this._updatePlaying(dt); break;
        case PR.STATE.LEVELUP: this._updateLevelUp(dt); break;
        case PR.STATE.SHOP: this._updateShop(dt); break;
        case PR.STATE.SUMMON: this._updateSummon(dt); break;
        case PR.STATE.PAUSED: this._updatePaused(dt); break;
        case PR.STATE.DEAD: this._updateDead(dt); break;
        case PR.STATE.VICTORY: this._updateVictory(dt); break;
        case PR.STATE.GALLERY: this._updateGallery(dt); break;
        case PR.STATE.HELP: this._updateHelp(dt); break;
        case PR.STATE.CAMPAIGN: this._updateCampaign(dt); break;
        case PR.STATE.SETTINGS: this._updateSettings(dt); break;
        case PR.STATE.WEAPON: break;   /* DOM 选武器页，canvas 不更新 */
      }

      /* 统一成就扫描：所有加金币 / 装备变化的路径都覆盖，避免挂在任何单一入口漏掉 */
      if (this.gold >= 500) PR.Achievements.unlock("rich");
      if (PR.Player.level >= 20) PR.Achievements.unlock("level20");
      if (PR.Player.level >= 30) PR.Achievements.unlock("level30");
      var sd = PR.Save.data;
      PR.Achievements.checkSaves(sd, PR.Player);
      if (sd && sd.ownedWeapons && sd.ownedWeapons.length >= PR.Weapons.order.length) {
        PR.Achievements.unlock("armer");
      }

      /* 提示文字寿命 */
      for (var i = this.toasts.length - 1; i >= 0; i--) {
        this.toasts[i].life -= dt;
        if (this.toasts[i].life <= 0) this.toasts.splice(i, 1);
      }

      /* 里程碑横幅寿命 */
      if (this.milestone) {
        this.milestone.t += dt;
        if (this.milestone.t >= this.milestone.life) this.milestone = null;
      }

      /* 成就横幅寿命 */
      if (this.achievement) {
        this.achievement.t += dt;
        if (this.achievement.t >= this.achievement.life) this.achievement = null;
      }
    },

    /* ---------------- 标题 ---------------- */
    /* ---------------- 标题（背景动画；菜单交互由 DOM Router 接管） ---------------- */
    _updateTitle: function (dt) {
      PR.Arena.update(dt);
      PR.Particles.update(dt);
      PR.FX.update(dt);
      PR.Arena.setTheme("stone");

      /* 背景氛围粒子 */
      if (M.rand() < dt * 12) {
        PR.Particles.spawn({
          x: M.randRange(0, PR.W), y: PR.H + 4,
          vx: M.randRange(-6, 6), vy: M.randRange(-26, -12),
          life: M.randRange(2, 4), color: M.pick([PAL.get("arcane", 2), PAL.get("arcane", 3)]),
          glow: true, drag: 0.2, size: 1
        });
      }
    },

    /* ---------------- 游戏中 ---------------- */
    _updatePlaying: function (dt) {
      this.playTime += dt;

      /* 顿帧：世界冻结，镜头仍在抖 */
      var wdt = PR.Camera.frozen() ? 0 : dt * this.timeScale;

      if (wdt > 0) {
        /* 开局延迟 */
        if (this.startDelay > 0) {
          this.startDelay -= dt;
          if (this.startDelay <= 0) {
            PR.Waves.start(1);
          }
        }

        PR.Arena.update(wdt);
        PR.Player.update(wdt);
        if (PR.Companions) PR.Companions.update(wdt);
        /* 相机跟随（顿帧期间也跟随，画面不僵住） */
        PR.Camera.follow(PR.Player.x, PR.Player.y, dt);
        PR.Enemies.update(wdt);
        PR.Projectiles.update(wdt);
        PR.Pickups.update(wdt);
        PR.Waves.update(wdt);
        this._updateDelayed(wdt);
        PR.FX.update(wdt);
        PR.Particles.update(wdt);

        /* 连击衰减 */
        if (this.comboTimer > 0) {
          this.comboTimer -= wdt;
          if (this.comboTimer <= 0) this.combo = 0;
        }

        /* 金币飘字合并输出：0.3 秒内的所有金币合成一条 */
        if (this._coinT > 0) {
          this._coinT -= wdt;
          if (this._coinT <= 0 && this._coinPending > 0) {
            this.floatText(PR.Player.x, PR.Player.y - 26, "+" + this._coinPending + " 金币", "#f0c040");
            this._coinPending = 0;
          }
        }
      }

      /* 低血量心跳：血线低于 25% 时每 0.8 秒一次低频闷响 */
      if (!PR.Player.dead && PR.Player.hp < PR.Player.maxHp * 0.25) {
        this._hbT = (this._hbT || 0) - dt;
        if (this._hbT <= 0) {
          this._hbT = 0.8;
          PR.Audio.play("heartbeat", PR.Player.x);
        }
      } else {
        this._hbT = 0;
      }

      /* 死亡判定 */
      if (PR.Player.dead) {        this.deathTimer -= dt;
        if (this.deathTimer <= 0) {
          this.state = PR.STATE.DEAD;
          this.stateT = 0;
          this.saveBest();
          this.lastReward = PR.Save.onRunEnd(false);
        }
        return;
      }

      /* 胜利判定 */
      if (this.victoryTimer > 0) {
        this.victoryTimer -= dt;
        if (this.victoryTimer <= 0) {
          this.state = PR.STATE.VICTORY;
          this.stateT = 0;
          PR.FXBind.onVictory(PR.Player);
          PR.Achievements.unlock("riftSlayer");
          if (this.difficulty === 2) PR.Achievements.unlock("hardWin");
          this.saveBest();
          this.lastReward = PR.Save.onRunEnd(true);
        }
      }

      /* 升级选择 */
      if (this.pendingLevelUps > 0 && this.state === PR.STATE.PLAYING) {
        this._openLevelUp();
      }

      /* 暂停 */
      if (In.pressed("Escape") || In.pressed("KeyP")) {
        this.state = PR.STATE.PAUSED;
        this.pauseIndex = 0;
        this.showStats = false;
        this.stateT = 0;
        PR.Audio.play("ui", 0);
      }
    },

    /* ---------------- 升级 ---------------- */
    _openLevelUp: function () {
      this.pendingLevelUps--;
      this.levelCards = PR.Upgrades.roll(3);
      if (this.levelCards.length === 0) {
        /* 全部满级，直接给钱 */
        this.gold += 40;
        this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + PR.H / 2, "+40 金币（词条已满）", "#f0c040");
        return;
      }
      this.state = PR.STATE.LEVELUP;
      this.stateT = 0;
      this.menuIndex = 0;
      PR.HUD.hover = -1;
    },

    _updateLevelUp: function (dt) {
      PR.Particles.update(dt * 0.25);
      PR.FX.update(dt * 0.25);

      var n = this.levelCards.length;
      var mx = In.uiX(), my = In.uiY();

      /* 卡片布局（与 HUD 保持一致） */
      var cw = 220, ch = 200, gap = 24;
      var totalW = n * cw + (n - 1) * gap;
      var x0 = (PR.HUD.UW - totalW) / 2;
      var y0 = 170;

      PR.HUD.hover = -1;
      for (var i = 0; i < n; i++) {
        var x = x0 + i * (cw + gap);
        if (mx >= x && mx <= x + cw && my >= y0 && my <= y0 + ch) {
          PR.HUD.hover = i;
        }
      }

      var pick = -1;
      if (In.pressed("Digit1") || In.pressed("Numpad1")) pick = 0;
      if (In.pressed("Digit2") || In.pressed("Numpad2")) pick = 1;
      if (In.pressed("Digit3") || In.pressed("Numpad3")) pick = 2;
      if (In.mouse.leftPressed && PR.HUD.hover >= 0) pick = PR.HUD.hover;
      if (In.pressed("ArrowLeft")) this.menuIndex = (this.menuIndex - 1 + n) % n;
      if (In.pressed("ArrowRight")) this.menuIndex = (this.menuIndex + 1) % n;
      if (In.pressed("Enter") || In.pressed("Space")) pick = this.menuIndex;

      /* 花 8 金币重抽三选一：词条池越大，越需要一点重roll策略。
         抽完直接 return，下一帧按新卡数重算 hover 区。 */
      if (In.pressed("KeyR")) {
        if (this.gold >= 8) {
          this.gold -= 8;
          this.levelCards = PR.Upgrades.roll(3);
          if (!this.levelCards.length) {
            this.gold += 40;
            this.state = PR.STATE.PLAYING;
            return;
          }
          this.menuIndex = 0;
          PR.HUD.hover = -1;
          PR.Audio.play("ui", 0);
          PR.FX.play("arcane/rune-circle", PR.Player.x, PR.Player.y, { r: 24 });
        } else {
          PR.Audio.play("ui_bad", 0);
          this.floatText(PR.Player.x, PR.Player.y - 30, "金币不足（需 8）", "#f0a0a0");
        }
        return;
      }

      if (pick >= 0 && pick < n) {
        var u = this.levelCards[pick];
        PR.Upgrades.apply(u, PR.Player);
        this.floatText(PR.Player.x, PR.Player.y - 24, u.name, PR.Upgrades.rarityColor(u.rarity));
        PR.FX.play("arcane/mana-burst", PR.Player.x, PR.Player.y, {});
        this.state = PR.STATE.PLAYING;
        this.stateT = 0;
      }
    },

    /* 商店物价随波次 + 威胁一起涨：后期金币再多也不该像白菜价。 */
    priceScale: function () {
      var threat = this.adaptiveMul ? this.adaptiveMul().hp : 1;
      return M.clamp(1 + (Math.max(1, this.wave || 1) - 1) * 0.18 +
        Math.pow(Math.max(1, threat), 0.6) * 0.35, 1, 40);
    },

    rerollCost: function () {
      return Math.max(10, Math.round(10 * this.priceScale()));
    },

    /* ---------------- 波间商店（商品池随机抽取） ----------------
       参考以撒的道具池权重设计：加权抽取 + 防重复 + 随机折扣。
       普通商店 5 格（召唤必保），裂隙商人 3 格稀有。 */

    /* 普通商品池：weight 越大越容易出现；同池重复抽取权重骤降 */
    SHOP_POOL: [
      { kind: "heal",        name: "治疗药水",  desc: "恢复 45 点生命",            basePrice: 18,  weight: 10, color: "#f04a48" },
      { kind: "mana",        name: "法力药水",  desc: "回满法力 · 上限 +5",         basePrice: 15,  weight: 8,  color: "#4a8cf0" },
      { kind: "bigHeal",     name: "高级治疗",  desc: "恢复 100 点生命",           basePrice: 36,  weight: 5,  color: "#ff6a68" },
      { kind: "upgrade",     name: "未知词条",  desc: "获得一个随机强化",           basePrice: 42,  weight: 10, color: "#e04ab0" },
      { kind: "rareUpgrade", name: "精选词条",  desc: "保底稀有以上的强化",         basePrice: 68,  weight: 4,  color: "#ff8ae0", rareUp: true },
      { kind: "summon",      name: "秘典召唤",  desc: "30 金币一抽 · 五连仅 120",   basePrice: 30,  weight: 99, color: "#f0b830" },
      { kind: "weaponUp",    name: "武器淬炼",  desc: "本局武器等级 +1",           basePrice: 0,   weight: 7,  color: "#8af0ff" },
      { kind: "atkBuff",     name: "狂暴药剂",  desc: "伤害倍率永久 +12%",          basePrice: 50,  weight: 4,  color: "#ff4a3a" },
      { kind: "speed",       name: "疾风药剂",  desc: "移动速度永久 +8%",           basePrice: 45,  weight: 4,  color: "#7ad8f0" },
      { kind: "crit",        name: "致命精华",  desc: "暴击率永久 +5%",             basePrice: 52,  weight: 4,  color: "#ff8a30" },
      { kind: "magnet",      name: "磁力核心",  desc: "拾取范围永久 +35%",          basePrice: 38,  weight: 4,  color: "#c8a8ff" },
      { kind: "goldBag",     name: "金币袋",    desc: "立即获得 50~90 金币",        basePrice: 42,  weight: 3,  color: "#f0c040" },
      { kind: "revive",      name: "凤凰之羽",  desc: "本局死亡时满血复活一次",      basePrice: 120, weight: 2,  color: "#ff6a30" },
      { kind: "multiShot",   name: "多重弹药",  desc: "弹幕数永久 +1",             basePrice: 130, weight: 2,  color: "#ff5ea0" },
      { kind: "shield",      name: "护盾卷轴",  desc: "获得 120 点临时护盾",         basePrice: 48,  weight: 5,  color: "#4a8cf0" }
    ],

    /* 裂隙商人池：高价稀有货 */
    RARE_POOL: [
      { kind: "rareUpgrade", name: "古代词条",  desc: "保底稀有以上 · 立刻生效",    basePrice: 72,  weight: 8,  color: "#e04ab0", rareUp: true },
      { kind: "summon",      name: "SSR 契约",  desc: "跳过保底，直接出传说",       basePrice: 110, weight: 5,  color: "#f0b830", ssrTicket: true },
      { kind: "weaponUp2",   name: "深层淬炼",  desc: "本局武器等级 +2",           basePrice: 88,  weight: 4,  color: "#8af0ff" },
      { kind: "revive",      name: "凤凰之羽",  desc: "本局死亡时满血复活一次",      basePrice: 140, weight: 3,  color: "#ff6a30" },
      { kind: "multiShot",   name: "多重弹药",  desc: "弹幕数永久 +1",             basePrice: 150, weight: 3,  color: "#ff5ea0" },
      { kind: "atkBuff",     name: "远古狂暴",  desc: "伤害倍率永久 +18%",          basePrice: 95,  weight: 3,  color: "#ff4a3a" },
      { kind: "crit",        name: "致命精华+", desc: "暴击率永久 +8%",             basePrice: 85,  weight: 3,  color: "#ff8a30" }
    ],

    /* 加权抽取 count 件商品：同一店内不重复（抽中后权重归零） */
    _pickShopItems: function (pool, count) {
      var wt = [];
      for (var i = 0; i < pool.length; i++) wt.push(pool[i].weight);
      var items = [];
      for (var s = 0; s < count; s++) {
        var total = 0;
        for (var j = 0; j < wt.length; j++) total += wt[j];
        if (total <= 0) break;   /* 池子抽空了 */
        var r = M.rand() * total;
        var acc = 0, idx = -1;
        for (var j2 = 0; j2 < wt.length; j2++) {
          acc += wt[j2];
          if (r <= acc && wt[j2] > 0) { idx = j2; break; }
        }
        if (idx < 0) idx = pool.length - 1;
        var src = pool[idx];
        var item = {};
        for (var k in src) item[k] = src[k];
        items.push(item);
        wt[idx] = 0;   /* 同一店内不再出同款，保证货架够花 */
      }
      return items;
    },

    openShop: function (rare) {
      var mul = this.priceScale();
      /* 召唤价也跟着涨，否则全场唯一固定 30 金币的商品就是白送 */
      PR.Summon.cost = Math.max(30, Math.round(30 * mul));
      PR.Summon.batchCost = PR.Summon.cost * 4;
      this.shopRare = !!rare;
      var pool = rare ? this.RARE_POOL : this.SHOP_POOL;
      var slots = rare ? 3 : 5;
      var items = this._pickShopItems(pool, slots);

      /* 普通商店保底一件召唤（核心金币出口，不能缺席） */
      if (!rare) {
        var hasSummon = false;
        for (var si = 0; si < items.length; si++) {
          if (items[si].kind === "summon" || items[si].ssrTicket) { hasSummon = true; break; }
        }
        if (!hasSummon) {
          var sItem = {};
          var sSrc = this.SHOP_POOL[5];
          for (var sk in sSrc) sItem[sk] = sSrc[sk];
          items[items.length - 1] = sItem;
        }
      } else {
        /* 裂隙商人：保底两件招牌货（SSR 契约 + 古代词条），第三格随机惊喜 */
        var guard = 0;
        while (guard++ < 8) {
          var hasTicket = false, hasRareUp = false;
          for (var ti = 0; ti < items.length; ti++) {
            if (items[ti].ssrTicket) hasTicket = true;
            if (items[ti].rareUp) hasRareUp = true;
          }
          if (hasTicket && hasRareUp) break;
          /* 缺哪件补哪件：替换掉最后一个不满足条件的格子 */
          var want = !hasTicket ? "ssrTicket" : "rareUp";
          var src = null;
          for (var tp = 0; tp < this.RARE_POOL.length; tp++) {
            if (this.RARE_POOL[tp][want]) { src = this.RARE_POOL[tp]; break; }
          }
          if (!src) break;
          var slot = -1;
          for (var ts = items.length - 1; ts >= 0; ts--) {
            if (!items[ts].ssrTicket && !items[ts].rareUp) { slot = ts; break; }
          }
          if (slot < 0) slot = items.length - 1;
          var copy = {};
          for (var tk in src) copy[tk] = src[tk];
          items[slot] = copy;
        }
      }

      /* 定价 + 随机折扣（18% 概率半价，参考以撒红价） */
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.kind === "weaponUp" || it.kind === "weaponUp2") {
          var add = it.kind === "weaponUp2" ? 2 : 1;
          it.name = (add > 1 ? "深层淬炼" : "武器淬炼") + " Lv." + Math.min(PR.Weapons.MAX_LEVEL, PR.Player.weaponLv + add);
          it.price = Math.round((34 + this.wave * 6) * add * (rare ? 1.5 : 1) * mul);
        } else if (it.kind === "summon" && !it.ssrTicket) {
          it.price = PR.Summon.cost;
          it.desc = "每抽 " + PR.Summon.cost + " 金币 · 五连 " + PR.Summon.batchCost;
        } else {
          it.price = Math.round(it.basePrice * mul);
        }
        it.discounted = false;
        if (!it.ssrTicket && M.chance(0.18)) {
          it.origPrice = it.price;
          it.price = Math.max(1, Math.round(it.price * 0.5));
          it.discounted = true;
        }
        it.sold = false;
      }

      this.shopOffers = items;
      this.shopIndex = 0;
      this.state = PR.STATE.SHOP;
      this.stateT = 0;
      PR.Audio.play("ui_ok", 0);
    },

    /* 商店刷新：10 金币重掷全部商品（裂隙商人也保留稀有货架） */
    rerollShop: function () {
      var cost = this.rerollCost();
      if (this.gold < cost) {
        PR.Audio.play("ui_bad", 0);
        this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + PR.H / 2 + 60, "金币不足", "#f04a48");
        return false;
      }
      this.gold -= cost;
      this.openShop(this.shopRare);   /* 重掷：全部 sold 重置、价格按当前波次重算 */
      this.shopFlash = 0.3;
      PR.Audio.play("coin", 0);
      return true;
    },

    buyOffer: function (i) {
      var o = this.shopOffers[i];
      if (!o || o.sold) { PR.Audio.play("ui_bad", 0); return false; }
      if (this.gold < o.price) {
        PR.Audio.play("ui_bad", 0);
        this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + PR.H / 2 + 60, "金币不足", "#f04a48");
        return false;
      }
      this.gold -= o.price;
      if (o.kind !== "summon") o.sold = true;
      if (this.shopRare) PR.Achievements.unlock("merchant");

      if (o.kind === "heal") {
        PR.Player.heal(45);
      } else       if (o.kind === "bigHeal") {
        PR.Player.heal(100);
      } else if (o.kind === "shield") {
        PR.Player.tempShield = (PR.Player.tempShield || 0) + 120;
        this.floatText(PR.Player.x, PR.Player.y - 30, "+120 护盾", "#4a8cf0");
        PR.FX.play("holy/divine-shield", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("ui_ok", PR.Player.x);
      } else if (o.kind === "mana") {
        PR.Player.maxMana += 5;
        PR.Player.mana = PR.Player.maxMana;
        PR.FX.play("pickups/potion", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("pickup", PR.Player.x);
      } else if (o.kind === "atkBuff") {
        PR.Player.stats.damage += o.rareUp ? 0.18 : 0.12;
        this.floatText(PR.Player.x, PR.Player.y - 30, "伤害提升！", "#ff6a4a");
        PR.FX.play("fire/fire-ring", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("crit", PR.Player.x);
      } else if (o.kind === "speed") {
        PR.Player.stats.moveSpeed += 0.08;
        this.floatText(PR.Player.x, PR.Player.y - 30, "速度提升！", "#7ad8f0");
        PR.FX.play("arcane/blink-in", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("dash", PR.Player.x);
      } else if (o.kind === "crit") {
        PR.Player.stats.crit += (o.name.indexOf("+") > 0 ? 0.08 : 0.05);
        this.floatText(PR.Player.x, PR.Player.y - 30, "暴击提升！", "#ff8a30");
        PR.FX.play("impacts/crit-hit", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("crit", PR.Player.x);
      } else if (o.kind === "magnet") {
        PR.Player.stats.magnet = Math.round(PR.Player.stats.magnet * 1.35);
        this.floatText(PR.Player.x, PR.Player.y - 30, "拾取范围提升！", "#c8a8ff");
        PR.FX.play("arcane/mana-burst", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("pickup", PR.Player.x);
      } else if (o.kind === "goldBag") {
        var gAmt = Math.round((50 + M.rand() * 41) * this.priceScale());
        this.gold += gAmt;
        this.floatText(PR.Player.x, PR.Player.y - 30, "+" + gAmt + " 金币！", "#f0c040");
        PR.FX.play("spawn/coin-drop", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("coin", PR.Player.x);
      } else if (o.kind === "revive") {
        PR.Player.reviveReady = true;
        this.floatText(PR.Player.x, PR.Player.y - 30, "凤凰之力已附体！", "#ff6a30");
        PR.FX.play("holy/sunburst", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("levelup", PR.Player.x);
      } else if (o.kind === "multiShot") {
        PR.Player.stats.multishot += 1;
        this.floatText(PR.Player.x, PR.Player.y - 30, "弹幕 +1！", "#ff5ea0");
        PR.FX.play("explosions/plasma-explosion", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("shoot_big", PR.Player.x);
      } else if (o.kind === "weaponUp" || o.kind === "weaponUp2") {
        var upTimes = o.kind === "weaponUp2" ? 2 : 1;
        for (var ui = 0; ui < upTimes; ui++) PR.Player.weaponLevelUp();
        PR.FX.play("holy/blessing", PR.Player.x, PR.Player.y, {});
        PR.Audio.play("ui_ok", 0);
      } else if (o.ssrTicket) {
        /* SSR 契约：把保底计数顶满，下一抽必出传说。
           注意这格同时带 kind:"summon"，必须排在 summon 分支之前，
           否则会被普通单抽截胡——花 176 金币只买到值 30 的普通抽（已修）。
           Summon.draw 自己会再扣一次单抽价，这里先补回去，避免双重扣费 */
        this.gold += PR.Summon.cost;
        PR.Summon.sinceSsr = 29;
        var revSsr = PR.Summon.draw();
        if (revSsr) {
          this.state = PR.STATE.SUMMON;
          this.stateT = 0;
          this.shopFlash = 0.3;
          return true;
        }
        this.gold += o.price;
        return false;
      } else if (o.kind === "summon") {
        /* 抽卡进入独立的翻牌界面，抽完还能连抽。
           注意：钱由 Summon.draw() 统一扣，这里先把上面扣的退回去，
           否则 59 金币扣完剩 29，会被 draw() 的余额检查挡掉。 */
        this.gold += o.price;
        var rev = PR.Summon.draw();
        if (rev) {
          this.state = PR.STATE.SUMMON;
          this.stateT = 0;
          this.shopFlash = 0.3;
          return true;
        }
        /* 理论上钱不够会在上面拦住，这里只是保险 */
        this.gold += o.price;
        return false;
      } else if (o.rareUp) {
        /* 古代词条：从三张里挑一张稀有以上（保底稀有） */
        var rarePool = PR.Upgrades.roll(3);
        var pickRare = null;
        for (var ri = 0; ri < rarePool.length; ri++) {
          if (rarePool[ri].rarity >= 1) { pickRare = rarePool[ri]; break; }
        }
        if (!pickRare && rarePool.length) pickRare = rarePool[0];
        if (pickRare) {
          PR.Upgrades.apply(pickRare, PR.Player);
          this.floatText(PR.Player.x, PR.Player.y - 30, "获得：" + pickRare.name, "#ffe888");
          PR.FX.play("holy/blessing", PR.Player.x, PR.Player.y, {});
        } else {
          this.gold += o.price + 20;
          this.floatText(PR.Player.x, PR.Player.y - 30, "词条已满 +20 金币", "#f0c040");
          PR.Audio.play("coin", PR.Player.x);
        }
      } else {
        var u = PR.Upgrades.randomApply(PR.Player);
        if (u) {
          this.floatText(PR.Player.x, PR.Player.y - 30, "获得：" + u.name, "#ffe888");
          PR.FX.play("holy/blessing", PR.Player.x, PR.Player.y, {});
        } else {
          /* 词条全满：退款并折现，绝不让玩家白花钱 */
          this.gold += o.price + 20;
          this.floatText(PR.Player.x, PR.Player.y - 30, "词条已满 +20 金币", "#f0c040");
          PR.Audio.play("coin", PR.Player.x);
        }
      }
      PR.Audio.play("coin", PR.Player.x);
      this.shopFlash = 0.3;
      return true;
    },

    closeShop: function () {
      this.state = PR.STATE.PLAYING;
      this.stateT = 0;
      PR.Audio.play("ui", 0);
    },

    _updateShop: function (dt) {
      this.shopFlash = Math.max(0, this.shopFlash - dt);
      PR.Particles.update(dt * 0.4);
      PR.FX.update(dt * 0.4);

      var n = this.shopOffers.length;
      var mx = In.uiX(), my = In.uiY();
      var cw = n > 4 ? 168 : 200, ch = 150, gap = n > 4 ? 18 : 26;
      var totalW = n * cw + (n - 1) * gap;
      var x0 = (PR.HUD.UW - totalW) / 2;
      var y0 = 214;

      PR.HUD.hover = -1;
      for (var i = 0; i < n; i++) {
        var x = x0 + i * (cw + gap);
        if (mx >= x && mx <= x + cw && my >= y0 && my <= y0 + ch) PR.HUD.hover = i;
      }

      for (var bi = 0; bi < n; bi++) {
        if (In.pressed("Digit" + (bi + 1))) this.buyOffer(bi);
      }
      if (In.mouse.leftPressed && PR.HUD.hover >= 0) this.buyOffer(PR.HUD.hover);

      /* 刷新按钮：右下角，R 键或点击 */
      if (In.pressed("KeyR") || (In.mouse.leftPressed &&
          PR.HUD.shopRerollHit && PR.HUD.shopRerollHit(mx, my))) {
        this.rerollShop();
      }

      if (In.pressed("Space") || In.pressed("Enter") || In.pressed("Escape")) {
        this.closeShop();
      }
    },

    /* ---------------- 秘典召唤（翻牌界面） ---------------- */
    _updateSummon: function (dt) {
      this.shopFlash = Math.max(0, this.shopFlash - dt);
      PR.Summon.t += dt;
      PR.Particles.update(dt * 0.4);
      PR.FX.update(dt * 0.4);

      /* 翻牌动画期间锁输入，防止连点把金币瞬间清空 */
      if (PR.Summon.t < 0.5) return;

      /* 五连：折扣价 120，按 5 直接抽 */
      if (In.pressed("Digit5")) {
        if (this.gold >= PR.Summon.batchCost) {
          PR.Summon.drawMany();
          PR.Audio.play("ui", 0);
        } else {
          PR.Audio.play("ui_bad", 0);
        }
        return;
      }

      var again = In.pressed("Space") || In.pressed("Enter") || In.mouse.leftPressed;
      if (again) {
        if (this.gold >= PR.Summon.cost) {
          PR.Summon.draw();
          PR.Audio.play("ui", 0);
        } else {
          PR.Audio.play("ui_bad", 0);
          this.state = PR.STATE.SHOP;
          this.stateT = 0;
        }
        return;
      }

      if (In.pressed("Escape")) {
        this.state = PR.STATE.SHOP;
        this.stateT = 0;
        PR.Audio.play("ui", 0);
      }
    },

    /* ---------------- 暂停 ---------------- */
    _updatePaused: function (dt) {
      /* Tab 切换菜单 / 属性面板 */
      if (In.pressed("Tab")) {
        this.showStats = !this.showStats;
        PR.Audio.play("ui", 0);
      }

      if (this.showStats) {
        /* Tab 已由上方 toggle 处理；这里只响应 ESC/P 直接退出暂停 */
        if (In.pressed("Escape") || In.pressed("KeyP")) {
          this.state = PR.STATE.PLAYING;
          this.showStats = false;
          PR.Audio.play("ui_ok", 0);
        }
        return;
      }

      var items = 3;
      if (In.pressed("ArrowDown") || In.pressed("KeyS")) {
        this.pauseIndex = (this.pauseIndex + 1) % items;
        PR.Audio.play("ui", 0);
      }
      if (In.pressed("ArrowUp") || In.pressed("KeyW")) {
        this.pauseIndex = (this.pauseIndex - 1 + items) % items;
        PR.Audio.play("ui", 0);
      }

      var mx = In.uiX(), my = In.uiY();
      var hov = PR.HUD.pauseHit(mx, my);
      if (hov >= 0 && this.pauseIndex !== hov) {
        this.pauseIndex = hov;
        PR.Audio.play("ui", 0);
      }

      if (In.pressed("Escape") || In.pressed("KeyP")) {
        this.state = PR.STATE.PLAYING;
        PR.Audio.play("ui_ok", 0);
        return;
      }

      /* 鼠标点击只认命中的那一项；点空白不再误触发 */
      var confirm = In.pressed("Enter");
      if (In.mouse.leftPressed && hov >= 0) {
        this.pauseIndex = hov;
        confirm = true;
      }

      if (confirm) {
        PR.Audio.play("ui_ok", 0);
        if (this.pauseIndex === 0) this.state = PR.STATE.PLAYING;
        else if (this.pauseIndex === 1) this.startRun();
        else {
          PR.Router.go("menu");
          PR.Audio.startMusic("menu");
        }
      }
    },

    /* ---------------- 死亡 ---------------- */
    _updateDead: function (dt) {
      PR.Particles.update(dt * 0.5);
      PR.FX.update(dt * 0.5);
      if (this.stateT > 0.9 && (In.pressed("Space") || In.pressed("Enter") || In.mouse.leftPressed)) {
        this.startRun();
      }
      if (In.pressed("Escape")) {
        PR.Router.go("menu");
        PR.Audio.startMusic("menu");
      }
    },

    /* 主线关卡通关 */
    onCampaignClear: function () {
      if (this.state === PR.STATE.VICTORY) return;
      var camp = PR.Save.data.campaign;
      var stage = this.stage || 1;
      if (camp.cleared.indexOf(stage) < 0) camp.cleared.push(stage);
      if (stage >= camp.unlocked && camp.unlocked < this.STAGES.length) camp.unlocked++;
      var reward = 30 + stage * 12;
      PR.Save.addGold(reward);
      PR.Save.data.wins++;
      PR.Save.save();
      if (stage >= 10) PR.Achievements.unlock("campaign10");
      if (stage >= 15) PR.Achievements.unlock("campaign15");
      this.lastReward = reward;
      this.victoryTimer = 2.0;
      this.slowmo(0.3, 1.5);
      PR.Audio.stopMusic();
      PR.Audio.play("victory", 0);
      this.campaignClear = true;
    },

    /* 从胜利结算进入无尽模式 */
    startEndless: function () {
      PR.Waves.endless = true;
      this.state = PR.STATE.PLAYING;
      this.stateT = 0;
      this.victoryTimer = 0;
      this.timeScale = 1;
      this.slowT = 0;
      PR.Waves.state = "intermission";
      PR.Waves.interT = 0.2;
      PR.Audio.startMusic("boss");
      this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + PR.H / 2 - 40, "无尽模式 · 裂隙不再闭合", "#e04ab0");
    },

    /* ---------------- 胜利 ---------------- */
    _updateVictory: function (dt) {
      PR.Particles.update(dt);
      PR.FX.update(dt);
      PR.Arena.update(dt);
      if (this.stateT > 1.2 && (In.pressed("Space") || In.pressed("Enter") || In.mouse.leftPressed)) {
        this.startRun();
      }
      if (In.pressed("KeyE")) this.startEndless();
      if (In.pressed("Escape")) {
        PR.Router.go("menu");
        PR.Audio.startMusic("menu");
      }
    },

    /* ---------------- 画廊 ---------------- */
    _updateGallery: function (dt) {
      /* 列表/翻页由 DOM Router 接管；canvas 继续自动播放当前特效预览 */
      PR.Gallery.update(dt);
      PR.Particles.update(dt);
      PR.FX.update(dt);
    },

    /* ---------------- 帮助 ---------------- */
    _updateHelp: function (dt) {
      /* 帮助内容由 DOM Router 渲染，这里只驱动背景 */
      PR.Particles.update(dt);
      PR.FX.update(dt);
      PR.Arena.update(dt);
    },

    /* ---------------- 主线选关（15 关，蛇形路径节点） ---------------- */
    STAGES: [
      { name: "石厅回响", mul: 1.00 }, { name: "蝠影回廊", mul: 1.12 },
      { name: "枯骨成阵", mul: 1.25 }, { name: "霜牙低语", mul: 1.38 },
      { name: "游魂列队", mul: 1.52 }, { name: "灰烬升腾", mul: 1.66 },
      { name: "毒雾沼泽", mul: 1.82 }, { name: "荆棘王座", mul: 2.00 },
      { name: "雷暴高塔", mul: 2.20 }, { name: "虚空裂隙", mul: 2.42 },
      { name: "深渊回响", mul: 2.66 }, { name: "亡者进军", mul: 2.92 },
      { name: "烬灭之心", mul: 3.20 }, { name: "星陨祭坛", mul: 3.50 },
      { name: "裂隙之主", mul: 3.85 }
    ],

    _updateCampaign: function (dt) {
      /* 选关交互由 DOM Router 接管，这里只驱动背景动画 */
      PR.Particles.update(dt);
      PR.FX.update(dt);
      PR.Arena.update(dt);
    },

    startCampaign: function (stage, weaponId) {
      this.startRun(weaponId || (PR.Save.data.settings.weapon), { mode: "campaign", stage: stage });
      this.state = PR.STATE.PLAYING;
      this.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + 44,
        "主线 第 " + stage + " 关 · " + this.STAGES[stage - 1].name, "#ffe888");
      PR.Save.snapshot();
    },

    /* ---------------- 设置（交互由 DOM Router 接管） ---------------- */
    _updateSettings: function (dt) {
      PR.Particles.update(dt);
      PR.FX.update(dt);
      PR.Arena.update(dt);
    },

    /* ============================================================
       渲染
       ============================================================ */
    render: function (pt) {
      /* 状态兜底：任何一帧的 blend/alpha 残留都在渲染前清掉，杜绝激战时花屏 */
      pt.reset();
      pt.clear("#05050a");
      var ctx = pt.ctx;

      /* 标题 / 帮助 / 选关 / 设置：直接画背景 */
      if (this.state === PR.STATE.TITLE || this.state === PR.STATE.HELP ||
          this.state === PR.STATE.WEAPON ||
          this.state === PR.STATE.CAMPAIGN || this.state === PR.STATE.SETTINGS) {
        PR.Camera.apply(ctx);
        PR.Arena.draw(pt);
        PR.FX.drawBelow(pt);
        PR.Particles.draw(pt);
        PR.FX.drawAbove(pt);
        PR.Camera.restore(ctx);
        return;
      }

      if (this.state === PR.STATE.GALLERY) {
        PR.Gallery.draw(pt);
        PR.Gallery.drawStage(pt);
        return;
      }

      /* 游戏世界 */
      PR.Camera.apply(ctx);

      PR.Arena.draw(pt);
      PR.Player.drawAim(pt);   /* 长按瞄准圈：贴地，不遮挡实体 */
      PR.FX.drawBelow(pt);
      PR.Pickups.draw(pt);
      PR.Enemies.draw(pt);
      PR.Projectiles.draw(pt);
      PR.Player.draw(pt);
      if (PR.Companions) PR.Companions.draw(pt);
      PR.Particles.draw(pt);
      PR.FX.drawAbove(pt);

      /* 动态灯光：火把/岩浆/弹道/爆炸/法杖的光照叠加，收口在相机变换内 */
      PR.Lights.draw(pt, PR.W, PR.H);

      /* 顿帧只冻结世界，不再加全屏闪白（叠加起来就是频闪） */

      PR.Camera.restore(ctx);

      /* 受击/死亡的全屏染色 */
      if (PR.Player.dead) {
        pt.overlay("#3a0008", 0.35);
      }

      if (PR.DEBUG.showHitbox) this._drawDebug(pt);
    },

    _drawDebug: function (pt) {
      var i;
      pt.normal();
      pt.ctx.globalAlpha = 0.8;
      pt.ring(PR.Player.x, PR.Player.y, PR.Player.r, "#00ff00", 1);
      for (i = 0; i < PR.Enemies.list.length; i++) {
        var e = PR.Enemies.list[i];
        pt.ring(e.x, e.y, e.r, "#ff0000", 1);
      }
      for (i = 0; i < PR.Projectiles.pBullets.length; i++) {
        var b = PR.Projectiles.pBullets[i];
        pt.ring(b.x, b.y, b.r, "#ffff00", 1);
      }
      pt.ctx.globalAlpha = 1;
    },

    /* ============================================================
       HUD 渲染（高清层）
       ============================================================ */
    renderHUD: function () {
      var H = PR.HUD;
      H.begin();

      switch (this.state) {
        case PR.STATE.TITLE:
        case PR.STATE.CAMPAIGN:
        case PR.STATE.SETTINGS:
        case PR.STATE.HELP:
        case PR.STATE.GALLERY:
          /* 这五个页面由 DOM Router（src/ui/router.js）渲染，
             canvas 只画背景动画与画廊特效，不再手绘 UI / 手算点击区 */
          break;
        case PR.STATE.PLAYING:
          H.drawGame();
          break;
        case PR.STATE.LEVELUP:
          H.drawGame();
          H.drawLevelUp(this.levelCards);
          break;
        case PR.STATE.SHOP:
          H.drawGame();
          H.drawShop(this.shopOffers, this.shopIndex, this.shopFlash);
          break;
        case PR.STATE.SUMMON:
          H.drawGame();
          H.drawSummon(PR.Summon);
          break;
        case PR.STATE.PAUSED:
          H.drawGame();
          H.drawPause(this.pauseIndex, this.showStats);
          break;
        case PR.STATE.DEAD:
          H.drawGame();
          H.drawGameOver(this.stateT);
          break;
        case PR.STATE.VICTORY:
          H.drawVictory(this.stateT);
          break;
      }

      /* 战斗内遮罩界面（升级/商店/暂停…）会把 drawGame 里画的
         准星盖掉，而系统光标又是隐藏的 → 鼠标"失踪"。
         统一在遮罩之上再补画一次。DOM 页面态由浏览器原生光标负责。 */
      if (this.state !== PR.STATE.PLAYING &&
          this.state !== PR.STATE.TITLE && this.state !== PR.STATE.CAMPAIGN &&
          this.state !== PR.STATE.SETTINGS && this.state !== PR.STATE.HELP &&
          this.state !== PR.STATE.GALLERY) {
        H._drawCursor();
      }
    }
  };

  PR.Game = Game;

})(window.PR);
