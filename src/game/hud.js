/* ============================================================
   hud.js — 高分辨率 UI 层
   世界画布是 480x270 的粗像素，UI 走另一张高清画布（虚拟 960x540），
   这样中文在像素风里也能读得清楚。
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;

  var HUD = {
    canvas: null,
    ctx: null,
    k: 1,
    UW: 960,
    UH: 540,
    time: 0,

    /* 主题色表：设置里切换，影响 UI 主色调 */
    THEMES: {
      violet: { accent: "#a97ae8", light: "#c9a8ff", dark: "#6a3fb5" },
      cyan:   { accent: "#4fc8e8", light: "#8ae8ff", dark: "#1e7a9a" },
      ember:  { accent: "#f0711c", light: "#ffb060", dark: "#a83a10" },
      gold:   { accent: "#e0b830", light: "#ffe888", dark: "#8a6a10" },
      jade:   { accent: "#5cc898", light: "#9af0c0", dark: "#2a7a5a" }
    },

    acc: function () {
      var s = PR.Save && PR.Save.data && PR.Save.data.settings;
      var t = this.THEMES[(s && s.theme) || "violet"] || this.THEMES.violet;
      return t.accent;
    },

    /* 菜单交互状态 */
    hover: -1,
    cards: [],

    init: function (canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      /* 默认恒等映射（headless / 未 resize 时可用） */
      this.k = 1; this.ox = 0; this.oy = 0;
    },

    /* 等比缩放 + 居中：UI 永远完整显示。
       k 取宽高两个方向的最小值，剩余空间透明露出世界层。 */
    resize: function (cssW, cssH, dpr) {
      var w = Math.max(1, Math.round(cssW * dpr));
      var h = Math.max(1, Math.round(cssH * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
      }
      this.k = Math.min(w / this.UW, h / this.UH);
      this.ox = (w - this.UW * this.k) / 2;
      this.oy = (h - this.UH * this.k) / 2;
    },

    begin: function () {
      var c = this.ctx;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, this.canvas.width, this.canvas.height);
      c.setTransform(this.k, 0, 0, this.k, this.ox, this.oy);
      c.textBaseline = "middle";
      c.textAlign = "left";
    },

    /* ---------------- 基础绘制 ---------------- */
    font: function (size, weight) {
      this.ctx.font = (weight || "400") + " " + size + 'px "Zpix","Fusion Pixel 12px monospaced","Microsoft YaHei",monospace';
    },

    text: function (str, x, y, color, size, align, shadow) {
      var c = this.ctx;
      this.font(size || 14);
      c.textAlign = align || "left";
      if (shadow) {
        c.fillStyle = shadow;
        c.fillText(str, x + 1, y + 1);
      }
      c.fillStyle = color;
      c.fillText(str, x, y);
    },

    rect: function (x, y, w, h, color) {
      this.ctx.fillStyle = color;
      this.ctx.fillRect(x, y, w, h);
    },

    box: function (x, y, w, h, color, lw) {
      var c = this.ctx;
      c.strokeStyle = color;
      c.lineWidth = lw || 1;
      c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    },

    /* 圆角矩形路径（圆润边角） */
    rrect: function (x, y, w, h, r) {
      var c = this.ctx;
      var rr = Math.max(0, Math.min(r || 0, Math.floor(w / 2), Math.floor(h / 2)));
      c.beginPath();
      c.moveTo(x + rr, y);
      c.lineTo(x + w - rr, y);
      c.arcTo(x + w, y, x + w, y + rr, rr);
      c.lineTo(x + w, y + h - rr);
      c.arcTo(x + w, y + h, x + w - rr, y + h, rr);
      c.lineTo(x + rr, y + h);
      c.arcTo(x, y + h, x, y + h - rr, rr);
      c.lineTo(x, y + rr);
      c.arcTo(x, y, x + rr, y, rr);
      c.closePath();
    },

    /* 圆角填充 + 描边 */
    rpanel: function (x, y, w, h, fill, border, lw, r) {
      var c = this.ctx;
      this.rrect(x, y, w, h, r === undefined ? 6 : r);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (border) { c.strokeStyle = border; c.lineWidth = lw || 1; c.stroke(); }
    },

    /* 单武器面板：离屏缓存，武器/等级不变就复用位图 */
    _drawWeaponBar: function (p, ctot, cwid, cgap, cx0, cy0) {
      var wpd = PR.Weapons.get(p.weapon);
      var lv = p.weaponLv || 1;
      var key = wpd.id + "|" + lv;
      var k = this.k || 1;
      var W = Math.ceil(ctot * k), H = Math.ceil(30 * k);

      if (!this._barCache || this._barKey !== key || this._barW !== W || this._barH !== H) {
        var cv = this._barCache;
        if (!cv) {
          try { cv = (typeof document.createElement === "function") ? document.createElement("canvas") : null; }
          catch (e) { cv = null; }
          this._barCache = cv;
        }
        if (!cv || typeof cv.getContext !== "function") return;
        cv.width = W; cv.height = H;
        var g = cv.getContext("2d");
        g.setTransform(k, 0, 0, k, 0, 0);
        g.textBaseline = "middle";
        g.textAlign = "left";

        var saved = this.ctx;
        this.ctx = g;
        this.rpanel(0, 0, ctot, 30, "rgba(26,20,46,0.95)", wpd.color, 2, 6);
        /* 类别徽标 */
        this.rpanel(5, 6, 18, 18, wpd.color, null, 0, 5);
        this.text(PR.Weapons.catName(wpd.cat).charAt(0), 14, 16, "#14101f", 9, "center");
        /* 名称 + 等级 */
        this.text(wpd.name, 29, 11, "#f0e8ff", 10, "left");
        this.text("Lv." + lv + " · " + wpd.tag, 29, 23, "#8a86a8", 8, "left");
        /* 等级点阵：12 格 */
        var px0 = ctot - 12 * 5 - 8;
        for (var i = 0; i < PR.Weapons.MAX_LEVEL; i++) {
          this.rect(px0 + i * 5, 20, 3, 3, i < lv ? wpd.color : "rgba(70,64,92,0.85)");
        }
        this.ctx = saved;

        this._barKey = key;
        this._barW = W;
        this._barH = H;
      }

      if (this._barCache) this.ctx.drawImage(this._barCache, cx0, cy0, ctot, 30);
    },

    /* 武器快速栏：离屏缓存，换武器时才重绘 */
    _drawWeaponQuickbar: function (p, qy) {
      var ql = p.ownedWeaponList();
      if (!ql.length) return;
      var shown = Math.min(ql.length, 9);
      var qw = 62, qgap = 4;
      var qtotal = shown * qw + (shown - 1) * qgap;
      var qx = (this.UW - qtotal) / 2;
      var key = p.weapon + "|" + ql.join(",");
      var k = this.k || 1;
      var W = Math.ceil(qtotal * k), H = Math.ceil(14 * k);

      if (!this._qbCache || this._qbKey !== key || this._qbW !== W || this._qbH !== H) {
        var cv = this._qbCache;
        if (!cv) {
          try { cv = (typeof document.createElement === "function") ? document.createElement("canvas") : null; }
          catch (e) { cv = null; }
          this._qbCache = cv;
        }
        if (!cv || typeof cv.getContext !== "function") return;
        cv.width = W; cv.height = H;
        var g = cv.getContext("2d");
        g.setTransform(k, 0, 0, k, 0, 0);
        g.textBaseline = "middle";
        g.textAlign = "left";
        var saved = this.ctx;
        this.ctx = g;
        for (var qi = 0; qi < shown; qi++) {
          var qwp = PR.Weapons.get(ql[qi]);
          var qon = p.weapon === ql[qi];
          var bx = qi * (qw + qgap);
          this.rpanel(bx, 0, qw, 14,
            qon ? "rgba(58,44,96,0.95)" : "rgba(12,10,22,0.8)",
            qon ? qwp.color : "#2e2e44", 1, 4);
          this.text((qi + 1) + " " + qwp.name.slice(0, 3), bx + qw / 2, 8,
            qon ? "#f0e8ff" : "#6a6a86", 8, "center");
        }
        this.ctx = saved;
        this._qbKey = key;
        this._qbW = W;
        this._qbH = H;
      }
      if (this._qbCache) this.ctx.drawImage(this._qbCache, qx, qy, qtotal, 14);
    },

    /* 像素风面板：双层描边 + 四角缺口 */
    panel: function (x, y, w, h, fill, border, accent) {
      this.rect(x, y, w, h, fill || "rgba(8,8,16,0.88)");
      this.box(x, y, w, h, border || "#3a3a52", 1);
      if (accent) {
        var c = this.ctx;
        c.fillStyle = accent;
        c.fillRect(x, y, 8, 1);
        c.fillRect(x, y, 1, 8);
        c.fillRect(x + w - 8, y + h - 1, 8, 1);
        c.fillRect(x + w - 1, y + h - 8, 1, 8);
      }
    },

    /* 分段条（ghostFrac：掉血余像，画在底色之上、主条之下） */
    bar: function (x, y, w, h, frac, colors, segs, ghostFrac) {
      var c = this.ctx;
      frac = M.clamp01(frac);

      c.fillStyle = "#05050a";
      c.fillRect(x - 1, y - 1, w + 2, h + 2);
      c.fillStyle = colors[0];
      c.fillRect(x, y, w, h);

      if (ghostFrac != null) {
        var gg = M.clamp01(ghostFrac);
        if (gg > frac + 0.002) {
          c.fillStyle = "rgba(255,236,230,0.80)";
          c.fillRect(x, y, Math.round(w * gg), h);
        }
      }

      var fw = Math.round(w * frac);
      if (fw > 0) {
        c.fillStyle = colors[2];
        c.fillRect(x, y, fw, h);
        c.fillStyle = colors[1];
        c.fillRect(x, y + h - Math.max(1, h * 0.35), fw, Math.max(1, h * 0.35));
        c.fillStyle = colors[3];
        c.fillRect(x, y, fw, 1);
      }

      if (segs) {
        c.fillStyle = "rgba(0,0,0,0.55)";
        for (var i = 1; i < segs; i++) {
          c.fillRect(x + Math.round(w / segs * i), y, 1, h);
        }
      }
      this.box(x - 1, y - 1, w + 2, h + 2, colors[4] || "#000");
    },

    keycap: function (x, y, label, size, active, w) {
      var s = size || 20;
      var ww = w || s;
      this.rect(x, y, ww, s, active ? "#e8e8ff" : "#1b1b2a");
      this.box(x, y, ww, s, active ? "#ffffff" : "#4a4a68", 1);
      /* 多字符标签（空格 / 左Shift / 小1）自动缩字号，别撑破键帽 */
      var fs = Math.round(s * 0.55);
      if (label.length > 1) fs = Math.max(8, Math.min(fs, Math.round(ww * 1.6 / label.length)));
      this.text(label, x + ww / 2, y + s / 2 + 1, active ? "#0a0a12" : "#8a8ab0", fs, "center");
    },

    /* ============================================================
       游戏内 HUD
       ============================================================ */
    /* 边缘氛围光：不抢戏，但让画面随战斗状态呼吸 */
    _drawEdgeMood: function (c, p, g) {
      var W = this.UW, H = this.UH;
      var pulse = 0.5 + 0.5 * Math.sin(this.time * 3.2);
      var col = null, strength = 0;

      if (p.hp / p.maxHp < 0.3) {
        /* 残血：血越少越红、呼吸越急（30% 只是起点，5% 时压迫感拉满） */
        var hf = p.hp / p.maxHp / 0.3;               /* 1 → 0，越低越危险 */
        var danger = 1 - hf;                          /* 0 → 1 */
        col = "255,60,60";
        strength = 0.14 + danger * 0.16 + pulse * (0.10 + danger * 0.16);
      } else if (g.combo >= 10) {
        col = "255,200,80";
        strength = Math.min(0.24, 0.06 + g.combo * 0.006) * (0.7 + pulse * 0.3);
      } else {
        var hasBoss = false;
        var el = PR.Enemies.list;
        for (var bi = 0; bi < el.length; bi++) {
          if (el[bi].boss && !el[bi].dead) { hasBoss = true; break; }
        }
        if (hasBoss) {
          col = "200,80,220";
          strength = 0.10 + pulse * 0.06;
        }
      }
      if (!col) return;

      c.save();
      var band = 50;
      var g1 = c.createLinearGradient(0, 0, 0, band);
      g1.addColorStop(0, "rgba(" + col + "," + strength + ")");
      g1.addColorStop(1, "rgba(" + col + ",0)");
      c.fillStyle = g1; c.fillRect(0, 0, W, band);

      var g2 = c.createLinearGradient(0, H, 0, H - band);
      g2.addColorStop(0, "rgba(" + col + "," + strength + ")");
      g2.addColorStop(1, "rgba(" + col + ",0)");
      c.fillStyle = g2; c.fillRect(0, H - band, W, band);

      var g3 = c.createLinearGradient(0, 0, band, 0);
      g3.addColorStop(0, "rgba(" + col + "," + strength + ")");
      g3.addColorStop(1, "rgba(" + col + ",0)");
      c.fillStyle = g3; c.fillRect(0, 0, band, H);

      var g4 = c.createLinearGradient(W, 0, W - band, 0);
      g4.addColorStop(0, "rgba(" + col + "," + strength + ")");
      g4.addColorStop(1, "rgba(" + col + ",0)");
      c.fillStyle = g4; c.fillRect(W - band, 0, band, H);
      c.restore();
    },

    drawGame: function () {
      var p = PR.Player;
      var g = PR.Game;
      var c = this.ctx;
      this.time += 1 / 60;

      /* ---------- 边缘氛围光：战斗状态写在外框上 ---------- */
      this._drawEdgeMood(c, p, g);

      /* ---------- 左上：生命 / 法力 / 经验 ---------- */
      var x = 18, y = 12;

      this.text("HP", x, y + 6, "#8a8ab0", 11);
      this.bar(x + 28, y, 196, 12, p.hp / p.maxHp, PAL.list.hp, 10,
        (p.hpGhost == null ? p.hp : p.hpGhost) / p.maxHp);
      this.text(Math.ceil(p.hp) + " / " + Math.round(p.maxHp), x + 28 + 196 + 8, y + 6, "#ffb0a8", 11);

      this.text("MP", x, y + 28, "#8a8ab0", 11);
      this.bar(x + 28, y + 20, 160, 9, p.mana / p.maxMana, PAL.list.mp, 8);

      /* 等级与经验 */
      var ly = y + 40;
      this.text("LV." + p.level, x + 28, ly + 4, "#ffe888", 11);
      this.bar(x + 28 + 38, ly, 122, 5, p.xp / p.xpNext, PAL.list.xp, 0);

      /* 伙伴状态：有僚机/魔弹时常驻，免得玩家忘了自己带了多少火力 */
      if (PR.Companions && PR.Companions.hasCompanion()) {
        var ctxt = "";
        if (PR.Companions.droneCount() > 0) ctxt += "◆ 僚机×" + PR.Companions.droneCount() + "  ";
        if (PR.Companions.hasOrb()) ctxt += "✦ 魔弹Lv." + PR.Companions.orbLevel;
        if (PR.Companions.droneCount() > 0 && PR.Companions.hasOrb()) {
          ctxt += " · 共鸣 " + Math.max(0, Math.ceil(PR.Companions.resonanceT)) + "s";
        }
        this.text(ctxt, x, y + 62, "#9ac8e8", 11, "left", "#000");
      }

      /* ---------- 顶部中央：波次 ---------- */
      var wv = PR.Waves;
      var cx = this.UW / 2;
      var waveLabel = wv.endless
        ? "无尽 · 第 " + Math.max(1, g.wave) + " 波"
        : "第 " + Math.max(1, g.wave) + " / " + wv.total + " 波";
      this.text(waveLabel, cx, 26, wv.endless ? "#e0a0d0" : "#c8d0e0", 15, "center", "#000");
      var bossAlive = !!PR.Enemies.getBoss();
      if (wv.state === "fighting" && !bossAlive) {
        this.text("剩余 " + wv.remaining(), cx, 46, "#6a7a9a", 11, "center");
      } else if (wv.state === "intermission") {
        this.text("下一波 " + Math.max(0, wv.interT).toFixed(1) + "s", cx, 46, "#6a7a9a", 11, "center");
      }
      /* 威胁等级：让"敌人跟着你变强"看得见，不是暗箱数值 */
      var threat = PR.Game.adaptiveMul ? PR.Game.adaptiveMul().hp : 1;
      if (threat > 1.05) {
        this.text("威胁 ×" + (threat >= 10 ? Math.round(threat) : threat.toFixed(1)), cx, 63,
          threat > 3 ? "#ff9a9a" : (threat > 1.8 ? "#d8b070" : "#7a9a8a"), 11, "center", "#000");
      }

      /* ---------- 右上：分数 / 金币 / 时间 ---------- */
      var rx = this.UW - 18;
      this.text("SCORE", rx - 90, 20, "#4a5a7a", 10, "right");
      this.text(String(g.score).padStart(6, "0"), rx, 20, "#e8e8ff", 16, "right");

      this.text("GOLD", rx - 90, 42, "#4a5a7a", 10, "right");
      this.text(String(g.gold), rx, 42, "#f0c040", 13, "right");

      var tsec = Math.floor(g.playTime);
      var mm = String(Math.floor(tsec / 60)).padStart(2, "0");
      var ss = String(tsec % 60).padStart(2, "0");
      this.text(mm + ":" + ss, rx, 62, "#6a7a9a", 12, "right");

      /* ---------- 连击 ---------- */
      if (g.combo > 1) {
        var ct = g.comboTimer;
        var alpha = M.clamp01(ct / 0.6);
        c.globalAlpha = alpha;
        var scale = 1 + Math.min(0.6, g.combo * 0.02);
        var comboCx = this.UW - 90;
        var comboY = 130;
        this.text("COMBO", comboCx, comboY - 18, "#6a5a8a", 10, "center");
        this.text("x" + g.combo, comboCx, comboY + 6, g.combo >= 20 ? "#e04ab0" : (g.combo >= 10 ? "#f0c040" : "#e8e8ff"), Math.round(30 * scale), "center", "#2a1040");
        c.globalAlpha = 1;
      }

      /* ---------- Boss 血条 ---------- */
      var boss = PR.Enemies.getBoss();
      if (boss) {
        var bw = 440, bx = (this.UW - bw) / 2, by = 88;
        this.rect(bx - 10, by - 24, bw + 20, 46, "rgba(6,2,10,0.55)");
        this.text("裂 隙 之 主", bx, by - 13, "#ff5ac8", 12, "left", "#000");
        this.text("阶段 " + boss.phase + " / 3", bx + bw, by - 13, "#a05a8a", 11, "right");
        this.bar(bx, by, bw, 9, boss.hp / boss.maxHp, ["#1a0010", "#8a1a70", "#e04ab0", "#ff9ad8", "#000"], 20);
      }

      /* ---------- 底部：法术栏（只在可操作时显示）
         整体上移，给窗口底边留出呼吸空间，不再贴边 ---------- */
      var showBar = PR.Game.state === PR.STATE.PLAYING || PR.Game.state === PR.STATE.LEVELUP || PR.Game.state === PR.STATE.SHOP;
      var slots = p.spells;
      var sw = 52, gap = 10;
      var totalW = slots.length * sw + (slots.length - 1) * gap;
      var sx = (this.UW - totalW) / 2;
      var sy = this.UH - 92;

      /* 当前武器：一眼看清手里拿的什么枪 */
      if (showBar) {
        var cw = PR.Weapons.get(p.weapon);
        this.text("◆ " + cw.name, this.UW / 2 - 26, sy - 14, cw.color, 11, "center");
        this.text("1-9 / Tab 换武器", this.UW / 2 + 62, sy - 14, "#6a6a86", 8, "center");
      }

      /* 武器快速栏：数字键 1-9 对应哪把武器（离屏缓存，内容不变不重绘） */
      if (showBar && p.ownedWeaponList) this._drawWeaponQuickbar(p, sy - 78);

      /* 单武器面板 */
      if (showBar && p.weapon) {
        var btot = 150;
        this._drawWeaponBar(p, btot, 0, 0, (this.UW - btot) / 2, sy - 60);
      }

      for (var i = 0; i < slots.length && showBar; i++) {
        var sp = slots[i];
        var x0 = sx + i * (sw + gap);
        var ready = sp.t <= 0 && p.mana >= sp.cost && !(sp.sealed > 0);
        var cdFrac = sp.t > 0 ? sp.t / (sp.cd * p.stats.cdr) : 0;

        /* 底框 */
        this.rect(x0, sy, sw, sw, ready ? "rgba(20,16,36,0.92)" : "rgba(10,10,18,0.92)");
        this.box(x0, sy, sw, sw, ready ? this._elemColor(sp.elem, 3) : "#2a2a3a", 1);

        /* 图标 */
        this._spellIcon(sp.icon, x0 + sw / 2, sy + sw / 2 - 4, ready ? 1 : 0.35);

        /* 冷却遮罩 */
        if (cdFrac > 0) {
          c.fillStyle = "rgba(0,0,0,0.62)";
          var hh = Math.round((sw - 2) * cdFrac);
          c.fillRect(x0 + 1, sy + 1 + (sw - 2 - hh), sw - 2, hh);
          this.text(sp.t.toFixed(1), x0 + sw / 2, sy + sw / 2, "#ffffff", 15, "center", "#000");
        }

        /* 技能被稀有事件封印：整格变紫并显示倒计时，9 秒后自动恢复 */
        if (sp.sealed > 0) {
          c.fillStyle = "rgba(40,8,48,0.78)";
          c.fillRect(x0 + 1, sy + 1, sw - 2, sw - 2);
          this.box(x0, sy, sw, sw, "#c464f0", 2);
          this.text(Math.ceil(sp.sealed) + "s", x0 + sw / 2, sy + sw / 2 - 3, "#ffb0f0", 16, "center", "#000");
          this.text("封印", x0 + sw / 2, sy + sw - 14, "#c87ac0", 9, "center");
        }

        /* 按键（自定义键位可能是多字符，按长度放宽键帽） */
        var kw = sp.label.length > 1 ? Math.max(16, 6 + sp.label.length * 8) : 14;
        this.keycap(x0 + sw - kw - 2, sy + 2, sp.label, 14, ready, kw);
        /* 法力消耗 */
        this.text(String(sp.cost), x0 + 3, sy + sw - 8, p.mana >= sp.cost ? "#4a8cf0" : "#c81e28", 10);

        /* 技能名：每把武器的四技能都不一样，直接把名字写出来 */
        this.text(sp.name, x0 + sw / 2, sy + sw + 11,
          ready ? this._elemColor(sp.elem, 3) : "#4a4a62", 8, "center");
      }

      /* 冲刺指示 */
      var dashX = sx - 46;
      if (dashX > 20 && showBar) {
        var dReady = p.dashCd <= 0;
        this.rect(dashX, sy + 14, 30, 30, "rgba(16,14,28,0.9)");
        this.box(dashX, sy + 14, 30, 30, dReady ? this.acc() : "#2a2a3a", 1);
        this.text("SHIFT", dashX + 15, sy + 22, dReady ? this.acc() : "#3a3a52", 7, "center");
        this.text(dReady ? "冲刺" : Math.max(0, p.dashCd).toFixed(1), dashX + 15, sy + 36, dReady ? "#e8e8ff" : "#4a4a68", 10, "center");
      }

      /* ---------- 低血量红边 ---------- */
      var hpFrac = p.hp / p.maxHp;
      if (hpFrac < 0.35) {
        var pulse = (Math.sin(this.time * 6) * 0.5 + 0.5) * (0.35 - hpFrac) * 1.6;
        var grad = c.createRadialGradient(this.UW / 2, this.UH / 2, this.UH * 0.3, this.UW / 2, this.UH / 2, this.UH * 0.72);
        grad.addColorStop(0, "rgba(200,30,40,0)");
        grad.addColorStop(1, "rgba(200,30,40," + (0.25 + pulse).toFixed(3) + ")");
        c.fillStyle = grad;
        c.fillRect(0, 0, this.UW, this.UH);
      }

      /* ---------- 新手提示：只在前 12 秒出现两行，不打断战斗 ---------- */
      if (g.wave === 1 && g.playTime < 12 && PR.Game.state === PR.STATE.PLAYING &&
          !PR.Save.data.tutorialDone) {
        var tip = g.playTime < 6
          ? "WASD 移动 · 鼠标瞄准 · 按住左键攻击"
          : "Q / E / R / F 放法术 · Shift 冲刺闪避";
        var tipAlpha = g.playTime < 5 ? 1 : (g.playTime < 6 ? 6 - g.playTime : (g.playTime < 11 ? 1 : 12 - g.playTime));
        c.globalAlpha = M.clamp01(tipAlpha) * 0.9;
        this.rect(this.UW / 2 - 208, 196, 416, 30, "rgba(6,4,16,0.62)");
        this.box(this.UW / 2 - 208, 196, 416, 30, "rgba(169,122,232,0.35)", 1);
        this.text(tip, this.UW / 2, 208, "#c8b8e8", 13, "center");
        c.globalAlpha = 1;
      }

      /* ---------- 波次横幅 ---------- */
      this.drawBanner();

      /* ---------- 击杀里程碑 ---------- */
      this.drawMilestone();

      /* ---------- 成就横幅 ---------- */
      this.drawAchievement();

      /* ---------- 小地图：左下角，标出玩家/敌人/石柱/相机视野 ---------- */
      this.drawMiniMap();

      /* ---------- 浮动提示 ---------- */
      this._drawToasts();

      /* ---------- 准星 ---------- */
      this._drawCursor();
    },

    /* 大地图导航：960×540 世界缩到 132×74，玩家是亮点，
       白框是当前视口，红点是敌人，灰点是石柱。 */
    drawMiniMap: function () {
      var c = this.ctx;
      var mw = 132, mh = 74;
      var mx = 18, my = this.UH - mh - 46;   /* 与法术栏同高，底部留边 */
      var sx = mw / PR.WW, sy = mh / PR.WH;

      /* 底板 + 边框 */
      this.rect(mx - 3, my - 3, mw + 6, mh + 6, "rgba(6,5,14,0.78)");
      this.box(mx - 3, my - 3, mw + 6, mh + 6, "rgba(120,90,180,0.45)", 1);

      /* 石柱（灰点） */
      var obs = PR.Arena.obstacles;
      for (var i = 0; i < obs.length; i++) {
        if (obs[i].dead) continue;
        this.rect(mx + obs[i].x * sx - 1, my + obs[i].y * sy - 1, 2, 2, "#55556a");
      }

      /* 危险地形（橙点） */
      var hz = PR.Arena.hazards;
      for (var h = 0; h < hz.length; h++) {
        this.rect(mx + hz[h].x * sx - 1, my + hz[h].y * sy - 1, 2, 2, "#c25a2a");
      }

      /* 敌人（红点，精英更亮）：只画活着、已成形、在界内的 */
      var dots = PR.Enemies.minimapDots ? PR.Enemies.minimapDots() : PR.Enemies.list;
      var bx0 = PR.Arena.bounds.x0, by0 = PR.Arena.bounds.y0;
      var bw = PR.Arena.bounds.x1 - bx0, bh = PR.Arena.bounds.y1 - by0;
      for (var e = 0; e < dots.length; e++) {
        var en = dots[e];
        if (!en) continue;
        var dxn = M.clamp((en.x - bx0) / (bw || 1), 0, 1);
        var dyn = M.clamp((en.y - by0) / (bh || 1), 0, 1);
        this.rect(mx + dxn * mw, my + dyn * mh, en.elite ? 3 : 2, en.elite ? 3 : 2,
          en.elite ? "#ff9ad8" : "#e04a4a");
      }

      /* 相机视野白框 */
      this.box(mx + PR.Camera.x * sx, my + PR.Camera.y * sy,
        PR.W * sx, PR.H * sy, "rgba(220,220,255,0.7)", 1);

      /* 玩家（亮紫点 + 呼吸环） */
      var px = mx + PR.Player.x * sx, py = my + PR.Player.y * sy;
      var pulse = 0.6 + Math.sin(this.time * 5) * 0.4;
      c.globalAlpha = pulse;
      this.rect(px - 2, py - 2, 4, 4, "#c8a8ff");
      c.globalAlpha = 1;

      /* 标签 */
      this.text("MAP", mx, my - 14, "#6a5a8a", 9);
    },

    _elemColor: function (elem, i) {
      var map = { fire: "fire", ice: "ice", lightning: "neon", arcane: "arcane", poison: "poison" };
      return PAL.get(map[elem] || "arcane", i);
    },

    /* 12×12 像素法术图标：全部 fillRect 逐像素拼，不靠 arc 糊。
       坐标以 (cx,cy) 为中心，整数像素，符合像素风。 */
    _spellIcon: function (idx, cx, cy, alpha) {
      var c = this.ctx;
      c.globalAlpha = alpha;
      var x = Math.round(cx), y = Math.round(cy);
      var px = function (dx, dy, w, h, col) {
        c.fillStyle = col;
        c.fillRect(x + dx, y + dy, w || 1, h || 1);
      };

      if (idx === 0) {
        /* 火球：带尾焰的彗星，橙红渐层 3 色 */
        px(-4, 2, 2, 2, "#7a1808"); px(-3, 1, 2, 2, "#a82810");
        px(-2, 0, 3, 3, "#c22e12");  px(-1, -1, 3, 4, "#e05218");
        px(0, -2, 4, 5, "#f0711c");  px(1, -3, 3, 6, "#ff9a3a");
        px(2, -4, 2, 6, "#ffd45e");  px(3, -2, 2, 3, "#fff0a0");
        px(1, -1, 1, 1, "#ffffff");
      } else if (idx === 1) {
        /* 冰霜新星：六向冰晶，对称 6 条线 + 中心亮点 */
        var dirs = [[0,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];
        for (var i = 0; i < 6; i++) {
          var dx = dirs[i][0], dy = dirs[i][1];
          /* 用整数步进画 6 条射线，末端分叉成小冰棱 */
          for (var s = 1; s <= 5; s++) {
            px(dx * s, dy * s, 1, 1, s > 3 ? "#8ae0f0" : "#4aa8d8");
          }
          if (dx !== 0 && dy !== 0) {
            px(dx * 4 + (dx > 0 ? -1 : 1), dy * 4, 1, 1, "#b8f0ff");
            px(dx * 4, dy * 4 + (dy > 0 ? -1 : 1), 1, 1, "#b8f0ff");
          }
        }
        px(-1, -1, 2, 2, "#e6fbff"); px(0, 0, 1, 1, "#ffffff");
      } else if (idx === 2) {
        /* 闪电：双折线锯齿，外层深蓝 + 内层亮白芯 */
        var outer = [[-1,-6],[0,-6],[1,-4],[2,-2],[1,0],[2,1],[3,3],[4,5],[3,6]];
        var inner = [[0,-5],[1,-3],[2,-1],[1,1],[3,4]];
        var k;
        for (k = 0; k < outer.length; k++) px(outer[k][0], outer[k][1], 2, 2, "#2a8fc8");
        for (k = 0; k < inner.length; k++) px(inner[k][0], inner[k][1], 1, 2, "#b8f8ff");
        px(1, -2, 1, 1, "#ffffff"); px(2, 2, 1, 1, "#ffffff");
      } else {
        /* 陨石：棕石主体 + 左上火尾，逐层像素 */
        px(-5,-5,1,1,"#7a1808"); px(-4,-4,2,2,"#c22e12");
        px(-3,-3,2,2,"#ff7a2a"); px(-2,-2,3,3,"#8a5a3a");
        px(-1,-1,5,5,"#5e4030"); px(0,-2,4,6,"#7a5a40");
        px(1,-3,3,7,"#9a7050"); px(2,-2,2,5,"#c09070");
        px(3,-1,1,3,"#e0b090"); px(0,0,2,1,"#f0d0a0");
      }
      c.globalAlpha = 1;
    },

    drawBanner: function () {
      var b = PR.Waves.banner;
      if (!b) return;
      var t = b.t;
      var inT = M.clamp01(t / 0.3);
      var outT = M.clamp01((b.life - t) / 0.4);
      var a = Math.min(inT, outT);
      var c = this.ctx;
      c.globalAlpha = a;

      if (b.boss) {
        /* BOSS 登场：上下黑边 + 血色标题 */
        var bar = 62 * a;
        c.fillStyle = "#05050a";
        c.fillRect(0, 0, this.UW, bar);
        c.fillRect(0, this.UH - bar, this.UW, bar);

        var y2 = this.UH / 2;
        this.text(b.name, this.UW / 2, y2 - 14, "#ff5ac8", 34, "center", "#2a0018");
        this.text(b.sub, this.UW / 2, y2 + 20, "#8a3a6a", 12, "center");

        c.fillStyle = "rgba(255,60,140,0.5)";
        c.fillRect(this.UW / 2 - 160, y2 + 2, 320, 1);
        c.globalAlpha = 1;
        return;
      }

      var y = 150 - (1 - inT) * 10;
      this.rect(0, y - 26, this.UW, 62, "rgba(5,5,12,0.55)");
      c.fillStyle = this.acc();
      c.fillRect(0, y - 26, this.UW, 1);
      c.fillRect(0, y + 35, this.UW, 1);

      this.text(b.name, this.UW / 2, y - 4, "#e8d8ff", 26, "center", "#2a1040");
      this.text(b.sub, this.UW / 2, y + 22, "#7a6aa8", 13, "center");
      c.globalAlpha = 1;
    },

    drawMilestone: function () {
      var m = PR.Game.milestone;
      if (!m) return;
      var inT = M.clamp01(m.t / 0.25);
      var outT = M.clamp01((m.life - m.t) / 0.45);
      var a = Math.min(inT, outT);
      var c = this.ctx;
      c.globalAlpha = a;

      var y = 238 - (1 - inT) * 12;
      this.rect(this.UW / 2 - 190, y - 22, 380, 48, "rgba(28,18,4,0.78)");
      c.fillStyle = "#f0c040";
      c.fillRect(this.UW / 2 - 190, y - 22, 380, 1);
      c.fillRect(this.UW / 2 - 190, y + 25, 380, 1);

      this.text("★ " + m.text + " ★", this.UW / 2, y - 4, "#ffe888", 19, "center", "#2a1a00");
      this.text(m.sub, this.UW / 2, y + 16, "#c8a860", 12, "center");
      c.globalAlpha = 1;
    },

    drawAchievement: function () {
      var a = PR.Game.achievement;
      if (!a) return;
      var inT = M.clamp01(a.t / 0.25);
      var outT = M.clamp01((a.life - a.t) / 0.5);
      var alpha = Math.min(inT, outT);
      var c = this.ctx;
      c.globalAlpha = alpha;

      /* 成就横幅移到画面上方：中央会挡住战斗焦点，顶部和血条/波次都不重叠 */
      var y = 88 - (1 - inT) * 12;
      this.rect(this.UW / 2 - 176, y - 20, 352, 44, "rgba(4,20,24,0.82)");
      c.fillStyle = "#5ce0c0";
      c.fillRect(this.UW / 2 - 176, y - 20, 352, 1);
      c.fillRect(this.UW / 2 - 176, y + 23, 352, 1);

      this.text("◆ " + a.text, this.UW / 2, y - 3, "#a8ffe8", 17, "center", "#002020");
      this.text(a.sub, this.UW / 2, y + 15, "#68b8a8", 12, "center");
      c.globalAlpha = 1;
    },

    /* 世界坐标 → UI 逻辑坐标（浮字用，随相机走） */
    wx: function (x) { return (x - PR.Camera.x) / PR.W * this.UW; },
    wy: function (y) { return (y - PR.Camera.y) / PR.H * this.UH; },

    _drawToasts: function () {
      var list = PR.Game.toasts;
      var c = this.ctx;
      for (var i = 0; i < list.length; i++) {
        var t = list[i];
        var a = M.clamp01(t.life / 0.55);
        var x = t.x != null ? this.wx(t.x) : this.UW / 2;
        var y = t.y != null ? this.wy(t.y) : 210;
        c.globalAlpha = a;
        this.text(t.text, M.clamp(x, 60, this.UW - 60), M.clamp(y - (1 - a) * 12, 80, this.UH - 96), t.color || "#e8e8ff", 13, "center", "#000");
        c.globalAlpha = 1;
      }
    },

    /* 动态准星：四角括号缓慢旋转 + 呼吸缩放 + 开火时扩张回弹。
       画在 HUD 高清层，战斗态才显示（见 main.js 的 cursor 控制）。 */
    _drawCursor: function () {
      if (PR.Input.touch.active) return;
      var mx = PR.Input.uiX();
      var my = PR.Input.uiY();
      var c = this.ctx;

      /* 开火扩张：普攻冷却刚重置时相当于开了一枪 */
      var p = PR.Player;
      var fireT = p.atkTimer > 0 ? Math.max(0, 1 - p.atkTimer / Math.max(0.01, p.atkCd)) : 0;
      var kick = Math.pow(1 - fireT, 3);            /* 刚开火时最大，随后回弹 */
      var breathe = 1 + Math.sin(this.time * 2.6) * 0.06;
      var spread = 9 * breathe + kick * 6;          /* 括号到中心的距离 */
      var len = 5;                                  /* 每条括号边长 */
      var rot = this.time * 0.35;                   /* 缓慢旋转 */

      /* 瞄准法术时准星变色并额外张开 */
      var aiming = !!p.aimSpell;
      var col = aiming ? "rgba(200,168,255,0.95)" : "rgba(230,212,255,0.85)";
      if (aiming) spread += 3;

      c.strokeStyle = col;
      c.lineWidth = 1.4;
      c.beginPath();
      for (var q = 0; q < 4; q++) {
        var a0 = rot + q * Math.PI / 2;
        var ca = Math.cos(a0), sa = Math.sin(a0);
        /* 括号位于四个对角，沿切线方向画一小段 */
        var bx = mx + ca * spread, by = my + sa * spread;
        var tx = -sa, ty = ca;
        c.moveTo(bx - tx * len, by - ty * len);
        c.lineTo(bx, by);
        c.lineTo(bx + tx * len, by + ty * len);
      }
      c.stroke();

      /* 中心点：瞄准时放大 */
      c.fillStyle = col;
      var dot = aiming ? 2.2 : 1.4;
      c.fillRect(mx - dot, my - dot, dot * 2, dot * 2);
    },

    /* ============================================================
       升级三选一
       ============================================================ */
    drawLevelUp: function (cards) {
      var c = this.ctx;
      /* 裂隙雾遮罩：保留竞技场地砖轮廓，弹窗像从地图里浮出来而不是贴上去 */
      c.fillStyle = "rgba(5,4,12,0.52)";
      c.fillRect(0, 0, this.UW, this.UH);
      var fog = c.createRadialGradient(this.UW / 2, this.UH / 2, 60, this.UW / 2, this.UH / 2, 620);
      fog.addColorStop(0, "rgba(18,10,38,0.10)");
      fog.addColorStop(0.62, "rgba(8,5,20,0.45)");
      fog.addColorStop(1, "rgba(3,2,8,0.78)");
      c.fillStyle = fog;
      c.fillRect(0, 0, this.UW, this.UH);

      /* 标题下的像素符文横线：与竞技场中心法阵同一套视觉语言 */
      this.rect(this.UW / 2 - 118, 112, 236, 1, this.acc());
      this.text("等级提升", this.UW / 2, 92, "#ffe888", 30, "center", "#2a1a00");
      this.text("LV." + PR.Player.level + " · 选择一项强化", this.UW / 2, 128, "#9a92b8", 13, "center");

      var n = cards.length;
      var cw = 220, ch = 200, gap = 24;
      var totalW = n * cw + (n - 1) * gap;
      var x0 = (this.UW - totalW) / 2;
      var y0 = 170;

      this.cards = [];
      for (var i = 0; i < n; i++) {
        var u = cards[i];
        var x = x0 + i * (cw + gap);
        var hovered = this.hover === i;
        var col = PR.Upgrades.rarityColor(u.rarity);

        this.cards.push({ x: x, y: y0, w: cw, h: ch, card: u });

        /* 卡片：地砖底纹 + 双层裂隙描边，和竞技场同一套像素语言 */
        this.rect(x, y0, cw, ch, hovered ? "rgba(36,28,66,0.95)" : "rgba(14,11,28,0.90)");
        for (var gx = x + 16; gx < x + cw; gx += 24) {
          this.rect(gx, y0 + 4, 1, ch - 8, "rgba(120,100,180,0.055)");
        }
        for (var gy = y0 + 16; gy < y0 + ch; gy += 24) {
          this.rect(x + 4, gy, cw - 8, 1, "rgba(120,100,180,0.055)");
        }
        this.box(x, y0, cw, ch, "rgba(6,4,14,0.9)", 2);
        this.box(x + 2, y0 + 2, cw - 4, ch - 4, hovered ? col : "rgba(120,96,180,0.55)", hovered ? 2 : 1);
        /* 四角符石 */
        var cs = [[x + 3, y0 + 3], [x + cw - 7, y0 + 3], [x + 3, y0 + ch - 7], [x + cw - 7, y0 + ch - 7]];
        for (var q = 0; q < 4; q++) this.rect(cs[q][0], cs[q][1], 4, 4, col);

        /* 顶部色条 */
        this.rect(x + 4, y0 + 4, cw - 8, 3, col);

        /* 稀有度 */
        this.text(PR.Upgrades.rarityName(u.rarity), x + 14, y0 + 22, col, 10);
        this.text(u.tag, x + cw - 14, y0 + 22, "#5a6484", 10, "right");

        /* 图标：法阵环 + 四个刻度点 */
        var icx = x + cw / 2, icy = y0 + 70;
        c.fillStyle = "rgba(4,3,12,0.72)";
        c.beginPath(); c.arc(icx, icy, 27, 0, 6.3); c.fill();
        c.strokeStyle = "rgba(120,100,180,0.45)"; c.lineWidth = 1;
        c.beginPath(); c.arc(icx, icy, 30, 0, 6.3); c.stroke();
        c.strokeStyle = col; c.lineWidth = 1.5;
        c.beginPath(); c.arc(icx, icy, 25, 0, 6.3); c.stroke();
        for (var a2 = 0; a2 < 4; a2++) {
          var aa = a2 * Math.PI / 2 + Math.PI / 4;
          this.rect(Math.round(icx + Math.cos(aa) * 30) - 1, Math.round(icy + Math.sin(aa) * 30) - 1, 3, 3, col);
        }
        this._upgradeGlyph(u.id, icx, icy, col);

        /* 名称 */
        this.text(u.name, x + cw / 2, y0 + 116, "#e8e8ff", 18, "center");

        /* 描述 */
        this._wrapText(u.desc, x + cw / 2, y0 + 144, cw - 32, 15, "#9aa8c0", 12);

        /* 已叠加层数 */
        var stack = PR.Upgrades.stacks[u.id] || 0;
        if (stack > 0) {
          this.text("已选 " + stack + "/" + u.max, x + cw / 2, y0 + ch - 16, "#5a6a8a", 10, "center");
        }

        /* 按键 */
        this.keycap(x + 10, y0 + ch - 30, String(i + 1), 18, hovered);
      }

      /* 提示放标题与卡片之间的空隙：原先放在卡片下方，会和 HUD 武器栏撞字 */
      this.text("按 1 / 2 / 3 选择 · 点击也可 · R 花 8 金币重抽（当前 " + (PR.Game.gold || 0) + " 金币）",
        this.UW / 2, 151, "#8a849f", 11, "center");
    },

    _upgradeGlyph: function (id, cx, cy, col) {
      var c = this.ctx;
      c.strokeStyle = col;
      c.fillStyle = col;
      c.lineWidth = 2;
      switch (id) {
        case "might":
          c.beginPath(); c.moveTo(cx - 6, cy + 8); c.lineTo(cx + 6, cy - 8); c.stroke();
          c.beginPath(); c.moveTo(cx + 2, cy - 9); c.lineTo(cx + 9, cy - 6); c.stroke();
          break;
        case "haste":
          c.beginPath(); c.moveTo(cx - 8, cy - 6); c.lineTo(cx + 2, cy); c.lineTo(cx - 8, cy + 6); c.stroke();
          c.beginPath(); c.moveTo(cx + 0, cy - 6); c.lineTo(cx + 10, cy); c.lineTo(cx + 0, cy + 6); c.stroke();
          break;
        case "spell":
          c.beginPath(); c.arc(cx, cy, 8, 0, 6.3); c.stroke();
          c.beginPath(); c.arc(cx, cy, 3, 0, 6.3); c.fill();
          break;
        case "crit":
          c.beginPath(); c.moveTo(cx, cy - 10); c.lineTo(cx + 3, cy - 2); c.lineTo(cx + 10, cy - 2);
          c.lineTo(cx + 4, cy + 3); c.lineTo(cx + 6, cy + 10); c.lineTo(cx, cy + 6);
          c.lineTo(cx - 6, cy + 10); c.lineTo(cx - 4, cy + 3); c.lineTo(cx - 10, cy - 2);
          c.lineTo(cx - 3, cy - 2); c.closePath(); c.stroke();
          break;
        case "critdmg":
          c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx, cy + 9); c.moveTo(cx - 6, cy + 3); c.lineTo(cx, cy + 9); c.lineTo(cx + 6, cy + 3); c.stroke();
          break;
        case "boots":
          c.beginPath(); c.moveTo(cx - 6, cy - 8); c.lineTo(cx - 6, cy + 4); c.lineTo(cx + 7, cy + 4); c.stroke();
          c.beginPath(); c.moveTo(cx + 2, cy - 6); c.lineTo(cx + 8, cy - 6); c.stroke();
          break;
        case "vitality":
          c.beginPath(); c.arc(cx, cy, 9, 0, 6.3); c.stroke();
          c.fillRect(cx - 1, cy - 5, 2, 10);
          c.fillRect(cx - 5, cy - 1, 10, 2);
          break;
        case "mana":
          c.beginPath(); c.moveTo(cx, cy - 10); c.lineTo(cx + 7, cy + 3); c.lineTo(cx - 7, cy + 3); c.closePath(); c.stroke();
          break;
        case "leech":
          c.beginPath(); c.moveTo(cx, cy - 9); c.bezierCurveTo(cx + 10, cy, cx + 6, cy + 9, cx, cy + 9);
          c.bezierCurveTo(cx - 6, cy + 9, cx - 10, cy, cx, cy - 9); c.stroke();
          break;
        case "multishot":
          for (var i = -1; i <= 1; i++) { c.beginPath(); c.arc(cx + i * 7, cy, 3, 0, 6.3); c.fill(); }
          break;
        case "pierce":
          c.beginPath(); c.moveTo(cx - 9, cy); c.lineTo(cx + 9, cy); c.stroke();
          c.beginPath(); c.moveTo(cx + 4, cy - 5); c.lineTo(cx + 10, cy); c.lineTo(cx + 4, cy + 5); c.stroke();
          break;
        case "cdr":
          c.beginPath(); c.arc(cx, cy, 9, 0, 6.3); c.stroke();
          c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - 6); c.moveTo(cx, cy); c.lineTo(cx + 5, cy + 2); c.stroke();
          break;
        case "magnet":
          c.beginPath(); c.arc(cx, cy, 8, 0, 6.3); c.stroke();
          c.beginPath(); c.arc(cx, cy, 4, 0, 6.3); c.stroke();
          break;
        case "wisdom":
          c.beginPath(); c.moveTo(cx - 8, cy - 6); c.lineTo(cx + 8, cy - 6); c.lineTo(cx, cy + 8); c.closePath(); c.stroke();
          break;
        case "chain":
          c.beginPath();
          c.moveTo(cx - 8, cy - 6); c.lineTo(cx - 2, cy - 2); c.lineTo(cx - 6, cy + 2);
          c.lineTo(cx + 8, cy + 6);
          c.stroke();
          break;
        case "ember":
          c.beginPath(); c.arc(cx, cy + 2, 6, Math.PI, 0); c.stroke();
          c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx, cy + 4); c.stroke();
          break;
        case "dash":
          c.beginPath(); c.moveTo(cx - 9, cy - 5); c.lineTo(cx - 2, cy); c.lineTo(cx - 9, cy + 5); c.stroke();
          c.beginPath(); c.moveTo(cx, cy - 5); c.lineTo(cx + 7, cy); c.lineTo(cx, cy + 5); c.stroke();
          break;
        case "toxic":
          c.beginPath(); c.arc(cx, cy + 2, 7, 0, 6.3); c.stroke();
          c.beginPath(); c.arc(cx - 2, cy, 1.5, 0, 6.3); c.fill();
          c.beginPath(); c.arc(cx + 3, cy + 3, 2, 0, 6.3); c.fill();
          break;
        case "thorns":
          c.beginPath(); c.arc(cx, cy, 8, 0, 6.3); c.stroke();
          for (var k = 0; k < 8; k++) {
            var a = (k / 8) * 6.283;
            c.beginPath();
            c.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
            c.lineTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
            c.stroke();
          }
          break;
        case "drone":
          c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx + 6, cy); c.lineTo(cx, cy + 9);
          c.lineTo(cx - 6, cy); c.closePath(); c.stroke();
          c.fillRect(cx - 11, cy - 1, 4, 2); c.fillRect(cx + 7, cy - 1, 4, 2);
          c.fillRect(cx - 1, cy - 1, 2, 2);
          break;
        case "dronePower":
          c.beginPath(); c.moveTo(cx, cy - 9); c.lineTo(cx + 6, cy); c.lineTo(cx, cy + 9);
          c.lineTo(cx - 6, cy); c.closePath(); c.stroke();
          c.beginPath(); c.moveTo(cx - 9, cy - 9); c.lineTo(cx + 2, cy - 9); c.lineTo(cx - 3, cy - 13); c.stroke();
          break;
        case "orb":
          c.beginPath(); c.arc(cx, cy, 4, 0, 6.3); c.fill();
          c.beginPath(); c.arc(cx, cy, 9, 0, 6.3); c.stroke();
          for (var oi = 0; oi < 3; oi++) {
            var oa = oi * 2.094 - 1.57;
            c.beginPath(); c.arc(cx + Math.cos(oa) * 9, cy + Math.sin(oa) * 9, 2, 0, 6.3); c.fill();
          }
          break;
        case "orbPower":
          c.beginPath(); c.arc(cx, cy, 4, 0, 6.3); c.fill();
          for (var pi2 = 0; pi2 < 4; pi2++) {
            var pa = pi2 * 1.571 + 0.4;
            c.beginPath(); c.moveTo(cx + Math.cos(pa) * 7, cy + Math.sin(pa) * 7);
            c.lineTo(cx + Math.cos(pa) * 12, cy + Math.sin(pa) * 12); c.stroke();
          }
          break;
        case "sync":
          c.beginPath(); c.arc(cx - 7, cy - 5, 3, 0, 6.3); c.fill();
          c.beginPath(); c.arc(cx + 7, cy - 5, 3, 0, 6.3); c.fill();
          c.beginPath(); c.arc(cx, cy + 7, 4, 0, 6.3); c.stroke();
          c.beginPath(); c.moveTo(cx - 6, cy - 3); c.lineTo(cx, cy + 4);
          c.lineTo(cx + 6, cy - 3); c.stroke();
          break;
        default:
          c.beginPath(); c.arc(cx, cy, 6, 0, 6.3); c.fill();
      }
    },

    _wrapText: function (str, cx, y, maxW, lineH, color, size) {
      var c = this.ctx;
      this.font(size);
      var chars = String(str).split("");
      var line = "";
      var lines = [];
      for (var i = 0; i < chars.length; i++) {
        var test = line + chars[i];
        if (c.measureText(test).width > maxW && line.length > 0) {
          lines.push(line);
          line = chars[i];
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
      for (var k = 0; k < lines.length; k++) {
        this.text(lines[k], cx, y + k * lineH, color, size, "center");
      }
    },

    /* ---------------- 点阵大字（标题 LOGO 用） ---------------- */
    pixelText: function (str, x, y, scale, c1, c2, shadow, spacing) {
      var c = this.ctx;
      var F = PR.Painter.FONT;
      var sp = spacing == null ? 1 : spacing;
      var i, r, k;
      var total = 0;
      for (i = 0; i < str.length; i++) total += (3 + sp) * scale;
      total -= sp * scale;

      var cx = x - total / 2;
      for (i = 0; i < str.length; i++) {
        var g = F[str[i]] || F[str[i].toUpperCase()];
        if (!g) { cx += (3 + sp) * scale; continue; }

        if (shadow) {
          c.fillStyle = shadow;
          var off = Math.max(1, Math.round(scale * 0.35));
          for (r = 0; r < 5; r++) {
            for (k = 0; k < 3; k++) {
              if (g[r].charCodeAt(k) === 49) {
                c.fillRect(cx + k * scale + off, y + r * scale + off, scale, scale);
              }
            }
          }
        }
        for (r = 0; r < 5; r++) {
          c.fillStyle = r < 2 ? c1 : c2;
          for (k = 0; k < 3; k++) {
            if (g[r].charCodeAt(k) === 49) {
              c.fillRect(cx + k * scale, y + r * scale, scale, scale);
            }
          }
        }
        cx += (3 + sp) * scale;
      }
      return total;
    },

    /* ============================================================
       标题
       ============================================================ */


    /* ============================================================
       主线选关：15 关蛇形路径节点图
       行 1 左→右(1-5)，行 2 右→左(6-10)，行 3 左→右(11-15)，
       节点间虚线相连；通关金勾、可挑战呼吸光圈、锁定暗色。
       关卡名称/强度在底部信息栏，节点本身保持干净。
       ============================================================ */

    /* ============================================================
       设置（支持鼠标：hover 高亮 / 点击选中 / 点击箭头调值）
       ============================================================ */

    /* ============================================================
       波间商店
       ============================================================ */
    drawShop: function (offers, index, flash) {
      var c = this.ctx;
      c.fillStyle = "rgba(4,3,10,0.86)";
      c.fillRect(0, 0, this.UW, this.UH);

      if (PR.Game.shopRare) {
        /* 裂隙商人：临时插队的黑心摊位 */
        this.text("裂 隙 商 人", this.UW / 2, 92, "#f0b830", 26, "center", "#2a1a00");
        this.text("黑 心 特 卖 · 只此一次，买不买随你", this.UW / 2, 124, "#8a7a4a", 11, "center");
      } else {
        this.text("裂 隙 商 栈", this.UW / 2, 92, "#ffe888", 26, "center", "#2a1a00");
        this.text("金币终于有用了 · 第 " + PR.Game.wave + " 波结束后", this.UW / 2, 124, "#6a6a8a", 11, "center");
      }

      /* 金币 */
      this.text("金币 " + PR.Game.gold, this.UW / 2, 156, "#f0c040", 16, "center", "#000");

      var n = offers.length;
      var cw = n > 4 ? 168 : 200, ch = 150, gap = n > 4 ? 18 : 26;
      var totalW = n * cw + (n - 1) * gap;
      var x0 = (this.UW - totalW) / 2;
      var y0 = 214;

      for (var i = 0; i < n; i++) {
        var o = offers[i];
        var x = x0 + i * (cw + gap);
        var hover = this.hover === i && !o.sold;
        var afford = PR.Game.gold >= o.price && !o.sold;

        this.rpanel(x, y0, cw, ch, hover ? "rgba(34,28,52,0.98)" : "rgba(14,12,22,0.96)",
          o.sold ? "#2a2a34" : (hover ? o.color : "#33334a"), hover ? 2 : 1, 8);
        this.rrect(x, y0, cw, 3, 2);
        c.fillStyle = o.sold ? "#2a2a34" : o.color;
        c.fill();

        /* 图标 */
        var icx = x + cw / 2, icy = y0 + 46;
        c.globalAlpha = o.sold ? 0.25 : 1;
        c.fillStyle = "rgba(0,0,0,0.45)";
        c.beginPath(); c.arc(icx, icy, 22, 0, 6.3); c.fill();
        c.strokeStyle = o.color; c.lineWidth = 1.5;
        c.beginPath(); c.arc(icx, icy, 22, 0, 6.3); c.stroke();

        if (o.kind === "heal") {
          c.fillStyle = "#f04a48";
          c.fillRect(icx - 8, icy - 4, 6, 6);
          c.fillRect(icx + 2, icy - 4, 6, 6);
          c.fillRect(icx - 8, icy - 1, 16, 6);
          c.fillRect(icx - 5, icy + 5, 10, 3);
          c.fillRect(icx - 2, icy + 8, 4, 2);
        } else if (o.kind === "mana") {
          c.fillStyle = "#4a8cf0";
          c.beginPath();
          c.moveTo(icx, icy - 11);
          c.lineTo(icx + 8, icy + 4);
          c.lineTo(icx - 8, icy + 4);
          c.closePath(); c.fill();
          c.fillRect(icx - 7, icy + 3, 14, 6);
          c.fillStyle = "#b0d8ff";
          c.fillRect(icx - 3, icy - 2, 2, 6);
        } else if (o.kind === "shield") {
          /* 护盾卷轴：盾形 */
          c.fillStyle = o.color;
          c.beginPath();
          c.moveTo(icx, icy - 12);
          c.lineTo(icx + 10, icy - 7);
          c.lineTo(icx + 10, icy + 3);
          c.quadraticCurveTo(icx + 8, icy + 11, icx, icy + 13);
          c.quadraticCurveTo(icx - 8, icy + 11, icx - 10, icy + 3);
          c.lineTo(icx - 10, icy - 7);
          c.closePath(); c.fill();
          c.fillStyle = "#b0d8ff";
          c.fillRect(icx - 1, icy - 7, 2, 14);
          c.fillRect(icx - 5, icy - 3, 10, 2);
        } else if (o.kind === "bigHeal") {
          /* 大血瓶：红心 + 加号 */
          c.fillStyle = "#ff6a68";
          c.fillRect(icx - 8, icy - 4, 6, 6);
          c.fillRect(icx + 2, icy - 4, 6, 6);
          c.fillRect(icx - 8, icy - 1, 16, 6);
          c.fillRect(icx - 5, icy + 5, 10, 3);
          c.fillStyle = "#ffffff";
          c.fillRect(icx + 9, icy - 10, 3, 12);
          c.fillRect(icx + 5, icy - 6, 11, 4);
        } else if (o.kind === "rareUpgrade") {
          /* 精选词条：星 + 外环 */
          c.strokeStyle = o.color; c.lineWidth = 1.5;
          c.beginPath(); c.arc(icx, icy, 17, 0, 6.3); c.stroke();
          c.fillStyle = o.color;
          c.beginPath();
          for (var k2 = 0; k2 < 10; k2++) {
            var a2 = -Math.PI / 2 + k2 * Math.PI / 5;
            var rr2 = k2 % 2 === 0 ? 11 : 4.5;
            var px2 = icx + Math.cos(a2) * rr2, py2 = icy + Math.sin(a2) * rr2;
            if (k2 === 0) c.moveTo(px2, py2); else c.lineTo(px2, py2);
          }
          c.closePath(); c.fill();
        } else if (o.kind === "atkBuff") {
          /* 狂暴：向上箭头 + 火焰 */
          c.fillStyle = o.color;
          c.beginPath();
          c.moveTo(icx, icy - 12);
          c.lineTo(icx + 9, icy - 1);
          c.lineTo(icx + 3, icy - 1);
          c.lineTo(icx + 3, icy + 11);
          c.lineTo(icx - 3, icy + 11);
          c.lineTo(icx - 3, icy - 1);
          c.lineTo(icx - 9, icy - 1);
          c.closePath(); c.fill();
          c.fillStyle = "#ffd08a";
          c.fillRect(icx - 1, icy + 2, 2, 6);
        } else if (o.kind === "speed") {
          /* 疾风：三道速度线 */
          c.fillStyle = o.color;
          for (var sp = 0; sp < 3; sp++) {
            var sy2 = icy - 8 + sp * 8;
            c.fillRect(icx - 12, sy2, 18, 3);
            c.fillRect(icx - 12 + sp * 3, sy2, 5, 3);
          }
        } else if (o.kind === "crit") {
          /* 致命：准星爆点 */
          c.strokeStyle = o.color; c.lineWidth = 2;
          c.beginPath(); c.arc(icx, icy, 9, 0, 6.3); c.stroke();
          c.fillStyle = o.color;
          c.fillRect(icx - 1, icy - 14, 2, 7);
          c.fillRect(icx - 1, icy + 7, 2, 7);
          c.fillRect(icx - 14, icy - 1, 7, 2);
          c.fillRect(icx + 7, icy - 1, 7, 2);
        } else if (o.kind === "magnet") {
          /* 磁力：U 形磁铁 */
          c.strokeStyle = o.color; c.lineWidth = 5;
          c.beginPath();
          c.arc(icx, icy + 1, 9, Math.PI, 0);
          c.stroke();
          c.fillStyle = "#e8e8ff";
          c.fillRect(icx - 12, icy + 1, 6, 8);
          c.fillRect(icx + 6, icy + 1, 6, 8);
        } else if (o.kind === "goldBag") {
          /* 金币袋：袋口 + 溢出硬币 */
          c.fillStyle = o.color;
          c.beginPath();
          c.moveTo(icx - 10, icy + 10);
          c.lineTo(icx - 7, icy - 4);
          c.lineTo(icx + 7, icy - 4);
          c.lineTo(icx + 10, icy + 10);
          c.closePath(); c.fill();
          c.fillStyle = "#fff0a0";
          c.fillRect(icx - 8, icy - 8, 16, 4);
          c.fillRect(icx - 5, icy - 14, 10, 6);
        } else if (o.kind === "revive") {
          /* 凤凰：火羽 */
          c.fillStyle = o.color;
          c.beginPath();
          c.moveTo(icx, icy - 13);
          c.quadraticCurveTo(icx + 11, icy - 2, icx + 5, icy + 11);
          c.quadraticCurveTo(icx, icy + 5, icx - 5, icy + 11);
          c.quadraticCurveTo(icx - 11, icy - 2, icx, icy - 13);
          c.closePath(); c.fill();
          c.fillStyle = "#ffe8a0";
          c.beginPath();
          c.moveTo(icx, icy - 5);
          c.quadraticCurveTo(icx + 5, icy + 1, icx + 2, icy + 8);
          c.quadraticCurveTo(icx, icy + 4, icx - 2, icy + 8);
          c.quadraticCurveTo(icx - 5, icy + 1, icx, icy - 5);
          c.closePath(); c.fill();
        } else if (o.kind === "multiShot") {
          /* 多重：三管并列 */
          c.fillStyle = o.color;
          c.fillRect(icx - 11, icy - 4, 6, 14);
          c.fillRect(icx - 3, icy - 9, 6, 19);
          c.fillRect(icx + 5, icy - 4, 6, 14);
          c.fillStyle = "#ffffff";
          c.fillRect(icx - 3, icy - 9, 6, 3);
        } else if (o.kind === "summon") {
          /* 一叠秘典：抽卡的视觉钩子 */
          c.fillStyle = "#f0b830";
          c.fillRect(icx - 10, icy - 12, 15, 20);
          c.fillStyle = "#fff0a0";
          c.fillRect(icx - 7, icy - 14, 15, 20);
          c.fillStyle = "#7a4a10";
          c.fillRect(icx - 4, icy - 7, 9, 6);
          c.fillRect(icx - 4, icy + 1, 6, 2);
        } else if (o.kind === "weapon") {
          /* 枪：枪管 + 握把，颜色跟武器走 */
          c.fillStyle = o.color;
          c.fillRect(icx - 11, icy - 4, 19, 6);
          c.fillRect(icx + 4, icy - 6, 8, 3);
          c.fillRect(icx - 7, icy + 2, 6, 9);
          c.fillStyle = "#e8e8ff";
          c.fillRect(icx - 11, icy - 3, 3, 4);
          c.fillStyle = "#0a0a12";
          c.fillRect(icx - 2, icy - 2, 4, 2);
        } else {
          c.fillStyle = "#e04ab0";
          c.beginPath();
          for (var k = 0; k < 10; k++) {
            var a = -Math.PI / 2 + k * Math.PI / 5;
            var rr = k % 2 === 0 ? 12 : 5;
            var px = icx + Math.cos(a) * rr, py = icy + Math.sin(a) * rr;
            if (k === 0) c.moveTo(px, py); else c.lineTo(px, py);
          }
          c.closePath(); c.fill();
        }
        c.globalAlpha = 1;

        this.text(o.name, x + cw / 2, y0 + 84, o.sold ? "#4a4a58" : "#e8e8ff", 17, "center");
        this._wrapText(o.desc, x + cw / 2, y0 + 106, cw - 28, 14, o.sold ? "#3a3a48" : "#8a98b0", 11);

        /* 价格 */
        if (o.sold) {
          this.text("已 售 出", x + cw / 2, y0 + ch - 18, "#3a3a48", 12, "center");
        } else if (o.discounted) {
          /* 半价：原价压暗 + 折扣价高亮，角标标 -50% */
          this.text(String(o.origPrice), x + cw / 2 - 24, y0 + ch - 18, "#6a6a7a", 10, "center");
          this.text(o.price + " 金币", x + cw / 2 + 18, y0 + ch - 18, afford ? "#7fe0a0" : "#8a3a3a", 13, "center");
          this.rpanel(x + cw - 36, y0 + 8, 30, 15, "rgba(20,60,40,0.9)", "#7fe0a0", 1, 4);
          this.text("-50%", x + cw - 21, y0 + 19, "#7fe0a0", 9, "center");
        } else {
          this.text(o.price + " 金币", x + cw / 2, y0 + ch - 18, afford ? "#f0c040" : "#8a3a3a", 13, "center");
        }

        this.keycap(x + 8, y0 + ch - 30, String(i + 1), 18, hover);
      }

      var keys = [];
      for (var ki = 0; ki < n; ki++) keys.push(ki + 1);
      this.text("按 " + keys.join(" / ") + " 购买 · 空格 继续（不买也行）", this.UW / 2, y0 + ch + 34, "#8a8aaa", 12, "center");
      var curWp = PR.Weapons.get(PR.Player.weapon);
      this.text("手中武器：" + curWp.name + " · " + curWp.tag, this.UW / 2, y0 + ch + 56, curWp.color, 11, "center");

      /* 刷新按钮：右下角，10 金币重掷 */
      var rb = this.shopRerollBox();
      var can = PR.Game.gold >= 10;
      this.rect(rb.x, rb.y, rb.w, rb.h, can ? "rgba(40,30,70,0.9)" : "rgba(16,14,24,0.9)");
      this.box(rb.x, rb.y, rb.w, rb.h, can ? this.acc() : "#3a3a48", 1);
      this.text("R 刷新 " + PR.Game.rerollCost() + "G", rb.x + rb.w / 2, rb.y + rb.h / 2, can ? "#e8d8ff" : "#5a5a68", 12, "center");
      this.shopRerollRect = rb;

      if (flash > 0) {
        c.globalAlpha = Math.min(0.25, flash);
        c.fillStyle = "#ffffff";
        c.fillRect(0, 0, this.UW, this.UH);
        c.globalAlpha = 1;
      }
    },


    shopRerollBox: function () {
      /* 放在提示文字右侧同一行，避免小窗口下被裁到画面外 */
      return { x: this.UW - 150, y: 404, w: 132, h: 30 };
    },

    shopRerollHit: function (mx, my) {
      var b = this.shopRerollRect || this.shopRerollBox();
      return mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h;
    },

    /* ============================================================
       秘典召唤（抽卡翻牌）
       ============================================================ */
    drawSummon: function (S) {
      var c = this.ctx;
      var cx = this.UW / 2;

      c.fillStyle = "rgba(4,3,12,0.93)";
      c.fillRect(0, 0, this.UW, this.UH);

      this.text("秘 典 召 唤", cx, 62, "#f0c860", 28, "center", "#3a2400");
      this.text("本局第 " + S.draws + " 抽 · 累计 " + S.lifetime + " 抽 · 已获得 " + S.count() + " 张秘典",
        cx, 92, "#8a8aaa", 12, "center");
      this.text(S.setComplete ? "SSR 图鉴 3/3 · 裂隙主宰已觉醒"
          : ("SSR 图鉴 " + S.ssrProgress() + "/3 · 集齐触发裂隙主宰"),
        cx, 110, S.setComplete ? "#ffd45e" : "#7a6a4a", 11, "center");

      var rev = S.reveal;
      if (!rev) return;

      var info = S.RARITY[rev.rarity];
      var t = S.t;

      /* 稀有度光束：SSR 会铺满整个屏幕，这是上头的视觉钩子 */
      if (rev.rarity === "SR" || rev.rarity === "SSR") {
        var rays = rev.rarity === "SSR" ? 16 : 10;
        var spin = t * 0.9;
        c.save();
        c.translate(cx, 252);
        c.globalAlpha = (rev.rarity === "SSR" ? 0.20 : 0.12) * Math.min(1, t * 3);
        c.fillStyle = info.color;
        for (var r = 0; r < rays; r++) {
          var a = spin + (r / rays) * Math.PI * 2;
          var len = rev.rarity === "SSR" ? 520 : 320;
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(Math.cos(a - 0.06) * len, Math.sin(a - 0.06) * len);
          c.lineTo(Math.cos(a + 0.06) * len, Math.sin(a + 0.06) * len);
          c.closePath();
          c.fill();
        }
        c.restore();
        c.globalAlpha = 1;
      }

      /* 翻牌：先小后弹回来 */
      var pop = t < 0.18 ? 0.2 + 0.8 * (t / 0.18) : 1;
      if (t >= 0.18 && t < 0.34) {
        var u = (t - 0.18) / 0.16;
        pop = 1 + Math.sin(u * Math.PI) * 0.06;
      }
      var cw = 208, ch = 244;

      c.save();
      c.translate(cx, 250);
      c.scale(pop, pop);

      /* 外发光 */
      c.shadowColor = info.glow;
      c.shadowBlur = rev.rarity === "SSR" ? 40 : (rev.rarity === "SR" ? 26 : 12);
      c.fillStyle = info.color;
      c.fillRect(-cw / 2 - 3, -ch / 2 - 3, cw + 6, ch + 6);
      c.shadowBlur = 0;

      /* 卡面 */
      c.fillStyle = "#100c1c";
      c.fillRect(-cw / 2, -ch / 2, cw, ch);
      c.fillStyle = "rgba(255,255,255,0.035)";
      c.fillRect(-cw / 2 + 4, -ch / 2 + 4, cw - 8, ch - 8);
      this.box(-cw / 2, -ch / 2, cw, ch, info.color, 2);

      /* 顶部稀有度条 */
      c.fillStyle = info.color;
      c.fillRect(-cw / 2, -ch / 2, cw, 5);

      /* 中央徽记：不同稀有度不同层数 */
      var layers = rev.rarity === "SSR" ? 4 : (rev.rarity === "SR" ? 3 : (rev.rarity === "R" ? 2 : 1));
      for (var k = 0; k < layers; k++) {
        var rr = 24 + k * 9 + Math.sin(t * 3 + k) * 1.5;
        c.globalAlpha = 0.30 + 0.12 * k;
        c.strokeStyle = info.glow;
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(0, -52, rr, t * (0.4 + k * 0.2), t * (0.4 + k * 0.2) + Math.PI * 1.55);
        c.stroke();
      }
      c.globalAlpha = 1;
      c.fillStyle = info.glow;
      c.fillRect(-6, -58, 12, 12);
      c.fillStyle = info.color;
      c.fillRect(-3, -55, 6, 6);

      /* 稀有度 / 名称 / 效果 */
      this.text(rev.rarity, 0, -6, info.color, 16, "center", "#000");
      this.text(rev.def.name, 0, 24, "#f0e8ff", 19, "center", "#000");
      if (rev.lv > 1) {
        this.rect(52, -ch / 2 + 12, 42, 20, "rgba(0,0,0,0.55)");
        this.box(52, -ch / 2 + 12, 42, 20, info.color, 1);
        this.text("Lv." + rev.lv, 73, -ch / 2 + 22, info.glow, 11, "center");
      }
      this._wrapText(rev.def.desc, 0, 56, cw - 32, 18, "#b8c0d8", 12, "center");
      c.restore();

      /* 五连汇总 */
      if (S.batch) {
        this.text("本次五连：" + S.batchSummary(), cx, 390, info.color, 13, "center");
      }

      /* 保底进度 */
      this.text("距离 SR 保底 " + S.toSr() + " 抽   ·   距离 SSR 保底 " + S.toSsr() + " 抽",
        cx, 418, "#7a86a8", 12, "center");

      /* 已获得列表（最多显示 5 条） */
      var names = [];
      for (var id in S.owned) {
        if (!Object.prototype.hasOwnProperty.call(S.owned, id)) continue;
        for (var i = 0; i < S.POOL.length; i++) {
          if (S.POOL[i].id === id) {
            names.push(S.POOL[i].name + "×" + S.owned[id]);
            break;
          }
        }
      }
      if (names.length) {
        var shown = names.slice(-5).join("  ·  ") + (names.length > 5 ? " …" : "");
        this.text("已持有：" + shown, cx, 444, "#5a6484", 10, "center");
      }

      this.text("概率  N 55%  ·  R 30%  ·  SR 12%  ·  SSR 3%", cx, 464, "#4a5470", 10, "center");

      var canBuy = PR.Game.gold >= S.cost;
      var canBatch = PR.Game.gold >= S.batchCost;
      this.text(canBatch
          ? "空格 单抽 " + S.cost + "   ·   5 五连 " + S.batchCost + "（省 30）   ·   ESC 返回商店"
          : (canBuy
            ? "空格 单抽 " + S.cost + "   ·   5 五连需要 " + S.batchCost + " 金币   ·   ESC 返回商店"
            : "金币不足，空格返回商店"),
        cx, 486, canBuy ? "#f0c860" : "#8a5a5a", 13, "center");
    },

    /* ============================================================
       暂停
       ============================================================ */
    /* 菜单项几何只写一处：绘制与点击判定共用，杜绝"点 A 开 B" */
    PAUSE_ITEMS: ["继续", "重新开始", "返回标题"],
    pauseItemRect: function (i) {
      return { x: this.UW / 2 - 110, y: 280 + i * 42 - 15, w: 220, h: 30 };
    },
    pauseHit: function (mx, my) {
      for (var i = 0; i < this.PAUSE_ITEMS.length; i++) {
        var r = this.pauseItemRect(i);
        if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return i;
      }
      return -1;
    },

    drawPause: function (menuIndex, showStats) {
      var c = this.ctx;
      /* 渐晕 + 面板容器 */
      var grad = c.createRadialGradient(this.UW / 2, this.UH / 2, 60, this.UW / 2, this.UH / 2, this.UH);
      grad.addColorStop(0, "rgba(8,6,18,0.72)");
      grad.addColorStop(1, "rgba(2,2,6,0.92)");
      c.fillStyle = grad;
      c.fillRect(0, 0, this.UW, this.UH);
      this.rect(this.UW / 2 - 330, 128, 660, 300, "rgba(10,8,22,0.82)");
      this.box(this.UW / 2 - 330, 128, 660, 300, "rgba(120,90,180,0.35)", 1);

      this.text("暂 停", this.UW / 2, 170, "#e8d8ff", 34, "center", "#2a1040");
      this.text(showStats ? "当前 Build 属性" : "裂隙还在等你", this.UW / 2, 204, "#5a6a8a", 12, "center");

      if (showStats) {
        var s = PR.Player.stats;
        var pct = function (v) { return Math.round(v * 100) + "%"; };
        var rows = [
          ["伤害倍率", "×" + s.damage.toFixed(2)],
          ["攻击速度", "×" + s.atkSpeed.toFixed(2)],
          ["法术强度", "×" + s.spellPower.toFixed(2)],
          ["暴击率", pct(s.crit)],
          ["暴击伤害", "×" + s.critMul.toFixed(1)],
          ["移动速度", "×" + s.moveSpeed.toFixed(2)],
          ["生命偷取", pct(s.lifesteal)],
          ["额外弹数", "+" + s.multishot],
          ["穿透", "+" + s.pierce],
          ["冷却缩减", pct(1 - 1 / s.cdr)],
          ["拾取范围", Math.round(s.magnet) + "px"],
          ["经验加成", "×" + s.xpGain.toFixed(2)],
          ["燃烧强化", "×" + s.burn.toFixed(2)],
          ["连锁弹跳", "+" + s.chainBonus],
          ["冲刺冷却", "×" + s.dashCdMul.toFixed(2)],
          ["回蓝速度", "×" + s.manaRegenMul.toFixed(2)],
          ["反伤", Math.round(s.thorns)],
          ["腐蚀概率", pct(s.toxic)]
        ];
        var colSize = Math.ceil(rows.length / 2);
        var y0 = 236;
        for (var i = 0; i < rows.length; i++) {
          var col = i >= colSize ? 1 : 0;
          var row = i % colSize;
          var x = col === 0 ? 200 : 520;
          var yy = y0 + row * 25;
          var hot = (i === 0 || i === 1 || i === 2 || i === 3);
          this.text(rows[i][0], x, yy, hot ? this.acc() : "#6a7a9a", 12, "left");
          this.text(rows[i][1], x + 240, yy, hot ? "#ffe888" : "#c8d0e0", 13, "right");
        }
        this.text("秘典 " + PR.Summon.count() + " 张 · 成就 " + PR.Achievements.count() + "/" + PR.Achievements.defs.length,
          this.UW / 2, this.UH - 50, "#6a7a9a", 11, "center");
        this.text("TAB 返回菜单 · ESC 继续游戏", this.UW / 2, this.UH - 26, "#5a6a8a", 11, "center");
        return;
      }

      var items = this.PAUSE_ITEMS;
      var mx = PR.Input.uiX(), my = PR.Input.uiY();
      var hoverIdx = this.pauseHit(mx, my);
      for (var j = 0; j < items.length; j++) {
        var r = this.pauseItemRect(j);
        var active = j === menuIndex || j === hoverIdx;
        if (active) {
          this.rect(r.x, r.y, r.w, r.h, "rgba(169,122,232,0.16)");
          this.box(r.x, r.y, r.w, r.h, this.acc(), 1);
        }
        this.text(items[j], this.UW / 2, r.y + r.h / 2, active ? "#e8d8ff" : "#6a6a8a", 18, "center");
      }

      this.text("TAB 查看 Build 属性", this.UW / 2, 408, "#5ce0c0", 12, "center");
      this.text("当前分数 " + PR.Game.score + " · 第 " + PR.Game.wave + " 波 · LV." + PR.Player.level +
        " · 秘典 " + PR.Summon.count() + " 张",
        this.UW / 2, this.UH - 50, "#6a7a9a", 11, "center");
    },

    /* ============================================================
       结算
       ============================================================ */
    drawGameOver: function (t) {
      var c = this.ctx;
      var a = M.clamp01(t / 0.6);
      c.globalAlpha = a;
      c.fillStyle = "rgba(10,2,4,0.86)";
      c.fillRect(0, 0, this.UW, this.UH);

      this.pixelText("YOU DIED", this.UW / 2, 120, 9, "#ff6a5a", "#8a1018", "#200004", 1);
      this.text("裂隙吞没了你", this.UW / 2, 200, "#6a3a3a", 14, "center");

      var g = PR.Game;
      var y = 250;
      var rows = [
        ["最终分数", String(g.score)],
        ["抵达波次", "第 " + g.wave + " 波"],
        ["角色等级", "LV." + PR.Player.level],
        ["击杀数", String(g.kills)],
        ["存活时间", Math.floor(g.playTime / 60) + " 分 " + Math.floor(g.playTime % 60) + " 秒"]
      ];
      this.rect(this.UW / 2 - 176, y - 26, 352, rows.length * 28 + 26, "rgba(5,3,8,0.74)");
      this.box(this.UW / 2 - 176, y - 26, 352, rows.length * 28 + 26, "#2a1620", 1);
      for (var i = 0; i < rows.length; i++) {
        this.text(rows[i][0], this.UW / 2 - 152, y + i * 28, "#5a6a8a", 13, "left");
        this.text(rows[i][1], this.UW / 2 + 152, y + i * 28, "#c8d0e0", 14, "right");
      }

      if (g.newRecord) {
        this.text("★ 新纪录 ★", this.UW / 2, y + 160, "#ffe888", 18, "center");
      }

      this.drawBuildLine(444);
      this.text("按 空格 重新开始 · ESC 返回标题", this.UW / 2, this.UH - 48, "#6a6a8a", 12, "center");
      c.globalAlpha = 1;
    },

    /* 结算 Build 摘要：把本局叠出的词条和秘典亮出来，给收藏欲一个兑现点 */
    drawBuildLine: function (y) {
      var top = [];
      var stack = PR.Upgrades.stacks;
      for (var i = 0; i < PR.Upgrades.pool.length; i++) {
        var d = PR.Upgrades.pool[i];
        if (stack[d.id] > 0) top.push({ name: d.name, n: stack[d.id] });
      }
      top.sort(function (a, b) { return b.n - a.n; });
      var parts = [];
      for (var k = 0; k < Math.min(3, top.length); k++) {
        parts.push(top[k].name + "×" + top[k].n);
      }
      var text = parts.length ? parts.join(" · ") : "本局未选词条";
      this.text("本局 Build：" + text + "    「秘典 " + PR.Summon.count() + " 张」",
        this.UW / 2, y, "#5a8a7a", 11, "center");
    },

    drawVictory: function (t) {
      var c = this.ctx;
      var a = M.clamp01(t / 0.8);
      c.globalAlpha = a;

      var grad = c.createRadialGradient(this.UW / 2, this.UH / 2, 30, this.UW / 2, this.UH / 2, this.UH);
      grad.addColorStop(0, "rgba(60,40,10,0.55)");
      grad.addColorStop(1, "rgba(6,4,10,0.94)");
      c.fillStyle = grad;
      c.fillRect(0, 0, this.UW, this.UH);

      this._confetti(t);
      var camp = PR.Game.campaignClear;
      this.pixelText(camp ? "CLEAR" : "VICTORY", this.UW / 2, 108, 10, "#fff4c0", "#d0a020", "#2a1a00", 1);
      this.text(camp
        ? "主线 第 " + PR.Game.stage + " 关通过 · 裂隙暂歇"
        : "裂隙已闭合 · 你活着走出来了", this.UW / 2, 192, "#a08a5a", 14, "center");

      var g = PR.Game;
      var y = 244;
      var rows = [
        ["最终分数", String(g.score)],
        ["击杀数", String(g.kills)],
        ["角色等级", "LV." + PR.Player.level],
        ["存活时间", Math.floor(g.playTime / 60) + " 分 " + Math.floor(g.playTime % 60) + " 秒"],
        ["最高连击", "x" + g.bestCombo],
        ["秘典收集", PR.Summon.count() + " 张" + (PR.Summon.setComplete ? " · 裂隙主宰" : "")]
      ];
      this.rect(this.UW / 2 - 176, y - 26, 352, rows.length * 28 + 26, "rgba(8,5,2,0.76)");
      this.box(this.UW / 2 - 176, y - 26, 352, rows.length * 28 + 26, "#3a2a10", 1);
      for (var i = 0; i < rows.length; i++) {
        this.text(rows[i][0], this.UW / 2 - 152, y + i * 28, "#8a7a5a", 13, "left");
        this.text(rows[i][1], this.UW / 2 + 152, y + i * 28, "#f0e0b0", 14, "right");
      }

      this.drawBuildLine(452);
      this.text("空格 再来一局 · E 继续无尽 · ESC 返回标题", this.UW / 2, this.UH - 48, "#6a6a8a", 12, "center");
      c.globalAlpha = 1;
    },

    /* 胜利彩带：纯 UI 层粒子，按时间确定性运动 */
    _confetti: function (t) {
      var c = this.ctx;
      var cols = ["#ffe888", "#e04ab0", "#4a8cf0", "#7ad8f0", "#9ff0c0", "#ff9a6a"];
      for (var i = 0; i < 46; i++) {
        var seed = i * 97.13;
        var speed = 42 + (i % 7) * 13;
        var y = ((t * speed + (i * 53) % 540) % 600) - 30;
        var x = ((i * 137) % 960) + Math.sin(t * 1.6 + seed) * 26;
        var w = 3 + (i % 3) * 2;
        var h = 2 + (i % 2) * 2;
        c.globalAlpha = 0.55 + (i % 4) * 0.1;
        c.fillStyle = cols[i % cols.length];
        c.fillRect(x, y, w, h);
        c.globalAlpha = 1;
      }
    },

    /* ============================================================
       特效画廊
       ============================================================ */

    /* ============================================================
       帮助
       ============================================================ */

    /* 命中准星反馈（敌人受击时短暂放大） */
    drawHitMarker: function (x, y, t) {
      var c = this.ctx;
      var a = M.clamp01(t);
      c.globalAlpha = a;
      c.strokeStyle = "#ffffff";
      c.lineWidth = 2;
      var r = 6 + (1 - a) * 4;
      c.beginPath();
      c.moveTo(x - r, y - r); c.lineTo(x - r * 0.4, y - r * 0.4);
      c.moveTo(x + r, y - r); c.lineTo(x + r * 0.4, y - r * 0.4);
      c.moveTo(x - r, y + r); c.lineTo(x - r * 0.4, y + r * 0.4);
      c.moveTo(x + r, y + r); c.lineTo(x + r * 0.4, y + r * 0.4);
      c.stroke();
      c.globalAlpha = 1;
    }
  };

  PR.HUD = HUD;

})(window.PR);
