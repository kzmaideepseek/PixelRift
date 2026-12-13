/* ============================================================
   main.js — 启动器
   画布尺寸自适应 / 固定步长主循环 / 音频解锁 / 异常兜底
   ============================================================ */
(function (PR) {
  "use strict";

  var worldCanvas = document.getElementById("world");
  var uiCanvas = document.getElementById("ui");
  var stage = document.getElementById("stage");
  var boot = document.getElementById("boot");

  var dpr = Math.min(2, window.devicePixelRatio || 1);
  var acc = 0;
  var last = 0;
  var started = false;

  var fps = { frames: 0, t: 0, value: 0 };

  /* ============================================================
     调试 / 演示模式（URL 参数）
       ?auto=play     直接开局
       ?auto=gallery  直接进画廊
       ?auto=title    直接进标题
       ?auto=shop     直接进商店
       ?auto=summon   直接看抽卡翻牌（&r=SSR 强制传说）
       ?t=25          先快进 25 秒（配合 auto=play 用）
       ?demo=1        开启自动驾驶（自动瞄准、开火、放法术）
     仅用于截图与自测，正常游玩不受影响。
     ============================================================ */
  var params = {};
  (function parseQuery() {
    var q = (window.location && window.location.search) || "";
    if (!q) return;
    q.replace(/^\?/, "").split("&").forEach(function (kv) {
      var p = kv.split("=");
      if (p[0]) params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || "");
    });
  })();

  var demo = { on: false, axisX: 0, axisY: 0, frame: 0, cd: {}, summonCount: 0 };

  function installDemo() {
    demo.on = true;
    demo.summonCount = 0;
    var pressed = {};
    var down = {};

    PR.Input.axis = function () { return { x: demo.axisX, y: demo.axisY }; };
    PR.Input.pressed = function (code) { return !!pressed[code]; };
    PR.Input.down = function (code) { return !!down[code]; };
    PR.Input.anyPressed = function (codes) {
      for (var i = 0; i < codes.length; i++) if (pressed[codes[i]]) return true;
      return false;
    };
    PR.Input.endFrame = function () { pressed = {}; PR.Input.mouse.leftPressed = false; };

    PR.Demo = {
      tick: function (dt) {
        demo.frame++;
        var p = PR.Player;

        /* 升级界面：自动选第一张，保证演示不中断 */
        if (PR.Game.state === PR.STATE.LEVELUP) {
          if (demo.frame % 10 === 0) pressed.Digit1 = true;
          return;
        }
        /* 召唤翻牌：演示里每波只抽两次，别把金币全抽光 */
        if (PR.Game.state === PR.STATE.SUMMON) {
          if (PR.Summon.t > 0.6) {
            if (demo.summonCount < 2 && PR.Game.gold >= PR.Summon.cost) {
              demo.summonCount++;
              pressed.Space = true;
            } else {
              pressed.Escape = true;
            }
          }
          return;
        }
        /* 商店：买得起就买 */
        if (PR.Game.state === PR.STATE.SHOP) {
          var offs = PR.Game.shopOffers;
          for (var oi = 0; oi < offs.length; oi++) {
            var o = offs[oi];
            if (o.kind === "summon" && demo.summonCount >= 2) continue;
            if (!o.sold && PR.Game.gold >= o.price) {
              pressed["Digit" + (oi + 1)] = true;
              return;
            }
          }
          pressed.Space = true;
          return;
        }
        if (p.dead) { demo.axisX = 0; demo.axisY = 0; return; }

        var e = PR.Game.nearestEnemy(p.x, p.y, 9999);
        var wx = PR.Camera.x + PR.W / 2, wy = PR.Camera.y + PR.H / 2;
        if (e) { wx = e.x; wy = e.y; }
        PR.Input.mouse.x = wx - PR.Camera.x;
        PR.Input.mouse.y = wy - PR.Camera.y;

        if (e) {
          var dx = e.x - p.x, dy = e.y - p.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 1;
          var nx = dx / d, ny = dy / d;
          if (d < 55) { demo.axisX = -nx; demo.axisY = -ny; }
          else if (d > 115) { demo.axisX = nx; demo.axisY = ny; }
          else { demo.axisX = -ny * 0.85; demo.axisY = nx * 0.85; }
        } else {
          demo.axisX = 0; demo.axisY = 0;
        }

        PR.Input.mouse.left = true;

        /* 演示机器人跟着玩家的自定义键位走，改键后截图仍然能放出法术 */
        PR.Player.spells.forEach(function (sp) {
          var k = sp.key;
          demo.cd[k] = (demo.cd[k] || 0) - dt;
          if (demo.cd[k] <= 0) { demo.cd[k] = 1.4; pressed[k] = true; }
        });

        if (e && Math.hypot(e.x - p.x, e.y - p.y) < 28 && demo.frame % 50 === 0) {
          var ddx = p.x - e.x, ddy = p.y - e.y;
          var dd = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
          PR.Input.mouse.x = p.x + (ddx / dd) * 60 - PR.Camera.x;
          PR.Input.mouse.y = p.y + (ddy / dd) * 60 - PR.Camera.y;
          pressed.ShiftLeft = true;
        }
      }
    };
  }

  /* ---------------- 尺寸自适应 ----------------
     stage 铺满可视区（vw×vh）；世界层 canvas 内部分辨率 = PR.W×270
     （高度锁 270，宽度按窗口比例 clamp 420~640，极端比例下轻微拉伸）。
     UI 层走 HUD.resize：960×540 逻辑坐标等比缩放并居中，
     保证任何窗口比例下 UI 完整显示不裁切，多余区域透明露出世界层。 */
  function resize() {
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    if (vw <= 0) vw = 960;
    if (vh <= 0) vh = 540;
    dpr = Math.min(2, window.devicePixelRatio || 1);

    PR.W = Math.max(420, Math.min(640, Math.round(270 * vw / vh)));
    PR.H = 270;

    stage.style.width = vw + "px";
    stage.style.height = vh + "px";

    /* canvas.width 赋值会重置 ctx 状态（imageSmoothing 等），必须重新 init */
    if (worldCanvas.width !== PR.W || worldCanvas.height !== PR.H) {
      worldCanvas.width = PR.W;
      worldCanvas.height = PR.H;
      PR.Painter.init(worldCanvas);
    }
    worldCanvas.style.width = "100%";
    worldCanvas.style.height = "100%";
    uiCanvas.style.width = "100%";
    uiCanvas.style.height = "100%";

    PR.HUD.resize(vw, vh, dpr);
    PR.Input.refreshRect();
  }

  /* ---------------- 主循环 ---------------- */
  function frame(now) {
    requestAnimationFrame(frame);

    if (!last) last = now;
    var dt = (now - last) / 1000;
    last = now;
    if (dt > PR.MAX_FRAME) dt = PR.MAX_FRAME;
    if (dt < 0) dt = 0;

    /* 固定步长逻辑更新 */
    acc += dt;
    var steps = 0;
    while (acc >= PR.DT && steps < 5) {
      if (demo.on) PR.Demo.tick(PR.DT);
      PR.Game.update(PR.DT);
      PR.Input.endFrame();
      acc -= PR.DT;
      steps++;
    }
    if (steps >= 5) acc = 0;

    /* 光标：只有战斗态用画布准星，其余界面显示系统鼠标 */
    var st = PR.Game.state;
    var inBattle = st === PR.STATE.PLAYING || st === PR.STATE.LEVELUP;
    /* 除了战斗全都要能看见鼠标：翻牌/结算/画廊全都带点击交互 */
    stage.style.cursor = inBattle ? "none" : "pointer";

    /* 渲染 */
    PR.Game.render(PR.Painter);
    PR.Game.renderHUD();

    /* FPS 统计 */
    fps.frames++;
    fps.t += dt;
    if (fps.t >= 0.5) {
      fps.value = Math.round(fps.frames / fps.t);
      fps.frames = 0;
      fps.t = 0;
    }
    if (PR.DEBUG.showFps) {
      var c = PR.HUD.ctx;
      c.setTransform(PR.HUD.k, 0, 0, PR.HUD.k, PR.HUD.ox, PR.HUD.oy);
      PR.HUD.text(fps.value + " FPS · " + PR.Particles.live + "P · " + PR.FX.shapes.length + "S",
        8, 8, "#3a3a52", 10);
    }
  }

  /* ---------------- 启动 ---------------- */
  function boot1() {
    try {
      PR.Painter.init(worldCanvas);
      PR.HUD.init(uiCanvas);
      PR.Input.init(stage);
      PR.Art && PR.Art.load();
PR.Game.init();
      resize();
      /* 按存档里的主题预设一次，不点设置页也生效 */
      if (PR.Router && PR.Router.applyTheme) PR.Router.applyTheme();

      window.addEventListener("resize", function () {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        resize();
      });

      /* 失焦自动暂停 */
      window.addEventListener("blur", function () {
        if (PR.Game.state === PR.STATE.PLAYING) {
          PR.Game.state = PR.STATE.PAUSED;
          PR.Game.pauseIndex = 0;
        }
      });

      /* 浏览器返回键：DOM 子页面 pushState，返回时经 Router 回菜单。
         游戏内不压栈——刷新语义对正在进行的对局没有意义。 */
      function pushSubState(s) {
        try { history.pushState({ pr: s }, ""); } catch (e) { /* file:// 下部分浏览器不支持 */ }
      }
      PR.pushSubState = pushSubState;
      window.addEventListener("popstate", function () {
        if (PR.Router && PR.Router.current() !== "menu" && PR.Router.current() !== "game") {
          PR.Router.go("menu");
        }
      });

      /* 音频必须在用户手势里解锁 */
      function unlock() {
        if (started) return;
        started = true;
        PR.Audio.init();
        PR.Audio.startMusic("menu");
        if (boot) {
          boot.classList.add("hidden");
          setTimeout(function () {
            if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
          }, 500);
        }
      }

      if (boot) boot.addEventListener("click", unlock);
      stage.addEventListener("mousedown", unlock);
      window.addEventListener("keydown", function once() {
        unlock();
        window.removeEventListener("keydown", once);
      });

      /* 不再要求"点击开始"：遮罩自动淡出直接进标题。
         音频等首次任意输入时再解锁（浏览器手势策略），两者互不阻塞 */
      setTimeout(function () {
        if (boot && boot.parentNode) {
          boot.classList.add("hidden");
          setTimeout(function () {
            if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
          }, 500);
        }
      }, 1400);

      /* ---- 调试/演示自动流程 ---- */
      if (params.noov) stage.classList.add("no-ov");
      if (params.elite) PR.DEBUG.forceElite = true;

      if (params.auto) {
        if (boot) { boot.classList.add("hidden"); boot.style.display = "none"; }
        PR.Audio.init();
        if (params.auto === "play") {
          if (params.demo !== "0") installDemo();
          PR.Game.startRun();
          if (params.wave) {
            var wn = Math.max(1, parseInt(params.wave, 10) || 1);
            PR.Game.startDelay = 0;
            PR.Game.wave = wn;
            PR.Waves.start(wn);
          }
          var ff = parseFloat(params.t || "0") || 0;
          var ffSteps = Math.min(60 * 120, Math.round(ff * 60));
          for (var s = 0; s < ffSteps; s++) {
            if (demo.on) PR.Demo.tick(PR.DT);
            PR.Game.update(PR.DT);
            PR.Input.endFrame();
          }
        } else if (params.auto === "honor") {
          PR.Router.go("honor");
          if (params.cat) { PR.Router.honorSetCat(params.cat); PR.Router.honorRender(); }
        } else if (params.auto === "gallery") {
          PR.Router.go("gallery");
          PR.Gallery.enter();
          PR.Gallery.index = parseInt(params.i || "0", 10) || 0;
          PR.Gallery._playCurrent();
        } else if (params.auto === "levelup") {
          PR.Game.startRun();
          PR.Game.state = PR.STATE.LEVELUP;
          PR.Game.levelCards = PR.Upgrades.roll(3);
        } else if (params.auto === "metashop") {
          PR.Save.data.gold = 300;
          PR.Router.go("shop");
        } else if (params.auto === "weapon") {
          PR.Router.startSelect({ mode: "endless" });
          if (params.w) { PR.Router.weaponSetPick && PR.Router.weaponSetPick(params.w); }
        } else if (params.auto === "shop") {
          PR.Game.startRun();
          PR.Game.gold = 96;
          PR.Game.wave = 4;
          PR.Game.openShop(params.rare === "1");
        } else if (params.auto === "summon") {
          PR.Game.startRun();
          PR.Game.gold = 300;
          PR.Game.wave = 4;
          if (params.set) {
            /* 调试：直接补齐图鉴，用来验收套装达成演出 */
            PR.Summon.owned.riftHeart = 1;
            PR.Summon.owned.stormCrown = 1;
            PR.Summon.owned.immortal = 1;
            PR.Summon.draws = 3;
            PR.Summon._checkSet();
            PR.Summon.reveal = {
              def: PR.Summon.POOL.filter(function (d) { return d.id === "immortal"; })[0],
              rarity: "SSR", lv: 1, total: 3
            };
          } else {
            if (params.r === "SSR") PR.Summon.sinceSsr = 29;
            else if (params.r === "SR") PR.Summon.sinceSr = 9;
            if (params.batch) PR.Summon.drawMany();
            else PR.Summon.draw();
          }
          PR.Summon.t = 0.7;
          PR.Game.state = PR.STATE.SUMMON;
        } else if (params.auto === "saves") {
          PR.Router.go("saves");
        } else if (params.auto === "help") {
          PR.Router.go("help");
        } else if (params.auto === "campaign") {
          PR.Game.stageIndex = 2;
          PR.Router.go("campaign");
        } else if (params.auto === "settings") {
          PR.Router.go("settings");
        } else if (params.auto === "pause") {
          PR.Game.startRun();
          PR.Game.playTime = 96;
          PR.Game.score = 3210;
          PR.Game.wave = 5;
          PR.Game.state = PR.STATE.PAUSED;
          PR.Game.pauseIndex = 0;
          PR.Game.showStats = !!params.stats;
        } else if (params.auto === "victory") {
          PR.Game.startRun();
          PR.Game.score = 12480;
          PR.Game.kills = 171;
          PR.Game.bestCombo = 28;
          PR.Game.playTime = 246;
          PR.Player.level = 19;
          PR.Game.state = PR.STATE.VICTORY;
          PR.Game.stateT = 2.0;
        } else if (params.auto === "dead") {
          PR.Game.startRun();
          PR.Game.score = 4820;
          PR.Game.wave = 6;
          PR.Game.kills = 63;
          PR.Game.playTime = 214;
          PR.Game.state = PR.STATE.DEAD;
          PR.Game.stateT = 1.5;
        } else if (params.auto === "milestone") {
          /* 里程碑横幅视觉验收：快进到战斗中，再注入一个常驻里程碑 */
          installDemo();
          PR.Game.startRun();
          for (var ms = 0; ms < 30 * 60; ms++) {
            PR.Demo.tick(PR.DT);
            PR.Game.update(PR.DT);
            PR.Input.endFrame();
          }
          PR.Game.kills = 50;
          PR.Game.combo = 7;
          PR.Game.comboTimer = 2.2;
          PR.Game.milestone = { text: "击杀里程碑 50", sub: "+25 金币 · 回复法力", t: 0.5, life: 9999 };
        } else if (params.auto === "achievement") {
          /* 成就横幅视觉验收 */
          installDemo();
          PR.Game.startRun();
          for (var as = 0; as < 20 * 60; as++) {
            PR.Demo.tick(PR.DT);
            PR.Game.update(PR.DT);
            PR.Input.endFrame();
          }
          PR.Game.achievement = { text: "成就解锁 · 元素使", sub: "触发一次元素反应", t: 0.5, life: 9999 };
        }
      }

      requestAnimationFrame(frame);

      /* 暴露到控制台，方便调试 */
      window.PIXELRIFT = PR;

    } catch (err) {
      console.error(err);
      if (boot) {
        boot.innerHTML =
          '<div style="color:#ff6a6a;font:14px monospace;text-align:center;line-height:1.9">' +
          "启动失败：" + (err && err.message ? err.message : err) +
          "<br><span style='color:#6a6a8a'>按 F12 查看控制台</span></div>";
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot1);
  } else {
    boot1();
  }

})(window.PR);
