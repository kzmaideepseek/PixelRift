/* ============================================================
   upgrades.js — 升级词条（Roguelite 三选一）
   每个词条只改 Player.stats 里已有的字段，保证数值链路单一。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var U = {
    pool: [],
    stacks: {},

    reset: function () {
      this.stacks = {};
      for (var i = 0; i < this.pool.length; i++) this.stacks[this.pool[i].id] = 0;
    },

    /* 词条定义 */
    def: function (o) { this.pool.push(o); return o; },

    build: function () {
      this.pool.length = 0;

      this.def({
        id: "might", name: "力量灌注", tag: "通用", rarity: 0, max: 6,
        desc: "所有伤害 +15%",
        apply: function (s) { s.damage *= 1.15; }
      });

      this.def({
        id: "haste", name: "急速咏唱", tag: "攻击", rarity: 0, max: 6,
        desc: "普攻速度 +18%",
        apply: function (s) { s.atkSpeed *= 1.18; }
      });

      this.def({
        id: "spell", name: "秘能共鸣", tag: "法术", rarity: 1, max: 6,
        desc: "法术强度 +20%",
        apply: function (s) { s.spellPower *= 1.20; }
      });

      this.def({
        id: "crit", name: "致命洞察", tag: "暴击", rarity: 1, max: 5,
        desc: "暴击率 +8%",
        apply: function (s) { s.crit += 0.08; }
      });

      this.def({
        id: "critdmg", name: "弱点洞悉", tag: "暴击", rarity: 2, max: 3,
        desc: "暴击伤害 +50%",
        apply: function (s) { s.critMul += 0.5; }
      });

      this.def({
        id: "boots", name: "疾风之靴", tag: "移动", rarity: 0, max: 5,
        desc: "移动速度 +12%",
        apply: function (s) { s.moveSpeed *= 1.12; }
      });

      this.def({
        id: "vitality", name: "生命结晶", tag: "生存", rarity: 0, max: 6,
        desc: "最大生命 +22，并立即治疗",
        apply: function (s, p) {
          p.maxHp += 22;
          p.hp = Math.min(p.maxHp, p.hp + 22);
        }
      });

      this.def({
        id: "mana", name: "法力之泉", tag: "资源", rarity: 0, max: 5,
        desc: "最大法力 +20，回复 +35%",
        apply: function (s, p) {
          p.maxMana += 20;
          p.mana = p.maxMana;
          s.manaRegenMul *= 1.35;
        }
      });

      this.def({
        id: "leech", name: "嗜血术", tag: "生存", rarity: 1, max: 4,
        desc: "造成伤害的 7% 转化为生命",
        apply: function (s) { s.lifesteal += 0.07; }
      });

      this.def({
        id: "multishot", name: "三重奏", tag: "攻击", rarity: 2, max: 2,
        desc: "普攻额外发射 1 枚飞弹",
        apply: function (s) { s.multishot += 1; }
      });

      this.def({
        id: "pierce", name: "穿透符文", tag: "攻击", rarity: 1, max: 3,
        desc: "飞弹可额外穿透 1 个敌人",
        apply: function (s) { s.pierce += 1; }
      });

      this.def({
        id: "cdr", name: "迅捷施法", tag: "法术", rarity: 1, max: 5,
        desc: "法术冷却 -12%",
        apply: function (s) { s.cdr *= 0.88; }
      });

      this.def({
        id: "magnet", name: "引力场", tag: "资源", rarity: 0, max: 3,
        desc: "拾取范围 +60%",
        apply: function (s) { s.magnet *= 1.6; }
      });

      this.def({
        id: "wisdom", name: "博学", tag: "资源", rarity: 0, max: 4,
        desc: "经验获取 +25%",
        apply: function (s) { s.xpGain *= 1.25; }
      });

      this.def({
        id: "chain", name: "雷霆延伸", tag: "法术", rarity: 2, max: 3,
        desc: "连锁闪电额外弹跳 1 次",
        apply: function (s) { s.chainBonus += 1; }
      });

      this.def({
        id: "ember", name: "余烬不熄", tag: "元素", rarity: 1, max: 4,
        desc: "燃烧伤害 +60%",
        apply: function (s) { s.burn *= 1.6; }
      });

      this.def({
        id: "dash", name: "虚空步", tag: "移动", rarity: 1, max: 3,
        desc: "冲刺冷却 -25%",
        apply: function (s) { s.dashCdMul *= 0.75; }
      });

      this.def({
        id: "toxic", name: "腐蚀之触", tag: "元素", rarity: 1, max: 3,
        desc: "攻击有 25% 概率使敌人中毒",
        apply: function (s) { s.toxic += 0.25; }
      });

      this.def({
        id: "thorns", name: "荆棘护甲", tag: "生存", rarity: 1, max: 4,
        desc: "被近身攻击时反伤 8 点",
        apply: function (s) { s.thorns += 8; }
      });

      /* ---- 后加入的四条：把已有数值链路串得更狠 ---- */
      this.def({
        id: "bloodpact", name: "血契", tag: "生存", rarity: 2, max: 3,
        desc: "吸血 +5%，每次击杀回复 3 点生命",
        apply: function (s) { s.lifesteal += 0.05; s.killHeal += 3; }
      });
      this.def({
        id: "overkill", name: "暴虐", tag: "暴击", rarity: 2, max: 3,
        desc: "暴击率 +4%，暴击伤害 +40%",
        apply: function (s) { s.crit += 0.04; s.critMul += 0.40; }
      });
      this.def({
        id: "voidcd", name: "虚空回响", tag: "法术", rarity: 1, max: 4,
        desc: "法术冷却 -10%，法力回复 +20%",
        apply: function (s) { s.cdr *= 0.90; s.manaRegenMul *= 1.20; }
      });
      this.def({
        id: "gravity", name: "引力井", tag: "资源", rarity: 1, max: 3,
        desc: "拾取范围 +45%，经验 +12%",
        apply: function (s) { s.magnet *= 1.45; s.xpGain *= 1.12; }
      });

      /* ---- 武器淬炼：本局武器等级（只影响手里这把） ---- */
      this.def({
        id: "weaponLv", name: "武器淬炼", tag: "武器", rarity: 1, max: 11,
        desc: "本局武器等级 +1（伤害/攻速/弹数成长）",
        apply: function (s, p) { p.weaponLevelUp(); }
      });

      /* ---- 三大类专属：只在手持对应类型时出现 ---- */
      this.def({
        id: "gunFocus", name: "枪械专精", tag: "枪械", rarity: 1, max: 4, cat: "gun",
        desc: "持枪时：普攻速度 +12%，弹速 +10%",
        apply: function (s) { s.atkSpeed *= 1.12; }
      });
      this.def({
        id: "bladeFocus", name: "刃之精通", tag: "刀剑", rarity: 1, max: 4, cat: "blade",
        desc: "持刀剑时：伤害 +16%，移速 +6%",
        apply: function (s) { s.damage *= 1.16; s.moveSpeed *= 1.06; }
      });
      this.def({
        id: "staffFocus", name: "元素共鸣", tag: "法杖", rarity: 1, max: 4, cat: "staff",
        desc: "持法杖时：伤害 +12%，法术强度 +15%",
        apply: function (s) { s.damage *= 1.12; s.spellPower *= 1.15; }
      });

      /* ---- v6 伙伴系统：gate 决定这张卡此刻能不能出现在奖励里 ----
         魔弹强化卡在"还没获得魔弹"时绝不出现在三选一/抽卡池里，
         避免出现"强化了你没有的东西"这种废卡。 */
      this.def({
        id: "drone", name: "僚机协议", tag: "伙伴", rarity: 1, max: 3,
        desc: "召唤一架自动锁敌开火的悬浮僚机",
        gate: function () { return PR.Companions && PR.Companions.droneCount() < 6; },
        apply: function () { PR.Companions.addDrone(); }
      });
      this.def({
        id: "dronePower", name: "僚机增幅", tag: "伙伴", rarity: 1, max: 4,
        desc: "僚机伤害 +45%，射击间隔 -10%",
        gate: function () { return PR.Companions && PR.Companions.droneCount() > 0; },
        apply: function () { PR.Companions.powerDrone(); }
      });
      this.def({
        id: "orb", name: "魔弹契约", tag: "伙伴", rarity: 2, max: 1,
        desc: "获得魔弹：每隔一段时间召唤环绕炮弹，自动追敌爆炸",
        gate: function () { return PR.Companions && !PR.Companions.hasOrb(); },
        apply: function () { PR.Companions.addOrb(); }
      });
      this.def({
        id: "orbPower", name: "魔弹超载", tag: "伙伴", rarity: 1, max: 5,
        desc: "魔弹数量/伤害提升，召唤间隔 -0.28 秒",
        gate: function () { return PR.Companions && PR.Companions.hasOrb(); },
        apply: function () { PR.Companions.powerOrb(); }
      });
      this.def({
        id: "sync", name: "协同阵列", tag: "伙伴", rarity: 2, max: 2,
        desc: "僚机与魔弹伤害 +20%，并强化自身属性",
        gate: function () { return PR.Companions && PR.Companions.hasCompanion(); },
        apply: function (s) { PR.Companions.powerSync(); s.damage *= 1.04; s.atkSpeed *= 1.04; }
      });
    },

    /* 随机抽 count 个可选词条（排除已满级） */
    roll: function (count) {
      var avail = [];
      /* 当前武器的类别（无武器时按枪处理）；类型专属卡只对同类武器开放，
         这样抽卡永远不会出现"强化你手上根本没有的武器"的选项 */
      var wcat = (PR.Player && PR.Player.weapon) ? PR.Weapons.get(PR.Player.weapon).cat : "gun";
      for (var i = 0; i < this.pool.length; i++) {
        var u = this.pool[i];
        if (u.cat && u.cat !== wcat) continue;
        if (u.gate && !u.gate()) continue;   /* 伙伴卡：没解锁就不该出现在奖励里 */
        if ((this.stacks[u.id] || 0) < u.max) avail.push(u);
      }
      if (avail.length === 0) return [];
      M.shuffle(avail);
      var out = avail.slice(0, Math.min(count, avail.length));

      /* 至少保证有一个稀有以上（提升爽感）。
         说明：这里去掉了早期版本的 `avail.length > out.length` 附加条件。
         数学上两者等价——稀有词条没被选进 out 必然意味着 avail 比 out 长，
         所以原条件成立时才需要替换。去掉只是让意图更直白，行为不变。 */
      var hasRare = false;
      for (var j = 0; j < out.length; j++) if (out[j].rarity >= 1) hasRare = true;
      if (!hasRare) {
        for (var k = 0; k < avail.length; k++) {
          if (avail[k].rarity >= 1) { out[out.length - 1] = avail[k]; break; }
        }
      }
      return out;
    },

    apply: function (u, player) {
      this.stacks[u.id] = (this.stacks[u.id] || 0) + 1;
      u.apply(player.stats, player);
      PR.Audio.play("ui_ok", 0);
    },

    /* 随机直接给一个（宝箱用） */
    randomApply: function (player) {
      var list = this.roll(1);
      if (list.length === 0) {
        player.gold = (player.gold || 0) + 50;
        return null;
      }
      this.apply(list[0], player);
      return list[0];
    },

    rarityColor: function (r) {
      return r === 2 ? "#e04ab0" : (r === 1 ? "#4a8cf0" : "#8a8ab0");
    },
    rarityName: function (r) {
      return r === 2 ? "史诗" : (r === 1 ? "稀有" : "普通");
    }
  };

  U.build();

  PR.Upgrades = U;

})(window.PR);
