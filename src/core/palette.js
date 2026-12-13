/* ============================================================
   palette.js — 调色板
   参考 pixelfx 的 palette presets：fire / ice / poison / holy /
   arcane / shadow / gold / neon，每个 5 阶（暗 → 亮）。
   像素画的核心纪律：只用受限色板，不随意取色。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var PAL = {
    /* ---- 元素色板 ---- */
    fire:    ["#1a0507", "#5e1208", "#c22e12", "#f0711c", "#ffd45e"],
    ice:     ["#08111f", "#153a5c", "#2f7fa8", "#79cfe0", "#e6fbff"],
    poison:  ["#0a1408", "#1e3a16", "#3f6b22", "#7cb342", "#d4f57a"],
    holy:    ["#241c06", "#6b5410", "#c99a22", "#f2d264", "#fffbe0"],
    arcane:  ["#120a24", "#31175e", "#6034a8", "#a273e8", "#e6d4ff"],
    shadow:  ["#060409", "#180b26", "#331a4a", "#5e3478", "#9a63b8"],
    gold:    ["#1c1204", "#5a3a08", "#a87a16", "#e8b830", "#fff0a8"],
    neon:    ["#06080f", "#122040", "#1f5cb8", "#3fc8ee", "#b8f8ff"],
    blood:   ["#1a0404", "#5a0e0e", "#a81e1e", "#e0483c", "#ffb0a0"],
    steel:   ["#0d0f14", "#242a36", "#4a5568", "#8b98ad", "#d8e2f0"],
    nature:  ["#0a1206", "#1c3210", "#356b1e", "#6ea832", "#c0e878"],
    water:   ["#050f1a", "#0f3050", "#1f6f9e", "#4fb8d8", "#c0f4ff"],

    /* ---- 环境 ---- */
    stone:   ["#0b0b12", "#15151f", "#20202e", "#2e2e40", "#454558"],
    void:    ["#050308", "#0c0714", "#150d20", "#221530", "#33204a"],

    /* ---- UI ---- */
    ui:      ["#0a0a12", "#1b1b2a", "#3a3a52", "#8a8ab0", "#e8e8ff"],
    hp:      ["#2a0608", "#7a1018", "#c81e28", "#f04a48", "#ffb0a8"],
    mp:      ["#060a22", "#12206a", "#2a4fc8", "#4a8cf0", "#b0d8ff"],
    xp:      ["#1a1404", "#4a3a08", "#8a6a14", "#d0a828", "#ffe888"]
  };

  /* 敌人配色（每个敌人一套，整体偏亮，保证在暗色地面上能读出来） */
  var ENEMY = {
    slime:   ["#08160e", "#175036", "#2a8f5e", "#4fd08a", "#b8ffd4"],
    bat:     ["#0e0614", "#3a1a4a", "#5e2a70", "#9a4ab0", "#e0a0f4"],
    skeleton:["#0e0e0a", "#3a3a2c", "#6a6a54", "#a8a890", "#f4f4dc"],
    eye:     ["#1a0610", "#5a1038", "#b02a60", "#ff4a90", "#ffc0dc"],
    ghost:   ["#0a1018", "#1e3450", "#3a6a9a", "#7ab8e0", "#d8f4ff"],
    boss:    ["#100412", "#3a0a34", "#6a1258", "#b81e90", "#ff5ac8"],
    charger: ["#160406", "#420c10", "#8a1a20", "#d03840", "#ff9080"],
    bomber:  ["#1a0a04", "#5e2a08", "#c2620e", "#ffa028", "#ffe08a"],
    cynosure:["#081420", "#153a52", "#2f7fa8", "#8ad8ff", "#eafcff"],
    mirror:  ["#0a0818", "#2a1850", "#5a2a9a", "#a86cf0", "#e0c0ff"]
  };

  var P = {
    list: PAL,
    enemy: ENEMY,

    /* 取色：i 为 0..4 索引，越界自动钳制 */
    get: function (name, i) {
      var p = PAL[name] || PAL.ui;
      var n = p.length;
      var k = Math.round(M.clamp(i, 0, n - 1));
      return p[k];
    },

    /* 按 0..1 比例取色（自动插值，适合做发光渐变） */
    ramp: function (name, t) {
      var p = PAL[name] || PAL.ui;
      t = M.clamp01(t) * (p.length - 1);
      var i = Math.floor(t);
      var f = t - i;
      if (i >= p.length - 1) return p[p.length - 1];
      return M.mixColor(p[i], p[i + 1], f);
    },

    /* 敌人取色 */
    eget: function (name, i) {
      var p = ENEMY[name] || ENEMY.slime;
      return p[M.clamp(Math.round(i), 0, p.length - 1)];
    },

    /* 元素 → 色板名 */
    elem: {
      fire: "fire",
      ice: "ice",
      lightning: "neon",
      arcane: "arcane",
      poison: "poison",
      holy: "holy",
      shadow: "shadow",
      physical: "blood",
      nature: "nature",
      water: "water"
    },

    /* 元素中文名 */
    elemName: {
      fire: "火焰", ice: "冰霜", lightning: "雷电", arcane: "奥术",
      poison: "剧毒", holy: "神圣", shadow: "暗影", physical: "物理",
      nature: "自然", water: "流水"
    }
  };

  PR.PAL = P;

})(window.PR);
