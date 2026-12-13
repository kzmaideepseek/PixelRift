/* ============================================================
   player.js — 玩家：裂隙秘术师
   移动 / 冲刺 / 普攻 / 四个元素法术 / 属性成长 / 像素小人绘制
   ============================================================ */
(function (PR) {
  "use strict";

  var M = PR.M;
  var PAL = PR.PAL;
  var In = PR.Input;

  var Player = {
    x: 0, y: 0,
    vx: 0, vy: 0,
    r: 5,
    facing: 0,

    /* 生命 / 法力 */
    hp: 100, maxHp: 100,
    mana: 100, maxMana: 100,
    manaRegen: 9,
    manaDelay: 0,

    /* 成长 */
    level: 1,
    xp: 0,
    xpNext: 10,

    /* 属性（可被升级强化） */
    stats: null,

    /* 攻击 */
    atkTimer: 0,
    atkCd: 0.30,
    weapon: "wand",

    /* 冲刺 */
    dashT: 0,
    dashCd: 0,
    dashDir: 0,
    dashReady: 1.1,

    /* 状态 */
    invuln: 0,
    hurtFlash: 0,
    walkT: 0,
    bob: 0,
    squash: 1,
    dead: false,
    trailT: 0,

    /* 法术表 */
    spells: null,

    /* 长按瞄准：按下进入瞄准态，松开发射。
       aimSpell=null 表示未在瞄准；aimT 用于蓄力演出。 */
    aimSpell: null,
    aimT: 0,

    /* ---------------- 技能键位（可自定义） ----------------
       存档 settings.spells 里存 4 个 KeyboardEvent.code；
       label 只负责显示，真正判定走 In.pressed(code)，改键零成本。 */
    DEFAULT_BINDS: ["KeyQ", "KeyE", "KeyR", "KeyF"],
    BIND_NAMES: ["技能一", "技能二", "技能三", "技能四"],

    bindCode: function (i) {
      var s = PR.Save && PR.Save.data && PR.Save.data.settings;
      var arr = s && s.spells;
      if (arr && arr[i]) return arr[i];
      return this.DEFAULT_BINDS[i] || "KeyQ";
    },

    /* code → 显示标签（键盘上那一个字符，够短才塞得进键帽） */
    keyLabel: function (code) {
      if (!code) return "?";
      var m = /^Key([A-Z])$/.exec(code);
      if (m) return m[1];
      m = /^Digit(\d)$/.exec(code);
      if (m) return m[1];
      m = /^Numpad(\d)$/.exec(code);
      if (m) return "小" + m[1];
      m = /^F(\d{1,2})$/.exec(code);
      if (m) return "F" + m[1];
      var map = {
        Space: "空格", ShiftLeft: "左Shift", ShiftRight: "右Shift",
        ControlLeft: "左Ctrl", ControlRight: "右Ctrl",
        AltLeft: "左Alt", AltRight: "右Alt",
        ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→",
        Tab: "Tab", CapsLock: "Caps", Enter: "回车", Backspace: "退格",
        Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'",
        BracketLeft: "[", BracketRight: "]", Backslash: "\\",
        Minus: "-", Equal: "=", Backquote: "`"
      };
      return map[code] || code.replace(/^(Key|Digit)/, "");
    },

    /* 把存档键位套到法术表（改键 / 读档 / 开局都调这个） */
    applyBinds: function () {
      if (!this.spells) return;
      for (var i = 0; i < this.spells.length && i < 4; i++) {
        this.spells[i].key = this.bindCode(i);
        this.spells[i].label = this.keyLabel(this.spells[i].key);
      }
    },

    /* ---------------- 初始化 ---------------- */
    reset: function () {
      this.x = PR.WW / 2;
      this.y = PR.WH / 2 + 30;
      this.vx = 0; this.vy = 0;
      this.facing = -Math.PI / 2;

      this.maxHp = 100; this.hp = 100;
      this.hpGhost = 100;     /* 血条余像：掉血后白色残影缓慢追上来 */
      this.slowT = 0;
      this.maxMana = 100; this.mana = 100;
      this.manaRegen = 9;

      this.level = 1;
      this.xp = 0;
      this.xpNext = 11;

      this.atkTimer = 0;
      this.weapon = "wand";
      this.dashT = 0;
      this.dashCd = 0;
      this.invuln = 1.2;
      this.hurtFlash = 0;
      this.walkT = 0;
      this.dead = false;
      this.trailT = 0;
      this.warnT = 0;
      this.sealCd = 0;   /* 技能被封印后的保护期，避免连环封印搞心态 */
      this.dashHit = [];
      this.aimSpell = null;
      this.aimT = 0;
      this.reviveReady = false;
      this.tempShield = 0;


      this.stats = {
        damage: 1,          /* 全局伤害倍率 */
        atkSpeed: 1,        /* 攻速倍率 */
        spellPower: 1,      /* 法术强度 */
        crit: 0.05,         /* 暴击率 */
        critMul: 2.0,
        moveSpeed: 1,
        lifesteal: 0,
        multishot: 0,       /* 额外弹数 */
        pierce: 0,
        cdr: 1,             /* 冷却缩减倍率 */
        magnet: 26,
        xpGain: 1,
        burn: 1,
        chainBonus: 0,
        dashCdMul: 1,
        manaRegenMul: 1,
        thorns: 0,
        toxic: 0,
        killHeal: 0         /* 血契：每次击杀回血 */
      };

      this.spells = [];
      this.weaponOwned = null;

      /* 套用玩家自定义键位（设置页改完、读档后都会走这里） */
      this.applyBinds();
      this.applyWeapon();
    },

    /* ---- 单武器制：整局只有一把，开局选定 ---- */
    applyWeapon: function () {
      var S = PR.Save && PR.Save.data && PR.Save.data.settings;
      var id = (S && S.weapon) || PR.Weapons.DEFAULT;
      if (!PR.Weapons.defs[id]) id = PR.Weapons.DEFAULT;
      this.weapon = id;
      this.weaponLv = 1;          /* 本局武器等级：每局重置 */
      this.weaponKills = 0;
      this.atkTimer = 0;
      /* 每把武器有自己的一套四技能（5 秒冷却） */
      this.spells = PR.Skills.forWeapon(id);
      this.applyBinds();
    },

    /* 局内换武器：只换手里的，等级与技能跟着换，等级不重置 */
    switchWeapon: function (id) {
      if (!PR.Weapons.defs[id]) return false;
      if (this.weapon === id) return false;
      var owned = (PR.Save && PR.Save.data && PR.Save.data.ownedWeapons) || [];
      if (owned.indexOf(id) < 0) {
        this._warn("未解锁：去商城");
        return false;
      }
      var keepLv = this.weaponLv;
      this.weapon = id;
      this.weaponLv = keepLv || 1;
      this.atkTimer = 0;
      this.spells = PR.Skills.forWeapon(id);
      this.applyBinds();
      PR.Audio.play("ui_ok", 0);
      PR.FX.play("arcane/rune-circle", this.x, this.y, { r: 16 });
      var wp = PR.Weapons.get(id);
      PR.Game.floatText(this.x, this.y - 34, "切换 · " + wp.name, wp.color);
      return true;
    },

    /* 局内可选武器列表（按武器库顺序过滤已拥有） */
    ownedWeaponList: function () {
      var owned = (PR.Save && PR.Save.data && PR.Save.data.ownedWeapons) || [];
      var out = [];
      for (var i = 0; i < PR.Weapons.order.length; i++) {
        if (owned.indexOf(PR.Weapons.order[i]) >= 0) out.push(PR.Weapons.order[i]);
      }
      return out;
    },

    /* 本局武器升级（升级卡 / 商栈淬炼都走这里） */
    weaponLevelUp: function () {
      if (this.weaponLv >= PR.Weapons.MAX_LEVEL) return false;
      this.weaponLv++;
      PR.Game.floatText(this.x, this.y - 40, "武 器 强 化 Lv." + this.weaponLv, "#ffe888");
      PR.FX.play("ui/level-up", this.x, this.y, {});
      return true;
    },

    /* 切成另一把武器（仅开局选武器时用，局内不再换） */
    setWeapon: function (id) {
      if (!PR.Weapons.defs[id]) return false;
      this.weapon = id;
      this.atkTimer = 0;
      return true;
    },

    /* 派生武器属性：等级成长 + 全局词条倍率，全部在这份副本上算 */
    weaponStats: function () {
      var wp = PR.Weapons.get(this.weapon);
      var lv = this.weaponLv || 1;
      var lvDmg = 1 + (lv - 1) * 0.12;                 /* 每级 +12% 伤害 */
      var lvCd = Math.pow(0.965, lv - 1);              /* 每级 -3.5% 冷却 */
      var s = {
        id: wp.id, kind: wp.kind || "shot", cat: wp.cat || "gun",
        count: wp.count || 1, dmg: wp.dmg || 10, cd: wp.cd || 0.4, speed: wp.speed || 260,
        spread: wp.spread || 0, life: wp.life || 0.9, r: wp.r || 3,
        pierce: wp.pierce || 0, knock: wp.knock || 0,
        element: wp.element, burnHit: wp.burnHit || 0, slowHit: wp.slowHit || 0,
        poisonHit: wp.poisonHit || 0, chainHit: wp.chainHit || 0,
        split: wp.split || 0, lifesteal: wp.lifesteal || 0, shatter: !!wp.shatter,
        range: wp.range || 48, arc: wp.arc || 1.6,
        style: wp.style, color: wp.color, sound: wp.sound, fx: wp.fx,
        lv: lv
      };

      /* 等级成长：伤害线性、冷却递减；4/7/10 级给一次质变 */
      s.dmg *= lvDmg;
      s.cd *= lvCd;
      if (lv >= 4) s.count += 1;
      if (lv >= 7) s.pierce += 1;
      if (lv >= 10) s.dmg *= 1.15;
      if (s.kind === "melee" && lv >= 6) s.range += 8;
      if (s.kind === "melee" && lv >= 9) s.arc += 0.3;

      /* 全局词条 */
      s.dmg *= this.stats.damage;
      s.cd /= this.stats.atkSpeed;
      s.pierce += this.stats.pierce;
      s.lifesteal += this.stats.lifesteal;
      return s;
    },

    /* ---------------- 每帧 ---------------- */
    update: function (dt) {
      if (this.dead) return;

      var g = PR.Game;

      /* 计时器 */
      this.atkTimer -= dt;
      this.dashCd -= dt;
      this.invuln -= dt;
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 4);
      this.castFlash = Math.max(0, (this.castFlash || 0) - dt * 1.5);
      this.warnT = Math.max(0, (this.warnT || 0) - dt);

      var i;
      for (i = 0; i < this.spells.length; i++) {
        if (this.spells[i].t > 0) this.spells[i].t -= dt;
        if (this.spells[i].sealed > 0) this.spells[i].sealed = Math.max(0, this.spells[i].sealed - dt);
      }
      if (this.sealCd > 0) this.sealCd -= dt;

      /* 血条余像：掉血瞬间白条留在原处，再以固定速度缩回去 */
      if (this.hpGhost == null) this.hpGhost = this.hp;
      if (this.hpGhost > this.hp) {
        this.hpGhost = Math.max(this.hp, this.hpGhost - dt * 42);
      } else {
        this.hpGhost = this.hp;
      }

      /* 法力回复 */
      if (this.manaDelay > 0) this.manaDelay -= dt;
      if (this.manaDelay <= 0) {
        this.mana += this.manaRegen * this.stats.manaRegenMul * dt;
        if (this.mana > this.maxMana) this.mana = this.maxMana;
      }

      /* 瞄准：按住空格（键盘攻击）且未按鼠标时自动锁最近敌人，
         让纯键盘玩家也能玩；鼠标左键始终是手动瞄准，不抢控制权 */
      var aim = this._aimPoint();
      if (!In.mouse.left && In.down("Space")) {
        var autoTarget = PR.Game.nearestEnemy(this.x, this.y, 400);
        if (autoTarget) aim = { x: autoTarget.x, y: autoTarget.y };
      }
      this.facing = Math.atan2(aim.y - this.y, aim.x - this.x);

      /* 移动 */
      var ax = 0, ay = 0;
      if (this.dashT > 0) {
        /* 冲刺中：沿冲刺方向高速位移 */
        this.dashT -= dt;
        var ds = 340;

        /* 冲刺撞击：穿过敌人造成伤害（每次冲刺对同一目标只结算一次） */
        if (!this.dashHit) this.dashHit = [];
        var hitList = PR.Game.enemiesInRadius(this.x, this.y, 10);
        for (var hi = 0; hi < hitList.length; hi++) {
          var he = hitList[hi];
          if (this.dashHit.indexOf(he) >= 0) continue;
          this.dashHit.push(he);
          PR.Enemies.damage(he, 14 * this.stats.damage, "arcane", {
            dir: this.dashDir, knock: 110, color: PAL.get("arcane", 4)
          });
          PR.FX.play("melee/thrust", this.x, this.y, { ang: this.dashDir });
          PR.Audio.play("hit_heavy", this.x);
          PR.Camera.stop(0.03);
          if (this.dashHit.length <= 3) {
            PR.Arena.crack(this.x, this.y, { len: 16, arms: 3, hot: "#c8a8ff", life: 2.5 });
          }
        }
        this.vx = Math.cos(this.dashDir) * ds;
        this.vy = Math.sin(this.dashDir) * ds;
        this.trailT -= dt;
        if (this.trailT <= 0) {
          this.trailT = 0.018;
          PR.FX.play("arcane/blink-in", this.x, this.y, {});
          PR.Particles.spawn({
            x: this.x, y: this.y, vx: -this.vx * 0.15, vy: -this.vy * 0.15,
            life: 0.28, color: PAL.get("arcane", 4), glow: true, drag: 2, size: 2
          });
        }
        if (this.dashT <= 0) {
          this.vx *= 0.3;
          /* 冲刺收尾音：残影散开的"唰"，与起跳音分层 */
          if (!this._dashEnded) {
            this._dashEnded = true;
            PR.Audio.play("dash_after", this.x);
          }
        }
      } else {
        var axis = In.axis();
        var spd = 82 * this.stats.moveSpeed;
        /* 冰缓：被冰弹命中后短时间拖慢移动 */
        if (this.slowT > 0) { this.slowT -= dt; spd *= 0.55; }
        ax = axis.x * spd * 9;
        ay = axis.y * spd * 9;

        this.vx += ax * dt;
        this.vy += ay * dt;

        /* 摩擦 */
        var fr = Math.pow(0.0008, dt);
        if (axis.x === 0) this.vx *= fr;
        if (axis.y === 0) this.vy *= fr;

        var vlen = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        if (vlen > spd) {
          this.vx = this.vx / vlen * spd;
          this.vy = this.vy / vlen * spd;
        }
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      /* 边界 */
      this.x = PR.Arena.clampX(this.x, this.r);
      this.y = PR.Arena.clampY(this.y, this.r);
      /* 石柱挡路 */
      PR.Arena.pushOut(this);

      /* 危险地形：站上去持续掉血，每 0.7 秒结算一次 */
      var hz = PR.Arena.hazardAt(this.x, this.y);
      if (hz && !this.dead) {
        this.hazardAcc = (this.hazardAcc || 0) + dt;
        if (this.hazardAcc >= 0.7) {
          this.hazardAcc = 0;
          var tick = Math.max(1, Math.round(hz.dps * 0.7));
          this.hp -= tick;
          PR.FX.dmg(this.x, this.y - 12, tick, { color: "#ff9a4a" });
          PR.Audio.play("hurt", this.x);
          if (this.hp <= 0) this.die();
        }
      } else {
        this.hazardAcc = 0;
      }

      /* 走路动画 */
      var moving = Math.abs(this.vx) + Math.abs(this.vy) > 12;
      this.walkT += dt * (moving ? 10 : 3);
      this.bob = moving ? Math.round(Math.sin(this.walkT) * 1.2) : 0;
      this.squash = M.damp(this.squash, moving ? 1 : 1.02, 8, dt);

      /* 落地/停下时的小烟尘 */
      if (moving && M.rand() < dt * 6) {
        PR.Particles.spawn({
          x: this.x + M.randRange(-3, 3), y: this.y + 6,
          vx: M.randRange(-8, 8), vy: M.randRange(-14, -4),
          life: 0.4, color: "#2e2e40", glow: false, drag: 2, size: 1
        });
      }

      /* 冲刺触发 */
      if (In.pressed("ShiftLeft") || In.pressed("ShiftRight")) {
        this.tryDash(aim);
      }

      /* 局内换武器：数字键 1-9 直选已拥有武器，Tab 循环 */
      for (var wsel = 0; wsel < 9; wsel++) {
        if (In.pressed("Digit" + (wsel + 1))) {
          var ownList = this.ownedWeaponList();
          if (ownList[wsel]) this.switchWeapon(ownList[wsel]);
        }
      }
      if (In.pressed("Tab")) {
        var ol = this.ownedWeaponList();
        if (ol.length > 1) {
          var ci = ol.indexOf(this.weapon);
          this.switchWeapon(ol[(ci + 1) % ol.length]);
        }
      }

      /* 普攻 */
      var firing = In.mouse.left || In.down("Space");
      if (firing && this.atkTimer <= 0) {
        this.attack(aim);
      }

      /* 法术：两段式——按下进入瞄准态，松开发射。
         这样长按可以看落点/范围再决定，短按等价于原来的即时施法。 */
      for (i = 0; i < this.spells.length; i++) {
        var sp = this.spells[i];
        if (In.pressed(sp.key)) {
          this.aimSpell = sp;
          this.aimT = 0;
          PR.Audio.play("ui", 0);
        }
      }
      if (this.aimSpell) {
        this.aimT += dt;
        /* 松开（justUp 或 down 变假）即发射。bot/demo 只有 pressed，
           下一帧 down 为假会立刻发射，保持单帧施法行为不变。 */
        if (!In.down(this.aimSpell.key) || In.released(this.aimSpell.key)) {
          this.cast(this.aimSpell, aim);
          this.aimSpell = null;
          this.aimT = 0;
        }
      }

      /* 被动：残血呼吸光 */
      if (this.hp < this.maxHp * 0.3 && M.rand() < dt * 4) {
        PR.Particles.spawn({
          x: this.x + M.randRange(-5, 5), y: this.y + M.randRange(-6, 6),
          vx: 0, vy: -12, life: 0.6, color: "#f04a48", glow: true, drag: 1, size: 1
        });
      }
    },

    _aimPoint: function () {
      /* 触屏：自动锁定最近敌人 */
      if (In.touch.active) {
        var e = PR.Game.nearestEnemy(this.x, this.y, 400);
        if (e) return { x: e.x, y: e.y };
        return { x: In.worldX(), y: In.worldY() };
      }
      /* 鼠标是视口坐标，加相机左上角得到世界坐标 */
      return { x: In.worldX(), y: In.worldY() };
    },

    /* ---------------- 冲刺 ---------------- */
    tryDash: function (aim) {
      if (this.dashCd > 0 || this.dashT > 0) {
        PR.Audio.play("ui_bad", 0);
        return;
      }
      /* 冲刺永远面向鼠标方向：闪避路线由准星说了算 */
      this.dashDir = Math.atan2(aim.y - this.y, aim.x - this.x);
      this.dashT = 0.16;
      this._dashEnded = false;
      this.dashHit = [];
      this.dashCd = this.dashReady * this.stats.dashCdMul;
      this.invuln = Math.max(this.invuln, 0.28);
      PR.Audio.play("dash", this.x);
      PR.FX.play("arcane/blink-in", this.x, this.y, {});
      PR.Camera.punchIn(0.012);
      PR.Camera.shake(0.12);
    },

    /* ---------------- 普攻：按武器 kind 分派 ---------------- */
    attack: function (aim) {
      var wp = this.weaponStats();
      var ang = Math.atan2(aim.y - this.y, aim.x - this.x);
      var g = PR.Game;

      if (wp.kind === "melee") return this._meleeAttack(wp, ang);

      /* 轻微瞄准辅助：准星已很接近敌人时把角度拉到预判位置 */
      var near = g.nearestEnemy(this.x, this.y, 220);
      if (near) {
        var dist = M.dist(this.x, this.y, near.x, near.y);
        var flight = dist / (wp.speed || 300);
        var leadAng = Math.atan2(near.y + (near.vy || 0) * flight * 0.75 - this.y,
                                 near.x + (near.vx || 0) * flight * 0.75 - this.x);
        var diff = M.angleDiff(ang, leadAng);
        if (Math.abs(diff) < 0.30) ang += diff * 0.55;
      }

      /* 多重射击词条：狙击不叠加（否则太强） */
      var extra = wp.id === "sniper" ? 0 : this.stats.multishot;
      var count = wp.count + extra;
      var muzzleX = this.x + Math.cos(ang) * 6;
      var muzzleY = this.y + Math.sin(ang) * 6 - 2;
      var el = wp.element || (wp.id === "sniper" ? "steel" : "arcane");

      for (var i = 0; i < count; i++) {
        var a = ang + (i - (count - 1) / 2) * (wp.spread || 0) + M.randRange(-0.02, 0.02);
        g.spawnBullet({
          x: muzzleX, y: muzzleY,
          vx: Math.cos(a) * wp.speed, vy: Math.sin(a) * wp.speed,
          dmg: wp.dmg, element: el, r: wp.r, life: wp.life,
          pierce: wp.pierce, knock: wp.knock,
          color: wp.color, style: wp.style,
          trail: wp.cat === "staff" ? "arcane" : (wp.id === "sniper" ? "ice" : "arcane"),
          burnHit: wp.burnHit || 0, split: wp.split || 0, gen: 0,
          fromPlayer: true
        });
      }

      this.atkTimer = wp.cd;
      PR.Audio.play(wp.sound, this.x);
      PR.FX.play(wp.fx, muzzleX, muzzleY, { ang: ang });
      PR.Camera.punchIn(wp.id === "sniper" ? 0.012 : 0.004);
    },

    /* 近战：面前扇形内全部命中，附带击退/吸血/砸石柱 */
    _meleeAttack: function (wp, ang) {
      var g = PR.Game;
      var hits = 0;
      var list = g.enemiesInRadius(this.x, this.y, wp.range + 14);
      var half = wp.arc * 0.5;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e || e.dead) continue;
        var d = Math.atan2(e.y - this.y, e.x - this.x);
        if (Math.abs(M.angleDiff(ang, d)) > half) continue;
        hits++;
        PR.Enemies.damage(e, wp.dmg, "physical", {
          dir: ang, knock: wp.knock, color: wp.color
        });
        if (wp.lifesteal > 0) this.heal(wp.dmg * wp.lifesteal * 0.5);
      }

      /* 斧头：顺手砸裂附近石柱，制造地形 */
      if (wp.shatter && PR.Arena && PR.Arena.crack) {
        PR.Arena.crack(this.x + Math.cos(ang) * wp.range * 0.6,
          this.y + Math.sin(ang) * wp.range * 0.6,
          { len: 18, arms: 4, hot: wp.color, life: 2.0 });
      }

      this.atkTimer = wp.cd;
      PR.Audio.play(wp.sound || "slash", this.x);
      PR.FX.play(wp.fx || "melee/sword-slash",
        this.x + Math.cos(ang) * 16, this.y + Math.sin(ang) * 16,
        { ang: ang, r: wp.range });
      PR.Camera.punchIn(0.005);
      if (hits > 0) PR.Camera.stop(0.025);
    },

    /* ---------------- 法术：按行为分派，数值来自每把武器自己的技能表 ---------------- */
    _elemColor: function (elem) {
      var PAL = PR.PAL;
      if (elem === "steel") return "#d8dcf0";
      if (elem === "blood") return "#ff5a6a";
      if (elem === "lightning") return PAL.get("neon", 4);
      if (PAL.get(elem, 4)) return PAL.get(elem, 4);
      return PAL.get("arcane", 4);
    },

    _elemFx: function (elem) {
      if (elem === "fire") return "fire/fireball";
      if (elem === "ice") return "ice/frost-nova";
      if (elem === "lightning") return "lightning/lightning-strike";
      if (elem === "poison") return "nature/poison-cloud";
      if (elem === "blood") return "melee/spin-slash";
      if (elem === "steel") return "melee/heavy-cleave";
      return "arcane/mana-burst";
    },

    _elemSound: function (elem) {
      if (elem === "fire") return "fire";
      if (elem === "ice") return "ice";
      if (elem === "lightning") return "zap";
      if (elem === "steel" || elem === "blood") return "hit_heavy";
      return "shoot_big";
    },

    cast: function (sp, aim) {
      if (sp.sealed > 0) { this._warn("技能封印中"); return; }
      this.castFlash = 0.38;
      if (sp.t > 0) { this._warn("冷却中"); return; }
      if (this.mana < sp.cost) { this._warn("法力不足"); return; }
      if (this.castCooldownBlocked(sp)) return;

      var g = PR.Game;
      this.mana -= sp.cost;
      this.manaDelay = 0.9;
      sp.t = sp.cd * this.stats.cdr;

      var ang = Math.atan2(aim.y - this.y, aim.x - this.x);
      var p = sp.p || {};
      var power = this.stats.damage * this.stats.spellPower;
      var col = this._elemColor(sp.elem);
      var fx = this._elemFx(sp.elem);
      var snd = this._elemSound(sp.elem);

      switch (sp.beh) {
        case "proj": {
          g.spawnBullet({
            x: this.x + Math.cos(ang) * 8,
            y: this.y + Math.sin(ang) * 8 - 2,
            vx: Math.cos(ang) * (p.speed || 220),
            vy: Math.sin(ang) * (p.speed || 220),
            dmg: (p.dmg || 30) * power,
            element: sp.elem,
            r: p.r || 5,
            life: p.life || 1.2,
            pierce: p.pierce || 0,
            split: p.split || 0,
            explode: p.explode ? { r: p.explode.r, dmg: p.explode.dmg * power, element: sp.elem, burn: sp.elem === "fire" } : null,
            color: col, trail: sp.elem, big: !!p.big, fromPlayer: true
          });
          break;
        }
        case "fan": {
          var n = p.count || 6, sp2 = p.spread || 0.6;
          for (var i = 0; i < n; i++) {
            var a = ang + (i - (n - 1) / 2) * sp2 / Math.max(1, n - 1) * 2 + M.randRange(-0.02, 0.02);
            g.spawnBullet({
              x: this.x + Math.cos(a) * 8, y: this.y + Math.sin(a) * 8 - 2,
              vx: Math.cos(a) * (p.speed || 240), vy: Math.sin(a) * (p.speed || 240),
              dmg: (p.dmg || 12) * power, element: sp.elem,
              r: 4, life: p.life || 0.7, pierce: 1,
              color: col, style: "pellet", trail: sp.elem, fromPlayer: true
            });
          }
          break;
        }
        case "nova": {
          g.areaDamage(this.x, this.y, p.radius || 70, (p.dmg || 20) * power, sp.elem, {
            knock: p.knock || 80, color: col,
            burn: sp.elem === "fire", poison: sp.elem === "poison",
            freeze: sp.elem === "ice" ? 1.2 : 0
          });
          if (p.slow) this._applyStatusInRadius(p.radius || 70, "slow", p.slow);
          break;
        }
        case "whirl": {
          g.areaDamage(this.x, this.y, p.radius || 80, (p.dmg || 30) * power, sp.elem, {
            knock: p.knock || 120, color: col,
            burn: sp.elem === "fire", poison: sp.elem === "poison"
          });
          if (p.lifesteal) this.heal((p.dmg || 30) * power * p.lifesteal * 0.5);
          if (p.shatter && PR.Arena.crack) {
            PR.Arena.crack(this.x + Math.cos(ang) * 30, this.y + Math.sin(ang) * 30,
              { len: 20, arms: 5, hot: col, life: 1.6 });
          }
          if (p.slow) this._applyStatusInRadius(p.radius || 80, "slow", p.slow);
          PR.Camera.stop(0.03);
          break;
        }
        case "chain": {
          g.chainLightning(this.x, this.y, p.range || 140, (p.jumps || 4) + this.stats.chainBonus, (p.dmg || 22) * power);
          break;
        }
        case "meteor": {
          g.callMeteor(aim.x, aim.y, p.radius || 70, (p.dmg || 60) * power);
          PR.FX.play("arcane/magic-circle-cast", aim.x, aim.y, { r: 26 });
          if (p.shatter && PR.Arena.crack) {
            PR.Arena.crack(aim.x, aim.y, { len: 26, arms: 6, hot: col, life: 2.0 });
          }
          break;
        }
        case "dash": {
          /* 走廊判定：只对"离线段足够近"的敌人结算一次，
             不再逐步 areaDamage（那会 6 倍触发裂纹与碎屑，掉帧元凶） */
          var dist = p.dist || 130;
          var rad = p.radius || 26;
          var ex = this.x + Math.cos(ang) * dist;
          var ey = this.y + Math.sin(ang) * dist;
          var midX = (this.x + ex) / 2, midY = (this.y + ey) / 2;
          var cand = PR.Enemies.inRadius(midX, midY, dist / 2 + rad + 8);
          for (var q = 0; q < cand.length; q++) {
            var ce = cand[q];
            if (!ce || ce.dead) continue;
            var vx = ex - this.x, vy = ey - this.y;
            var t2 = ((ce.x - this.x) * vx + (ce.y - this.y) * vy) / (vx * vx + vy * vy || 1);
            t2 = Math.max(0, Math.min(1, t2));
            var px = this.x + vx * t2, py = this.y + vy * t2;
            if (M.dist(px, py, ce.x, ce.y) > rad + ce.r) continue;
            PR.Enemies.damage(ce, (p.dmg || 34) * power, sp.elem, {
              dir: ang, knock: p.knock || 90, color: col
            });
          }
          this.x = PR.Arena.clampX(ex, this.r);
          this.y = PR.Arena.clampY(ey, this.r);
          PR.Arena.pushOut(this);
          if (p.shatter && PR.Arena.crack) {
            PR.Arena.crack(this.x, this.y, { len: 24, arms: 5, hot: col, life: 1.8 });
          }
          PR.FX.play("arcane/blink-in", this.x, this.y, {});
          break;
        }
      }

      PR.Audio.play(snd, this.x);
      PR.FX.play(fx, this.x + Math.cos(ang) * 18, this.y + Math.sin(ang) * 18, { ang: ang, r: (p.radius || 60) * 0.6 });
      if (sp.beh === "meteor") PR.Audio.play("meteor", this.x);
      PR.Camera.punchIn(0.01);
      this.squash = 0.86;
    },

    /* 给半径内敌人统一上状态（nova/whirl 的减速等） */
    _applyStatusInRadius: function (r, kind, dur) {
      var list = PR.Enemies.inRadius(this.x, this.y, r);
      for (var i = 0; i < list.length; i++) PR.Enemies.applyStatus(list[i], kind, dur);
    },

    castCooldownBlocked: function () { return false; },

    /* 施法失败提示：限流，避免刷屏 */
    _warn: function (msg) {
      if (this.warnT > 0) return;
      this.warnT = 0.7;
      PR.Audio.play("ui_bad", 0);
      PR.Game.floatText(this.x, this.y - 22, msg, msg === "法力不足" ? "#5a9aff" : "#8a8ab0");
    },

    /* ---------------- 受伤 / 治疗 ---------------- */
    hurt: function (amount, source) {
      if (this.dead || this.invuln > 0 || PR.DEBUG.godMode) return false;
      amount = Math.max(1, Math.round(amount));

      /* 临时护盾吸收 */
      if (this.tempShield > 0) {
        var absorbed = Math.min(this.tempShield, amount);
        this.tempShield -= absorbed;
        amount -= absorbed;
        PR.Game._shieldAbsorbed = (PR.Game._shieldAbsorbed || 0) + absorbed;
        if (PR.Game._shieldAbsorbed >= 100) PR.Achievements.unlock("shieldWall");
        PR.FX.dmg(this.x, this.y - 14, absorbed, { color: "#4a8cf0" });
        PR.FX.play("impacts/shield-block", this.x, this.y, {});
        if (amount <= 0) {
          PR.Audio.play("hit_light", this.x);
          this.invuln = 0.3;
          return true;
        }
      }

      PR.FXBind.onPlayerHurt(this);
      if (PR.Game._bossFight) PR.Game._bossHitTaken = (PR.Game._bossHitTaken || 0) + 1;
      this.hp -= amount;
      this.invuln = 0.75 * PR.Game.diff().invuln;
      this.hurtFlash = 1;
      this.squash = 1.2;

      PR.Audio.play("hurt", this.x);
      PR.FX.play("impacts/hit-flash", this.x, this.y, {});
      PR.FX.play("ui/heart-lost", this.x, this.y, {});
      PR.FX.dmg(this.x, this.y - 10, amount, { color: "#ff6a6a" });
      PR.Camera.shake(0.55);
      PR.Camera.stop(0.06);
      PR.Game.comboBreak();

      /* 极稀有的「技能封印」：被打掉一个技能 9 秒，不是永久丢失。
         基础 0.3%（轻松 0.15% / 硬核 0.45%），且封印后有 14 秒保护期，
         定位是戏剧性事件，不是心态炸弹。 */
      var sealChance = [0.0015, 0.003, 0.0045][PR.Game.difficulty] || 0.003;
      if (this.hp > 0 && (this.sealCd || 0) <= 0 && M.chance(sealChance)) {
        var avail = [];
        for (var si = 0; si < this.spells.length; si++) {
          if (!(this.spells[si].sealed > 0)) avail.push(this.spells[si]);
        }
        if (avail.length) {
          var sealedSp = M.pick(avail);
          sealedSp.sealed = 9;
          this.sealCd = 14;
          PR.Game.floatText(this.x, this.y - 36, sealedSp.name + " 被封印！", "#ff8ae0");
          PR.Audio.play("ui_bad", this.x);
          PR.FX.play("arcane/rune-circle", this.x, this.y, { r: 26, color: "#ff8ae0" });
        }
      }

      if (this.hp <= 0) {
        this.hp = 0;
        this.die();
      }
      return true;
    },

    heal: function (amount) {
      if (this.dead) return;
      var before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + amount);
      var gain = Math.round(this.hp - before);
      if (gain > 0) {
        PR.FXBind.onPlayerHeal(this);
        PR.FX.play("holy/heal", this.x, this.y, {});
        PR.FX.dmg(this.x, this.y - 12, gain, { color: "#9ff0c0" });
      }
    },

    restoreMana: function (amount) {
      this.mana = Math.min(this.maxMana, this.mana + amount);
      PR.FX.play("pickups/potion", this.x, this.y, {});
    },

    die: function () {
      if (this.dead) return;

      /* 凤凰之羽：满血复活一次 */
      if (this.reviveReady) {
        this.reviveReady = false;
        PR.Achievements.unlock("revived");
        this.hp = this.maxHp;
        this.invuln = 2.5;
        this.tempShield = 0;
        PR.FX.play("holy/sunburst", this.x, this.y, {});
        PR.FX.play("explosions/big-explosion", this.x, this.y, { scale: 0.5 });
        PR.Camera.shake(0.8);
        PR.Camera.stop(0.12);
        PR.Game.floatText(this.x, this.y - 40, "凤 凰 复 生 !", "#ff8a30");
        PR.Audio.play("victory", 0);
        return;
      }

      this.dead = true;
      PR.Audio.play("die", this.x);
      PR.FX.play("spawn/soul-rise", this.x, this.y, {});
      PR.FX.play("explosions/big-explosion", this.x, this.y, { scale: 0.7 });
      PR.Camera.shake(1.0);
      PR.Game.onPlayerDead();
    },

    /* ---------------- 长按瞄准指示（世界层） ----------------
       落点/范围圈画在地面层之上、实体之下，不遮挡角色。 */
    drawAim: function (pt) {
      var sp = this.aimSpell;
      if (!sp || this.dead) return;
      var aim = this._aimPoint();
      var c = pt.ctx;
      var t = Math.min(1, this.aimT / 0.35);          /* 蓄力 0→1 */
      var pulse = 0.5 + Math.sin(this.aimT * 9) * 0.5;
      var color = this._elemColor(sp.elem);
      var cx = 0, cy = 0, r = 0;

      if (sp.id === "fireball") {
        /* 火球：飞行落点 = 鼠标方向固定距离 */
        var ang = Math.atan2(aim.y - this.y, aim.x - this.x);
        cx = this.x + Math.cos(ang) * (130 * t + 30);
        cy = this.y + Math.sin(ang) * (130 * t + 30);
        r = 23;
      } else if (sp.id === "meteor") {
        /* 陨石：鼠标即落点，半径 70 */
        cx = aim.x; cy = aim.y; r = 70;
      } else if (sp.id === "frostnova") {
        cx = this.x; cy = this.y; r = 66;
      } else if (sp.id === "chain") {
        cx = this.x; cy = this.y; r = 130;
      }

      pt.additive();
      c.globalAlpha = 0.3 + 0.35 * t;
      /* 双层虚线圈：外圈随蓄力扩张，内圈呼吸 */
      this._aimRing(pt, cx, cy, r * (0.9 + 0.1 * t), color);
      this._aimRing(pt, cx, cy, r * (0.55 + 0.05 * pulse), color);
      /* 十字准心 */
      c.globalAlpha = 0.5 + 0.3 * t;
      pt.line(cx - 4, cy, cx + 4, cy, color);
      pt.line(cx, cy - 4, cx, cy + 4, color);
      c.globalAlpha = 1;
      pt.normal();
    },

    _aimRing: function (pt, cx, cy, r, color) {
      var c = pt.ctx;
      for (var a = 0; a < Math.PI * 2; a += 0.16) {
        if (Math.floor(a * 6) % 2 === 0) continue;   /* 虚线 */
        pt.rect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1, color);
      }
    },

    _elemColor: function (elem) {
      return PAL.get(elem === "lightning" ? "neon" : (elem || "arcane"), 4);
    },

    /* ---------------- 绘制 ---------------- */
    draw: function (pt) {
      if (this.dead) return;
      var x = Math.round(this.x);
      var y = Math.round(this.y) + this.bob;

      /* 影子 */
      pt.normal();
      pt.ctx.globalAlpha = 0.35;
      pt.rect(x - 4, y + 6, 9, 2, "#05050a");

      /* 脚下法阵环：告诉玩家"你在这" */
      var pulse = 0.5 + Math.sin(performance.now() * 0.004) * 0.5;
      pt.ctx.globalAlpha = 0.30 + pulse * 0.15;
      pt.ring(x, y + 6, 7, PAL.get("arcane", 4), 1);
      pt.ctx.globalAlpha = 0.10;
      pt.circle(x, y + 6, 5, PAL.get("arcane", 3));
      pt.ctx.globalAlpha = 1;

      /* 法师自带光源：微微照亮身周，施法时短暂增强 */
      var staffGlow = 0.26 + Math.min(0.22, this.castFlash || 0);
      PR.Lights.add(x, y - 4, 62 + Math.sin((PR.Game.stateT || 0) * 5) * 3, "rgba(170,130,255,0.75)", staffGlow);

      /* 冲刺残影 */
      if (this.dashT > 0) {
        for (var d = 1; d <= 3; d++) {
          pt.ctx.globalAlpha = 0.18 / d;
          this._drawBody(pt, x - Math.cos(this.dashDir) * d * 5, y - Math.sin(this.dashDir) * d * 5, true);
          pt.ctx.globalAlpha = 1;
        }
      }

      /* 无敌闪烁 */
      if (this.invuln > 0 && Math.floor(this.invuln * 20) % 2 === 0 && this.dashT <= 0) {
        pt.ctx.globalAlpha = 0.55;
      }

      this._drawBody(pt, x, y, false);
      pt.ctx.globalAlpha = 1;

      /* 受击白闪：整身染色，而不是盖一个白方块 */
      if (this.hurtFlash > 0.04) {
        pt.additive();
        pt.ctx.globalAlpha = Math.min(0.9, this.hurtFlash);
        this._drawBody(pt, x, y, true, "#ffffff");
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* 高连击：身上冒火星 */
      var combo = PR.Game.combo || 0;
      if (combo >= 8 && M.rand() < 0.35) {
        var hot = combo >= 20 ? "#ff9a6a" : (combo >= 12 ? "#ffe888" : "#c9a8ff");
        PR.Particles.spawn({
          x: x + M.randRange(-5, 5), y: y + M.randRange(-10, 4),
          vx: M.randRange(-10, 10), vy: M.randRange(-34, -12),
          life: 0.4, color: hot, glow: true, drag: 2, size: 1
        });
      }

      /* 蓄力法球（普攻冷却时的小光点） */
      var aim = this._aimPoint();
      var ang = Math.atan2(aim.y - this.y, aim.x - this.x);
      var ox = x + Math.cos(ang) * 8;
      var oy = y - 2 + Math.sin(ang) * 8;
      pt.additive();
      var pulse = 0.5 + Math.sin(performance.now() * 0.012) * 0.3;
      pt.ctx.globalAlpha = 0.5 + pulse * 0.3;
      pt.circle(ox, oy, 1.6, PAL.get("arcane", 4));
      pt.ctx.globalAlpha = 0.18;
      pt.circle(ox, oy, 3.4, PAL.get("arcane", 3));
      pt.ctx.globalAlpha = 1;
      pt.normal();
    },

    /* 玩家配色：设置里切换，五套法袍色阶（暗→亮） */
    ROBES: [
      ["#0d0718", "#3a2060", "#6a3fb5", "#a97ae8", "#d8b8ff"],
      ["#180804", "#6a2010", "#a82810", "#f0711c", "#ffd45e"],
      ["#04101a", "#123a5a", "#2f7fa8", "#7ad8f0", "#e6fbff"],
      ["#0a0a12", "#282838", "#4a4a68", "#8a8ab0", "#e8e8ff"],
      ["#04120c", "#123a28", "#2a7a5a", "#5cc898", "#b8f0d0"]
    ],

    robeColors: function () {
      var s = PR.Save && PR.Save.data && PR.Save.data.settings;
      var i = (s && s.playerColor) || 0;
      return this.ROBES[i] || this.ROBES[0];
    },

    _drawBody: function (pt, x, y, ghost, tint) {
      var rc = this.robeColors();
      var robe0 = tint || rc[0];
      var robe1 = tint || rc[1];
      var robe2 = tint || rc[2];
      var robe3 = tint || rc[3];
      var robe4 = tint || rc[4];
      var eye = "#ffffff";
      if (tint) ghost = true;

      var walk = Math.sin(this.walkT) * 1.6;
      var lean = M.clamp(this.vx * 0.02, -1.5, 1.5);
      var bob = Math.round(walk * 0.4);

      /* 光晕：让主角在暗地板上能一眼找到 */
      if (!ghost && !tint) {
        pt.additive();
        pt.ctx.globalAlpha = 0.10;
        pt.circle(x, y - 5, 13, PAL.get("arcane", 3));
        pt.ctx.globalAlpha = 0.06;
        pt.circle(x, y - 5, 20, PAL.get("arcane", 2));
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* 法杖（在朝向的背面一侧） */
      var staffSide = Math.cos(this.facing) >= 0 ? 1 : -1;
      var sx = x + staffSide * 6;
      var orbY = y - 15 + Math.round(Math.sin(this.walkT * 0.8) * 1);

      pt.rect(sx, y - 14, 1, 16, tint || "#3a2a1c");
      pt.rect(sx, y - 14, 1, 1, tint || "#6a5030");
      if (!tint) {
        pt.additive();
        pt.ctx.globalAlpha = 0.55;
        pt.circle(sx, orbY, 2.6, robe4);
        pt.ctx.globalAlpha = 0.22;
        pt.circle(sx, orbY, 5.0, robe3);
        pt.ctx.globalAlpha = 1;
        pt.normal();
      }

      /* --- 深色描边底（比本体大 1px） --- */
      pt.rect(x - 5, y - 9 + bob, 10, 13, robe0);
      pt.rect(x - 6, y - 2 + bob, 12, 6, robe0);
      pt.rect(x - 5, y - 15 + bob, 10, 8, robe0);

      /* 长袍 */
      pt.rect(x - 4, y - 8 + bob, 8, 9, robe2);
      pt.rect(x - 5, y - 1 + bob, 10, 4, robe2);
      pt.rect(x - 4, y + 3 + bob, 8, 1, robe1);

      /* 受光面 */
      pt.rect(x - 3, y - 8 + bob, 3, 7, robe3);
      pt.rect(x - 3, y - 2 + bob, 1, 4, robe4);
      pt.rect(x - 4, y - 8 + bob, 8, 1, robe4);

      /* 腰带 */
      pt.rect(x - 4, y - 3 + bob, 8, 1, "#8a6a14");
      pt.rect(x - 1, y - 3 + bob, 2, 1, PAL.get("gold", 4));

      /* 兜帽 */
      pt.rect(x - 4, y - 14 + bob, 8, 7, robe2);
      pt.rect(x - 4, y - 14 + bob, 8, 1, robe3);
      pt.rect(x - 5, y - 12 + bob, 1, 5, robe3);
      pt.rect(x + 4, y - 12 + bob, 1, 5, robe1);
      pt.rect(x - 3, y - 15 + bob, 6, 1, robe4);

      /* 脸 */
      pt.rect(x - 2, y - 11 + bob, 4, 3, "#12081e");
      pt.rect(x - 1, y - 10 + bob, 1, 1, eye);
      pt.rect(x + 1, y - 10 + bob, 1, 1, eye);

      /* 腿 */
      if (!ghost) {
        var l1 = Math.round(walk);
        pt.rect(x - 3, y + 4, 2, 2 + l1, robe0);
        pt.rect(x + 1, y + 4, 2, 2 - l1, robe0);
        pt.rect(x - 3, y + 5 + l1, 2, 1, robe1);
        pt.rect(x + 1, y + 5 - l1, 2, 1, robe1);
      }

      /* 披风 */
      var cape = Math.sin(this.walkT * 0.9) * 1.5;
      pt.rect(x - 6 - lean + Math.round(cape * 0.3), y - 7 + bob, 1, 8, robe1);
      pt.rect(x + 5 - lean, y - 7 + bob, 1, 8, robe1);
    },

    /* 升级 */
    addXp: function (n) {
      this.xp += n * this.stats.xpGain;
      while (this.xp >= this.xpNext) {
        this.xp -= this.xpNext;
        this.level++;
        this.xpNext = Math.floor(9 * Math.pow(1.19, this.level - 1));
        if (this.level >= 20) PR.Achievements.unlock("level20");
        if (this.level >= 30) PR.Achievements.unlock("level30");
        PR.Game.onLevelUp();
      }
    },

    /* 距离最近的敌人 */
    nearest: function (maxDist) {
      return PR.Game.nearestEnemy(this.x, this.y, maxDist || 9999);
    }
  };

  PR.Player = Player;

})(window.PR);
