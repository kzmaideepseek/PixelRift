/* ============================================================
   save.js — 全局存档：账号资产 + 设置 + 主线进度 + 对局快照
   file:// 下用 localStorage；任何损坏/版本不符都安全回退，
   绝不让存档把启动流程搞崩。
   ============================================================ */
(function (PR) {
  "use strict";

  var Save = {
    KEY: "pixelrift.save",
    VER: 1,
    data: null,
    _lastWrite: 0,

    TYPES: ["slime", "bat", "skeleton", "eye", "ghost", "charger", "bomber", "cynosure", "mirror", "boss"],

    defaults: function () {
      var kills = {};
      for (var i = 0; i < this.TYPES.length; i++) kills[this.TYPES[i]] = 0;
      return {
        ver: this.VER,
        gold: 0,
        level: 1,
        xp: 0,
        killsTotal: 0,
        killsByType: kills,
        deaths: 0, runs: 0, wins: 0,
        best: 0,
        difficulty: 1,
        summonLifetime: 0,
        achievements: {},
        settings: {
          theme: "violet", playerColor: 0, volume: 1, muted: false,
          /* 屏幕震动：默认关闭（高频抖动容易让人眼花） */
          shake: false,
          /* 四个法术的键位（KeyboardEvent.code）；玩家可在设置页改 */
          spells: ["KeyQ", "KeyE", "KeyR", "KeyF"],
          /* 单武器制：开局选定的武器 id（整局不变） */
          weapon: "wand"
        },
        /* 商城永久资产 */
        /* 初始 6 把（三大类各有两把），其余 7 把在商城解锁 */
        ownedWeapons: ["wand", "scatter", "blade", "twin", "staffArcane", "staffFrost", "stormbow"],
        /* 伙伴系统：商城解锁的账号级图纸（局内再用词条成长） */
        companions: { drone: 0, orb: 0 },
        /* 账号永久强化：每级加成在开局时套用 */
        perks: { hp: 0, dmg: 0, spd: 0 },
        campaign: { unlocked: 1, cleared: [] },
        tutorialDone: false,
        run: null
      };
    },

    /* 读档：先填默认值，再合入新档，最后迁移旧键（旧键保留不删） */
    load: function () {
      var d = this.defaults();
      try {
        var raw = localStorage.getItem(this.KEY);
        if (raw) {
          var obj = JSON.parse(raw);
          if (obj && typeof obj === "object" && obj.ver === this.VER) {
            this._merge(d, obj);
          }
        }
      } catch (e) { /* 损坏档：用默认 */ }

      /* 旧键迁移 */
      try {
        var best = parseInt(localStorage.getItem("pixelrift.best") || "0", 10);
        if (best > d.best) d.best = best;
        var diff = parseInt(localStorage.getItem("pixelrift.difficulty") || "-1", 10);
        if (diff >= 0 && diff < PR.DIFFICULTY.length) d.difficulty = diff;
        var sl = parseInt(localStorage.getItem("pixelrift.summon.total") || "0", 10);
        if (!isNaN(sl) && sl > d.summonLifetime) d.summonLifetime = sl;
        var ach = localStorage.getItem("pixelrift.achievements");
        if (ach) {
          var ao = JSON.parse(ach);
          if (ao && typeof ao === "object") {
            for (var k in ao) if (ao.hasOwnProperty(k) && !d.achievements[k]) d.achievements[k] = ao[k];
          }
        }
      } catch (e) { /* 忽略旧键损坏 */ }

      /* 结构兜底：老档缺字段时补齐 */
      if (!d.killsByType || typeof d.killsByType !== "object") d.killsByType = this.defaults().killsByType;
      for (var t = 0; t < this.TYPES.length; t++) {
        if (typeof d.killsByType[this.TYPES[t]] !== "number") d.killsByType[this.TYPES[t]] = 0;
      }
      if (!d.settings || typeof d.settings !== "object") d.settings = this.defaults().settings;
      /* 老档没有震动开关：默认关闭 */
      if (typeof d.settings.shake !== "boolean") d.settings.shake = false;
      /* 老档没有自定义键位：补默认 Q/E/R/F，长度不对也回默认 */
      if (!Array.isArray(d.settings.spells) || d.settings.spells.length !== 4) {
        d.settings.spells = ["KeyQ", "KeyE", "KeyR", "KeyF"];
      }
      if (!d.campaign || typeof d.campaign !== "object") d.campaign = this.defaults().campaign;
      if (!Array.isArray(d.campaign.cleared)) d.campaign.cleared = [];

      /* 老档迁移：6 槽配装 / 模块 → 单武器 */
      var def = this.defaults();
      if (!Array.isArray(d.ownedWeapons) || !d.ownedWeapons.length) {
        d.ownedWeapons = def.ownedWeapons.slice();
      }
      /* 剔除已失效的武器 id（内容更新后老档可能引用已删条目） */
      d.ownedWeapons = d.ownedWeapons.filter(function (id) {
        return !!(id && PR.Weapons.defs[id]);
      });
      /* 老档把 loadout[0] 当作"上次用的枪"，升级成 settings.weapon。
         注意 defaults() 已经写入了默认 weapon，所以必须先看 raw 档里有没有这个字段 */
      var legacyLd = Array.isArray(d.settings.loadout) ? d.settings.loadout : null;
      if (legacyLd && legacyLd[0] && PR.Weapons.defs[legacyLd[0]] && !d.settings.weaponFromSave) {
        d.settings.weapon = legacyLd[0];
      }
      if (!PR.Weapons.defs[d.settings.weapon]) d.settings.weapon = PR.Weapons.DEFAULT;
      /* 已删除的模块系统：字段留着但一律清空，避免脏数据 */
      delete d.settings.loadout;
      delete d.settings.modules;
      delete d.ownedModules;

      /* 伙伴系统：老档没有这张图纸，补 0（不白送也不报错） */
      if (!d.companions || typeof d.companions !== "object") d.companions = { drone: 0, orb: 0 };
      d.companions.drone = Math.max(0, Math.min(3, parseInt(d.companions.drone, 10) || 0));
      d.companions.orb = Math.max(0, Math.min(2, parseInt(d.companions.orb, 10) || 0));

      /* 永久强化：缺项补 0，防止老档 undefined 传染 */
      var perkKeys = ["hp", "dmg", "spd"];
      if (!d.perks || typeof d.perks !== "object") d.perks = { hp: 0, dmg: 0, spd: 0 };
      for (var pi = 0; pi < perkKeys.length; pi++) {
        var pk = perkKeys[pi];
        var pv = parseInt(d.perks[pk], 10);
        d.perks[pk] = (isNaN(pv) || pv < 0) ? 0 : Math.min(10, pv);
      }

      this.data = d;
      return d;
    },

    _merge: function (dst, src) {
      for (var k in src) {
        if (!src.hasOwnProperty(k)) continue;
        var v = src[k];
        if (v && typeof v === "object" && !Array.isArray(v) &&
            dst[k] && typeof dst[k] === "object" && !Array.isArray(dst[k])) {
          this._merge(dst[k], v);
        } else if (v !== undefined && v !== null) {
          dst[k] = v;
        }
      }
    },

    /* 写档（节流由调用方按需决定，这里直接写） */
    save: function () {
      if (!this.data) return;
      try {
        localStorage.setItem(this.KEY, JSON.stringify(this.data));
        this._lastWrite = Date.now();
      } catch (e) { /* 隐私模式 / 配额满：静默 */ }
    },

    reset: function () {
      this.data = this.defaults();
      this.save();
    },

    /* ---------------- 账号资产 ---------------- */
    /* 永久解锁武器：返回 true 表示这次是新解锁 */
    unlockWeapon: function (id) {
      if (!PR.Weapons || !PR.Weapons.defs[id]) return false;
      var arr = this.data.ownedWeapons;
      if (!Array.isArray(arr)) { arr = []; this.data.ownedWeapons = arr; }
      if (arr.indexOf(id) >= 0) return false;
      arr.push(id);
      this.save();
      return true;
    },

    addGold: function (n) {
      this.data.gold += n;
      this.save();
    },

    /* 账号等级：按累计击杀成长，每级给 +1% 伤害（上限 50 级） */
    addKills: function (n, type) {
      var d = this.data;
      d.killsTotal += n;
      if (type && d.killsByType[type] != null) d.killsByType[type] += n;
      var need = this.xpNeeded(d.level);
      d.xp += n;
      while (d.level < 50 && d.xp >= need) {
        d.xp -= need;
        d.level++;
        need = this.xpNeeded(d.level);
      }
    },

    xpNeeded: function (level) {
      return Math.floor(20 * Math.pow(1.18, level - 1));
    },

    /* 全局伤害加成（账号等级） */
    damageMul: function () {
      return 1 + Math.min(50, this.data.level - 1) * 0.01;
    },

    /* ---------------- 对局快照 ----------------
       用户点名"包括当前场上敌人状态"：这里把敌人/石柱/岩浆/
       掉落/升级栈/抽卡保底全部序列化，恢复时按类型重建。 */
    snapshot: function () {
      var g = PR.Game, p = PR.Player;
      if (!g || !p || p.dead) { this.data.run = null; return; }

      var enemies = [];
      for (var i = 0; i < PR.Enemies.list.length; i++) {
        var e = PR.Enemies.list[i];
        if (e.dead) continue;
        enemies.push({
          type: e.type, x: e.x, y: e.y,
          hp: e.hp, maxHp: e.maxHp,
          speed: e.speed, dmg: e.dmg, r: e.r,
          elite: !!e.elite, boss: !!e.boss,
          phase: e.phase || 1, phaseT: e.phaseT || 0,
          attackIdx: e.attackIdx || 0,
          status: {
            burn: e.status.burn || 0, freeze: e.status.freeze || 0,
            poison: e.status.poison || 0, slow: e.status.slow || 0,
            shock: e.status.shock || 0, vulnerable: e.status.vulnerable || 0
          }
        });
      }

      var obstacles = [];
      for (var o = 0; o < PR.Arena.obstacles.length; o++) {
        var ob = PR.Arena.obstacles[o];
        obstacles.push({ x: ob.x, y: ob.y, r: ob.r, hp: ob.hp, maxHp: ob.maxHp, dead: !!ob.dead });
      }
      var hazards = [];
      for (var h = 0; h < PR.Arena.hazards.length; h++) {
        var hz = PR.Arena.hazards[h];
        hazards.push({ x: hz.x, y: hz.y, r: hz.r, dps: hz.dps, tint: hz.tint });
      }
      var pickups = [];
      for (var pi = 0; pi < PR.Pickups.list.length; pi++) {
        var pk = PR.Pickups.list[pi];
        pickups.push({ type: pk.type, x: pk.x, y: pk.y, value: pk.value });
      }

      var stats = {};
      for (var s in p.stats) if (p.stats.hasOwnProperty(s)) stats[s] = p.stats[s];
      var spells = [];
      for (var si = 0; si < p.spells.length; si++) {
        spells.push({ id: p.spells[si].id, t: p.spells[si].t, sealed: p.spells[si].sealed || 0 });
      }
      var owned = {};
      for (var oi in PR.Summon.owned) if (PR.Summon.owned.hasOwnProperty(oi)) owned[oi] = PR.Summon.owned[oi];

      this.data.run = {
        wave: g.wave,
        /* 动态难度状态：读档后敌人强度不跳变 */
        adapt: g._adapt ? { hp: g._adapt.hp, dmg: g._adapt.dmg, ttkMul: g._adapt.ttkMul || 1 } : null,
        ttkSamples: (g._ttkSamples || []).slice(-24),
        power0: g._power0 || 0,
        gold: g.gold, score: g.score, kills: g.kills,
        combo: g.combo, bestCombo: g.bestCombo,
        playTime: g.playTime, nextMilestone: g.nextMilestone,
        difficulty: g.difficulty,
        mode: g.mode || "endless",
        stage: g.stage || 1,
        player: {
          x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp,
          mana: p.mana, maxMana: p.maxMana,
          level: p.level, xp: p.xp, xpNext: p.xpNext,
          weapon: p.weapon, stats: stats, spells: spells,
          dashCd: p.dashCd, sealCd: p.sealCd || 0
        },
        enemies: enemies,
        obstacles: obstacles,
        hazards: hazards,
        pickups: pickups,
        upgrades: PR.Upgrades.stacks,
        summon: {
          owned: owned, draws: PR.Summon.draws,
          lifetime: PR.Summon.lifetime,
          sinceSr: PR.Summon.sinceSr, sinceSsr: PR.Summon.sinceSsr
        },
        companions: PR.Companions ? PR.Companions.snapshot() : null,
        arenaTheme: PR.Arena.theme,
        waveState: PR.Waves.state,
        waveQueue: PR.Waves.queue.slice(0),
        waveSpawnT: PR.Waves.spawnT,
        waveInterT: PR.Waves.interT
      };
      this.save();
      /* 无尽多槽自动存档：快照一落盘，当前槽就同步更新。
         这里不做节流——snapshot 本身已经由波次/30 秒节奏控频。 */
      if (PR.SaveSlots && PR.SaveSlots.sync) PR.SaveSlots.sync();
    },

    hasRun: function () {
      return !!(this.data && this.data.run);
    },

    /* 从快照恢复对局：startRun() 之后调用，按快照覆写所有模块 */
    restore: function (r) {
      if (!r || typeof r !== "object") return;
      var g = PR.Game, p = PR.Player;
      try {
        g.wave = r.wave || 1;
        g.gold = r.gold || 0;
        g.score = r.score || 0;
        g.kills = r.kills || 0;
        g.combo = r.combo || 0;
        g.bestCombo = r.bestCombo || 0;
        g.playTime = r.playTime || 0;
        g.nextMilestone = r.nextMilestone || 25;
        g.difficulty = (typeof r.difficulty === "number") ? r.difficulty : 1;
        /* 动态难度连续：倍率与基准战力原样接上，读档不会突然变简单/变难 */
        g._power0 = r.power0 || g.power();
        g._adapt = r.adapt ? { hp: r.adapt.hp || 1, dmg: r.adapt.dmg || 1, ttkMul: r.adapt.ttkMul || 1 } :
          { hp: 1, dmg: 1, ttkMul: 1 };
        g._ttkSamples = Array.isArray(r.ttkSamples) ? r.ttkSamples.slice(-24) : [];
        g._adaptT = 0;
        g.mode = r.mode || "endless";
        g.stage = r.stage || 1;
        g.startDelay = 0;
        g.state = PR.STATE.PLAYING;
        g.stateT = 0;

        /* 玩家 */
        var sp = r.player || {};
        p.x = sp.x != null ? sp.x : PR.WW / 2;
        p.y = sp.y != null ? sp.y : PR.WH / 2;
        p.hp = sp.hp != null ? sp.hp : p.maxHp;
        p.maxHp = sp.maxHp != null ? sp.maxHp : p.maxHp;
        p.mana = sp.mana != null ? sp.mana : p.maxMana;
        p.maxMana = sp.maxMana != null ? sp.maxMana : p.maxMana;
        p.level = sp.level || 1;
        p.xp = sp.xp || 0;
        p.xpNext = sp.xpNext || 11;
        p.weapon = sp.weapon || "wand";
        p.dashCd = sp.dashCd || 0;
        p.sealCd = sp.sealCd || 0;
        if (sp.stats && typeof sp.stats === "object") {
          for (var sk in sp.stats) if (sp.stats.hasOwnProperty(sk)) p.stats[sk] = sp.stats[sk];
        }
        if (Array.isArray(sp.spells)) {
          for (var si = 0; si < sp.spells.length && si < p.spells.length; si++) {
            p.spells[si].t = sp.spells[si].t || 0;
            p.spells[si].sealed = sp.spells[si].sealed || 0;
          }
        }
        p.dead = false;
        p.hpGhost = p.hp;      /* 读档后血条余像与当前血量对齐，不残留白条 */
        p.slowT = 0;
        PR.Camera.snap(p.x, p.y);

        /* 升级栈 */
        if (r.upgrades && typeof r.upgrades === "object") {
          for (var uk in r.upgrades) {
            if (r.upgrades.hasOwnProperty(uk) && PR.Upgrades.stacks[uk] != null) {
              PR.Upgrades.stacks[uk] = r.upgrades[uk];
            }
          }
        }

        /* 抽卡保底 */
        if (r.summon && typeof r.summon === "object") {
          if (r.summon.owned && typeof r.summon.owned === "object") {
            PR.Summon.owned = {};
            for (var ok in r.summon.owned) if (r.summon.owned.hasOwnProperty(ok)) PR.Summon.owned[ok] = r.summon.owned[ok];
          }
          PR.Summon.draws = r.summon.draws || 0;
          PR.Summon.lifetime = r.summon.lifetime || 0;
          PR.Summon.sinceSr = r.summon.sinceSr || 0;
          PR.Summon.sinceSsr = r.summon.sinceSsr || 0;
        }

        /* 伙伴：僚机轨道位置/开火计时、魔弹在飞的子弹也要原样接上 */
        if (PR.Companions) PR.Companions.restore(r.companions);

        /* 波次调度状态。
           开局延迟期的快照 state="idle"，这种状态恢复后波次导演会永久停摆
           （不刷怪不推进），所以 idle 一律无效 → 强制重启当前波。 */
        var ws = r.waveState;
        if (ws !== "fighting" && ws !== "intermission") {
          PR.Waves.mode = g.mode === "campaign" ? "campaign" : "endless";
          PR.Waves.stage = g.stage || 1;
          PR.Waves.total = g.mode === "campaign" ? 3 : 8;
          PR.Waves.endless = g.mode !== "campaign";
          PR.Waves.start(Math.max(1, g.wave));
        } else {
          PR.Waves.wave = g.wave;
          PR.Waves.state = ws;
          PR.Waves.queue = Array.isArray(r.waveQueue) ? r.waveQueue.slice(0) : [];
          PR.Waves.spawnT = r.waveSpawnT || 0;
          PR.Waves.interT = r.waveInterT || 0;
          PR.Waves.endless = g.mode !== "campaign";
          PR.Waves.mode = g.mode === "campaign" ? "campaign" : "endless";
          PR.Waves.total = g.mode === "campaign" ? 3 : 8;
        }

        /* 竞技场地形 */
        PR.Arena.setTheme(r.arenaTheme || "stone", true);
        if (Array.isArray(r.obstacles)) {
          PR.Arena.obstacles.length = 0;
          for (var oi = 0; oi < r.obstacles.length; oi++) {
            var ob = r.obstacles[oi];
            PR.Arena.obstacles.push({
              x: ob.x, y: ob.y, r: ob.r, hp: ob.hp, maxHp: ob.maxHp || ob.hp,
              pal: PR.Arena.THEMES[PR.Arena.theme].floor, flash: 0, dead: !!ob.dead
            });
          }
        }
        if (Array.isArray(r.hazards)) {
          PR.Arena.hazards.length = 0;
          for (var hi = 0; hi < r.hazards.length; hi++) {
            var hz = r.hazards[hi];
            PR.Arena.hazards.push({ x: hz.x, y: hz.y, r: hz.r, dps: hz.dps, tint: hz.tint });
          }
        }

        /* 敌人：按类型重建（拷贝基础值，不引用 TYPES 对象） */
        PR.Enemies.clear();
        if (Array.isArray(r.enemies)) {
          for (var ei = 0; ei < r.enemies.length; ei++) {
            var sd = r.enemies[ei];
            var e = PR.Enemies.spawn(sd.type, sd.x, sd.y, {
              elite: !!sd.elite, hpMul: (sd.maxHp || 1) / (PR.Enemies.TYPES[sd.type] ? PR.Enemies.TYPES[sd.type].hp : 1)
            });
            if (!e) continue;
            e.hp = sd.hp; e.maxHp = sd.maxHp;
            e.speed = sd.speed || e.speed;
            e.dmg = sd.dmg || e.dmg;
            e.phase = sd.phase || 1;
            e.phaseT = sd.phaseT || 0;
            e.attackIdx = sd.attackIdx || 0;
            e.spawnT = 0;
            if (sd.status) {
              for (var st in sd.status) if (sd.status.hasOwnProperty(st) && e.status[st] != null) e.status[st] = sd.status[st];
            }
          }
        }

        /* 掉落物 */
        PR.Pickups.clear();
        if (Array.isArray(r.pickups)) {
          for (var pi = 0; pi < r.pickups.length; pi++) {
            var pk = r.pickups[pi];
            PR.Pickups.spawn(pk.x, pk.y, pk.type, pk.value);
          }
        }

        PR.Audio.startMusic("battle");
      } catch (e) {
        console.error("[Save.restore] 存档恢复失败，回退新局", e);
        this.data.run = null;
        g.startRun();
      }
    },

    clearRun: function () {
      this.data.run = null;
      this.save();
    },

    /* ---------------- 结算 ---------------- */
    onRunEnd: function (win) {
      var g = PR.Game;
      var d = this.data;
      d.runs++;
      if (win) d.wins++; else d.deaths++;
      this.addKills(g.kills, null);
      /* 局内金币剩余 + 结算奖励折入账号 */
      var reward = Math.round(g.gold * 0.5) + Math.floor(g.score / 100);
      if (win) reward += 30;
      this.addGold(reward);
      if (g.score > d.best) d.best = g.score;
      d.run = null;
      this.save();
      return reward;
    },

    /* 击杀按类型明细（敌人死亡时调用） */
    onKill: function (type) {
      this.addKills(1, type);
    }
  };

  PR.Save = Save;

})(window.PR);
