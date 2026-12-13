/* ============================================================
   router.js — 界面路由（架构参照"星际防线TD"）
   页面交互走 DOM 原生控件：绘制与判定天然同源，不可能错位。
   R.go(name) 收口所有页面切换的副作用（状态同步/内容刷新/音乐）。
   headless（无 DOM）环境安全降级：只同步 Game.state。
   ============================================================ */
(function (PR) {
  "use strict";

  var SCREENS = {
    menu: { id: "pg-menu", state: PR.STATE.TITLE },
    campaign: { id: "pg-campaign", state: PR.STATE.CAMPAIGN },
    settings: { id: "pg-settings", state: PR.STATE.SETTINGS },
    help: { id: "pg-help", state: PR.STATE.HELP },
    gallery: { id: "pg-gallery", state: PR.STATE.GALLERY },
    shop: { id: "pg-shop", state: PR.STATE.TITLE },
    honor: { id: "pg-honor", state: PR.STATE.TITLE },
    saves: { id: "pg-saves", state: PR.STATE.TITLE },
    weapon: { id: "pg-weapon", state: PR.STATE.WEAPON },
    game: { id: null, state: null }   /* game 页 = 纯 canvas，无 DOM 覆盖层 */
  };

  var R = PR.Router = {};
  var cur = "menu";
  var keyListen = -1;   /* 正在等待按键的技能槽，-1 = 未在改键 */

  /* 真实 DOM 探测：headless 沙箱里有 document 桩但没有 querySelectorAll，
     不能只判 typeof document */
  var HAS_DOM = typeof document !== "undefined" &&
    typeof document.querySelectorAll === "function" &&
    typeof document.getElementById === "function" && !!document.body;

  R.current = function () { return cur; };

  /* 主题色注入：把 HUD.THEMES 里的色值写进 CSS 变量，
     DOM 页面（按钮/节点/画廊）与 canvas HUD 从此同源变色 */
  R.applyTheme = function () {
    if (!HAS_DOM) return;
    var s = PR.Save && PR.Save.data && PR.Save.data.settings;
    var t = (PR.HUD && PR.HUD.THEMES && PR.HUD.THEMES[s && s.theme]) || null;
    if (!t) t = { accent: "#a97ae8", light: "#c8a8ff", dark: "#6a3fb5" };
    var root = document.documentElement;
    if (!root || !root.style || !root.style.setProperty) return;
    var rgb = function (hex) {
      var h = String(hex).replace("#", "");
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      var n = parseInt(h, 16);
      return ((n >> 16) & 255) + ", " + ((n >> 8) & 255) + ", " + (n & 255);
    };
    root.style.setProperty("--pr-accent", t.accent);
    root.style.setProperty("--pr-accent-light", t.light);
    root.style.setProperty("--pr-accent-dark", t.dark);
    root.style.setProperty("--pr-accent-rgb", rgb(t.accent));
    root.style.setProperty("--pr-accent-light-rgb", rgb(t.light));
  };

  function $id(id) { return document.getElementById(id); }
  function $all(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  /* ---------------- 路由主入口 ---------------- */
  R.go = function (name) {
    var def = SCREENS[name];
    if (!def) name = "menu";
    def = SCREENS[name];
    cur = name;

    /* 同步游戏状态机（menu 等页面仍由 Game.update 驱动背景动画） */
    if (def.state) PR.Game.state = def.state;
    PR.Game.stateT = 0;

    /* DOM 不存在（headless）：到此为止 */
    if (!HAS_DOM) return;

    $all(".page").forEach(function (p) { p.classList.remove("active"); });
    if (def.id) {
      var el = $id(def.id);
      if (el) {
        el.classList.add("active");
        /* 每次进入从顶部看起：否则上一页的滚动位置会"继承"过来，
           看起来像内容缺失。 */
        var wrap = el.querySelector(".pg-wrap");
        if (wrap) wrap.scrollTop = 0;
      }
    }

    /* 按页面刷新内容 */
    switch (name) {
      case "menu": R.menuRender(); break;
      case "campaign": R.campaignRender(); break;
      case "settings": R.settingsRender(); break;
      case "help": R.helpRender(); break;
      case "gallery": R.galleryRender(); break;
      case "shop": R.shopRender(); break;
      case "honor": R.honorRender(); break;
      case "saves": R.savesRender(); break;
      case "weapon": R.weaponRender(); break;
      case "game": break;   /* 战斗 HUD 由 canvas HUD 负责 */
    }
  };

  /* ---------------- 主菜单 ---------------- */
  R.menuRender = function () {
    if (!HAS_DOM) return;
    var stats = $id("menuStats");
    var nav = $id("menuNav");
    var diff = $id("menuDiff");
    var foot = $id("menuFoot");
    if (!nav) return;

    var d = PR.Save.data;
    if (stats) {
      stats.innerHTML =
        "<span>金币 <b>" + d.gold + "</b></span>" +
        "<span>账号 <b>Lv." + d.level + "</b></span>" +
        "<span>击败 <b>" + d.killsTotal + "</b></span>" +
        "<span>最高分 <b>" + (PR.Game.best || 0) + "</b></span>" +
        "<span>成就 <b>" + PR.Achievements.count() + "/" + PR.Achievements.defs.length + "</b></span>";
    }

    var hasRun = PR.Save.hasRun();
    var btns = "";
    if (hasRun) btns += '<button class="pr-btn pr-btn-primary" id="btnContinue">继续游戏 · 第 ' + PR.Save.data.run.wave + " 波</button>";
    btns +=
      '<button class="pr-btn pr-btn-primary" id="btnEndless">无 尽 模 式</button>' +
      '<button class="pr-btn" id="btnCampaign">主 线 关 卡</button>' +
      '<button class="pr-btn" id="btnSaves">无 尽 存 档' +
        (PR.SaveSlots && PR.SaveSlots.slots.length > 1 ? " · " + PR.SaveSlots.slots.length + " 槽" : "") + '</button>' +
      '<button class="pr-btn" id="btnShop">裂 隙 商 城</button>' +
      '<button class="pr-btn" id="btnHonor">荣 誉 墙</button>' +
      '<button class="pr-btn" id="btnGallery">特 效 画 廊</button>' +
      '<button class="pr-btn" id="btnHelp">操 作 说 明</button>' +
      '<button class="pr-btn" id="btnSettings">设 置</button>';
    nav.innerHTML = btns;

    bind("btnContinue", function () { PR.Game.resumeRun(); R.go("game"); });
    /* 主页开无尽 = 新一局，不能把当前槽里的旧局悄悄覆盖掉 */
    bind("btnEndless", function () { R.startSelect({ mode: "endless", freshSlot: true }); });
    bind("btnCampaign", function () { R.go("campaign"); });
    bind("btnSaves", function () { R.go("saves"); });
    bind("btnShop", function () { R.go("shop"); });
    bind("btnHonor", function () { R.go("honor"); });
    bind("btnGallery", function () { R.go("gallery"); });
    bind("btnHelp", function () { R.go("help"); });
    bind("btnSettings", function () { R.go("settings"); });

    if (diff) {
      var cur0 = PR.Game.difficulty;
      diff.innerHTML = PR.DIFFICULTY.map(function (x, i) {
        return '<button class="pr-btn pr-btn-sm' + (i === cur0 ? " on" : "") +
          '" data-diff="' + i + '" style="color:' + x.color + '">' + x.name + "</button>";
      }).join("");
      $all("[data-diff]", diff).forEach(function (b) {
        b.addEventListener("click", function () {
          PR.Game.setDifficulty(parseInt(b.getAttribute("data-diff"), 10) || 0);
          PR.Audio.play("ui", 0);
          R.menuRender();
        });
      });
    }

    if (foot) {
      foot.innerHTML =
        "WASD 移动 · 鼠标瞄准 · 左键攻击 · Q/E/R/F 长按瞄准松开发射 · Shift 冲刺<br>" +
        "存档自动保存 · 中途退出可从主页「继续游戏」恢复";
    }
  };

  /* ---------------- 无尽多槽存档管理 ---------------- */
  var renameSlot = null;
  var armedDelete = null;
  var fileBound = false;
  var fileBoundAll = false;

  function savesMsg(text) {
    var el = $id("savesMsg");
    if (el) el.textContent = text || "";
  }

  R.savesRender = function () {
    if (!HAS_DOM) return;
    var S = PR.SaveSlots;
    var bar = $id("savesBar");
    var grid = $id("savesGrid");
    if (!S || !bar || !grid) return;

    bar.innerHTML =
      '<button class="pr-btn pr-btn-sm pr-btn-primary" id="btnSlotNew">＋ 新 建 并 开 局</button>' +
      '<button class="pr-btn pr-btn-sm" id="btnSlotUpload">↑ 上 传 存 档</button>' +
      '<button class="pr-btn pr-btn-sm" id="btnSlotExportAll">⇩ 导出全部</button>' +
      '<button class="pr-btn pr-btn-sm" id="btnSlotImportAll">⇧ 导入全部</button>' +
      '<button class="pr-btn pr-btn-sm" id="btnSlotRefresh">刷 新</button>' +
      '<span class="scroll-note" style="margin:0 0 0 8px">当前槽：<b>' +
        (S.current() ? esc(S.current().name) : "无") + "</b></span>";

    if (!S.slots.length) {
      grid.innerHTML = '<div class="save-card empty">还没有存档。点「新建并开局」创建第一个无尽存档，之后每波与每 30 秒自动保存。</div>';
    } else {
      var html = "";
      for (var i = 0; i < S.slots.length; i++) {
        var s = S.slots[i];
        var info = S.describe(s);
        var active = s.id === S.activeId;
        html += '<div class="save-card' + (active ? " active" : "") + (info.wave ? "" : " empty") + '" data-slot="' + s.id + '">';
        html += '<div class="save-top">';
        if (renameSlot === s.id) {
          html += '<input class="save-input" data-rename-input="' + s.id + '" maxlength="24" value="' + esc(s.name) + '">';
        } else {
          html += '<span class="save-name">' + (active ? "◆ " : "") + esc(s.name) + "</span>";
        }
        html += '<span class="save-time">' + S.fmtTime(s.updated) + "</span></div>";
        var runData = s.data.run;
        var wid0 = runData && runData.player && runData.player.weapon;
        var wname0 = wid0 && PR.Weapons.defs[wid0] ? PR.Weapons.defs[wid0].name : "";
        var cp0 = (runData && runData.companions) || {};
        var badge0 = ((cp0.drones && cp0.drones.length) ? " ◆" : "") + (cp0.orbLevel ? " ✦" : "");
        html += '<div class="save-info">' + info.mode + " · <b>" + info.text + "</b> · Lv." + info.level +
          (wname0 ? " · " + esc(wname0) : "") + (badge0 ? '<span style="color:#9ad8f0">' + badge0 + "</span>" : "") + "</div>";
        html += '<div class="save-actions">';
        if (renameSlot === s.id) {
          html += '<button class="pr-btn pr-btn-sm" data-act="renameOk" data-id="' + s.id + '">保存</button>' +
                  '<button class="pr-btn pr-btn-sm" data-act="renameCancel">取消</button>';
        } else {
          html += '<button class="pr-btn pr-btn-sm pr-btn-primary" data-act="open" data-id="' + s.id + '">' +
            (info.wave ? "打开" : "加载") + "</button>";
          html += '<button class="pr-btn pr-btn-sm" data-act="fresh" data-id="' + s.id + '">新开</button>';
          html += '<button class="pr-btn pr-btn-sm" data-act="rename" data-id="' + s.id + '">改名</button>';
          html += '<button class="pr-btn pr-btn-sm" data-act="download" data-id="' + s.id + '">下载</button>';
          html += '<button class="pr-btn pr-btn-sm pr-btn-danger' + (armedDelete === s.id ? " on" : "") +
            '" data-act="delete" data-id="' + s.id + '">' + (armedDelete === s.id ? "确认删除？" : "删除") + "</button>";
        }
        html += "</div></div>";
      }
      grid.innerHTML = html;
    }

    bind("btnSlotNew", function () {
      var slot = S.create(S.nextName());
      if (!slot) { savesMsg("槽位已满（最多 " + S.LIMIT + " 个），先删几个吧。"); return; }
      S.open(slot.id);
      var wid = PR.Save.data.settings && PR.Save.data.settings.weapon;
      PR.Game.startRun(wid, { mode: "endless" });
      R.go("game");
    });
    bind("btnSlotUpload", function () {
      var f = $id("savesFile");
      if (f) f.click();
    });
    bind("btnSlotExportAll", function () {
      try {
        var blob = new Blob([S.exportAllText()], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url; a.download = "PixelRift_AllSaves.json";
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { } }, 3000);
        savesMsg("已导出全部 " + S.slots.length + " 个槽位。");
      } catch (e) { savesMsg("导出失败：" + e.message); }
    });
    bind("btnSlotImportAll", function () {
      var f = $id("savesFileAll");
      if (f) f.click();
    });
    bind("btnSlotRefresh", function () { S.load(); R.savesRender(); savesMsg("已刷新。"); });

    $all("[data-act]", grid).forEach(function (b) {
      b.addEventListener("click", function () {
        var act = b.getAttribute("data-act");
        var id = b.getAttribute("data-id");
        if (act === "rename") { renameSlot = id; armedDelete = null; R.savesRender(); return; }
        if (act === "renameCancel") { renameSlot = null; R.savesRender(); return; }
        if (act === "renameOk") {
          var inp = grid.querySelector("[data-rename-input]");
          if (inp && S.rename(id, inp.value)) savesMsg("已重命名为「" + inp.value + "」。");
          renameSlot = null; R.savesRender(); return;
        }
        if (act === "delete") {
          if (armedDelete !== id) { armedDelete = id; R.savesRender(); savesMsg("再点一次「确认删除？」才会真删。"); return; }
          S.remove(id); armedDelete = null; renameSlot = null; R.savesRender(); savesMsg("存档已删除。"); return;
        }
        if (act === "download") {
          savesMsg(S.download(id) ? "已下载 JSON 存档。" : "下载失败：当前浏览器不支持文件下载。");
          return;
        }
        if (act === "open") {
          var hasRun = S.open(id);
          if (!hasRun) { R.savesRender(); savesMsg("这个槽还没有进行中的对局，点「新开」开一局。"); return; }
          PR.Game.resumeRun();
          R.go("game");
          return;
        }
        if (act === "fresh") {
          S.open(id);
          var w = PR.Save.data.settings && PR.Save.data.settings.weapon;
          PR.Game.startRun(w, { mode: "endless" });
          R.go("game");
        }
      });
    });

    var file = $id("savesFile");
    if (file && !fileBound) {
      fileBound = true;
      file.addEventListener("change", function () {
        var f = file.files && file.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          var slot = S.importText(String(reader.result || ""));
          file.value = "";
          if (!slot) { savesMsg("导入失败：不是有效的 PixelRift 存档 JSON。"); return; }
          S.load();
          R.savesRender();
          savesMsg("已导入为「" + slot.name + "」。");
        };
        reader.onerror = function () { savesMsg("读取文件失败。"); };
        reader.readAsText(f);
      });
    }

    var fileAll = $id("savesFileAll");
    if (fileAll && !fileBoundAll) {
      fileBoundAll = true;
      fileAll.addEventListener("change", function () {
        var f = fileAll.files && fileAll.files[0];
        if (!f) return;
        var reader = new FileReader();
        reader.onload = function () {
          var n = S.importAllText(String(reader.result || ""));
          fileAll.value = "";
          S.load(); R.savesRender();
          savesMsg(n ? ("已批量导入 " + n + " 个槽位。") : "导入失败：不是有效的批量存档 JSON。");
        };
        reader.onerror = function () { savesMsg("读取文件失败。"); };
        reader.readAsText(f);
      });
    }
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m];
    });
  }

  /* ---------------- 裂隙商城：武器解锁 + 账号永久强化 ---------------- */
  function weaponCost(id) {
    var idx = PR.Weapons.order.indexOf(id);
    if (idx < 0) return 120;
    /* v6 新武器排在后面，按旧公式要 700+ 金币，等于锁在保险柜里。
       给后五把单独定价 300~500，攒几波就能拿到。 */
    if (idx >= 13) return 300 + (idx - 13) * 50;
    return 120 + idx * 40;
  }

  /* 账号永久强化：每级效果写进 Save.data.perks，开局统一套用 */
  var PERKS = [
    { key: "hp",  name: "生命淬体", desc: "每级最大生命 +10", step: 10, max: 6, cost: 70 },
    { key: "dmg", name: "锋锐铭文", desc: "每级全局伤害 +4%", step: 4,  max: 6, cost: 90 },
    { key: "spd", name: "疾行符文", desc: "每级移动速度 +3%", step: 3,  max: 4, cost: 80 }
  ];

  R.shopRender = function () {
    if (!HAS_DOM) return;
    var body = $id("shopBody");
    var coin = $id("shopCoin");
    if (!body) return;

    var d = PR.Save.data;
    if (coin) coin.innerHTML = "账号金币 <b>" + d.gold + "</b>";

    var html = "";

    /* ---- 武器解锁 ---- */
    html += '<h3 class="shop-h3">武 器 解 锁</h3>';
    html += '<p class="shop-tip">开局前选一把，整局都用它 · 每把武器手感完全不同</p>';
    html += '<div class="shop-grid">';
    for (var w = 0; w < PR.Weapons.order.length; w++) {
      var wid = PR.Weapons.order[w];
      var ww = PR.Weapons.get(wid);
      var ownW = d.ownedWeapons.indexOf(wid) >= 0;
      var costW = weaponCost(wid);
      html += '<div class="shop-card' + (ownW ? " own" : "") + '" style="border-color:' + ww.color + '">';
      html += '<b style="color:' + ww.color + '">' + ww.name + '</b>';
      html += '<span class="shop-tag">' + PR.Weapons.catName(ww.cat) + ' · ' + ww.tag + '</span>';
      html += '<span class="shop-desc">' + ww.desc + '</span>';
      html += ownW
        ? '<em class="owned">已拥有</em>'
        : '<button class="pr-btn pr-btn-sm' + (d.gold < costW ? " dis" : "") +
          '" data-buyw="' + wid + '" data-cost="' + costW + '">' + costW + ' 金币</button>';
      html += '</div>';
    }
    html += '</div>';

    /* ---- 永久强化 ---- */
    html += '<h3 class="shop-h3">永 久 强 化</h3>';
    html += '<p class="shop-tip">账号级加成，所有对局生效 · 开局自动套用</p>';
    html += '<div class="shop-grid">';
    for (var pi = 0; pi < PERKS.length; pi++) {
      var pk = PERKS[pi];
      var lvNow = (d.perks && d.perks[pk.key]) || 0;
      var full = lvNow >= pk.max;
      var nextCost = Math.round(pk.cost * (1 + lvNow * 0.6));
      html += '<div class="shop-card' + (full ? " own" : "") + '" style="border-color:#a97ae8">';
      html += '<b style="color:#c8a8ff">' + pk.name + '</b>';
      html += '<span class="shop-tag">等级 ' + lvNow + ' / ' + pk.max + '</span>';
      html += '<span class="shop-desc">' + pk.desc + '</span>';
      html += full
        ? '<em class="owned">已满级</em>'
        : '<button class="pr-btn pr-btn-sm' + (d.gold < nextCost ? " dis" : "") +
          '" data-buyp="' + pk.key + '" data-cost="' + nextCost + '">' + nextCost + ' 金币</button>';
      html += '</div>';
    }
    html += '</div>';

    /* ---- 伙伴图纸：账号永久解锁，开局自带 ---- */
    html += '<h3 class="shop-h3">伙 伴 图 纸</h3>';
    html += '<p class="shop-tip">僚机自动锁敌开火 · 魔弹周期性环绕追敌爆炸 · 局内升级卡还能继续强化</p>';
    html += '<div class="shop-grid">';
    var comp = d.companions || { drone: 0, orb: 0 };
    var partners = [
      { key: "drone", name: "悬浮僚机图纸", desc: "开局带 1 架僚机，每级 +1 架（最多 3）", max: 3, cost: 160, color: "#7ad8f0" },
      { key: "orb", name: "魔弹核心", desc: "开局获得魔弹能力，2 级起步更强", max: 2, cost: 240, color: "#c8a8ff" }
    ];
    for (var qi = 0; qi < partners.length; qi++) {
      var pt = partners[qi];
      var lv0 = parseInt(comp[pt.key], 10) || 0;
      var full0 = lv0 >= pt.max;
      var cost0 = Math.round(pt.cost * (1 + lv0 * 0.8));
      html += '<div class="shop-card' + (full0 ? " own" : "") + '" style="border-color:' + pt.color + '">';
      html += '<b style="color:' + pt.color + '">' + pt.name + '</b>';
      html += '<span class="shop-tag">等级 ' + lv0 + ' / ' + pt.max + '</span>';
      html += '<span class="shop-desc">' + pt.desc + '</span>';
      html += full0 ? '<em class="owned">已满级</em>' :
        '<button class="pr-btn pr-btn-sm' + (d.gold < cost0 ? " dis" : "") +
        '" data-buyc="' + pt.key + '" data-cost="' + cost0 + '">' + cost0 + ' 金币</button>';
      html += '</div>';
    }
    html += '</div>';

    body.innerHTML = html;

    $all("[data-buyc]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        var key = b.getAttribute("data-buyc");
        var cost = parseInt(b.getAttribute("data-cost"), 10);
        var def2 = null;
        for (var q = 0; q < partners.length; q++) if (partners[q].key === key) def2 = partners[q];
        if (!def2 || d.gold < cost) { PR.Audio.play("ui_bad", 0); return; }
        if (!d.companions || typeof d.companions !== "object") d.companions = { drone: 0, orb: 0 };
        var lv = parseInt(d.companions[key], 10) || 0;
        if (lv >= def2.max) return;
        d.gold -= cost;
        d.companions[key] = lv + 1;
        PR.Save.save();
        PR.Audio.play("coin", 0);
        R.shopRender();
      });
    });

    $all("[data-buyw]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        var wid = b.getAttribute("data-buyw");
        var cost = parseInt(b.getAttribute("data-cost"), 10);
        if (d.gold < cost) { PR.Audio.play("ui_bad", 0); return; }
        d.gold -= cost;
        if (d.ownedWeapons.indexOf(wid) < 0) d.ownedWeapons.push(wid);
        PR.Save.save();
        PR.Audio.play("coin", 0);
        R.shopRender();
      });
    });

    $all("[data-buyp]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        var key = b.getAttribute("data-buyp");
        var cost = parseInt(b.getAttribute("data-cost"), 10);
        var def = null;
        for (var q = 0; q < PERKS.length; q++) if (PERKS[q].key === key) def = PERKS[q];
        if (!def) return;
        var cur = (d.perks && d.perks[key]) || 0;
        if (cur >= def.max) return;
        if (d.gold < cost) { PR.Audio.play("ui_bad", 0); return; }
        d.gold -= cost;
        if (!d.perks) d.perks = { hp: 0, dmg: 0, spd: 0 };
        d.perks[key] = cur + 1;
        PR.Save.save();
        PR.Audio.play("coin", 0);
        R.shopRender();
      });
    });
  };

  /* ---------------- 开局选武器 ---------------- */
  var pickWeapon = "wand";

  R.weaponRender = function () {
    if (!HAS_DOM) return;
    var body = $id("weaponBody");
    var head = $id("weaponHead");
    if (!body) return;

    var d = PR.Save.data;
    var ctx = R._pendingStart || { mode: "endless" };
    if (head) {
      head.innerHTML = (ctx.mode === "campaign"
        ? ("主线 · 第 " + (ctx.stage || 1) + " 关")
        : "无尽模式") + ' <small>选一把武器开始</small>';
    }
    /* 只在首次进入（pickWeapon 为空或已失效）时取存档默认值。
       以前每次重绘都重置，导致点一张卡后选中立刻弹回默认武器。 */
    if (!pickWeapon || d.ownedWeapons.indexOf(pickWeapon) < 0) {
      var saved = d.settings.weapon;
      pickWeapon = (saved && d.ownedWeapons.indexOf(saved) >= 0)
        ? saved : (d.ownedWeapons[0] || PR.Weapons.DEFAULT);
    }

    var cats = ["gun", "blade", "staff"];
    var html = "";
    for (var c = 0; c < cats.length; c++) {
      var list = PR.Weapons.byCat(cats[c]);
      if (!list.length) continue;
      html += '<div class="wp-cat">' + PR.Weapons.catName(cats[c]) + '</div><div class="shop-grid">';
      for (var i = 0; i < list.length; i++) {
        var w = list[i];
        var own = d.ownedWeapons.indexOf(w.id) >= 0;
        html += '<div class="shop-card' + (own ? "" : " locked") + (pickWeapon === w.id ? " picked" : "") +
          '" style="border-color:' + w.color + '" data-pick="' + w.id + '">';
        html += '<b style="color:' + w.color + '">' + w.name + '</b>';
        html += '<span class="shop-tag">' + w.tag + '</span>';
        html += '<span class="shop-desc">' + w.desc + '</span>';
        html += own ? '<em class="owned">可选用</em>' : '<em class="locked-tag">未解锁 · 去商城</em>';
        html += '</div>';
      }
      html += '</div>';
    }
    html += '<div class="scroll-note">↓ 滚轮 / 拖动滚动条 / <b>PageDown</b> 查看全部武器 · <b>开始战斗</b> 始终在底部</div>';
    body.innerHTML = html;

    $all("[data-pick]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-pick");
        if (d.ownedWeapons.indexOf(id) < 0) { PR.Audio.play("ui_bad", 0); return; }
        pickWeapon = id;
        PR.Audio.play("ui", 0);
        R.weaponRender();
      });
    });
    bind("btnWeaponGo", function () {
      if (d.ownedWeapons.indexOf(pickWeapon) < 0) { PR.Audio.play("ui_bad", 0); return; }
      var ctx2 = R._pendingStart || { mode: "endless" };
      /* 主页「无尽模式」进来时开一个全新槽；存档页「新开」是在选定槽里重开，
         不走这条分支。当前槽若本来就是空的，直接复用，不制造空槽垃圾。 */
      if (ctx2.freshSlot && PR.SaveSlots) {
        var curSlot = PR.SaveSlots.current();
        if (!curSlot || (curSlot.data && curSlot.data.run)) {
          var ns = PR.SaveSlots.create(PR.SaveSlots.nextName());
          if (ns) PR.SaveSlots.open(ns.id);
        }
      }
      d.settings.weapon = pickWeapon;
      PR.Save.save();
      PR.Game.startRun(pickWeapon, ctx2);
      R.go("game");
    });
  };

  /* 从菜单/选关进入：记下要开什么局 */
  R.startSelect = function (ctx) {
    R._pendingStart = ctx || { mode: "endless" };
    pickWeapon = null;   /* 每次进入重新取存档默认，不保留上次的临时选择 */
    R.go("weapon");
  };

  /* ---------------- 荣誉墙：成就展示 ---------------- */
  var honorCat = "all";

  function fmtDate(ts) {
    if (!ts || typeof ts !== "number") return "未知时间";
    try {
      var d = new Date(ts);
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
        String(d.getDate()).padStart(2, "0") + " " + String(d.getHours()).padStart(2, "0") + ":" +
        String(d.getMinutes()).padStart(2, "0");
    } catch (e) { return "未知时间"; }
  }

  R.honorSetCat = function (c) { honorCat = c || "all"; };

  R.honorRender = function () {
    if (!HAS_DOM) return;
    var prog = $id("honorProgress");
    var tabs = $id("honorTabs");
    var grid = $id("honorGrid");
    if (!grid) return;

    var A = PR.Achievements;
    var total = A.defs.length;
    var got = A.count();
    var pct = Math.round(got / total * 100);

    if (prog) {
      prog.innerHTML =
        '<div class="honor-count">已解锁 <b>' + got + '</b> / ' + total + '</div>' +
        '<div class="honor-bar"><div class="honor-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="honor-pct">' + pct + '%</div>';
    }

    var cats = [
      { id: "all", name: "全部" }, { id: "kill", name: "击杀" },
      { id: "battle", name: "战斗" }, { id: "collect", name: "收集" },
      { id: "grow", name: "成长" }, { id: "challenge", name: "挑战" }
    ];
    if (tabs) {
      tabs.innerHTML = cats.map(function (c) {
        var list = A.byCat(c.id);
        var n = 0;
        for (var i = 0; i < list.length; i++) if (A.has(list[i].id)) n++;
        return '<button class="honor-tab' + (honorCat === c.id ? " on" : "") + '" data-hcat="' + c.id + '">' +
          c.name + ' <small>' + n + '/' + list.length + '</small></button>';
      }).join("");
      $all("[data-hcat]", tabs).forEach(function (b) {
        b.addEventListener("click", function () {
          honorCat = b.getAttribute("data-hcat");
          PR.Audio.play("ui", 0);
          R.honorRender();
        });
      });
    }

    var list = A.byCat(honorCat);
    var rarityName = ["普通", "稀有", "史诗"];
    var rarityColor = ["#8a98b0", "#4a8cf0", "#c8a8ff"];
    var html = "";
    for (var i2 = 0; i2 < list.length; i2++) {
      var def = list[i2];
      var unlocked = A.has(def.id);
      var ts = A.unlocked[def.id];
      var rc = rarityColor[def.rarity] || "#8a98b0";
      var foot;
      if (unlocked) foot = "解锁于 " + fmtDate(ts);
      else if (def.cat === "kill") {
        var target = parseInt(def.id.replace("kill", ""), 10) || 0;
        var cur = Math.min((PR.Save.data && PR.Save.data.killsTotal) || 0, target);
        foot = "进度 " + cur.toLocaleString() + " / " + target.toLocaleString();
      } else foot = "尚未解锁";
      var bar = "";
      if (!unlocked && def.cat === "kill") {
        var tg = parseInt(def.id.replace("kill", ""), 10) || 1;
        var p2 = Math.min(100, ((PR.Save.data && PR.Save.data.killsTotal) || 0) / tg * 100);
        bar = '<div class="honor-mini"><i style="width:' + p2.toFixed(1) + '%"></i></div>';
      }
      html += '<div class="honor-card' + (unlocked ? " got" : " locked") + '" style="--rarity:' + rc + '">' +
        '<div class="honor-badge">' + (unlocked ? "★" : "◇") + '</div>' +
        '<div class="honor-info">' +
        '<b>' + (unlocked ? def.name : "???") + '</b>' +
        '<span class="honor-tag" style="color:' + rc + '">' + rarityName[def.rarity] + '</span>' +
        '<p>' + def.desc + '</p>' +
        bar +
        '<small>' + foot + '</small>' +
        '</div></div>';
    }
    grid.innerHTML = html;
  };

  /* ---------------- 主线选关 ---------------- */  /* ---------------- 主线选关 ---------------- */
  R.campaignRender = function () {
    if (!HAS_DOM) return;
    var body = $id("campaignBody");
    if (!body) return;

    var camp = PR.Save.data.campaign;
    var cur0 = PR.Game.stageIndex || 1;
    var html = '<div class="lv-grid">';
    for (var i = 1; i <= PR.Game.STAGES.length; i++) {
      var st = PR.Game.STAGES[i - 1];
      var cls = "lv-node";
      if (camp.cleared.indexOf(i) >= 0) cls += " cleared";
      if (i > camp.unlocked) cls += " locked";
      if (i === cur0) cls += " cur";
      html += '<button class="' + cls + '" data-stage="' + i + '"' + (i > camp.unlocked ? " disabled" : "") + ">" +
        '<span class="lv-no">' + i + "</span>" +
        '<span class="lv-name">' + st.name + "</span>" +
        '<span class="lv-mul">强度 ×' + st.mul.toFixed(2) + "</span>" +
        "</button>";
    }
    html += "</div>";

    var st = PR.Game.STAGES[cur0 - 1];
    var status = camp.cleared.indexOf(cur0) >= 0 ? "已通关" :
      (cur0 <= camp.unlocked ? "可挑战" : "未解锁");
    html += '<div class="lv-info">' +
      "<span>第 " + cur0 + " 关 · " + st.name + "</span>" +
      "<span>强度 ×" + st.mul.toFixed(2) + "</span>" +
      "<span>" + status + "</span>" +
      '<span class="lv-go">点击节点或「开始」进入</span>' +
      '<button class="pr-btn pr-btn-sm pr-btn-primary" id="btnStageGo"' + (cur0 <= camp.unlocked ? "" : " disabled") + ">开 始</button>" +
      "</div>";
    body.innerHTML = html;

    $all("[data-stage]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        var n = parseInt(b.getAttribute("data-stage"), 10);
        PR.Audio.play("ui", 0);
        if (n > PR.Save.data.campaign.unlocked) { PR.Audio.play("ui_bad", 0); return; }
        if (PR.Game.stageIndex === n) { R.startSelect({ mode: "campaign", stage: n }); return; }
        PR.Game.stageIndex = n;
        R.campaignRender();
      });
    });
    bind("btnStageGo", function () {
      var n = PR.Game.stageIndex || 1;
      if (n <= PR.Save.data.campaign.unlocked) R.startSelect({ mode: "campaign", stage: n });
    });
  };

  /* ---------------- 设置 ---------------- */
  R.settingsRender = function () {
    if (!HAS_DOM) return;
    var body = $id("settingsBody");
    if (!body) return;

    var s = PR.Save.data.settings;
    var themes = [
      ["violet", "紫晶"], ["cyan", "青霜"], ["ember", "余烬"],
      ["gold", "鎏金"], ["jade", "翡翠"]
    ];
    var robes = ["紫袍", "赤焰", "青霜", "墨影", "翡翠袍"];
    var diffs = ["轻松", "标准", "硬核"];

    body.innerHTML =
      segRow("主题色", "界面主色调", themes.map(function (t) {
        return { v: t[0], n: t[1], cur: s.theme === t[0] };
      }), "theme") +
      segRow("法袍颜色", "角色外观", robes.map(function (n, i) {
        return { v: String(i), n: n, cur: s.playerColor === i };
      }), "playerColor") +
      '<div class="set-row"><div class="set-lb">音量<small>全局音效与音乐</small></div>' +
      '<div class="set-ctl"><input type="range" class="pr-range" min="0" max="100" step="5" value="' +
      Math.round(s.volume * 100) + '" data-vol="volume">' +
      '<span class="set-val" id="volVal">' + Math.round(s.volume * 100) + "%</span></div></div>" +
      '<div class="set-row"><div class="set-lb">静音<small>一键关闭所有声音</small></div>' +
      '<div class="set-ctl"><button class="pr-btn pr-btn-sm' + (s.muted ? " pr-btn-danger on" : "") +
      '" id="btnMute">' + (s.muted ? "已静音" : "开启声音") + "</button></div></div>" +
      '<div class="set-row"><div class="set-lb">屏幕震动<small>击中/爆炸时的画面抖动，容易眼花就关掉</small></div>' +
      '<div class="set-ctl"><button class="pr-btn pr-btn-sm' + (s.shake ? " on" : "") +
      '" id="btnShake">' + (s.shake ? "已开启" : "已关闭") + "</button></div></div>" +
      '<div class="set-row"><div class="set-lb">难度<small>影响敌人血量与伤害倍率</small></div>' +
      '<div class="set-ctl">' + diffs.map(function (n, i) {
        return '<button class="pr-btn pr-btn-sm' + (PR.Game.difficulty === i ? " on" : "") +
          '" data-diff="' + i + '">' + n + "</button>";
      }).join("") + "</div></div>" +
      '<div class="set-row"><div class="set-lb">技能键位<small>点按钮后按任意键绑定 · 撞键自动对调</small></div>' +
      '<div class="set-ctl set-keys">' + [0, 1, 2, 3].map(function (i) {
        return '<button class="pr-btn pr-btn-sm key-btn" data-key="' + i + '">' +
          PR.Player.BIND_NAMES[i] + ' <b>' + PR.Player.keyLabel(PR.Player.bindCode(i)) + "</b></button>";
      }).join("") +
      '<button class="pr-btn pr-btn-sm" id="btnKeyReset">恢复默认</button></div></div>' +
      '<div class="danger-zone"><div class="dz-t">数据管理</div><div class="dz-btns">' +
      '<button class="pr-btn pr-btn-sm" id="btnExport">导出存档</button>' +
      '<button class="pr-btn pr-btn-sm" id="btnImport">导入存档</button>' +
      '<button class="pr-btn pr-btn-sm pr-btn-danger" id="btnWipe">清空全部存档</button>' +
      "</div><div id=\"ioMsg\"></div></div>";

    /* 按钮组：主题 / 法袍 / 难度 */
    $all("[data-seg]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-seg");
        var v = b.getAttribute("data-val");
        if (k === "theme") { s.theme = v; R.applyTheme(); }
        else if (k === "playerColor") s.playerColor = parseInt(v, 10) || 0;
        PR.Save.save();
        PR.Audio.play("ui", 0);
        R.settingsRender();
      });
    });
    $all("[data-diff]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        PR.Game.setDifficulty(parseInt(b.getAttribute("data-diff"), 10) || 0);
        PR.Save.save();
        PR.Audio.play("ui", 0);
        R.settingsRender();
      });
    });

    /* 技能键位：点一下进入"听键"状态，下一次 keydown 落绑 */
    $all("[data-key]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        keyListen = parseInt(b.getAttribute("data-key"), 10) || 0;
        $all("[data-key]", body).forEach(function (x) {
          x.classList.remove("listening");
          x.innerHTML = PR.Player.BIND_NAMES[parseInt(x.getAttribute("data-key"), 10)] +
            " <b>" + PR.Player.keyLabel(PR.Player.bindCode(parseInt(x.getAttribute("data-key"), 10))) + "</b>";
        });
        b.classList.add("listening");
        b.innerHTML = "按任意键…";
        PR.Audio.play("ui", 0);
      });
    });
    bind("btnKeyReset", function () {
      s.spells = PR.Player.DEFAULT_BINDS.slice();
      PR.Player.applyBinds();
      PR.Save.save();
      PR.Audio.play("ui_ok", 0);
      R.settingsRender();
    });

    /* 音量滑块 */
    var range = body.querySelector("[data-vol]");
    if (range) {
      range.addEventListener("input", function () {
        s.volume = parseInt(range.value, 10) / 100;
        var v = $id("volVal");
        if (v) v.textContent = range.value + "%";
        PR.Audio.setVolume && PR.Audio.setVolume(s.volume);
      });
      range.addEventListener("change", function () { PR.Save.save(); });
    }

    bind("btnMute", function () {
      s.muted = !s.muted;
      PR.Audio.setMuted && PR.Audio.setMuted(s.muted);
      PR.Save.save();
      PR.Audio.play("ui", 0);
      R.settingsRender();
    });

    bind("btnShake", function () {
      s.shake = !s.shake;
      if (!s.shake && PR.Camera) PR.Camera.trauma = 0;
      PR.Save.save();
      PR.Audio.play("ui", 0);
      R.settingsRender();
    });

    /* 数据管理（备份走 localStorage，file:// 下同样可用） */
    bind("btnExport", function () {
      var msg = $id("ioMsg");
      try {
        localStorage.setItem("pixelrift.save.backup", JSON.stringify(PR.Save.data));
        if (msg) msg.textContent = "存档已备份到浏览器（pixelrift.save.backup）。";
      } catch (e) {
        if (msg) msg.textContent = "导出失败：" + e.message;
      }
    });
    bind("btnImport", function () {
      var msg = $id("ioMsg");
      var raw = null;
      try { raw = localStorage.getItem("pixelrift.save.backup"); } catch (e) { }
      if (!raw) { if (msg) msg.textContent = "没有找到备份存档，请先导出。"; return; }
      try {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === "object" && obj.ver === PR.Save.VER) {
          PR.Save.data = obj;
          PR.Save.save();
          R.settingsRender();
          R.menuRender();
          if (msg) msg.textContent = "存档导入成功。";
        } else {
          if (msg) msg.textContent = "备份版本不匹配，导入失败。";
        }
      } catch (e) {
        if (msg) msg.textContent = "导入失败：备份数据损坏。";
      }
    });
    /* 清空存档：二次点击确认，防手滑 */
    var wipeArmed = false;
    bind("btnWipe", function () {
      var b = $id("btnWipe");
      var msg = $id("ioMsg");
      if (!wipeArmed) {
        wipeArmed = true;
        if (b) { b.textContent = "再点一次确认清空"; b.classList.add("on"); }
        if (msg) msg.textContent = "危险操作：将清空金币/等级/成就/主线进度/对局快照。";
        return;
      }
      PR.Save.reset();
      wipeArmed = false;
      R.settingsRender();
      R.menuRender();
      var m2 = $id("ioMsg");
      if (m2) m2.textContent = "存档已清空。";
    });
  };

  function segRow(title, sub, opts, key) {
    return '<div class="set-row"><div class="set-lb">' + title + "<small>" + sub + "</small></div>" +
      '<div class="set-ctl">' + opts.map(function (o) {
        return '<button class="pr-btn pr-btn-sm' + (o.cur ? " on" : "") +
          '" data-seg="' + key + '" data-val="' + o.v + '">' + o.n + "</button>";
      }).join("") + "</div></div>";
  }

  /* ---------------- 帮助 ---------------- */
  R.helpRender = function () {
    if (!HAS_DOM) return;
    var body = $id("helpBody");
    if (!body) return;

    /* 法术键位读实时绑定：玩家在设置里改过，这里立刻跟着变 */
    var notes = ["火球术（点燃）", "冰霜新星（冻结）", "连锁闪电（弹跳）", "陨石术（范围重击）"];
    var spells = [0, 1, 2, 3].map(function (i) {
      return "<kbd>" + PR.Player.keyLabel(PR.Player.bindCode(i)) + "</kbd> " + notes[i];
    }).join(" · ");

    body.innerHTML =
      '<div class="help-body">' +
      "<h3>基础</h3>" +
      "<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移动 · 鼠标瞄准 · <kbd>左键</kbd>/<kbd>空格</kbd> 普攻（手里那把枪）" +
      "<h3>法术：长按瞄准，松开发射</h3>" +
      spells + "<br>" +
      "按住不放可看到落点圈/范围圈，松开瞬间发射；短按等价即时施法<br>" +
      "键位可在「设置 → 技能键位」里自定义，四个技能各自独立" +
      "<h3>进阶</h3>" +
      "<kbd>Shift</kbd> 冲刺（无敌帧，撞人造成伤害） · <kbd>ESC</kbd>/<kbd>P</kbd> 暂停 · <kbd>Tab</kbd> 暂停时看 Build 面板<br>" +
      "击杀掉经验球升级三选一 · 金币在波间商店买词条/换枪/抽秘典 · 精英怪光环代表词缀<br>" +
      "后期会出现会瞬移的「裂影」、贴脸起爆的「自爆蜂」和原地砸冰弹的「冰碑」" +
      "<h3>伙伴</h3>" +
      "僚机：商城买图纸后开局自带，升级卡「僚机协议」还能再加；它会绕着你飞并自动锁敌开火<br>" +
      "魔弹：升级/抽卡获得「魔弹契约」后，每隔一段时间在身边召唤一圈炮弹，自动追敌爆炸；" +
      "没获得魔弹时，强化卡不会出现在奖励里；两套伙伴同时上场还会每 30 秒触发一次「伙伴共鸣」齐射<br>" +
      "<h3>存档</h3>" +
      "主菜单「无尽存档」：每波与每 30 秒自动写进当前槽，可打开旧局 / 新开 / 改名 / 删除 / 下载 / 上传 JSON<br>" +
      "<h3>模式</h3>" +
      "无尽模式：8 波 Boss 后继续，敌人强度随你的战力自适应<br>" +
      "主线关卡：15 关 × 3 波，强度逐关递增，通关解锁下一关，奖励金币入账" +
      "</div>";
  };

  /* ---------------- 画廊 ---------------- */
  R.galleryRender = function () {
    if (!HAS_DOM) return;
    var body = $id("galleryBody");
    if (!body) return;

    var G = PR.Gallery;
    /* 路由直接进画廊时 enter() 没被调用过，ids 会是空的——这里惰性补齐 */
    if (!G.ids.length) G.init();
    var n = G.ids.length;
    if (n && (G.index < 0 || G.index >= n)) G.index = 0;
    var perPage = 12;
    var page = Math.floor(G.index / perPage);
    var pages = Math.ceil(n / perPage);
    var start = page * perPage;

    var html = '<div class="gal-grid">';
    for (var i = start; i < start + perPage && i < n; i++) {
      html += '<button class="gal-item' + (i === G.index ? " cur" : "") + '" data-fx="' + i + '">' +
        '<span class="g-cn">' + G.nameOf(G.ids[i]) + "</span>" +
        '<span class="g-id">' + G.ids[i] + "</span></button>";
    }
    html += "</div>" +
      '<div class="gal-foot">' +
      '<button class="pr-btn pr-btn-sm" id="galPrev"' + (page > 0 ? "" : " disabled") + ">上一页</button>" +
      "<span>第 " + (page + 1) + " / " + pages + " 页 · 共 " + n + " 个</span>" +
      '<button class="pr-btn pr-btn-sm" id="galNext"' + (page < pages - 1 ? "" : " disabled") + ">下一页</button>" +
      "</div>";
    body.innerHTML = html;

    $all("[data-fx]", body).forEach(function (b) {
      b.addEventListener("click", function () {
        G.index = parseInt(b.getAttribute("data-fx"), 10);
        G.autoT = 0;
        PR.Audio.play("ui_ok", 0);
        R.galleryRender();
      });
    });
    bind("galPrev", function () { if (page > 0) { G.index = (page - 1) * perPage; G.autoT = 0.1; R.galleryRender(); } });
    bind("galNext", function () { if (page < pages - 1) { G.index = (page + 1) * perPage; G.autoT = 0.1; R.galleryRender(); } });
  };

  /* ---------------- 初始化 ---------------- */
  R.init = function () {
    if (!HAS_DOM) return;

    /* 统一返回按钮 */
    $all("[data-back]").forEach(function (b) {
      b.addEventListener("click", function () {
        PR.Audio.play("uiBack", 0);
        R.go("menu");
      });
    });

    /* Esc：子页面返回菜单（游戏内不接管，Pause 自行处理） */
    window.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (cur !== "menu" && cur !== "game") {
        PR.Audio.play("uiBack", 0);
        R.go("menu");
      }
    });

    /* 页面滚动：滚轮由 input.js 放行后走浏览器原生；这里补键盘滚动，
       同时给长列表页一条明确的提示，别让用户对着截断的卡片发呆。 */
    window.addEventListener("keydown", function (e) {
      if (cur === "menu" || cur === "game") return;
      var wrap = document.querySelector(".page.active .pg-wrap");
      if (!wrap || !wrap.scrollHeight) return;
      var t = e.target;
      if (t && t.tagName && /^(INPUT|TEXTAREA|BUTTON)$/.test(t.tagName)) return;
      var step = Math.max(90, wrap.clientHeight * 0.6);
      var k = e.key;
      if (k === "PageDown" || k === "ArrowDown" || k === " ") wrap.scrollTop += step;
      else if (k === "PageUp" || k === "ArrowUp") wrap.scrollTop -= step;
      else if (k === "Home") wrap.scrollTop = 0;
      else if (k === "End") wrap.scrollTop = wrap.scrollHeight;
      else return;
      e.preventDefault();
    });

    /* 技能改键：捕获阶段先拦，避免被上面的 Esc 返回或游戏输入抢走 */
    window.addEventListener("keydown", function (e) {
      if (keyListen < 0) return;
      e.preventDefault();
      e.stopPropagation();
      var code = e.code || "";
      if (code === "Escape") {          /* 改键时按 Esc = 取消 */
        keyListen = -1;
        R.settingsRender();
        return;
      }
      var s = PR.Save.data.settings;
      var arr = Array.isArray(s.spells) && s.spells.length === 4
        ? s.spells.slice() : PR.Player.DEFAULT_BINDS.slice();
      var slot = keyListen;
      var dup = arr.indexOf(code);
      if (dup >= 0 && dup !== slot) arr[dup] = arr[slot];   /* 撞键：两个技能对调 */
      arr[slot] = code;
      s.spells = arr;
      PR.Player.applyBinds();
      PR.Save.save();
      keyListen = -1;
      PR.Audio.play("ui_ok", 0);
      R.settingsRender();
    }, true);

    /* 按钮悬停音 */
    document.addEventListener("mouseover", function (e) {
      if (e.target && e.target.classList && e.target.classList.contains("pr-btn")) {
        PR.Audio.play("uiHover", 0);
      }
    });
  };

  function bind(id, fn) {
    var el = $id(id);
    if (el) el.addEventListener("click", fn);
  }

})(window.PR);
