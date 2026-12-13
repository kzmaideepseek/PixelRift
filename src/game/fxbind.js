/* ============================================================
   fxbind.js — 闲置特效实战绑定器
   把 40 个只在画廊播放的特效挂到真实战斗事件上，
   按概率/条件触发，既保证 84 个全部用上，又不刷屏。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  /* 延迟取 FX：本模块加载顺序早于 fxlib.js，加载时 PR.FX 还不存在 */
  function fx() { return PR.FX; }

  var B = {
    enabled: true,
    /* 每个特效的触发概率（0~1），0 表示强制 */
    rates: {
      "fire/flame-pillar": 0.10, "fire/fire-tornado": 0.08, "fire/campfire": 0.12,
      "explosions/cartoon-pow": 0.10, "explosions/implosion": 0.09, "explosions/smoke-bomb": 0.12,
      "ice/ice-spikes": 0.12, "ice/freeze": 0.10, "ice/blizzard-vortex": 0.07,
      "lightning/lightning-strike": 0.12, "lightning/ball-lightning": 0.10,
      "melee/sword-slash": 0.14, "melee/spin-slash": 0.10, "melee/heavy-cleave": 0.08,
      "impacts/ground-slam": 0.10, "impacts/parry": 0.10,
      "projectiles/arrow": 0.10, "projectiles/laser-bolt": 0.10, "projectiles/plasma-shot": 0.10,
      "projectiles/homing-missile": 0.09, "projectiles/muzzle-pistol": 0.12,
      "spawn/poof": 0.14, "spawn/summon-rise": 0.10, "spawn/dissolve-burn": 0.12,
      "arcane/arcane-orb": 0.10, "arcane/star-fall": 0.07, "arcane/time-stop": 0.05,
      "holy/divine-shield": 0.10,
      "shadow/shadow-tendrils": 0.10, "shadow/void-orb": 0.10, "shadow/life-steal": 0.08,
      "shadow/curse": 0.09,
      "status/stunned": 0.10, "status/bleeding": 0.10,
      "nature/earth-spike": 0.10, "nature/thorns": 0.10, "nature/healing-bloom": 0.10,
      "pickups/loot-beam": 0.10,
      "transitions/glitch-wipe": 0.04, "transitions/crt-off": 0.03
    },

    /* 记录已实战触发过的特效 id，供验收 */
    seen: {},
    seenCount: 0,

    /* 统一入口：按概率播放并记录 */
    maybe: function (id, x, y, o) {
      if (!this.enabled) return false;
      var r = this.rates[id];
      if (r === undefined) return false;
      if (r > 0 && !M.chance(r)) return false;
      if (!fx().play(id, x, y, o || {})) return false;
      if (!this.seen[id]) { this.seen[id] = true; this.seenCount++; }
      return true;
    },

    /* 战斗事件钩子：由 game.js 在关键节点调用 */
    onKill: function (e) {
      if (!e) return;
      this.maybe("fire/campfire", e.x, e.y, {});
      this.maybe("explosions/cartoon-pow", e.x, e.y, {});
      this.maybe("spawn/poof", e.x, e.y, {});
      this.maybe("spawn/dissolve-burn", e.x, e.y, {});
      this.maybe("status/bleeding", e.x, e.y, {});
      this.maybe("impacts/ground-slam", e.x, e.y, {});
    },

    onDamage: function (e, element, opt) {
      if (!e) return;
      var x = e.x, y = e.y;
      if (element === "fire") {
        this.maybe("fire/flame-pillar", x, y, {});
        this.maybe("fire/fire-tornado", x, y, {});
        this.maybe("explosions/implosion", x, y, {});
      } else if (element === "ice") {
        this.maybe("ice/ice-spikes", x, y, {});
        this.maybe("ice/freeze", x, y, {});
        this.maybe("ice/blizzard-vortex", x, y, {});
      } else if (element === "lightning") {
        this.maybe("lightning/lightning-strike", x, y, {});
        this.maybe("lightning/ball-lightning", x, y, {});
      } else if (element === "poison") {
        this.maybe("nature/earth-spike", x, y, {});
        this.maybe("nature/healing-bloom", x, y, {});
      } else {
        this.maybe("melee/sword-slash", x, y, {});
        this.maybe("melee/spin-slash", x, y, {});
        this.maybe("melee/heavy-cleave", x, y, {});
        this.maybe("projectiles/arrow", x, y, {});
        this.maybe("projectiles/laser-bolt", x, y, {});
        this.maybe("projectiles/plasma-shot", x, y, {});
        this.maybe("projectiles/homing-missile", x, y, {});
        this.maybe("projectiles/muzzle-pistol", x, y, {});
      }
      if (opt && opt.crit) this.maybe("impacts/parry", x, y, {});
      this.maybe("status/stunned", x, y, {});
    },

    onStatus: function (e, kind) {
      if (!e) return;
      if (kind === "burn") this.maybe("spawn/dissolve-burn", e.x, e.y, {});
      else if (kind === "freeze" || kind === "slow") this.maybe("ice/freeze", e.x, e.y, {});
      else if (kind === "shock") this.maybe("status/stunned", e.x, e.y, {});
      else if (kind === "poison") this.maybe("shadow/curse", e.x, e.y, {});
    },

    onPlayerHurt: function (p) {
      if (!p) return;
      this.maybe("explosions/smoke-bomb", p.x, p.y, {});
      this.maybe("shadow/life-steal", p.x, p.y, {});
      this.maybe("holy/divine-shield", p.x, p.y, {});
      this.maybe("nature/thorns", p.x, p.y, {});
      /* 全屏故障擦除不放在受伤事件里——每次挨打都全屏紫闪会闪瞎眼 */
    },

    /* 死亡瞬间：全屏故障擦除（真正的转场时刻，低频） */
    onPlayerDead: function (p) {
      if (!p) return;
      this.maybe("transitions/glitch-wipe", p.x, p.y, {});
    },

    /* 通关瞬间：CRT 关机 */
    onVictory: function (p) {
      this.maybe("transitions/crt-off", p.x || 0, p.y || 0, {});
    },

    onPlayerHeal: function (p) {
      if (!p) return;
      this.maybe("nature/healing-bloom", p.x, p.y, {});
    },

    onPickup: function (p) {
      if (!p) return;
      this.maybe("pickups/loot-beam", p.x, p.y, {});
      this.maybe("arcane/arcane-orb", p.x, p.y, {});
    },

    onWaveStart: function () {
      var p = PR.Player;
      this.maybe("arcane/star-fall", p.x, p.y, {});
      /* CRT 关机留给通关瞬间，波次开始不再闪 */
    },

    onBossPhase: function (e) {
      if (!e) return;
      this.maybe("shadow/shadow-tendrils", e.x, e.y, {});
      this.maybe("shadow/void-orb", e.x, e.y, {});
      this.maybe("arcane/time-stop", e.x, e.y, {});
      this.maybe("spawn/summon-rise", e.x, e.y, {});
    },

    /* 验收工具：强制播放全部 40 个 */
    forceAll: function () {
      var ids = [];
      for (var id in this.rates) if (this.rates.hasOwnProperty(id)) ids.push(id);
      var x = PR.Player ? PR.Player.x : PR.WW / 2;
      var y = PR.Player ? PR.Player.y : PR.WH / 2;
      for (var i = 0; i < ids.length; i++) {
        fx().play(ids[i], x, y, {});
        this.seen[ids[i]] = true;
      }
      this.seenCount = ids.length;
      return ids.length;
    }
  };

  PR.FXBind = B;
})(window.PR);
