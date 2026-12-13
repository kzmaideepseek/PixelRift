/* ============================================================
   camera.js — 镜头跟随 / 震动 / 冲击缩放 / 顿帧
   大地图（960×540）里视口只是 480×270 的窗口，相机 x/y 是
   视口左上角的世界坐标。抖动 ox/oy 与 punch 缩放叠加在跟随之上。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var Cam = {
    x: 0, y: 0,           /* 视口左上角（世界坐标），跟随玩家 */
    trauma: 0,            /* 0..1 震动强度 */
    traumaDecay: 1.9,
    ox: 0, oy: 0,
    zoom: 1,
    zoomTarget: 1,
    punch: 0,             /* 冲击缩放余量 */
    seed: 0,
    hitstop: 0,           /* 顿帧剩余秒数 */
    hitstopScale: 0.06,

    reset: function () {
      this.x = 0; this.y = 0;
      this.trauma = 0;
      this.ox = 0; this.oy = 0;
      this.zoom = 1;
      this.zoomTarget = 1;
      this.punch = 0;
      this.hitstop = 0;
    },

    /* 跟随目标：把玩家放在视口中心，clamp 在世界边界内。
       视口比世界大时直接归零（极端窄窗口 clamp 后的兜底）。 */
    follow: function (tx, ty, dt) {
      var maxX = Math.max(0, PR.WW - PR.W);
      var maxY = Math.max(0, PR.WH - PR.H);
      var gx = M.clamp(tx - PR.W / 2, 0, maxX);
      var gy = M.clamp(ty - PR.H / 2, 0, maxY);
      this.x = M.damp(this.x, gx, 8, dt);
      this.y = M.damp(this.y, gy, 8, dt);
    },

    /* 立刻对齐（开局/恢复用，避免从 0,0 飞过去） */
    snap: function (tx, ty) {
      this.x = M.clamp(tx - PR.W / 2, 0, Math.max(0, PR.WW - PR.W));
      this.y = M.clamp(ty - PR.H / 2, 0, Math.max(0, PR.WH - PR.H));
    },

    /* 屏幕震动开关：设置里可关，关掉后所有 shake 请求直接丢弃 */
    shakeEnabled: function () {
      var s = PR.Save && PR.Save.data && PR.Save.data.settings;
      if (!s || typeof s.shake !== "boolean") return true;
      return s.shake;
    },

    shake: function (amount) {
      if (!this.shakeEnabled()) { this.trauma = 0; return; }
      this.trauma = Math.min(1, this.trauma + amount);
    },

    /* 顿帧：让世界短暂停住，打击感翻倍 */
    stop: function (seconds) {
      this.hitstop = Math.max(this.hitstop, seconds);
    },

    punchIn: function (amount) {
      this.punch = Math.max(this.punch, amount || 0.02);
    },

    update: function (dt) {
      if (this.hitstop > 0) {
        this.hitstop = Math.max(0, this.hitstop - dt);
      }
      this.seed += dt * 60;
      this.trauma = Math.max(0, this.trauma - this.traumaDecay * dt);

      var t = this.trauma * this.trauma;
      /* 幅度下调 + 关闭时归零：默认设置下画面完全不抖 */
      var amp = this.shakeEnabled() ? 3.2 * t : 0;
      this.ox = M.noise1(this.seed * 0.9) * amp;
      this.oy = M.noise1(this.seed * 0.9 + 41.7) * amp;

      this.punch = Math.max(0, this.punch - dt * 0.22);
      this.zoom = M.damp(this.zoom, 1 + this.punch, 14, dt);
    },

    /* 世界是否处于顿帧（逻辑冻结但画面仍在渲染） */
    frozen: function () {
      return this.hitstop > 0;
    },

    /* 变换顺序：先绕视口中心做抖动/缩放，再平移相机。
       结果：世界 (wx,wy) → 视口 (wx-cam.x, wy-cam.y) → 抖动缩放。 */
    apply: function (ctx) {
      ctx.save();
      ctx.translate(PR.W / 2 + Math.round(this.ox), PR.H / 2 + Math.round(this.oy));
      if (Math.abs(this.zoom - 1) > 0.0005) {
        ctx.scale(this.zoom, this.zoom);
      }
      ctx.translate(-PR.W / 2, -PR.H / 2);
      ctx.translate(-Math.round(this.x), -Math.round(this.y));
    },

    restore: function (ctx) {
      ctx.restore();
    }
  };

  PR.Camera = Cam;

})(window.PR);
