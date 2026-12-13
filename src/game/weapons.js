/* ============================================================
   weapons.js — 武器库（单武器制）
   开局选一把武器，整局不变；分三大类：枪械 / 刀剑 / 法杖。
   kind 决定普攻行为：
     shot  = 发射弹丸（count/spread/speed/pierce 生效）
     melee = 面前扇形近战（range/arc 生效）
     orb   = 蓄力法球（弹丸 + 元素附魔）
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var W = {
    defs: {},
    order: [],
    CATS: { gun: "枪械", blade: "刀剑", staff: "法杖" },
    DEFAULT: "wand",
    MAX_LEVEL: 12,

    def: function (o) {
      this.defs[o.id] = o;
      this.order.push(o.id);
      return o;
    },

    build: function () {
      this.defs = {};
      this.order.length = 0;

      /* ==================== 枪械 ==================== */
      this.def({
        id: "wand", name: "奥术飞弹", tag: "均衡", cat: "gun", kind: "shot", color: "#a97ae8", style: "orb",
        count: 1, dmg: 9, cd: 0.28, speed: 300, spread: 0.12,
        life: 0.9, r: 3, pierce: 0, knock: 0,
        fx: "projectiles/magic-missile", sound: "shoot",
        desc: "稳定输出的万金油，瞄准最舒服"
      });
      this.def({
        id: "scatter", name: "散弹魔枪", tag: "近战爆发", cat: "gun", kind: "shot", color: "#f0b830", style: "pellet",
        count: 6, dmg: 7, cd: 0.55, speed: 210, spread: 0.44,
        life: 0.34, r: 3, pierce: 0, knock: 70,
        fx: "projectiles/magic-missile", sound: "shoot",
        desc: "六发扇形，贴脸一枪融化"
      });
      this.def({
        id: "sniper", name: "秘能狙击", tag: "远程穿透", cat: "gun", kind: "shot", color: "#4a8cf0", style: "lance",
        count: 1, dmg: 38, cd: 0.95, speed: 560, spread: 0.0,
        life: 1.2, r: 4, pierce: 3, knock: 90,
        fx: "projectiles/magic-missile", sound: "shoot",
        desc: "一发穿三只，远距离点名"
      });
      this.def({
        id: "smg", name: "秘能连弩", tag: "高射速", cat: "gun", kind: "shot", color: "#7ad8f0", style: "bolt",
        count: 1, dmg: 5, cd: 0.12, speed: 340, spread: 0.18,
        life: 0.75, r: 2, pierce: 0, knock: 0,
        fx: "projectiles/magic-missile", sound: "shoot",
        desc: "泼水一样的射速，吃暴击很香"
      });
      this.def({
        id: "flamer", name: "焰流喷射器", tag: "近程持续", cat: "gun", kind: "shot", color: "#ff7a2a", style: "jet",
        count: 6, dmg: 4, cd: 0.14, speed: 220, spread: 0.13,
        life: 0.42, r: 2, pierce: 1, knock: 0,
        element: "fire", burnHit: 1.2,
        fx: "fire/fireball", sound: "jet",
        desc: "贴脸火舌，越烧越痛"
      });
      this.def({
        id: "echo", name: "虚空回响", tag: "分裂弹", cat: "gun", kind: "shot", color: "#a273e8", style: "echo",
        count: 1, dmg: 13, cd: 0.32, speed: 260, spread: 0.05,
        life: 0.9, r: 3, pierce: 0, knock: 30, split: 2,
        fx: "projectiles/magic-missile", sound: "shoot_big",
        desc: "命中炸成两枚小弹，覆盖成片"
      });

      /* ==================== 刀剑 ==================== */
      this.def({
        id: "blade", name: "裂隙长刀", tag: "均衡近战", cat: "blade", kind: "melee", color: "#e0e0ff", style: "blade",
        dmg: 26, cd: 0.42, range: 54, arc: 1.7, knock: 120,
        fx: "melee/sword-slash", sound: "slash",
        desc: "一刀一面，攻守都不吃亏"
      });
      this.def({
        id: "twin", name: "血饮双刃", tag: "高频短刀", cat: "blade", kind: "melee", color: "#ff6a8a", style: "twin",
        dmg: 12, cd: 0.17, range: 42, arc: 2.1, knock: 50, lifesteal: 0.06,
        fx: "melee/spin-slash", sound: "slash",
        desc: "攻速极快并吸血，贴脸最凶"
      });
      this.def({
        id: "axe", name: "碎界巨斧", tag: "重击破甲", cat: "blade", kind: "melee", color: "#c8a070", style: "axe",
        dmg: 68, cd: 0.95, range: 62, arc: 1.5, knock: 260, shatter: true,
        fx: "melee/heavy-cleave", sound: "hit_heavy",
        desc: "慢，但一刀清一圈，还能砸碎石柱"
      });

      /* ==================== 法杖 ==================== */
      this.def({
        id: "staffArcane", name: "奥术法杖", tag: "穿透法球", cat: "staff", kind: "orb", color: "#a97ae8", style: "orb",
        count: 1, dmg: 16, cd: 0.40, speed: 240, spread: 0.04,
        life: 1.1, r: 5, pierce: 2, knock: 20,
        fx: "arcane/arcane-orb", sound: "shoot_big",
        desc: "法球穿透两只，越远越稳"
      });
      this.def({
        id: "staffFrost", name: "霜语法杖", tag: "冰缓控场", cat: "staff", kind: "orb", color: "#7ad8f0", style: "orb",
        count: 1, dmg: 13, cd: 0.36, speed: 260, spread: 0.05,
        life: 1.0, r: 4, pierce: 1, knock: 10,
        element: "ice",
        fx: "ice/frost-nova", sound: "shoot",
        desc: "命中减速，风筝流首选"
      });
      this.def({
        id: "staffStorm", name: "雷语法杖", tag: "连锁弹", cat: "staff", kind: "orb", color: "#6a8cf0", style: "bolt",
        count: 1, dmg: 11, cd: 0.26, speed: 380, spread: 0.02,
        life: 0.8, r: 3, pierce: 0, knock: 0,
        element: "lightning",
        fx: "lightning/spark-arc", sound: "shoot",
        desc: "命中后电弧再跳一下"
      });
      this.def({
        id: "staffVenom", name: "毒瘴法杖", tag: "毒伤扩散", cat: "staff", kind: "orb", color: "#8ad85a", style: "orb",
        count: 1, dmg: 9, cd: 0.30, speed: 250, spread: 0.10,
        life: 1.0, r: 4, pierce: 1, knock: 0,
        element: "poison",
        fx: "nature/poison-cloud", sound: "shoot",
        desc: "持续毒伤，清杂兵特别舒服"
      });

      /* ==================== v6 新增：五把手感完全不同的武器 ==================== */
      this.def({
        id: "railgun", name: "磁暴轨道枪", tag: "狙击穿透", cat: "gun", kind: "shot", color: "#ffe888", style: "lance",
        count: 1, dmg: 52, cd: 0.85, speed: 720, spread: 0,
        life: 1.2, r: 5, pierce: 6, knock: 130,
        element: "lightning",
        fx: "lightning/spark-arc", sound: "shoot_big",
        desc: "一发贯穿一整排，电弧顺着弹道爬"
      });
      this.def({
        id: "hexgun", name: "蚀骨喷枪", tag: "毒雾散射", cat: "gun", kind: "shot", color: "#a8e05a", style: "jet",
        count: 5, dmg: 8, cd: 0.26, speed: 215, spread: 0.34,
        life: 0.52, r: 3, pierce: 1, knock: 0,
        element: "poison", poisonHit: 1.4,
        fx: "nature/poison-cloud", sound: "jet",
        desc: "喷一片毒雾，敌人边走边掉血"
      });
      this.def({
        id: "stormbow", name: "雷鸣弓", tag: "双箭连锁", cat: "gun", kind: "shot", color: "#7ab8ff", style: "bolt",
        count: 2, dmg: 15, cd: 0.33, speed: 420, spread: 0.12,
        life: 0.95, r: 3, pierce: 1, knock: 35,
        element: "lightning",
        fx: "lightning/spark-arc", sound: "shoot",
        desc: "双箭齐发，命中时电弧再跳一只"
      });
      this.def({
        id: "voidsaw", name: "虚空锯刃", tag: "高频吸血", cat: "blade", kind: "melee", color: "#c88aff", style: "twin",
        dmg: 19, cd: 0.13, range: 50, arc: 2.5, knock: 45, lifesteal: 0.05,
        fx: "melee/spin-slash", sound: "slash",
        desc: "贴脸锯成一团，越锯血越厚"
      });
      this.def({
        id: "novaStaff", name: "星界法杖", tag: "三星散射", cat: "staff", kind: "orb", color: "#9ad8ff", style: "orb",
        count: 3, dmg: 12, cd: 0.5, speed: 270, spread: 0.22,
        life: 1.05, r: 4, pierce: 1, knock: 15, split: 1,
        element: "arcane",
        fx: "arcane/arcane-orb", sound: "shoot_big",
        desc: "三颗星屑扇形飞出，命中还会碎成小星"
      });
    },

    get: function (id) { return this.defs[id] || this.defs[this.DEFAULT]; },

    /* 全部武器 id */
    list: function () { return this.order.slice(); },

    byCat: function (cat) {
      var out = [];
      for (var i = 0; i < this.order.length; i++) {
        var d = this.defs[this.order[i]];
        if (!cat || cat === "all" || d.cat === cat) out.push(d);
      }
      return out;
    },

    catName: function (cat) { return this.CATS[cat] || cat; },

    /* 随机一把（排除指定） */
    random: function (currentId) {
      var pool = [];
      for (var i = 0; i < this.order.length; i++) {
        if (this.order[i] !== currentId) pool.push(this.order[i]);
      }
      return this.defs[M.pick(pool) || this.DEFAULT];
    }
  };

  W.build();
  PR.Weapons = W;

})(window.PR);
