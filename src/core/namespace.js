/* ============================================================
   namespace.js — 全局命名空间与常量
   所有模块挂载到 window.PR 下，避免 ES Module 在 file:// 下的
   CORS 限制（双击 index.html 即可直接运行）。
   ============================================================ */
(function (global) {
  "use strict";

  var PR = global.PR || {};
  global.PR = PR;

  PR.VERSION = "1.0.0";
  PR.TITLE = "像素裂隙";
  PR.SUBTITLE = "PIXEL RIFT · 元素秘术师";

  /* 难度档位：影响敌人血量/伤害、玩家受击无敌时间与初始血量 */
  PR.DIFFICULTY = [
    { id: "easy",   name: "轻 松", hp: 0.75, dmg: 0.60, invuln: 1.4, bonusHp: 30, color: "#7ad8f0", desc: "给新手：敌人更脆、打得更轻，多 30 血" },
    { id: "normal", name: "标 准", hp: 1.00, dmg: 1.00, invuln: 1.0, bonusHp: 0,  color: "#a97ae8", desc: "原汁原味：机器人 7 胜 1 负的那个难度" },
    { id: "hard",   name: "硬 核", hp: 1.30, dmg: 1.50, invuln: 0.8, bonusHp: 0,  color: "#ff6a5a", desc: "给老手：敌人更肉更痛，受击无敌更短" }
  ];

  /* 视口画布内部分辨率（真正的像素网格）。
     H 固定 270，W 由 resize 按窗口宽高比动态算（clamp 420~640）。
     所有"屏幕坐标"都用 PR.W/PR.H；"世界坐标"用 PR.WW/PR.WH。 */
  PR.W = 480;
  PR.H = 270;

  /* 世界尺寸：贪吃蛇式大地图，相机跟随玩家在视口内开窗 */
  PR.WW = 960;
  PR.WH = 540;

  /* 固定时间步：60Hz 逻辑 */
  PR.DT = 1 / 60;
  PR.MAX_FRAME = 0.1;

  /* 全局游戏状态枚举 */
  PR.STATE = {
    BOOT: "boot",
    TITLE: "title",
    PLAYING: "playing",
    LEVELUP: "levelup",
    SHOP: "shop",
    SUMMON: "summon",
    PAUSED: "paused",
    DEAD: "dead",
    VICTORY: "victory",
    GALLERY: "gallery",
    HELP: "help",
    CAMPAIGN: "campaign",
    SETTINGS: "settings",
    WEAPON: "weapon"
  };

  /* 层：用于排序绘制 */
  PR.LAYER = { FLOOR: 0, DECAL: 1, ENTITY: 2, FX: 3, AIR: 4, UI: 5 };

  /* 简单事件总线 */
  var listeners = {};
  PR.on = function (name, fn) {
    (listeners[name] || (listeners[name] = [])).push(fn);
  };
  PR.emit = function (name, payload) {
    var arr = listeners[name];
    if (!arr) return;
    for (var i = 0; i < arr.length; i++) {
      try { arr[i](payload); } catch (e) { console.error("[PR.event] " + name, e); }
    }
  };

  /* 调试开关 */
  PR.DEBUG = {
    showHitbox: false,
    showFps: false,
    infiniteMana: false,
    godMode: false,
    forceElite: false
  };

})(window);
