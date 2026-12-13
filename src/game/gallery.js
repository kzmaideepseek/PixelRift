/* ============================================================
   gallery.js — 特效画廊
   直接把 fxlib 里注册的特效逐个放出来看，用来验证素材还原度。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var In = PR.Input;

  /* 84 个特效的中文名，按英文语义逐条翻译 */
  var NAMES = {
    "fire/fireball": "火球术",
    "fire/meteor": "陨星坠落",
    "fire/fire-ring": "烈焰环",
    "fire/flame-pillar": "火焰柱",
    "fire/fire-tornado": "火焰旋风",
    "fire/campfire": "篝火",
    "explosions/small-explosion": "小型爆炸",
    "explosions/big-explosion": "巨型爆炸",
    "explosions/cartoon-pow": "卡通硝烟",
    "explosions/plasma-explosion": "等离子爆破",
    "explosions/nuke": "核爆",
    "explosions/implosion": "内爆",
    "explosions/smoke-bomb": "烟雾弹",
    "ice/frost-nova": "冰霜新星",
    "ice/ice-spikes": "冰刺",
    "ice/ice-shatter": "冰晶碎裂",
    "ice/freeze": "冰冻",
    "ice/blizzard-vortex": "暴雪漩涡",
    "lightning/chain-lightning": "连锁闪电",
    "lightning/lightning-strike": "落雷",
    "lightning/spark-arc": "电弧",
    "lightning/thunderclap": "惊雷",
    "lightning/ball-lightning": "球状闪电",
    "melee/sword-slash": "剑斩",
    "melee/spin-slash": "回旋斩",
    "melee/thrust": "突刺",
    "melee/heavy-cleave": "重劈",
    "impacts/hit-spark": "命中火花",
    "impacts/crit-hit": "暴击",
    "impacts/ground-slam": "砸地",
    "impacts/parry": "格挡",
    "impacts/shield-block": "盾挡",
    "impacts/hit-flash": "命中闪白",
    "projectiles/magic-missile": "奥术飞弹",
    "projectiles/arrow": "箭矢",
    "projectiles/laser-bolt": "激光束",
    "projectiles/plasma-shot": "等离子弹",
    "projectiles/homing-missile": "追踪导弹",
    "projectiles/muzzle-pistol": "枪口焰",
    "spawn/poof": "消散烟雾",
    "spawn/shatter-death": "碎裂死亡",
    "spawn/soul-rise": "灵魂升腾",
    "spawn/spawn-portal": "召唤门",
    "spawn/summon-rise": "召唤升起",
    "spawn/dissolve-burn": "燃尽消融",
    "spawn/disintegrate": "瓦解",
    "spawn/coin-drop": "金币掉落",
    "arcane/arcane-orb": "奥术宝珠",
    "arcane/magic-circle-cast": "施法法阵",
    "arcane/mana-burst": "法力爆发",
    "arcane/blink-in": "闪现",
    "arcane/star-fall": "星陨",
    "arcane/rune-circle": "符文环",
    "arcane/time-stop": "时间停滞",
    "holy/blessing": "祝福",
    "holy/heal": "治愈",
    "holy/holy-pillar": "圣光柱",
    "holy/divine-shield": "神圣护盾",
    "holy/sunburst": "日耀",
    "shadow/shadow-tendrils": "暗影触须",
    "shadow/void-orb": "虚空宝珠",
    "shadow/life-steal": "生命汲取",
    "shadow/dark-explosion": "暗影爆破",
    "shadow/curse": "诅咒",
    "status/burning": "燃烧",
    "status/poisoned": "中毒",
    "status/frozen": "冻结",
    "status/stunned": "眩晕",
    "status/bleeding": "流血",
    "nature/poison-cloud": "毒云",
    "nature/earth-spike": "地刺",
    "nature/thorns": "荆棘",
    "nature/healing-bloom": "治愈绽放",
    "ui/level-up": "升级",
    "ui/coin-collect": "收集金币",
    "ui/heart-lost": "失去生命",
    "pickups/xp-orb": "经验球",
    "pickups/heart-pickup": "生命拾取",
    "pickups/potion": "药水",
    "pickups/loot-beam": "战利品光柱",
    "pickups/chest-open": "宝箱开启",
    "transitions/pixel-dissolve": "像素消散",
    "transitions/glitch-wipe": "故障擦除",
    "transitions/crt-off": "显像管关闭"
  };

  var G = {
    index: 0,
    ids: [],
    autoT: 0,
    autoPlay: true,
    flashT: 0,

    init: function () {
      this.ids = PR.FX.ids.slice();
      this.index = 0;
      this.autoT = 0;
    },

    /* 中文名：映射表命中即返回，否则用"类别 · 序号"兜底 */
    nameOf: function (id) {
      if (NAMES[id]) return NAMES[id];
      var parts = String(id).split("/");
      var cat = parts[0] || "特效";
      var sub = parts[1] || id;
      var idx = this.ids.indexOf(id);
      return cat + " · " + sub + (idx >= 0 ? " #" + (idx + 1) : "");
    },

    enter: function () {
      this.init();
      this.autoT = 0.2;
      PR.Audio.startMusic("menu");
    },

    update: function (dt) {
      var n = this.ids.length;
      if (n === 0) return;

      if (In.pressed("ArrowDown") || In.pressed("KeyS")) {
        this.index = (this.index + 1) % n;
        PR.Audio.play("ui", 0);
        this.autoT = 0.1;
      }
      if (In.pressed("ArrowUp") || In.pressed("KeyW")) {
        this.index = (this.index - 1 + n) % n;
        PR.Audio.play("ui", 0);
        this.autoT = 0.1;
      }
      if (In.pressed("ArrowRight") || In.pressed("KeyD")) {
        this.index = (this.index + 12) % n;
        PR.Audio.play("ui", 0);
        this.autoT = 0.1;
      }
      if (In.pressed("ArrowLeft") || In.pressed("KeyA")) {
        this.index = (this.index - 12 + n) % n;
        PR.Audio.play("ui", 0);
        this.autoT = 0.1;
      }
      if (In.pressed("Space")) {
        this.autoT = 0;
        PR.Audio.play("ui_ok", 0);
      }

      /* 鼠标：列表点击由 DOM 页面（router.galleryRender）负责，
         这里只保留键盘翻页与自动轮播，不再手算 canvas 命中区 */

      this.autoT -= dt;
      if (this.autoT <= 0) {
        this.autoT = 1.4;
        this._playCurrent();
      }

      this.flashT = Math.max(0, this.flashT - dt);
    },

    _playCurrent: function () {
      var id = this.ids[this.index];
      var cx = PR.W / 2;
      var cy = 169;   /* 世界 y → UI 338 = 预览框中心，特效正落在框中央 */
      PR.FX.play(id, cx, cy, {
        ang: -Math.PI / 2,
        x2: cx + 62,
        y2: cy - 24,
        r: 40,
        color: null
      });
    },

    draw: function (pt) {
      var cx = PR.W / 2;
      var cy = 169;

      /* 背景网格，方便看清单个特效的边界 */
      pt.clear("#08070e");
      pt.normal();
      for (var x = 0; x < PR.W; x += 16) {
        for (var y = 0; y < PR.H; y += 16) {
          if ((x / 16 + y / 16) % 2 === 0) pt.rect(x, y, 1, 1, "#131120");
        }
      }
    },

    /* 特效层：放大 1.7 倍绘制，让细节看得清 */
    drawStage: function (pt) {
      var ctx = pt.ctx;
      var cx = PR.W / 2;
      var cy = 169;
      var z = 1.7;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(z, z);
      ctx.translate(-cx, -cy);

      /* 台面 */
      pt.ctx.globalAlpha = 0.55;
      pt.rect(cx - 34, cy + 22, 68, 1, "#1b1830");
      pt.rect(cx - 20, cy + 25, 40, 1, "#141226");
      pt.ctx.globalAlpha = 1;

      pt.rect(cx - 18, cy, 8, 1, "#1e1c2e");
      pt.rect(cx + 10, cy, 8, 1, "#1e1c2e");
      pt.rect(cx, cy - 16, 1, 7, "#1e1c2e");
      pt.rect(cx, cy + 9, 1, 7, "#1e1c2e");

      PR.FX.drawBelow(pt);
      PR.Particles.draw(pt);
      PR.FX.drawAbove(pt);

      ctx.restore();
    }
  };

  PR.Gallery = G;

})(window.PR);
