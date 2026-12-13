/* ============================================================
   skills.js — 每把武器专属的四个技能
   按武器特征定制：刀剑偏近身/位移，枪械偏弹幕/爆破，法杖偏元素范围。
   行为（behavior）只复用 7 种底层实现，数值/元素/特效/名字逐武器不同。
   ============================================================ */
(function (PR) {
  "use strict";

  /* 统一 5 秒冷却（用户指定） */
  var CD = 5.0;
  var KEYS = ["KeyQ", "KeyE", "KeyR", "KeyF"];
  var LABELS = ["Q", "E", "R", "F"];

  function K(name, beh, elem, cost, icon, extra) {
    var s = { name: name, beh: beh, elem: elem || "arcane", cost: cost, icon: icon };
    if (extra) for (var k in extra) s[k] = extra[k];
    return s;
  }

  var TABLE = {
    /* ================= 枪械 ================= */
    wand: [
      K("奥术冲击", "proj", "arcane", 16, 0, { dmg: 30, speed: 210, r: 5, life: 1.3, explode: { r: 30, dmg: 14 } }),
      K("秘能新星", "nova", "arcane", 20, 1, { dmg: 22, radius: 70 }),
      K("奥术洪流", "fan", "arcane", 24, 2, { dmg: 14, count: 7, spread: 0.5, speed: 230 }),
      K("奥术陨星", "meteor", "arcane", 34, 3, { dmg: 64, radius: 64 })
    ],
    scatter: [
      K("贴脸轰击", "fan", "steel", 14, 0, { dmg: 18, count: 9, spread: 0.75, speed: 190, life: 0.4 }),
      K("震爆环", "nova", "steel", 20, 1, { dmg: 26, radius: 62, knock: 220 }),
      K("熔渣喷涌", "fan", "fire", 26, 2, { dmg: 13, count: 10, spread: 0.9, speed: 200, burn: 1.2 }),
      K("燃烧弹幕", "meteor", "fire", 34, 3, { dmg: 58, radius: 58, burn: true })
    ],
    sniper: [
      K("穿甲弹", "proj", "steel", 18, 0, { dmg: 78, speed: 640, r: 4, life: 1.3, pierce: 6 }),
      K("减速力场", "nova", "ice", 22, 1, { dmg: 16, radius: 74, slow: 2.0 }),
      K("连锁穿刺", "chain", "lightning", 26, 2, { dmg: 44, jumps: 3, range: 170 }),
      K("轨道炮击", "proj", "steel", 36, 3, { dmg: 160, speed: 900, r: 7, life: 1.4, pierce: 99, big: true })
    ],
    smg: [
      K("弹雨", "fan", "arcane", 14, 0, { dmg: 11, count: 8, spread: 0.6, speed: 300 }),
      K("雷暴链", "chain", "lightning", 20, 1, { dmg: 18, jumps: 5, range: 140 }),
      K("疾风突进", "dash", "arcane", 18, 2, { dmg: 26, dist: 150, radius: 26 }),
      K("弹幕风暴", "fan", "arcane", 30, 3, { dmg: 12, count: 16, spread: 1.4, speed: 280 })
    ],
    flamer: [
      K("烈焰喷涌", "fan", "fire", 14, 0, { dmg: 10, count: 7, spread: 0.35, speed: 210, burn: 2.0 }),
      K("火环", "nova", "fire", 20, 1, { dmg: 24, radius: 78, burn: 2.5 }),
      K("火墙", "whirl", "fire", 24, 2, { dmg: 20, radius: 76, burn: 1.5 }),
      K("陨火天降", "meteor", "fire", 34, 3, { dmg: 70, radius: 76, burn: true })
    ],
    echo: [
      K("虚空弹", "proj", "arcane", 16, 0, { dmg: 30, speed: 240, r: 5, life: 1.2, split: 3 }),
      K("虚空漩涡", "nova", "arcane", 22, 1, { dmg: 24, radius: 72 }),
      K("回声箭", "fan", "arcane", 24, 2, { dmg: 13, count: 6, spread: 0.45, speed: 280 }),
      K("虚空崩塌", "meteor", "arcane", 34, 3, { dmg: 72, radius: 80 })
    ],

    /* ================= 刀剑 ================= */
    blade: [
      K("横斩", "whirl", "steel", 12, 0, { dmg: 34, radius: 70, knock: 120 }),
      K("突进斩", "dash", "steel", 16, 1, { dmg: 46, dist: 140, radius: 30 }),
      K("旋风斩", "whirl", "steel", 24, 2, { dmg: 58, radius: 92, knock: 180 }),
      K("剑气纵横", "proj", "steel", 30, 3, { dmg: 62, speed: 420, r: 8, life: 0.9, pierce: 5, big: true })
    ],
    twin: [
      K("疾风连斩", "whirl", "blood", 10, 0, { dmg: 22, radius: 62, knock: 40 }),
      K("影袭", "dash", "blood", 14, 1, { dmg: 32, dist: 165, radius: 26 }),
      K("血刃风暴", "whirl", "blood", 22, 2, { dmg: 44, radius: 88, lifesteal: 0.15 }),
      K("血色新星", "nova", "blood", 30, 3, { dmg: 34, radius: 86, lifesteal: 0.2 })
    ],
    axe: [
      K("重劈", "whirl", "steel", 16, 0, { dmg: 70, radius: 78, knock: 320, shatter: true }),
      K("震地跃击", "dash", "steel", 22, 1, { dmg: 86, dist: 120, radius: 40, knock: 260, shatter: true }),
      K("碎裂回旋", "whirl", "steel", 28, 2, { dmg: 96, radius: 100, knock: 300 }),
      K("地裂", "meteor", "steel", 36, 3, { dmg: 110, radius: 92, shatter: true })
    ],

    /* ================= 法杖 ================= */
    staffArcane: [
      K("奥术宝珠", "proj", "arcane", 16, 0, { dmg: 34, speed: 230, r: 7, life: 1.2, pierce: 4 }),
      K("法力新星", "nova", "arcane", 22, 1, { dmg: 26, radius: 82 }),
      K("符文环", "whirl", "arcane", 26, 2, { dmg: 30, radius: 84 }),
      K("星陨", "meteor", "arcane", 36, 3, { dmg: 84, radius: 86 })
    ],
    staffFrost: [
      K("冰锥", "proj", "ice", 16, 0, { dmg: 30, speed: 300, r: 5, life: 1.0, slow: 1.6 }),
      K("霜环", "nova", "ice", 22, 1, { dmg: 24, radius: 88, slow: 2.2 }),
      K("极寒漩涡", "whirl", "ice", 26, 2, { dmg: 28, radius: 86, slow: 1.8 }),
      K("暴雪", "meteor", "ice", 36, 3, { dmg: 76, radius: 96, slow: 2.5 })
    ],
    staffStorm: [
      K("雷球", "proj", "lightning", 16, 0, { dmg: 28, speed: 360, r: 5, life: 0.9 }),
      K("电场", "nova", "lightning", 22, 1, { dmg: 26, radius: 84 }),
      K("链电", "chain", "lightning", 26, 2, { dmg: 40, jumps: 6, range: 150 }),
      K("雷暴", "meteor", "lightning", 36, 3, { dmg: 80, radius: 90 })
    ],
    staffVenom: [
      K("毒弹", "proj", "poison", 16, 0, { dmg: 24, speed: 260, r: 6, life: 1.1, poison: 3 }),
      K("毒雾", "nova", "poison", 22, 1, { dmg: 20, radius: 90, poison: 3 }),
      K("荆棘环", "whirl", "poison", 26, 2, { dmg: 26, radius: 84, poison: 2 }),
      K("腐蚀陨石", "meteor", "poison", 36, 3, { dmg: 72, radius: 96, poison: 4 })
    ],

    /* ================= v6 新武器 ================= */
    railgun: [
      K("磁轨穿刺", "proj", "lightning", 18, 0, { dmg: 96, speed: 820, r: 6, life: 1.4, pierce: 9, big: true }),
      K("感电磁暴", "nova", "lightning", 24, 1, { dmg: 34, radius: 92 }),
      K("雷链散射", "chain", "lightning", 28, 2, { dmg: 52, jumps: 5, range: 190 }),
      K("天穹电磁炮", "meteor", "lightning", 38, 3, { dmg: 128, radius: 96 })
    ],
    hexgun: [
      K("腐蚀喷流", "fan", "poison", 14, 0, { dmg: 14, count: 8, spread: 0.5, speed: 220, poison: 2 }),
      K("瘴气扩散", "nova", "poison", 20, 1, { dmg: 24, radius: 90, poison: 3 }),
      K("毒刺风暴", "whirl", "poison", 26, 2, { dmg: 30, radius: 88, poison: 3 }),
      K("瘟疫坠落", "meteor", "poison", 36, 3, { dmg: 76, radius: 92, poison: 5 })
    ],
    stormbow: [
      K("雷箭", "proj", "lightning", 14, 0, { dmg: 42, speed: 480, r: 5, life: 1.2 }),
      K("雷网", "nova", "lightning", 20, 1, { dmg: 26, radius: 82 }),
      K("散射雷矢", "fan", "lightning", 24, 2, { dmg: 16, count: 9, spread: 0.7, speed: 360 }),
      K("雷暴天降", "meteor", "lightning", 36, 3, { dmg: 92, radius: 94 })
    ],
    voidsaw: [
      K("锯轮旋斩", "whirl", "blood", 12, 0, { dmg: 30, radius: 66, knock: 60, lifesteal: 0.1 }),
      K("虚空影袭", "dash", "arcane", 16, 1, { dmg: 42, dist: 155, radius: 28 }),
      K("血锯风暴", "whirl", "blood", 24, 2, { dmg: 52, radius: 92, lifesteal: 0.18 }),
      K("虚空裂地", "meteor", "blood", 34, 3, { dmg: 90, radius: 84 })
    ],
    novaStaff: [
      K("星屑弹", "proj", "arcane", 16, 0, { dmg: 42, speed: 300, r: 7, life: 1.2, split: 3 }),
      K("星环", "nova", "arcane", 22, 1, { dmg: 30, radius: 86 }),
      K("星轨扫射", "fan", "arcane", 26, 2, { dmg: 18, count: 10, spread: 1.0, speed: 300 }),
      K("银河坠落", "meteor", "arcane", 38, 3, { dmg: 100, radius: 98 })
    ]
  };

  var S = {
    CD: CD,

    /* 取某把武器的四技能（每次返回新副本，冷却/计时互不干扰） */
    forWeapon: function (id) {
      var src = TABLE[id] || TABLE.wand;
      var out = [];
      for (var i = 0; i < 4; i++) {
        var d = src[i];
        out.push({
          id: id + ":" + i,
          key: KEYS[i], label: LABELS[i],
          name: d.name, beh: d.beh, elem: d.elem, cost: d.cost, icon: d.icon,
          p: d,                    /* 参数原样挂着，cast 里读 */
          cd: CD, t: 0
        });
      }
      return out;
    },

    /* 供 UI/测试查询 */
    names: function (id) {
      var src = TABLE[id] || TABLE.wand;
      var out = [];
      for (var i = 0; i < 4; i++) out.push(src[i].name);
      return out;
    },

    table: TABLE
  };

  PR.Skills = S;

})(window.PR);
