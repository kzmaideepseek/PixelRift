/* ============================================================
   achievements.js — 跨局成就系统（30 项）
   解锁状态存 localStorage，标题界面显示进度，达成时弹金色横幅。
   成就提供"关掉再回来也在变强"的长期钩子，与单局 Build 解耦。
   cat 分类供荣誉墙分页：battle / collect / grow / challenge
   ============================================================ */
(function (PR) {
  "use strict";

  var KEY = "pixelrift.achievements";

  var DEFS = [
    /* ---- 战斗 ---- */
    { id: "firstBlood",    name: "第一滴血",   cat: "battle", rarity: 0, desc: "击杀第一只敌人" },
    { id: "combo10",       name: "连锁反应",   cat: "battle", rarity: 0, desc: "达成 10 连击" },
    { id: "combo25",       name: "风暴连线",   cat: "battle", rarity: 1, desc: "达成 25 连击" },
    { id: "combo50",       name: "不间断火力", cat: "battle", rarity: 2, desc: "达成 50 连击" },
    { id: "combo75",       name: "杀戮协奏",   cat: "battle", rarity: 2, desc: "达成 75 连击" },
    { id: "elementalist",  name: "元素使",     cat: "battle", rarity: 0, desc: "触发一次元素反应" },
    { id: "eliteHunter",   name: "精英猎手",   cat: "battle", rarity: 0, desc: "击杀一只精英怪" },
    { id: "slayer",        name: "百人斩",     cat: "battle", rarity: 1, desc: "单局击杀 100 只敌人" },
    { id: "century",       name: "屠戮无穷",   cat: "battle", rarity: 2, desc: "单局击杀 300 只敌人" },
    { id: "flameLord",     name: "烈焰领主",   cat: "battle", rarity: 1, desc: "单局用焰流喷射器击杀 50 只敌人" },
    { id: "bossBane",      name: "屠龙者",     cat: "battle", rarity: 1, desc: "单次 Boss 战未受伤害" },
    { id: "droneBuddy",    name: "我的僚机",   cat: "battle", rarity: 1, desc: "获得第一架自动攻击的僚机" },
    { id: "orbMaster",     name: "弹幕环绕",   cat: "battle", rarity: 2, desc: "获得魔弹能力" },
    { id: "companionArmy", name: "一人军团",   cat: "battle", rarity: 2, desc: "同时拥有僚机与魔弹" },

    /* ---- 收集 ---- */
    { id: "collector",     name: "秘典收藏家", cat: "collect", rarity: 0, desc: "抽到第一张秘典" },
    { id: "lucky",         name: "欧皇附体",   cat: "collect", rarity: 1, desc: "抽到一张 SSR" },
    { id: "pityKing",      name: "非酋逆袭",   cat: "collect", rarity: 1, desc: "吃满 30 抽保底拿到 SSR" },
    { id: "merchant",      name: "黑心交易",   cat: "collect", rarity: 0, desc: "在裂隙商人处买下一件货" },
    { id: "armer",         name: "军火商",     cat: "collect", rarity: 1, desc: "永久解锁全部 8 把武器" },
    { id: "modCollector",  name: "改装大师",   cat: "collect", rarity: 2, desc: "永久解锁全部 14 个扩展模块" },
    { id: "summon30",      name: "抽卡常客",   cat: "collect", rarity: 1, desc: "累计抽卡 30 次" },

    /* ---- 成长 ---- */
    { id: "level20",       name: "渐入佳境",   cat: "grow", rarity: 0, desc: "单局达到 20 级" },
    { id: "level30",       name: "秘术宗师",   cat: "grow", rarity: 2, desc: "单局达到 30 级" },
    { id: "rich",          name: "腰缠万贯",   cat: "grow", rarity: 1, desc: "单局持有 500 金币" },
    { id: "fullGear",      name: "全副武装",   cat: "grow", rarity: 1, desc: "6 个槽位全部装上模块" },
    { id: "revived",       name: "涅槃重生",   cat: "grow", rarity: 1, desc: "用凤凰之羽从死亡中复活" },
    { id: "stimFury",      name: "兴奋剂战士", cat: "grow", rarity: 1, desc: "在激素狂暴期间击杀 20 只敌人" },
    { id: "shieldWall",    name: "铜墙铁壁",   cat: "grow", rarity: 1, desc: "单次护盾吸收 100 点伤害" },
    { id: "level40",       name: "超凡入圣",   cat: "grow", rarity: 2, desc: "单局达到 40 级" },
    { id: "gold1000",      name: "富甲一方",   cat: "grow", rarity: 1, desc: "账号金币累计达到 1,000" },

    /* ---- 挑战 ---- */
    { id: "riftSlayer",    name: "裂隙终结者", cat: "challenge", rarity: 1, desc: "击败裂隙之主（通关 8 波）" },
    { id: "campaign10",    name: "一线通关",   cat: "challenge", rarity: 1, desc: "通关主线第 10 关" },
    { id: "campaign15",    name: "裂隙之主",   cat: "challenge", rarity: 2, desc: "通关主线第 15 关" },
    { id: "endless10",     name: "无尽之下",   cat: "challenge", rarity: 1, desc: "无尽模式抵达第 10 波" },
    { id: "endless20",     name: "深渊行者",   cat: "challenge", rarity: 2, desc: "无尽模式抵达第 20 波" },
    { id: "wins10",        name: "常胜将军",   cat: "challenge", rarity: 1, desc: "累计通关 10 次" },
    { id: "campaignAll",   name: "裂隙巡礼",   cat: "challenge", rarity: 2, desc: "通关全部 15 个主线关卡" },
    { id: "saveKeeper",    name: "时光保管员", cat: "challenge", rarity: 1, desc: "同时保存 3 个无尽存档槽" },
    { id: "hardWin",       name: "硬核征服者", cat: "challenge", rarity: 2, desc: "硬核难度通关" },
    { id: "allAchievements", name: "完美主义", cat: "challenge", rarity: 2, desc: "解锁其余全部成就" },

    /* ---- 击杀数（累计，跨局） ---- */
    { id: "kill100",     name: "初露锋芒",   cat: "kill", rarity: 0, desc: "累计击杀 100 只敌人" },
    { id: "kill500",     name: "小有斩获",   cat: "kill", rarity: 0, desc: "累计击杀 500 只敌人" },
    { id: "kill1000",    name: "千人斩",     cat: "kill", rarity: 0, desc: "累计击杀 1,000 只敌人" },
    { id: "kill3000",    name: "血流成河",   cat: "kill", rarity: 1, desc: "累计击杀 3,000 只敌人" },
    { id: "kill5000",    name: "尸横遍野",   cat: "kill", rarity: 1, desc: "累计击杀 5,000 只敌人" },
    { id: "kill10000",   name: "万夫莫敌",   cat: "kill", rarity: 1, desc: "累计击杀 10,000 只敌人" },
    { id: "kill30000",   name: "屠戮之刃",   cat: "kill", rarity: 1, desc: "累计击杀 30,000 只敌人" },
    { id: "kill50000",   name: "白骨之路",   cat: "kill", rarity: 1, desc: "累计击杀 50,000 只敌人" },
    { id: "kill100000",  name: "十万亡魂",   cat: "kill", rarity: 2, desc: "累计击杀 100,000 只敌人" },
    { id: "kill300000",  name: "天灾",       cat: "kill", rarity: 2, desc: "累计击杀 300,000 只敌人" },
    { id: "kill500000",  name: "永夜收割",   cat: "kill", rarity: 2, desc: "累计击杀 500,000 只敌人" },
    { id: "kill1000000", name: "百万屠夫",   cat: "kill", rarity: 2, desc: "累计击杀 1,000,000 只敌人" },
    { id: "kill3000000", name: "寂灭",       cat: "kill", rarity: 2, desc: "累计击杀 3,000,000 只敌人" },
    { id: "kill5000000", name: "虚无吞噬",   cat: "kill", rarity: 2, desc: "累计击杀 5,000,000 只敌人" },
    { id: "kill10000000", name: "千万寂灭",  cat: "kill", rarity: 2, desc: "累计击杀 10,000,000 只敌人" }
  ];

  var A = {
    defs: DEFS,
    unlocked: {},

    init: function () {
      try {
        var raw = localStorage.getItem(KEY);
        if (raw) {
          var data = JSON.parse(raw);
          if (data && typeof data === "object") this.unlocked = data;
        }
      } catch (e) { this.unlocked = {}; }
      /* 结构兜底：老档脏数据不能让荣誉墙崩 */
      for (var k in this.unlocked) {
        if (typeof this.unlocked[k] !== "number" || !this.hasDef(k)) delete this.unlocked[k];
      }
    },

    save: function () {
      try { localStorage.setItem(KEY, JSON.stringify(this.unlocked)); } catch (e) { /* 隐私模式忽略 */ }
    },

    has: function (id) { return !!this.unlocked[id]; },

    hasDef: function (id) {
      for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) return true;
      return false;
    },

    info: function (id) {
      for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) return DEFS[i];
      return null;
    },

    count: function () {
      var n = 0;
      for (var i = 0; i < DEFS.length; i++) if (this.unlocked[DEFS[i].id]) n++;
      return n;
    },

    byCat: function (cat) {
      var out = [];
      for (var i = 0; i < DEFS.length; i++) {
        if (cat === "all" || DEFS[i].cat === cat) out.push(DEFS[i]);
      }
      return out;
    },

    /* 解锁一个成就。已解锁返回 false。达成时弹横幅 + 音效。 */
    unlock: function (id) {
      if (this.unlocked[id]) return false;
      var def = null;
      for (var i = 0; i < DEFS.length; i++) if (DEFS[i].id === id) { def = DEFS[i]; break; }
      if (!def) return false;

      /* 完美主义不能自己解自己：必须其余全部成就都亮 */
      if (id === "allAchievements") {
        for (var j = 0; j < DEFS.length; j++) {
          if (DEFS[j].id !== id && !this.unlocked[DEFS[j].id]) return false;
        }
      }

      this.unlocked[id] = Date.now();
      this.save();

      if (PR.Game) {
        PR.Game.achievement = {
          text: "成就解锁 · " + def.name,
          sub: def.desc,
          t: 0,
          life: 3.0
        };
        PR.Audio.play("levelup", 0);
      }

      /* 连锁：最后一块拼图落下时自动点亮完美主义 */
      if (id !== "allAchievements") this.checkMeta();
      return true;
    },

    checkMeta: function () { this.unlock("allAchievements"); },

    /* 击杀数阶梯：100 → 1,000 万，跨局累计 */
    KILL_TIERS: [
      [100, "kill100"], [500, "kill500"], [1000, "kill1000"], [3000, "kill3000"],
      [5000, "kill5000"], [10000, "kill10000"], [30000, "kill30000"], [50000, "kill50000"],
      [100000, "kill100000"], [300000, "kill300000"], [500000, "kill500000"],
      [1000000, "kill1000000"], [3000000, "kill3000000"], [5000000, "kill5000000"],
      [10000000, "kill10000000"]
    ],

    checkKills: function (n) {
      n = n || 0;
      for (var i = 0; i < this.KILL_TIERS.length; i++) {
        if (n < this.KILL_TIERS[i][0]) break;
        this.unlock(this.KILL_TIERS[i][1]);
      }
    },

    /* 按存档做一次统一条件检查（击杀/金币/通关/主线/抽卡/等级/波次） */
    checkSaves: function (d, p) {
      if (!d) return;
      this.checkKills(d.killsTotal || 0);
      if ((d.gold || 0) >= 1000) this.unlock("gold1000");
      if ((d.wins || 0) >= 10) this.unlock("wins10");
      if (d.campaign && (d.campaign.cleared || []).length >= 15) this.unlock("campaignAll");
      if (PR.Summon && PR.Summon.lifetime >= 30) this.unlock("summon30");
      if (p && p.level >= 40) this.unlock("level40");
      if (PR.Game && PR.Game.mode === "endless" && PR.Game.wave >= 20) this.unlock("endless20");
    }
  };

  PR.Achievements = A;

})(window.PR);
