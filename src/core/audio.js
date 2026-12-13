/* ============================================================
   audio.js — 纯程序化 8bit 音效 + 芯片音乐
   零音频文件：全部用 WebAudio 振荡器 / 噪声缓冲实时合成。
   （对应素材里的「8bit 音效」那一期）
   ============================================================ */
(function (PR) {
  "use strict";

  var A = {
    ctx: null,
    master: null,
    sfxBus: null,
    musicBus: null,
    noiseBuf: null,
    ready: false,
    muted: false,
    _music: null,
    _lastPlay: {},

    /* ---------------- 初始化 ---------------- */
    init: function () {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { console.warn("WebAudio 不可用，游戏将静音运行"); return; }

      try {
        var ctx = new AC();
        this.ctx = ctx;

        var master = ctx.createGain();
        master.gain.value = 0.62;

        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 22;
        comp.ratio.value = 8;
        comp.attack.value = 0.003;
        comp.release.value = 0.22;

        master.connect(comp);
        comp.connect(ctx.destination);

        var sfx = ctx.createGain();
        sfx.gain.value = 0.85;
        sfx.connect(master);

        var music = ctx.createGain();
        music.gain.value = 0.0;
        music.connect(master);

        this.master = master;
        this.sfxBus = sfx;
        this.musicBus = music;

        /* 噪声缓冲（2 秒白噪） */
        var len = Math.floor(ctx.sampleRate * 2);
        var buf = ctx.createBuffer(1, len, ctx.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;

        this.ready = true;
        if (ctx.state === "suspended") ctx.resume();
      } catch (e) {
        console.warn("音频初始化失败", e);
      }
    },

    now: function () { return this.ctx ? this.ctx.currentTime : 0; },

    /* ---------------- 基础发声 ---------------- */
    /* 单音：频率可滑动，方波/三角/锯齿/正弦 */
    tone: function (opt) {
      if (!this.ready || this.muted) return;
      var ctx = this.ctx;
      var t0 = opt.when != null ? opt.when : ctx.currentTime;
      var dur = opt.dur || 0.12;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();

      osc.type = opt.type || "square";
      osc.frequency.setValueAtTime(Math.max(20, opt.freq || 440), t0);
      if (opt.freq2) {
        if (opt.slide === "exp") {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, opt.freq2), t0 + dur);
        } else {
          osc.frequency.linearRampToValueAtTime(Math.max(20, opt.freq2), t0 + dur);
        }
      }
      if (opt.vibrato) {
        var lfo = ctx.createOscillator();
        var lg = ctx.createGain();
        lfo.frequency.value = opt.vibrato.rate || 14;
        lg.gain.value = opt.vibrato.amount || 8;
        lfo.connect(lg);
        lg.connect(osc.frequency);
        lfo.start(t0);
        lfo.stop(t0 + dur + 0.05);
      }

      var vol = (opt.vol == null ? 0.22 : opt.vol);
      var atk = opt.attack == null ? 0.004 : opt.attack;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + atk);
      if (opt.sustain) {
        g.gain.setValueAtTime(vol, t0 + dur * 0.6);
      }
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(g);
      this._route(g, opt.pan);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },

    /* 噪声：用于打击、爆炸、脚步、鼓 */
    noise: function (opt) {
      if (!this.ready || this.muted) return;
      var ctx = this.ctx;
      var t0 = opt.when != null ? opt.when : ctx.currentTime;
      var dur = opt.dur || 0.1;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;

      var filter = ctx.createBiquadFilter();
      filter.type = opt.filter || "bandpass";
      filter.frequency.setValueAtTime(opt.freq || 1400, t0);
      if (opt.freq2) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, opt.freq2), t0 + dur);
      }
      filter.Q.value = opt.q == null ? 1.1 : opt.q;

      var g = ctx.createGain();
      var vol = opt.vol == null ? 0.18 : opt.vol;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(filter);
      filter.connect(g);
      this._route(g, opt.pan);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    },

    _route: function (node, pan) {
      var ctx = this.ctx;
      if (pan != null && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        node.connect(p);
        p.connect(this.sfxBus);
      } else {
        node.connect(this.sfxBus);
      }
    },

    /* 世界坐标 → 声像（-1 左，1 右）：相对相机视口算，
       大地图后世界 x 会远超 PR.W，必须减掉相机左上角 */
    panOf: function (x) {
      var cam = PR.Camera ? PR.Camera.x : 0;
      var p = ((x - cam) / PR.W) * 2 - 1;
      return p < -1 ? -1 : (p > 1 ? 1 : p);
    },

    /* ---------------- 音效表 ---------------- */
    play: function (name, x, opt) {
      if (!this.ready || this.muted) return;
      opt = opt || {};
      var ctx = this.ctx;
      var t = ctx.currentTime;
      var pan = x != null ? this.panOf(x) : 0;

      /* 同名音效限流，避免密集时爆音 */
      var last = this._lastPlay[name] || 0;
      var minGap = (name === "hit" || name === "shoot") ? 0.018 : 0.012;
      if (t - last < minGap) return;
      this._lastPlay[name] = t;

      var R = function (a, b) { return a + Math.random() * (b - a); };

      switch (name) {
        /* --- 射击 --- */
        case "shoot":
          this.tone({ freq: R(680, 760), freq2: 320, dur: 0.07, type: "square", vol: 0.075, pan: pan, slide: "exp" });
          break;
        case "shoot_big":
          this.tone({ freq: 220, freq2: 90, dur: 0.16, type: "sawtooth", vol: 0.1, pan: pan, slide: "exp" });
          this.noise({ freq: 900, dur: 0.1, vol: 0.06, pan: pan });
          break;
        case "arrow":
          this.noise({ freq: 2600, freq2: 900, dur: 0.09, vol: 0.07, pan: pan, filter: "highpass" });
          break;

        /* --- 命中 --- */
        case "hit":
          this.noise({ freq: R(1600, 2400), dur: 0.05, vol: 0.1, pan: pan, q: 0.8 });
          this.tone({ freq: R(180, 240), freq2: 90, dur: 0.06, type: "square", vol: 0.05, pan: pan, slide: "exp" });
          break;
        case "hit_heavy":
          this.noise({ freq: R(640, 780), freq2: 180, dur: 0.14, vol: 0.16, pan: pan });
          this.tone({ freq: R(100, 125), freq2: 45, dur: 0.16, type: "sawtooth", vol: 0.09, pan: pan, slide: "exp" });
          break;
        case "crit":
          this.tone({ freq: R(1120, 1280), freq2: R(1700, 1900), dur: 0.06, type: "square", vol: 0.09, pan: pan });
          this.tone({ freq: R(1700, 1900), freq2: R(2300, 2550), dur: 0.07, type: "square", vol: 0.06, pan: pan, when: t + 0.03 });
          break;
        case "parry":
          this.tone({ freq: 2200, freq2: 1200, dur: 0.12, type: "square", vol: 0.1, pan: pan });
          this.noise({ freq: 5200, dur: 0.08, vol: 0.08, pan: pan, filter: "highpass" });
          break;
        case "block":
          this.noise({ freq: 3200, dur: 0.06, vol: 0.09, pan: pan, filter: "highpass" });
          break;

        /* --- 元素 --- */
        case "fire":
          this.noise({ freq: 400, freq2: 1200, dur: 0.3, vol: 0.13, pan: pan, filter: "lowpass" });
          this.tone({ freq: 150, freq2: 70, dur: 0.22, type: "sawtooth", vol: 0.07, pan: pan, slide: "exp" });
          break;
        case "explode":
          this.noise({ freq: 900, freq2: 60, dur: 0.5, vol: 0.26, pan: pan, filter: "lowpass", q: 0.7 });
          this.tone({ freq: 90, freq2: 32, dur: 0.45, type: "sawtooth", vol: 0.14, pan: pan, slide: "exp" });
          break;
        case "ice":
          this.tone({ freq: 1400, freq2: 2600, dur: 0.12, type: "triangle", vol: 0.09, pan: pan });
          this.noise({ freq: 5200, dur: 0.22, vol: 0.09, pan: pan, filter: "highpass" });
          break;
        case "ice_shatter":
          this.noise({ freq: 6200, freq2: 2400, dur: 0.24, vol: 0.11, pan: pan, filter: "highpass" });
          this.tone({ freq: 2000, freq2: 900, dur: 0.1, type: "square", vol: 0.05, pan: pan });
          break;
        case "zap":
          this.tone({ freq: 1800, freq2: 300, dur: 0.13, type: "sawtooth", vol: 0.09, pan: pan, slide: "exp" });
          this.noise({ freq: 4200, dur: 0.1, vol: 0.1, pan: pan, filter: "highpass" });
          break;
        case "thunder":
          this.noise({ freq: 1200, freq2: 70, dur: 0.7, vol: 0.22, pan: pan, filter: "lowpass" });
          break;
        case "meteor":
          this.noise({ freq: 240, freq2: 1600, dur: 0.8, vol: 0.14, pan: pan, filter: "lowpass" });
          break;
        case "poison":
          this.noise({ freq: 300, freq2: 900, dur: 0.35, vol: 0.08, pan: pan, filter: "bandpass", q: 3 });
          break;
        case "heal":
          [523, 659, 784, 1047].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.16, type: "triangle", vol: 0.07, when: t + i * 0.055, pan: pan });
          });
          break;
        case "holy":
          [784, 988, 1175].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.5, type: "sine", vol: 0.06, when: t + i * 0.04, pan: pan });
          });
          break;

        /* --- 玩家 --- */
        case "dash":
          this.noise({ freq: 1200, freq2: 2600, dur: 0.16, vol: 0.1, pan: pan, filter: "bandpass", q: 0.7 });
          break;
        case "dash_after":
          /* 冲刺收尾：残影散开的高频"唰"，和起跳音分两层 */
          this.noise({ freq: 3200, freq2: 700, dur: 0.13, vol: 0.055, pan: pan, filter: "highpass" });
          this.tone({ freq: R(820, 980), freq2: 1500, dur: 0.09, type: "triangle", vol: 0.035, pan: pan });
          break;
        case "heartbeat":
          /* 低血量心跳：两下闷响，第二下略轻略慢 */
          this.tone({ freq: 62, freq2: 34, dur: 0.20, type: "sine", vol: 0.17, pan: 0, slide: "exp" });
          this.tone({ freq: 52, freq2: 28, dur: 0.18, type: "sine", vol: 0.11, pan: 0, slide: "exp", when: t + 0.17 });
          break;
        case "jet":
          /* 焰流：短促的低频噗声，连发时靠限流自然成"呼——" */
          this.noise({ freq: R(500, 700), freq2: 220, dur: 0.09, vol: 0.07, pan: pan, filter: "lowpass", q: 0.9 });
          break;
        case "hurt":
          this.tone({ freq: 320, freq2: 110, dur: 0.22, type: "square", vol: 0.13, pan: pan, slide: "exp" });
          this.noise({ freq: 500, dur: 0.12, vol: 0.1, pan: pan, filter: "lowpass" });
          break;
        case "die":
          this.tone({ freq: 220, freq2: 55, dur: 0.7, type: "sawtooth", vol: 0.16, pan: pan, slide: "exp" });
          break;

        /* --- 拾取 / UI --- */
        case "pickup":
          this.tone({ freq: 880, freq2: 1320, dur: 0.07, type: "square", vol: 0.06, pan: pan });
          break;
        case "coin":
          this.tone({ freq: 1046, dur: 0.05, type: "square", vol: 0.07, pan: pan });
          this.tone({ freq: 1568, dur: 0.1, type: "square", vol: 0.06, pan: pan, when: t + 0.045 });
          break;
        case "xp":
          this.tone({ freq: R(1200, 1500), freq2: 1900, dur: 0.045, type: "triangle", vol: 0.045, pan: pan });
          break;
        case "heart":
          [659, 880].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.12, type: "triangle", vol: 0.09, when: t + i * 0.07, pan: pan });
          });
          break;
        case "levelup":
          [523, 659, 784, 1047, 1319].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.22, type: "square", vol: 0.09, when: t + i * 0.075, pan: 0 });
          });
          break;
        case "ui":
          this.tone({ freq: 660, dur: 0.035, type: "square", vol: 0.05, pan: 0 });
          break;
        case "ui_ok":
          this.tone({ freq: 880, dur: 0.05, type: "square", vol: 0.06, pan: 0 });
          this.tone({ freq: 1320, dur: 0.08, type: "square", vol: 0.05, when: t + 0.05, pan: 0 });
          break;
        case "ui_bad":
          this.tone({ freq: 220, freq2: 150, dur: 0.16, type: "square", vol: 0.08, pan: 0 });
          break;

        /* --- 流程 --- */
        case "wave":
          [392, 523, 659].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.3, type: "square", vol: 0.08, when: t + i * 0.1, pan: 0 });
          });
          break;
        case "portal":
          this.tone({ freq: 120, freq2: 600, dur: 0.5, type: "sawtooth", vol: 0.07, pan: pan, slide: "exp" });
          break;
        case "boss":
          this.tone({ freq: 70, freq2: 40, dur: 1.2, type: "sawtooth", vol: 0.2, pan: 0, slide: "exp", vibrato: { rate: 6, amount: 14 } });
          this.noise({ freq: 200, freq2: 60, dur: 1.0, vol: 0.14, pan: 0, filter: "lowpass" });
          break;
        case "victory":
          [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.3, type: "square", vol: 0.09, when: t + i * 0.14, pan: 0 });
          });
          break;
        case "gameover":
          [392, 349, 311, 262].forEach(function (f, i) {
            A.tone({ freq: f, dur: 0.4, type: "triangle", vol: 0.1, when: t + i * 0.2, pan: 0 });
          });
          break;
      }
    },

    /* ---------------- 芯片音乐 ---------------- */
    music: {
      playing: false,
      track: null,
      step: 0,
      nextTime: 0,
      timer: null,
      cfg: null,
      bar: 0
    },

    TRACKS: {
      menu: {
        bpm: 92,
        chords: [57, 53, 60, 55],       /* Am F C G */
        lead: [0, 2, 4, 2, 3, 4, 5, 4, 0, 2, 4, 2, 5, 4, 3, 2],
        leadB: [4, 5, 6, 5, 4, 2, 0, 2, 4, 5, 6, 4, 2, 0, 2, 4],
        leadType: "triangle",
        leadVol: 0.085,
        bassType: "sine",
        bassVol: 0.13,
        drums: "soft",
        leadOct: 12,
        hatVol: 0.02
      },
      battle: {
        bpm: 140,
        chords: [57, 53, 48, 55],
        lead: [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 6, 5, 4, 2, 1],
        leadB: [4, 6, 5, 4, 2, 4, 5, 6, 4, 2, 0, 2, 4, 5, 4, 2],
        leadType: "square",
        leadVol: 0.055,
        bassType: "square",
        bassVol: 0.075,
        drums: "drive",
        leadOct: 12,
        hatVol: 0.028
      },
      boss: {
        bpm: 158,
        chords: [50, 50, 51, 49],
        lead: [0, 1, 0, 4, 0, 1, 3, 1, 0, 1, 0, 4, 5, 4, 3, 1],
        leadB: [5, 4, 3, 1, 0, 1, 3, 4, 5, 6, 5, 4, 3, 1, 0, 1],
        leadType: "sawtooth",
        leadVol: 0.05,
        bassType: "square",
        bassVol: 0.085,
        drums: "heavy",
        leadOct: 12,
        hatVol: 0.03
      }
    },

    midi: function (n) { return 440 * Math.pow(2, (n - 69) / 12); },

    startMusic: function (name) {
      if (!this.ready) return;
      var tr = this.TRACKS[name];
      if (!tr) return;
      if (this.music.playing && this.music.track === name) return;
      this.stopMusic();
      this.music.playing = true;
      this.music.track = name;
      this.music.cfg = tr;
      this.music.step = 0;
      this.music.bar = 0;
      this.music.nextTime = this.ctx.currentTime + 0.08;

      var bus = this.musicBus;
      bus.gain.cancelScheduledValues(this.ctx.currentTime);
      bus.gain.setValueAtTime(bus.gain.value, this.ctx.currentTime);
      bus.gain.linearRampToValueAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime + 0.9);

      var self = this;
      this.music.timer = setInterval(function () { self._schedule(); }, 30);
      this._schedule();
    },

    stopMusic: function () {
      if (this.music.timer) {
        clearInterval(this.music.timer);
        this.music.timer = null;
      }
      this.music.playing = false;
      this.music.track = null;
      if (this.ready && this.musicBus) {
        var t = this.ctx.currentTime;
        this.musicBus.gain.cancelScheduledValues(t);
        this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, t);
        this.musicBus.gain.linearRampToValueAtTime(0.0001, t + 0.35);
      }
    },

    _schedule: function () {
      var m = this.music;
      if (!m.playing || !this.ready) return;
      var ctx = this.ctx;
      var cfg = m.cfg;
      var stepDur = 60 / cfg.bpm / 4;

      while (m.nextTime < ctx.currentTime + 0.15) {
        this._playStep(m.step, m.nextTime, cfg);
        m.step++;
        if (m.step >= 16) { m.step = 0; m.bar = (m.bar + 1) % 4; }
        m.nextTime += stepDur;
      }
    },

    _playStep: function (step, when, cfg) {
      var m = this.music;
      var stepDur = 60 / cfg.bpm / 4;
      var chord = cfg.chords[m.bar % cfg.chords.length];
      var root = chord;

      /* 和弦音：root, m3, 5, m7, 8, 10, 12 */
      var tones = [0, 3, 7, 10, 12, 15, 19];

      /* 主旋律：奇偶小节用不同动机，避免 4 小节循环太机械 */
      var pat = (m.bar % 2 === 0) ? cfg.lead : (cfg.leadB || cfg.lead);
      var idx = pat[step];
      if (idx != null) {
        var note = root + tones[idx % tones.length] + cfg.leadOct;
        this.tone({
          freq: this.midi(note),
          dur: stepDur * 1.55,
          type: cfg.leadType,
          vol: cfg.leadVol,
          when: when,
          attack: 0.008,
          pan: 0.08
        });
      }

      /* 低音：每 2 步一次 */
      if (step % 2 === 0) {
        var bassNote = root - 12 + (step % 8 === 4 ? 7 : 0);
        this.tone({
          freq: this.midi(bassNote),
          dur: stepDur * 1.7,
          type: cfg.bassType,
          vol: cfg.bassVol,
          when: when,
          attack: 0.004,
          pan: -0.1
        });
      }

      /* 第 4 小节末尾加花 */
      if (m.bar === 3 && step >= 12 && step % 2 === 0) {
        this._snare(when, 0.05 + (step - 12) * 0.012);
      }

      /* 鼓组 */
      var d = cfg.drums;
      if (d === "drive") {
        if (step === 0 || step === 8 || step === 6 || step === 11) this._kick(when, 0.16);
        if (step === 4 || step === 12) this._snare(when, 0.1);
        if (step % 2 === 1) this._hat(when, cfg.hatVol);
      } else if (d === "heavy") {
        if (step % 4 === 0) this._kick(when, 0.19);
        if (step === 4 || step === 12) this._snare(when, 0.13);
        if (step === 14) this._snare(when, 0.09);
        if (step % 2 === 0) this._hat(when, cfg.hatVol);
      } else {
        if (step === 0 || step === 8) this._kick(when, 0.1);
        if (step === 12) this._snare(when, 0.06);
        if (step % 4 === 2) this._hat(when, cfg.hatVol * 0.7);
      }
    },

    _kick: function (when, vol) {
      if (!this.ready) return;
      var ctx = this.ctx;
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(160, when);
      osc.frequency.exponentialRampToValueAtTime(42, when + 0.11);
      g.gain.setValueAtTime(vol, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.16);
      osc.connect(g); g.connect(this.musicBus);
      osc.start(when); osc.stop(when + 0.18);
    },

    _snare: function (when, vol) {
      if (!this.ready) return;
      var ctx = this.ctx;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1900;
      f.Q.value = 0.9;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);
      src.connect(f); f.connect(g); g.connect(this.musicBus);
      src.start(when); src.stop(when + 0.12);
    },

    _hat: function (when, vol) {
      if (!this.ready) return;
      var ctx = this.ctx;
      var src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      var f = ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(vol, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
      src.connect(f); f.connect(g); g.connect(this.musicBus);
      src.start(when); src.stop(when + 0.04);
    },

    toggleMute: function () {
      this.muted = !this.muted;
      if (!this.ready) return this.muted;
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(this.master.gain.value, t);
      this.master.gain.linearRampToValueAtTime(this.muted ? 0.0001 : 0.62, t + 0.15);
      return this.muted;
    }
  };

  PR.Audio = A;

})(window.PR);
