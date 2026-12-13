/* ============================================================
   input.js — 键盘 / 鼠标 / 触屏输入
   坐标统一换算到 480x270 的世界坐标。
   ============================================================ */
(function (PR) {
  "use strict";

  var I = {
    keys: {},
    justDown: {},
    justUp: {},
    mouse: {
      x: 0, y: 0,   /* 视口坐标，init 后置中 */
      left: false, right: false,
      leftPressed: false, rightPressed: false,
      wheel: 0,
      inside: true
    },
    anyKeyPressed: false,
    lastKey: "",
    touch: { active: false, x: 0, y: 0, id: null },
    _stage: null,
    _rect: { left: 0, top: 0, width: 1, height: 1 }
  };

  I.init = function (stageEl) {
    this._stage = stageEl;
    this.mouse.x = PR.W / 2;
    this.mouse.y = PR.H / 2;

    var self = this;

    /* DOM 页面激活时，滚轮/触摸/方向键必须还给原生控件。
       以前这里无论何时都 preventDefault，导致选武器页/荣誉墙
       内容超出屏幕后完全滚不动（CSS overflow:auto 根本收不到事件）。 */
    function pageEvent(e) {
      try {
        if (!document || !document.querySelector || !document.body) return false;
        var page = document.querySelector(".page.active");
        if (!page || !page.contains || !e.target) return false;
        return page.contains(e.target);
      } catch (err) { return false; }
    }
    I.pageEvent = pageEvent;

    window.addEventListener("keydown", function (e) {
      /* 只有战斗中才吞掉这些键；菜单页要让给滚动条与键盘焦点 */
      var inGame = !(PR.Router && PR.Router.current && PR.Router.current() !== "game");
      if (inGame && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].indexOf(e.code) >= 0) {
        e.preventDefault();
      }
      if (!self.keys[e.code]) {
        self.justDown[e.code] = true;
        self.anyKeyPressed = true;
        self.lastKey = e.code;
      }
      self.keys[e.code] = true;
    }, { passive: false });

    window.addEventListener("keyup", function (e) {
      self.keys[e.code] = false;
      self.justUp[e.code] = true;
    });

    window.addEventListener("blur", function () {
      self.keys = {};
      self.mouse.left = false;
      self.mouse.right = false;
    });

    function toWorld(clientX, clientY) {
      var r = self._rect;
      return {
        x: ((clientX - r.left) / r.width) * PR.W,
        y: ((clientY - r.top) / r.height) * PR.H
      };
    }

    stageEl.addEventListener("mousemove", function (e) {
      var p = toWorld(e.clientX, e.clientY);
      self.mouse.x = p.x;
      self.mouse.y = p.y;
      self.mouse.inside = true;
    });

    stageEl.addEventListener("mouseleave", function () {
      self.mouse.inside = false;
    });

    stageEl.addEventListener("mousedown", function (e) {
      if (pageEvent(e)) return;   /* DOM 按钮/滚动条：交给浏览器原生处理 */
      e.preventDefault();
      var p = toWorld(e.clientX, e.clientY);
      self.mouse.x = p.x; self.mouse.y = p.y;
      if (e.button === 0) { self.mouse.left = true; self.mouse.leftPressed = true; }
      if (e.button === 2) { self.mouse.right = true; self.mouse.rightPressed = true; }
      PR.Audio.init();
    });

    window.addEventListener("mouseup", function (e) {
      if (e.button === 0) self.mouse.left = false;
      if (e.button === 2) self.mouse.right = false;
    });

    stageEl.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    stageEl.addEventListener("wheel", function (e) {
      if (pageEvent(e)) return;   /* 菜单页滚动：放行，让 .pg-wrap 自己滚 */
      self.mouse.wheel += e.deltaY > 0 ? 1 : -1;
      e.preventDefault();
    }, { passive: false });

    /* --- 触屏：拖动移动，点按自动瞄准最近敌人 --- */
    stageEl.addEventListener("touchstart", function (e) {
      if (pageEvent(e)) return;   /* 菜单页：允许手指滑动与点按 */
      var t = e.changedTouches[0];
      var p = toWorld(t.clientX, t.clientY);
      self.touch.active = true;
      self.touch.id = t.identifier;
      self.touch.x = p.x;
      self.touch.y = p.y;
      self.mouse.x = p.x; self.mouse.y = p.y;
      self.mouse.left = true;
      self.mouse.leftPressed = true;
      PR.Audio.init();
      e.preventDefault();
    }, { passive: false });

    stageEl.addEventListener("touchmove", function (e) {
      if (pageEvent(e)) return;
      var t = e.changedTouches[0];
      var p = toWorld(t.clientX, t.clientY);
      self.touch.x = p.x;
      self.touch.y = p.y;
      self.mouse.x = p.x; self.mouse.y = p.y;
      e.preventDefault();
    }, { passive: false });

    stageEl.addEventListener("touchend", function (e) {
      if (pageEvent(e)) return;
      self.touch.active = false;
      self.mouse.left = false;
      e.preventDefault();
    }, { passive: false });

    /* 尺寸变化时刷新换算矩形 */
    this.refreshRect();
  };

  I.refreshRect = function () {
    if (!this._stage) return;
    var r = this._stage.getBoundingClientRect();
    this._rect.left = r.left;
    this._rect.top = r.top;
    this._rect.width = r.width || 1;
    this._rect.height = r.height || 1;
  };

  /* UI 层逻辑坐标（0..960 / 0..540）。
     HUD 是等比缩放+居中（k + ox/oy），必须反变换，不能简单按比例乘。 */
  I.uiX = function () {
    var H = PR.HUD;
    return ((this.mouse.x / PR.W) * H.canvas.width - H.ox) / H.k;
  };
  I.uiY = function () {
    var H = PR.HUD;
    return ((this.mouse.y / PR.H) * H.canvas.height - H.oy) / H.k;
  };

  /* 世界坐标：视口坐标 + 相机左上角（瞄准用） */
  I.worldX = function () { return this.mouse.x + PR.Camera.x; };
  I.worldY = function () { return this.mouse.y + PR.Camera.y; };

  I.down = function (code) { return !!this.keys[code]; };

  I.pressed = function (code) { return !!this.justDown[code]; };

  I.released = function (code) { return !!this.justUp[code]; };

  /* 任意一个键按下 */
  I.anyPressed = function (codes) {
    for (var i = 0; i < codes.length; i++) {
      if (this.justDown[codes[i]]) return true;
    }
    return false;
  };

  /* 移动轴（WASD / 方向键） */
  I.axis = function () {
    var x = 0, y = 0;
    if (this.down("KeyA") || this.down("ArrowLeft")) x -= 1;
    if (this.down("KeyD") || this.down("ArrowRight")) x += 1;
    if (this.down("KeyW") || this.down("ArrowUp")) y -= 1;
    if (this.down("KeyS") || this.down("ArrowDown")) y += 1;
    if (x && y) {
      var inv = 0.70710678;
      x *= inv; y *= inv;
    }
    return { x: x, y: y };
  };

  /* 每帧末尾清空一次性状态 */
  I.endFrame = function () {
    this.justDown = {};
    this.justUp = {};
    this.anyKeyPressed = false;
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
    this.mouse.wheel = 0;
  };

  PR.Input = I;

})(window.PR);
