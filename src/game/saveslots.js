/* ============================================================
   saveslots.js — 无尽模式多槽自动存档
   每局自动写进自己的槽位；可打开旧局、新开、改名、删除、
   下载 JSON、上传 JSON。与主存档（账号资产）分离，互不污染。
   file:// 下只用 localStorage / Blob / FileReader，零依赖。
   ============================================================ */
(function (PR) {
  "use strict";

  var S = {
    KEY: "pixelrift.slots",
    ACTIVE: "pixelrift.activeSlot",
    LIMIT: 24,
    FORMAT: "pixelrift-slot",
    slots: [],
    activeId: null,

    /* ---------------- 存储 ---------------- */
    load: function () {
      var out = [];
      try {
        var raw = localStorage.getItem(this.KEY);
        if (raw) {
          var obj = JSON.parse(raw);
          if (Array.isArray(obj)) out = obj;
          else if (obj && Array.isArray(obj.slots)) out = obj.slots;
        }
      } catch (e) { out = []; }
      this.slots = out.filter(function (s) {
        return s && typeof s === "object" && s.id && s.data && typeof s.data === "object";
      }).slice(0, this.LIMIT);
      try { this.activeId = localStorage.getItem(this.ACTIVE) || null; } catch (e) { this.activeId = null; }
      if (!this.get(this.activeId)) this.activeId = this.slots.length ? this.slots[0].id : null;

      /* 老玩家迁移：主存档里有一局在跑、但还没有槽位 → 自动建一个，
         这样"以前的存档"不会因为升级到多槽版而凭空消失。 */
      if (!this.slots.length && PR.Save && PR.Save.data && PR.Save.data.run) {
        var r = PR.Save.data.run;
        this.create("自动存档 · 第 " + (r.wave || 1) + " 波", PR.Save.data, true);
      }
      return this.slots;
    },

    write: function () {
      try { localStorage.setItem(this.KEY, JSON.stringify(this.slots)); } catch (e) { }
    },

    activate: function (id) {
      this.activeId = id;
      try {
        if (id) localStorage.setItem(this.ACTIVE, id);
        else localStorage.removeItem(this.ACTIVE);
      } catch (e) { }
    },

    get: function (id) {
      for (var i = 0; i < this.slots.length; i++) if (this.slots[i].id === id) return this.slots[i];
      return null;
    },

    current: function () { return this.get(this.activeId); },

    /* ---------------- 元信息 ---------------- */
    describe: function (slot) {
      var r = (slot.data && slot.data.run) || null;
      if (!r) return { mode: "空槽", wave: 0, score: 0, level: 1, text: "尚未开始" };
      return {
        mode: r.mode === "campaign" ? ("主线 " + (r.stage || 1)) : "无尽",
        wave: r.wave || 1,
        score: r.score || 0,
        level: (r.player && r.player.level) || 1,
        text: "第 " + (r.wave || 1) + " 波 · " + ((r.score || 0)).toLocaleString() + " 分"
      };
    },

    fmtTime: function (ts) {
      if (!ts) return "—";
      try {
        var d = new Date(ts);
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" +
          String(d.getDate()).padStart(2, "0") + " " + String(d.getHours()).padStart(2, "0") + ":" +
          String(d.getMinutes()).padStart(2, "0");
      } catch (e) { return "—"; }
    },

    /* ---------------- 增删改 ---------------- */
    nextName: function () {
      var n = this.slots.length + 1;
      var name = "无尽存档 " + n;
      var used = {};
      for (var i = 0; i < this.slots.length; i++) used[this.slots[i].name] = true;
      while (used[name]) { n++; name = "无尽存档 " + n; }
      return name;
    },

    create: function (name, data, silent) {
      if (this.slots.length >= this.LIMIT) return null;
      var now = Date.now();
      var explicit = !!data;   /* 显式传 data = 迁移老档；不传 = 真·空槽 */
      var src = data || (PR.Save && PR.Save.data) || {};
      var slot = {
        id: "slot" + now + Math.floor(Math.random() * 1000),
        name: String(name || this.nextName()).slice(0, 24),
        created: now,
        updated: now,
        data: JSON.parse(JSON.stringify(src))
      };
      /* 新槽默认不带别的槽的局：避免"新建"出来就是上一局的复制品 */
      if (!explicit) slot.data.run = null;
      this.slots.unshift(slot);
      this.write();
      if (PR.Achievements && this.slots.length >= 3) PR.Achievements.unlock("saveKeeper");
      if (!silent) this.activate(slot.id);
      return slot;
    },

    rename: function (id, name) {
      var s = this.get(id);
      if (!s) return false;
      var n = String(name || "").trim().slice(0, 24);
      if (!n) return false;
      s.name = n;
      s.updated = Date.now();
      this.write();
      return true;
    },

    remove: function (id) {
      for (var i = 0; i < this.slots.length; i++) {
        if (this.slots[i].id === id) {
          this.slots.splice(i, 1);
          if (this.activeId === id) this.activeId = this.slots.length ? this.slots[0].id : null;
          this.write();
          this.activate(this.activeId);
          return true;
        }
      }
      return false;
    },

    /* 自动存档：把当前主存档快照写进激活槽。
       Save.snapshot() 每 30 秒 / 每波 / 开局都会调一次，这里跟着自动同步。 */
    sync: function () {
      if (!this.slots.length || !PR.Save || !PR.Save.data) return null;
      var s = this.get(this.activeId);
      if (!s) {
        s = this.create(this.nextName(), PR.Save.data, true);
        if (!s) return null;
        this.activate(s.id);
      }
      s.data = JSON.parse(JSON.stringify(PR.Save.data));
      s.updated = Date.now();
      this.write();
      return s;
    },

    /* 打开旧局：整份账号数据写回主存档，再走 Save.load 做结构兜底 */
    open: function (id) {
      var s = this.get(id);
      if (!s || !PR.Save || !s.data || s.data.ver !== PR.Save.VER) return false;
      /* 损坏/截断的 run 不要喂给恢复流程：宁可当空槽，也不能把主存档搞崩 */
      if (s.data.run && (!s.data.run.player || typeof s.data.run.wave !== "number")) {
        s.data.run = null;
      }
      try {
        PR.Save.data = JSON.parse(JSON.stringify(s.data));
        PR.Save.save();
        PR.Save.load();
        PR.Save.save();
      } catch (e) {
        return false;
      }
      this.activate(id);
      return !!(PR.Save.data && PR.Save.data.run);
    },

    /* ---------------- 导入 / 导出 ---------------- */
    exportObject: function (id) {
      var s = this.get(id);
      if (!s) return null;
      return { format: this.FORMAT, ver: 1, exported: Date.now(), slot: JSON.parse(JSON.stringify(s)) };
    },

    exportText: function (id) {
      var o = this.exportObject(id);
      return o ? JSON.stringify(o, null, 2) : null;
    },

    download: function (id) {
      var text = this.exportText(id);
      if (!text || typeof Blob === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) return false;
      try {
        var s = this.get(id);
        var blob = new Blob([text], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "PixelRift_" + String(s.name || "save").replace(/[\\/:*?"<>|]/g, "_") + ".json";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { } }, 3000);
        return true;
      } catch (e) { return false; }
    },

    importText: function (text) {
      var o;
      try { o = JSON.parse(text); } catch (e) { return null; }
      var s = null;
      if (o && o.format === this.FORMAT && o.slot) s = o.slot;
      else if (o && o.id && o.data) s = o;                /* 直接丢槽对象也认 */
      else if (o && o.data && o.data.run && o.data.ver === (PR.Save && PR.Save.VER)) {
        s = { name: "导入存档", data: o.data };           /* 整份主存档也认 */
      }
      if (!s || !s.data || typeof s.data !== "object" || s.data.ver !== PR.Save.VER) return null;
      var name = s.name ? String(s.name) : this.nextName();
      var fresh = {
        id: "slot" + Date.now() + Math.floor(Math.random() * 1000),
        name: name.slice(0, 24),
        created: Date.now(), updated: Date.now(),
        data: JSON.parse(JSON.stringify(s.data))
      };
      this.slots.unshift(fresh);
      this.slots = this.slots.slice(0, this.LIMIT);
      this.write();
      return fresh;
    },

    /* 批量备份：把整个仓库打成一个 JSON，换浏览器/换电脑一次搬走 */
    exportAllText: function () {
      var out = {
        format: "pixelrift-slots-batch", ver: 1, exported: Date.now(),
        activeId: this.activeId,
        slots: this.slots.map(function (s) { return JSON.parse(JSON.stringify(s)); })
      };
      return JSON.stringify(out, null, 2);
    },

    importAllText: function (text) {
      var o;
      try { o = JSON.parse(text); } catch (e) { return 0; }
      if (!o || o.format !== "pixelrift-slots-batch" || !Array.isArray(o.slots)) return 0;
      var added = 0;
      for (var i = 0; i < o.slots.length && this.slots.length < this.LIMIT; i++) {
        var s = o.slots[i];
        if (!s || !s.data || typeof s.data !== "object" || s.data.ver !== PR.Save.VER) continue;
        this.slots.unshift({
          id: "slot" + Date.now() + Math.floor(Math.random() * 10000),
          name: String(s.name || "导入存档").slice(0, 24),
          created: s.created || Date.now(), updated: s.updated || Date.now(),
          data: JSON.parse(JSON.stringify(s.data))
        });
        added++;
      }
      if (added) this.write();
      return added;
    }
  };

  PR.SaveSlots = S;

})(window.PR);
