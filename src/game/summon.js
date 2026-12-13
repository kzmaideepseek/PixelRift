/* ============================================================
   summon.js — 秘典召唤（抽卡）
   波间商店第四格。30 金币一抽，N/R/SR/SSR 四档，
   10 抽保底 SR+、30 抽保底 SSR，重复卡升阶而不是白扣钱。
   抽到的卡立刻作用于本局 Build，不进仓库吃灰。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var S = {
    cost: 30,
    batchCost: 120,   /* 五连打折：原价 150，省 30 */
    batchSize: 5,

    owned: {},
    draws: 0,
    lifetime: 0,      /* 跨局累计抽卡，存 localStorage */
    sinceSr: 0,
    sinceSsr: 0,
    reveal: null,
    batch: null,      /* 五连时记录本次所有档位 */
    setComplete: false,
    t: 0,

    RARITY: {
      N:   { name: "普通", color: "#a8b4c8", glow: "#d8e4f0", fx: "pickups/loot-beam",  sfx: "pickup" },
      R:   { name: "稀有", color: "#4a9cf0", glow: "#9ad4ff", fx: "arcane/rune-circle", sfx: "ui_ok" },
      SR:  { name: "史诗", color: "#c464f0", glow: "#e8b0ff", fx: "holy/sunburst",     sfx: "levelup" },
      SSR: { name: "传说", color: "#f0b830", glow: "#fff0a0", fx: "explosions/nuke",   sfx: "victory" }
    },

    /* 卡池：apply 每抽都会执行一次，所以重复卡就是升阶 */
    POOL: [
      /* ---- N ---- */
      { id: "sharp",    rarity: "N", name: "锋刃刻印",   desc: "伤害 +8%",
        apply: function (p) { p.stats.damage += 0.08; } },
      { id: "quick",    rarity: "N", name: "疾行靴",     desc: "移速 +6%",
        apply: function (p) { p.stats.moveSpeed += 0.06; } },
      { id: "focus",    rarity: "N", name: "专注水晶",   desc: "法术强度 +7%",
        apply: function (p) { p.stats.spellPower += 0.07; } },
      { id: "vigor",    rarity: "N", name: "活力之血",   desc: "生命上限 +8，并回复 8",
        apply: function (p) { p.maxHp += 8; p.heal(8); } },
      { id: "channel",  rarity: "N", name: "导魔环",     desc: "法力上限 +8，回蓝 +0.8/s",
        apply: function (p) { p.maxMana += 8; p.manaRegen += 0.8; p.mana = p.maxMana; } },

      /* ---- R ---- */
      { id: "edge",     rarity: "R", name: "致命棱角",   desc: "暴击率 +5%",
        apply: function (p) { p.stats.crit += 0.05; } },
      { id: "rapid",    rarity: "R", name: "疾风弦",     desc: "攻速 +10%",
        apply: function (p) { p.stats.atkSpeed += 0.10; } },
      { id: "siphon",   rarity: "R", name: "汲血符文",   desc: "吸血 +3.5%",
        apply: function (p) { p.stats.lifesteal += 0.035; } },
      { id: "thornmail",rarity: "R", name: "荆棘外袍",   desc: "反伤 +4",
        apply: function (p) { p.stats.thorns += 4; } },
      { id: "greed",    rarity: "R", name: "贪婪之瞳",   desc: "经验获取 +15%",
        apply: function (p) { p.stats.xpGain += 0.15; } },
      /* ---- 伙伴卡：强化类带 gate，没获得魔弹/僚机时根本抽不到 ---- */
      { id: "dronePact", rarity: "R", name: "僚机图纸",   desc: "召唤一架自动攻击的僚机",
        gate: function () { return PR.Companions && PR.Companions.droneCount() < 6; },
        apply: function () { PR.Companions.addDrone(); } },
      { id: "droneTune", rarity: "R", name: "僚机校准",   desc: "僚机伤害 +45%，射速 +10%",
        gate: function () { return PR.Companions && PR.Companions.droneCount() > 0; },
        apply: function () { PR.Companions.powerDrone(); } },
      { id: "orbTune",   rarity: "R", name: "魔弹超频",   desc: "魔弹数量 +1、伤害 +30%",
        gate: function () { return PR.Companions && PR.Companions.hasOrb(); },
        apply: function () { PR.Companions.powerOrb(); } },

      /* ---- SR ---- */
      { id: "split",    rarity: "SR", name: "分裂棱镜",  desc: "普攻额外 +1 发",
        apply: function (p) { p.stats.multishot += 1; } },
      { id: "piercer",  rarity: "SR", name: "贯穿之矛",  desc: "子弹穿透 +1 个敌人",
        apply: function (p) { p.stats.pierce += 1; } },
      { id: "archmage", rarity: "SR", name: "大魔导核心",desc: "法术强度 +22%",
        apply: function (p) { p.stats.spellPower += 0.22; } },
      { id: "phoenix",  rarity: "SR", name: "不死鸟羽",  desc: "生命上限 +18，回复 18，反伤 +3",
        apply: function (p) { p.maxHp += 18; p.heal(18); p.stats.thorns += 3; } },
      { id: "orbPact",  rarity: "SR", name: "魔弹核心",   desc: "获得魔弹：周期性召唤自动追踪炮弹",
        gate: function () { return PR.Companions && !PR.Companions.hasOrb(); },
        apply: function () { PR.Companions.addOrb(); } },
      { id: "syncArray",rarity: "SR", name: "协同矩阵",   desc: "伙伴伤害 +20%，自身属性小幅提升",
        gate: function () { return PR.Companions && PR.Companions.hasCompanion(); },
        apply: function (p) { PR.Companions.powerSync(); p.stats.damage += 0.04; p.stats.atkSpeed += 0.04; } },

      /* ---- SSR ---- */
      { id: "riftHeart",rarity: "SSR", name: "裂隙之心", desc: "伤害 +30%，攻速 +15%",
        apply: function (p) { p.stats.damage += 0.30; p.stats.atkSpeed += 0.15; } },
      { id: "stormCrown",rarity:"SSR", name: "雷神冠冕", desc: "连锁 +2 跳，冷却 ×0.88",
        apply: function (p) { p.stats.chainBonus += 2; p.stats.cdr *= 0.88; } },
      { id: "immortal", rarity: "SSR", name: "不朽壁垒", desc: "生命上限 +35，回复 35，吸血 +6%",
        apply: function (p) { p.maxHp += 35; p.heal(35); p.stats.lifesteal += 0.06; } }
    ],

    reset: function () {
      /* 每局把价格复位；之后由 Game.openShop 按波次/威胁重新定价 */
      this.cost = 30;
      this.batchCost = 120;
      try {
        this.lifetime = parseInt(localStorage.getItem("pixelrift.summon.total") || "0", 10) || 0;
      } catch (e) { this.lifetime = 0; }
      this.owned = {};
      this.draws = 0;
      this.sinceSr = 0;
      this.sinceSsr = 0;
      this.reveal = null;
      this.batch = null;
      this.setComplete = false;
      this.t = 0;
    },

    /* 距离保底还剩几抽 */
    toSr: function () { return Math.max(0, 10 - this.sinceSr); },
    toSsr: function () { return Math.max(0, 30 - this.sinceSsr); },

    _rollRarity: function () {
      var forcedSsr = this.sinceSsr >= 29;
      this._lastWasPity = forcedSsr;
      var forcedSr = !forcedSsr && this.sinceSr >= 9;
      var r = M.rand();
      var tier;

      if (forcedSsr) tier = "SSR";
      else if (forcedSr) tier = r < 0.25 ? "SSR" : "SR";
      else if (r < 0.03) tier = "SSR";
      else if (r < 0.15) tier = "SR";
      else if (r < 0.45) tier = "R";
      else tier = "N";

      if (tier === "SSR") { this.sinceSsr = 0; this.sinceSr = 0; }
      else if (tier === "SR") { this.sinceSsr++; this.sinceSr = 0; }
      else { this.sinceSsr++; this.sinceSr++; }
      return tier;
    },

    _feedback: function (tier) {
      var p = PR.Player;
      var info = this.RARITY[tier];
      PR.FX.play(info.fx, p.x, p.y, { r: 26, scale: tier === "SSR" ? 1.5 : 1 });
      PR.Audio.play(info.sfx, 0);
      if (tier === "SR" || tier === "SSR") {
        PR.Camera.shake(tier === "SSR" ? 0.7 : 0.3);
        PR.Camera.punchIn(tier === "SSR" ? 0.03 : 0.015);
      }
      if (tier === "SSR") {
        PR.FX.play("explosions/firework-burst" in PR.FX.table ? "explosions/firework-burst" : "holy/sunburst", p.x, p.y - 20, {});
        PR.Game.floatText(p.x, p.y - 30, "传说秘典！", info.color);
      }
    },

    /* SSR 图鉴：集齐三张给一次明确的 Build 跃迁 */
    SSR_IDS: ["riftHeart", "stormCrown", "immortal"],

    ssrProgress: function () {
      var n = 0;
      for (var i = 0; i < this.SSR_IDS.length; i++) {
        if (this.owned[this.SSR_IDS[i]]) n++;
      }
      return n;
    },

    _checkSet: function () {
      if (this.setComplete) return;
      if (this.ssrProgress() < this.SSR_IDS.length) return;
      this.setComplete = true;
      PR.Player.stats.damage *= 1.25;
      PR.FX.play("holy/holy-pillar", PR.Player.x, PR.Player.y, {});
      PR.FX.play("explosions/plasma-explosion", PR.Player.x, PR.Player.y, {});
      PR.Audio.play("victory", 0);
      PR.Camera.shake(0.8);
      PR.Game.floatText(PR.Player.x, PR.Player.y - 34, "套装 · 裂隙主宰！伤害 +25%", "#ffd45e");
    },

    /* 花金币抽一张。成功返回 reveal 对象，钱不够返回 null */
    draw: function (quiet) {
      if (!PR.Game || PR.Game.gold < this.cost) return null;

      PR.Game.gold -= this.cost;
      this.draws++;
      this.lifetime++;
      try { localStorage.setItem("pixelrift.summon.total", String(this.lifetime)); } catch (e) { /* 隐私模式下忽略 */ }

      var tier = this._rollRarity();
      var pool = [];
      var i;
      for (i = 0; i < this.POOL.length; i++) {
        var card = this.POOL[i];
        if (card.rarity !== tier) continue;
        if (card.gate && !card.gate()) continue;   /* 没获得魔弹就抽不到魔弹强化 */
        pool.push(card);
      }
      /* 保底档位恰好没有可用卡（例如所有 R 伙伴卡都被 gate 挡掉）时，
         退回同档无门槛卡；再不行退回全池，绝不空手让 M.pick 拿到 undefined。 */
      if (!pool.length) {
        for (i = 0; i < this.POOL.length; i++) {
          if (this.POOL[i].rarity === tier && !this.POOL[i].gate) pool.push(this.POOL[i]);
        }
      }
      if (!pool.length) pool = this.POOL.slice();
      var def = M.pick(pool);
      var lv = (this.owned[def.id] || 0) + 1;
      this.owned[def.id] = lv;

      def.apply(PR.Player, lv);
      PR.Achievements.unlock("collector");
      if (tier === "SSR") {
        PR.Achievements.unlock("lucky");
        if (this._lastWasPity) PR.Achievements.unlock("pityKing");
      }
      this._checkSet();
      if (!quiet) this._feedback(tier);

      this.reveal = {
        def: def,
        rarity: tier,
        lv: lv,
        total: this.draws
      };
      this.t = 0;
      this.batch = null;
      return this.reveal;
    },

    /* 五连：折扣由这里统一结算，每张仍走 draw() 的扣费与保底逻辑 */
    drawMany: function () {
      if (!PR.Game || PR.Game.gold < this.batchCost) return null;

      PR.Game.gold -= this.batchCost;
      var list = [];
      for (var i = 0; i < this.batchSize; i++) {
        /* 回补单抽价，让 draw() 的余额检查通过；净扣费仍是 120 */
        PR.Game.gold += this.cost;
        var r = this.draw(true);
        if (!r) break;
        list.push(r);
      }
      if (!list.length) return null;

      /* 展示最稀有的一张，其余在下方汇总 */
      var order = { N: 0, R: 1, SR: 2, SSR: 3 };
      var best = list[0];
      for (var k = 1; k < list.length; k++) {
        if (order[list[k].rarity] > order[best.rarity]) best = list[k];
      }
      this.reveal = best;
      this.batch = list;
      this.t = 0;
      /* 五连只给最高档位一次演出，不然五个音源同时炸会糊成噪点 */
      this._feedback(best.rarity);
      return list;
    },

    /* 本次五连各档位数量 */
    batchSummary: function () {
      if (!this.batch) return "";
      var n = { N: 0, R: 0, SR: 0, SSR: 0 };
      for (var i = 0; i < this.batch.length; i++) n[this.batch[i].rarity]++;
      var out = [];
      if (n.SSR) out.push("SSR×" + n.SSR);
      if (n.SR) out.push("SR×" + n.SR);
      if (n.R) out.push("R×" + n.R);
      if (n.N) out.push("N×" + n.N);
      return out.join("  ");
    },

    count: function () {
      var n = 0;
      for (var k in this.owned) if (Object.prototype.hasOwnProperty.call(this.owned, k)) n += this.owned[k];
      return n;
    }
  };

  PR.Summon = S;

})(window.PR);
