/* ============================================================
   waves.js — 波次导演
   负责：编队、刷怪节奏、精英化、波间转场、Boss 登场
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;

  var W = {
    wave: 0,
    queue: [],
    spawnT: 0,
    interval: 0.7,
    maxAlive: 12,
    state: "idle",      /* idle | fighting | intermission | done */
    interT: 0,
    total: 8,
    endless: false,
    banner: null,

    DEFS: [
      {
        n: 1, theme: "stone", name: "第一波", sub: "石厅回响",
        comp: [["slime", 13]], interval: 0.62, maxAlive: 10, elite: 0
      },
      {
        n: 2, theme: "stone", name: "第二波", sub: "蝠影掠过",
        comp: [["slime", 9], ["bat", 13]], interval: 0.52, maxAlive: 12, elite: 0
      },
      {
        n: 3, theme: "nature", name: "第三波", sub: "枯骨成阵",
        comp: [["bat", 9], ["skeleton", 7], ["slime", 7]], interval: 0.44, maxAlive: 14, elite: 0.08
      },
      {
        n: 4, theme: "ice", name: "第四波", sub: "霜牙低语",
        comp: [["skeleton", 7], ["eye", 5], ["slime", 8], ["charger", 2], ["bomber", 4]], interval: 0.42, maxAlive: 15, elite: 0.12
      },
      {
        n: 5, theme: "shadow", name: "第五波", sub: "游魂列队",
        comp: [["ghost", 6], ["bat", 10], ["eye", 6], ["charger", 3], ["bomber", 5], ["mirror", 3]], interval: 0.38, maxAlive: 16, elite: 0.16
      },
      {
        n: 6, theme: "fire", name: "第六波", sub: "灰烬升腾",
        comp: [["skeleton", 9], ["eye", 6], ["ghost", 6], ["slime", 8], ["charger", 3], ["cynosure", 1]], interval: 0.34, maxAlive: 18, elite: 0.20
      },
      {
        n: 7, theme: "shadow", name: "第七波", sub: "裂隙将启",
        comp: [["ghost", 8], ["eye", 8], ["skeleton", 8], ["bat", 11], ["charger", 4], ["bomber", 6], ["cynosure", 2], ["mirror", 5]], interval: 0.30, maxAlive: 20, elite: 0.26
      },
      {
        n: 8, theme: "void", name: "最终波", sub: "裂隙之主",
        comp: [["slime", 10], ["bat", 10], ["charger", 5], ["bomber", 4], ["mirror", 2]], interval: 0.42, maxAlive: 18, elite: 0.1, boss: true
      }
    ],

    reset: function () {
      this.wave = 0;
      this.queue = [];
      this.spawnT = 0;
      this.state = "idle";
      this.interT = 0;
      this.banner = null;
      this.endless = false;
      this.mode = "endless";
      this.stage = 1;
      this.surgeT = 18;
      this.waveTime = 0;
      this.invasion = null;       /* {stage:"warn"|"spawn"|"active", ...} */
    },

    def: function (n) {
      if (n <= this.DEFS.length) return this.DEFS[n - 1];

      /* 无尽模式：主题轮转，数量与精英率递增，每 5 波来一次 BOSS */
      var k = n - this.DEFS.length;
      var themes = ["stone", "fire", "ice", "shadow", "nature", "void"];
      return {
        n: n,
        theme: themes[k % themes.length],
        name: "无尽 · 第 " + n + " 波",
        sub: "裂隙不再闭合",
        comp: [
          ["slime", 5 + k * 2],
          ["bat", 5 + k * 2],
          ["skeleton", 4 + k * 2],
          ["eye", 3 + k],
          ["ghost", 3 + k],
          ["bomber", 2 + Math.floor(k * 0.8)],
          ["cynosure", 1 + Math.floor(k / 3)],
          ["mirror", 1 + Math.floor(k / 2)]
        ],
        interval: Math.max(0.22, 0.36 - k * 0.012),
        maxAlive: Math.min(22, 14 + k),
        elite: Math.min(0.5, 0.26 + k * 0.03),
        boss: k % 5 === 0
      };
    },

    /* 开始第 n 波 */
    start: function (n) {
      this.wave = n;
      PR.Game.wave = n;
      PR.FXBind.onWaveStart();
      /* 无尽第 10 波成就 */
      if (PR.Game.mode === "endless" && n >= 10) PR.Achievements.unlock("endless10");
      var d = this.def(n);
      this.interval = d.interval;
      this.maxAlive = d.maxAlive;
      this.state = "fighting";
      this.spawnT = 0.9;
      this.waveTime = 0;
      /* 外来入侵：低频大事件，Boss 波不叠加。
         无尽第 6/9/12… 波；主线第 7/12 关。 */
      var invade = false;
      if (PR.Game.mode === "endless") invade = n >= 6 && n % 3 === 0;
      else invade = n >= 7 && (n - 2) % 5 === 0;
      this.invasion = (!d.boss && invade) ? {
        stage: "idle",
        warnAt: 5.0,
        spawnAt: 9.0,
        tick: 0,
        list: [],
        waveHp: 1 + Math.min(1.8, n * 0.035)
      } : null;

      /* 主题与转场 */
      PR.Arena.setTheme(d.theme);
      PR.Audio.play("wave", 0);
      PR.FX.play("transitions/pixel-dissolve", 0, 0, {});
      PR.Camera.shake(0.5);
      PR.Camera.punchIn(0.02);

      /* 编队展开成队列 */
      this.queue = [];
      for (var i = 0; i < d.comp.length; i++) {
        var type = d.comp[i][0];
        var count = d.comp[i][1];
        for (var k = 0; k < count; k++) {
          this.queue.push({ type: type, elite: PR.DEBUG.forceElite || M.chance(d.elite) });
        }
      }
      M.shuffle(this.queue);

      /* 波次横幅 */
      this.banner = {
        t: 0,
        life: d.boss ? 3.2 : 2.4,
        name: d.boss ? "裂 隙 之 主" : d.name,
        sub: d.boss ? "THE RIFT LORD · 第 " + n + " 波" : d.sub,
        boss: !!d.boss
      };

      /* Boss 提前登场 */
      if (d.boss) {
        /* 无伤 Boss 成就追踪：Boss 出场即置位，受伤时计数 */
        PR.Game._bossFight = true;
        PR.Game._bossHitTaken = 0;
        var p = { x: PR.WW / 2, y: PR.Arena.bounds.y0 + 52 };
        var boss = PR.Enemies.spawn("boss", p.x, p.y, {});
        if (boss) {
          boss.spawnT = 1.0;
          PR.Audio.play("boss", p.x);
          PR.Camera.shake(1.2);
          PR.FX.play("shadow/dark-explosion", p.x, p.y, {});
          PR.FX.play("spawn/spawn-portal", p.x, p.y, { r: 34 });
          PR.Game.slowmo(1.2, 0.4);
        }
        PR.Audio.startMusic("boss");
      } else if (n >= 4) {
        PR.Audio.startMusic("battle");
      }
      PR.Save.snapshot();   /* 每波开始存档 */
    },

    update: function (dt) {
      if (this.banner) {
        this.banner.t += dt;
        if (this.banner.t >= this.banner.life) this.banner = null;
      }

      if (this.state === "intermission") {
        this.interT -= dt;
        if (this.interT <= 0) {
          if (this.wave >= this.total && !this.endless) {
            this.state = "done";
            if (this.mode === "campaign") PR.Game.onCampaignClear();
            else PR.Game.onVictory();
          } else {
            this.start(this.wave + 1);
          }
        }
        return;
      }

      if (this.state !== "fighting") return;

      this.waveTime += dt;
      if (this.invasion) this._updateInvasion(dt);

      var alive = PR.Enemies.aliveCount ? PR.Enemies.aliveCount() : PR.Enemies.list.length;
      var bossAlive = !!PR.Enemies.getBoss();

      /* 刷怪 */
      this.spawnT -= dt;
      if (this.spawnT <= 0 && this.queue.length > 0) {
        if (alive < this.maxAlive) {
          this.spawnT = this.interval;
          this._spawnOne(this.queue.shift());
        } else {
          this.spawnT = 0.25;
        }
      }

      /* 兽潮：前期 18~26 秒一次；第 6 波起拉长到 30~42 秒，
         把"密集压迫"让给更低频的外来入侵，避免全程都在被围观 */
      this.surgeT -= dt;
      if (this.surgeT <= 0) {
        this.surgeT = this.wave >= 6 ? M.randRange(30, 42) : M.randRange(18, 26);
        this._surge();
      }

      /* 本波结束判定：入侵必须打完才算清场 */
      var invadeBusy = !!(this.invasion && this.invasion.stage !== "done");
      if (this.queue.length === 0 && alive === 0 && !invadeBusy) {
        if (this.wave >= this.total && !this.endless) {
          this.state = "done";
          if (this.mode === "campaign") PR.Game.onCampaignClear();
          else PR.Game.onVictory();
        } else {
          this.state = "intermission";
          this.interT = 3.0;
          if (!PR.Save.data.tutorialDone) {
            PR.Save.data.tutorialDone = true;
            PR.Save.save();
          }
          PR.Audio.play("wave", 0);
          PR.FX.play("transitions/pixel-dissolve", 0, 0, {});
          PR.Game.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + PR.H / 2 - 40, "清场", "#ffe888");
          PR.Save.snapshot();   /* 每波结束存档 */
          /* 裂隙商人：第 4 波之后 20% 概率插队，摆三件高价稀有货 */
          var rare = !this.endless && this.wave >= 4 && M.chance(0.20);
          if (rare) {
            PR.Game.floatText(PR.Camera.x + PR.W / 2, PR.Camera.y + PR.H / 2 + 30,
              "裂隙商人 · 黑心特卖", "#f0b830");
            PR.Audio.play("ui_ok", 0);
          }
          PR.Game.openShop(rare);
        }
      }
    },

    /* ---------------- 外来入侵：低频、有预警、铺天盖地 ---------------- */
    _updateInvasion: function (dt) {
      var iv = this.invasion;
      if (!iv) return;

      if (iv.stage === "idle" && this.waveTime >= iv.warnAt) {
        iv.stage = "warn";
        /* 3.5 秒预警：给玩家清场、走位、攒法力的时间 */
        PR.Audio.play("boss", 0);
        PR.Camera.shake(0.55);
        PR.Camera.punchIn(0.02);
        PR.FX.play("arcane/magic-circle-cast", PR.Player.x, PR.Player.y, { r: 40 });
        PR.Game.floatText(PR.Player.x, PR.Player.y - 54, "外 来 入 侵", "#ff6a5a");
        this.banner = {
          t: 0, life: 3.5, name: "外 来 入 侵",
          sub: "检测到大规模裂隙信号 · 即将从四周边界涌入", boss: false
        };
      }

      if (iv.stage === "warn" && this.waveTime >= iv.spawnAt) {
        iv.stage = "spawn";
        iv.tick = 0;
        var quota = Math.min(52, 16 + this.wave * 2);
        iv.list = [];
        /* 后期混入精英与特殊单位，不是单纯堆史莱姆 */
        var pool = this.wave >= 9
          ? ["ghost", "eye", "bomber", "mirror", "charger", "cynosure"]
          : ["bat", "bomber", "ghost", "eye", "charger"];
        for (var i = 0; i < quota; i++) {
          iv.list.push({
            type: M.pick(pool),
            elite: M.chance(Math.min(0.55, 0.14 + this.wave * 0.018))
          });
        }
        M.shuffle(iv.list);
        PR.Audio.startMusic("boss");
      }

      if (iv.stage === "spawn") {
        iv.tick -= dt;
        /* 同屏上限：后续批次等前面被清掉再上，持续施压但不把渲染压垮 */
        if (iv.tick <= 0 && iv.list.length > 0 && PR.Enemies.aliveCount() < 34) {
          iv.tick = 0.28;                    /* 每 0.28 秒放一批，共约 7~15 秒 */
          var batch = 3 + Math.floor(this.wave / 4);
          for (var b = 0; b < batch && iv.list.length; b++) {
            this._spawnInvader(iv.list.shift(), iv.waveHp);
          }
          if (iv.list.length === 0) iv.stage = "active";
        }
      }

      /* 全部清完才算这次入侵结束（包括被 watchdog 拉回来的） */
      if (iv.stage === "active" && PR.Enemies.aliveCount() === 0) {
        iv.stage = "done";
        PR.Audio.startMusic(this.def(this.wave).boss ? "boss" : "battle");
        PR.Game.floatText(PR.Player.x, PR.Player.y - 50, "入 侵 已 肃 清", "#ffe888");
      }
    },

    /* 从竞技场边缘登陆，带成形时间与裂隙特效 */
    _spawnInvader: function (item, hpMul) {
      var pos = PR.Arena.edgePoint();
      var tries = 0;
      while (M.dist(pos.x, pos.y, PR.Player.x, PR.Player.y) < 150 && tries++ < 6) {
        pos = PR.Arena.edgePoint();
      }
      var e = PR.Enemies.spawn(item.type, pos.x, pos.y, {
        elite: item.elite,
        hpMul: hpMul
      });
      if (!e) return;
      e.spawnT = 0.45;
      PR.FX.play("spawn/spawn-portal", pos.x, pos.y, { r: e.r + 12 });
      PR.FX.play("transitions/pixel-dissolve", pos.x, pos.y, {});
      PR.Audio.play("portal", pos.x);
    },

    /* 兽潮：以玩家为圆心撒一圈敌人，逼迫立刻走位 */
    _surge: function () {
      var n = 4 + Math.min(6, Math.floor(this.wave / 2));
      var types = this.wave >= 4
        ? ["bat", "bomber", "slime", "ghost"]
        : ["slime", "bat"];
      var cx = PR.Player.x, cy = PR.Player.y;
      var b = PR.Arena.bounds;

      for (var i = 0; i < n; i++) {
        var a = (i / n) * M.TAU + M.randRange(-0.22, 0.22);
        var rr = M.randRange(118, 168);
        var x = M.clamp(cx + Math.cos(a) * rr, b.x0 + 12, b.x1 - 12);
        var y = M.clamp(cy + Math.sin(a) * rr, b.y0 + 12, b.y1 - 12);
        var e = PR.Enemies.spawn(M.pick(types), x, y, { elite: M.chance(0.10) });
        if (e) {
          e.spawnT = 0.32;
          PR.FX.play("spawn/spawn-portal", x, y, { r: e.r + 8 });
        }
      }

      PR.Audio.play("boss", 0);
      PR.Camera.shake(0.45);
      PR.FX.play("transitions/pixel-dissolve", 0, 0, {});
      PR.Game.floatText(cx, cy - 46, "兽 潮", "#ff9a6a");
      if (!this.def(this.wave).boss) {
        this.banner = {
          t: 0, life: 1.5, name: "兽 潮",
          sub: "它们从四面涌上来了", boss: false
        };
      }
    },

    _spawnOne: function (item) {      var pos = PR.Arena.edgePoint();
      /* 离玩家太近就换个位置 */
      var tries = 0;
      while (M.dist(pos.x, pos.y, PR.Player.x, PR.Player.y) < 70 && tries++ < 8) {
        pos = PR.Arena.edgePoint();
      }

      var e = PR.Enemies.spawn(item.type, pos.x, pos.y, { elite: item.elite });
      if (e) {
        PR.FX.play("spawn/spawn-portal", pos.x, pos.y, { r: e.r + 6 });
        PR.Audio.play("portal", pos.x);
      }
    },

    /* 波次剩余信息（HUD 用） */
    remaining: function () {
      /* 只算活着的：已死但还没被清理的尸体不该让"剩余"虚高 */
      var alive = PR.Enemies.aliveCount ? PR.Enemies.aliveCount() : PR.Enemies.list.length;
      return this.queue.length + alive;
    },

    progress: function () {
      if (this.state === "intermission") return 1;
      var total = this.queue.length + PR.Enemies.list.length;
      return 0;
    }
  };

  PR.Waves = W;

})(window.PR);
