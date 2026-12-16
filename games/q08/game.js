'use strict';
/*
 * q08 おおきな たまごの おおきな カステラ
 * 文字・数字は一切描画しない。操作はタップとドラッグのみ。失敗なし。
 * 流れ: 鳥がたまごを運ぶ → たまごを割ってボウルへ → こな・はちみつ → まぜる
 *       → 木わくに流す → かまどで焼く（ふくらむ・こげいろ・におい）→ 動物が集まって食べる
 *       → 食べのこしが棚へ（localStorage に保存）→ くりかえし
 */
(function () {
  // ------------------------------------------------------------
  // 基本
  // ------------------------------------------------------------
  const W = 1366, H = 1024, HORIZON = 462, TAU = Math.PI * 2;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let DPR = 1, S = 1, OX = 0, OY = 0, VW = 1, VH = 1;
  let LX0 = 0, LX1 = W, LY0 = 0, LY1 = H;

  const rand = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const easeIn = t => t * t * t;
  const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutBack = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
  const mixC = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const rgb = (c, a = 1) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a + ')';
  function seeded(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function ell(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, TAU); }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(0.1, r), 0, TAU); }
  function rrect(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function star(c, x, y, r, rot) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
  }
  function heart(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y + s * 0.35);
    c.bezierCurveTo(x - s * 1.1, y - s * 0.4, x - s * 0.45, y - s * 1.05, x, y - s * 0.45);
    c.bezierCurveTo(x + s * 0.45, y - s * 1.05, x + s * 1.1, y - s * 0.4, x, y + s * 0.35);
    c.closePath();
  }

  let T = 0;            // 世界の時間（秒）
  let speed = 1;        // テスト用の早送り
  let idle = 0;         // 最後の操作からの時間

  // ------------------------------------------------------------
  // サウンド（WebAudio 合成のみ）
  // ------------------------------------------------------------
  const SND = {
    ac: null, master: null, noiseBuf: null, stirG: null, fireG: null,
    mBuf: null, mSceneOn: false, mSceneSrc: null, mBgmLast: -1,
    unlock() {
      try {
        if (!this.ac) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          this.ac = new AC();
          const comp = this.ac.createDynamicsCompressor();
          this.master = this.ac.createGain();
          this.master.gain.value = 0.7;
          this.master.connect(comp);
          comp.connect(this.ac.destination);
          const len = this.ac.sampleRate * 2;
          this.noiseBuf = this.ac.createBuffer(1, len, this.ac.sampleRate);
          const d = this.noiseBuf.getChannelData(0);
          for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
          this.stirG = this.loopNoise('bandpass', 1300, 1.4);
          this.fireG = this.loopNoise('lowpass', 420, 0.8);
          this.mInitMusic();
        }
        if (this.ac.state === 'suspended') this.ac.resume();
      } catch (e) { /* 音なしでも遊べる */ }
    },
    loopNoise(type, freq, q) {
      const src = this.ac.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const f = this.ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = this.ac.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      g.filt = f;
      return g;
    },
    setLoop(g, v, freq) {
      if (!this.ac || !g) return;
      const t = this.ac.currentTime;
      g.gain.setTargetAtTime(v, t, 0.08);
      if (freq) g.filt.frequency.setTargetAtTime(freq, t, 0.1);
    },
    tone(f0, f1, dur, type, vol, delay) {
      if (!this.ac) return;
      const t0 = this.ac.currentTime + (delay || 0);
      const o = this.ac.createOscillator(); o.type = type || 'sine';
      o.frequency.setValueAtTime(f0, t0);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.05);
    },
    noise(dur, vol, type, f0, f1, q, delay) {
      if (!this.ac) return;
      const t0 = this.ac.currentTime + (delay || 0);
      const src = this.ac.createBufferSource(); src.buffer = this.noiseBuf;
      const f = this.ac.createBiquadFilter(); f.type = type || 'bandpass'; f.Q.value = q || 1;
      f.frequency.setValueAtTime(f0 || 1000, t0);
      if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + Math.min(0.02, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(this.master);
      src.start(t0, Math.random() * 1.2); src.stop(t0 + dur + 0.05);
    },
    play(name) {
      if (!this.ac) return;
      this.mDuckFor(name);
      switch (name) {
        case 'pop': this.tone(520, 900, 0.14, 'sine', 0.22); break;
        case 'thud': this.tone(150, 55, 0.32, 'sine', 0.5); this.noise(0.15, 0.2, 'lowpass', 300); break;
        case 'tick': this.tone(760, 620, 0.07, 'triangle', 0.14); break;
        case 'crack':
          this.noise(0.06, 0.4, 'bandpass', 2800, null, 3);
          this.noise(0.05, 0.3, 'bandpass', 3600, null, 3, 0.05);
          this.tone(900, 500, 0.06, 'square', 0.04);
          break;
        case 'splash': this.tone(330, 110, 0.25, 'sine', 0.3); this.noise(0.35, 0.25, 'lowpass', 1400, 300); break;
        case 'whoosh': this.noise(0.4, 0.18, 'bandpass', 600, 2400, 1.5); break;
        case 'poof': this.noise(0.8, 0.3, 'lowpass', 2200, 300); break;
        case 'blub': this.tone(260, 170, 0.16, 'sine', 0.25); this.tone(300, 200, 0.16, 'sine', 0.2, 0.2); this.tone(240, 160, 0.16, 'sine', 0.18, 0.42); break;
        case 'boing': this.tone(200, 620, 0.22, 'triangle', 0.22); this.tone(620, 300, 0.22, 'triangle', 0.13, 0.2); break;
        case 'sparkle': for (let i = 0; i < 5; i++) this.tone(1300 + i * 260, 1500 + i * 260, 0.18, 'triangle', 0.07, i * 0.06); break;
        case 'jingle': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.4, 'triangle', 0.17, i * 0.11)); break;
        case 'ding':
          this.tone(1568, 1568, 1.5, 'sine', 0.24); this.tone(2093, 2093, 1.3, 'sine', 0.14, 0.06);
          this.tone(784, 784, 1.1, 'triangle', 0.1); break;
        case 'chomp':
          this.noise(0.07, 0.32, 'bandpass', 1100, null, 2); this.noise(0.07, 0.26, 'bandpass', 850, null, 2, 0.14);
          this.tone(190, 140, 0.08, 'sine', 0.14); break;
        case 'hop': this.tone(330, 680, 0.16, 'triangle', 0.18); break;
        case 'chirp': this.tone(2200, 2900, 0.08, 'sine', 0.11); this.tone(2500, 3100, 0.08, 'sine', 0.09, 0.12); break;
        case 'flower': this.tone(880, 1320, 0.12, 'sine', 0.13); this.tone(1320, 1760, 0.1, 'sine', 0.08, 0.08); break;
        case 'pour': this.noise(2.6, 0.17, 'lowpass', 700, 380); this.tone(140, 110, 2.4, 'sine', 0.06); break;
        case 'log': this.tone(120, 65, 0.28, 'sine', 0.38); this.noise(0.6, 0.22, 'bandpass', 700, 3200); break;
        case 'crackle': this.noise(0.03, rand(0.05, 0.12), 'highpass', 2600); break;
        case 'sizzle': this.noise(0.7, 0.16, 'highpass', 3000, 6500); break;
        case 'flap': this.noise(0.14, 0.12, 'lowpass', 500); break;
        case 'bird': this.tone(700, 1150, 0.16, 'sine', 0.17); this.tone(1150, 820, 0.22, 'sine', 0.14, 0.17); break;
        case 'yay': [660, 880, 1100, 1320].forEach((f, i) => this.tone(f, f * 1.05, 0.14, 'triangle', 0.12, i * 0.07)); break;
        case 'swish': this.noise(0.18, 0.12, 'bandpass', 1500, 2600, 1.2); break;
        default: break;
      }
    },
    // =====================================================================
    //  Lyria 4 追加音源（DESIGN_q08）: addMaster(1.0) 経由で SND.master へ合流
    //  bgm: bgmPhaseGain -> bgmDuckGain (基準 0.18) / scene: 同 (基準 0.19)
    //  sfx1 (0.24) / sfx2 (0.20)
    // =====================================================================
    mInitMusic() {
      if (this.mAddMaster || !this.ac) return;
      const ac = this.ac;
      this.mAddMaster = ac.createGain(); this.mAddMaster.gain.value = 1.0; this.mAddMaster.connect(this.master);
      this.mBgmPhase = ac.createGain(); this.mBgmPhase.gain.value = 0;
      this.mBgmDuck = ac.createGain(); this.mBgmDuck.gain.value = 1;
      this.mBgmPhase.connect(this.mBgmDuck); this.mBgmDuck.connect(this.mAddMaster);
      this.mScenePhase = ac.createGain(); this.mScenePhase.gain.value = 0;
      this.mSceneDuck = ac.createGain(); this.mSceneDuck.gain.value = 1;
      this.mScenePhase.connect(this.mSceneDuck); this.mSceneDuck.connect(this.mAddMaster);
      this.mSfx1Gain = ac.createGain(); this.mSfx1Gain.gain.value = 0.24;
      this.mSfx1Duck = ac.createGain(); this.mSfx1Duck.gain.value = 1;
      this.mSfx1Gain.connect(this.mSfx1Duck); this.mSfx1Duck.connect(this.mAddMaster);
      this.mSfx2Gain = ac.createGain(); this.mSfx2Gain.gain.value = 0.20;
      this.mSfx2Duck = ac.createGain(); this.mSfx2Duck.gain.value = 1;
      this.mSfx2Gain.connect(this.mSfx2Duck); this.mSfx2Duck.connect(this.mAddMaster);
      this.mBuf = {};
      const self = this;
      [['bgm', 'audio/q08_bgm.mp3'], ['scene', 'audio/q08_scene.mp3'], ['sfx1', 'audio/q08_sfx1.mp3'], ['sfx2', 'audio/q08_sfx2.mp3']].forEach(([k, url]) => {
        fetch(url).then(r => r.arrayBuffer()).then(ab => ac.decodeAudioData(ab)).then(b => {
          self.mBuf[k] = b;
          if (k === 'bgm') {
            const src = ac.createBufferSource(); src.buffer = b; src.loop = true;
            src.loopStart = 0; src.loopEnd = b.duration;
            src.connect(self.mBgmPhase); src.start();
          }
        }).catch(() => { });
      });
      document.addEventListener('visibilitychange', () => {
        if (!self.ac) return;
        if (document.hidden) { if (self.ac.suspend) self.ac.suspend().catch(() => { }); }
        else if (self.ac.state === 'suspended' && self.ac.resume) self.ac.resume().catch(() => { });
      });
    },
    mDuckNode(node, factor, att, hold, rel) {
      if (!node || !this.ac) return;
      const t = this.ac.currentTime;
      node.gain.cancelScheduledValues(t);
      node.gain.setValueAtTime(node.gain.value, t);
      node.gain.linearRampToValueAtTime(factor, t + Math.max(0.005, att));
      node.gain.setValueAtTime(factor, t + Math.max(0.005, att) + hold);
      node.gain.setTargetAtTime(1, t + Math.max(0.005, att) + hold, Math.max(0.02, rel / 3));
    },
    mDuckFor(name) {
      if (!this.mAddMaster) return;
      if (name === 'jingle') this.mDuckNode(this.mBgmDuck, 0.35, 0.02, 0.65, 0.60);
      else if (name === 'yay') { this.mDuckNode(this.mBgmDuck, 0.40, 0.02, 0.40, 0.50); this.mDuckNode(this.mSceneDuck, 0.40, 0.02, 0.40, 0.50); }
      else if (name === 'crack' || name === 'thud' || name === 'log') { this.mDuckNode(this.mBgmDuck, 0.70, 0.015, 0, 0.25); if (name === 'thud') this.mDuckNode(this.mSfx1Duck, 0.75, 0.015, 0, 0.25); }
      else if (name === 'pour') this.mDuckNode(this.mBgmDuck, 0.65, 0.05, 2.60, 0.50);
      else if (name === 'chomp') this.mDuckNode(this.mSceneDuck, 0.62, 0.015, 0, 0.32);
      else if (name === 'hop' || name === 'flower' || name === 'sparkle') { this.mDuckNode(this.mSceneDuck, 0.78, 0.02, 0, 0.25); this.mDuckNode(this.mSfx2Duck, 0.75, 0.02, 0, 0.25); }
      else if (name === 'boing' || name === 'sizzle') this.mDuckNode(this.mSfx1Duck, 0.75, 0.015, 0, 0.25);
    },
    startScene() {
      if (!this.ac || !this.mBuf || !this.mBuf.scene || this.mSceneOn) return;
      const src = this.ac.createBufferSource(); src.buffer = this.mBuf.scene; src.loop = true;
      src.loopStart = 8.55; src.loopEnd = this.mBuf.scene.duration;
      src.connect(this.mScenePhase); src.start();
      this.mSceneSrc = src; this.mSceneOn = true;
      this.mScenePhase.gain.setTargetAtTime(0.19, this.ac.currentTime, 0.28);
    },
    stopScene() {
      if (!this.mSceneOn) return;
      this.mSceneOn = false;
      const src = this.mSceneSrc; this.mSceneSrc = null;
      this.mScenePhase.gain.setTargetAtTime(0, this.ac.currentTime, 0.28);
      if (src) setTimeout(() => { try { src.stop(); } catch (e) { } }, 1400);
    },
    playSfx1(delay) {
      if (!this.ac || !this.mBuf || !this.mBuf.sfx1) return;
      const src = this.ac.createBufferSource(); src.buffer = this.mBuf.sfx1;
      src.connect(this.mSfx1Gain); src.start(this.ac.currentTime + (delay || 0));
    },
    playSfx2(delay) {
      if (!this.ac || !this.mBuf || !this.mBuf.sfx2) return;
      const src = this.ac.createBufferSource(); src.buffer = this.mBuf.sfx2;
      src.connect(this.mSfx2Gain); src.start(this.ac.currentTime + (delay || 0));
    },
    updateMusic(phase, pT, bakeP) {
      if (!this.ac || !this.mAddMaster) return;
      const work = { start: 1, deliverEggs: 1, eggs: 1, deliverIng: 1, ingredients: 1, whiskIn: 1, mix: 1, mixed: 1, pouring: 1, bake: 1 };
      let target = 0;
      if (work[phase]) target = 0.18;
      if (phase === 'bake' && bakeP > 0.85) target = 0.117;
      if (phase === 'leave' && pT >= 2.20) target = 0.18;
      if (phase === 'pouring' && pT >= 0.8 && pT <= 3.4) target *= 0.65;
      const stirV = this.stirG ? this.stirG.gain.value : 0;
      target *= 1 - 0.45 * Math.min(1, stirV / 0.35);
      if (Math.abs(target - this.mBgmLast) > 0.002) {
        this.mBgmLast = target;
        this.mBgmPhase.gain.setTargetAtTime(target, this.ac.currentTime, target < 0.17 ? 0.20 : 0.30);
      }
      if (phase === 'eat' && pT >= 1.80 && !this.mSceneOn) this.startScene();
      if (phase !== 'eat' && this.mSceneOn) this.stopScene();
    },
  };

  // ------------------------------------------------------------
  // レイヤー（背景・しみ）
  // ------------------------------------------------------------
  const skyCv = document.createElement('canvas');
  const landCv = document.createElement('canvas');
  const stainCv = document.createElement('canvas');
  stainCv.width = W; stainCv.height = H;
  const sctx = stainCv.getContext('2d');

  function setWorld(c) { c.setTransform(DPR * S, 0, 0, DPR * S, DPR * OX, DPR * OY); }

  function resize() {
    VW = Math.max(1, window.innerWidth); VH = Math.max(1, window.innerHeight);
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(VW * DPR); canvas.height = Math.round(VH * DPR);
    canvas.style.width = VW + 'px'; canvas.style.height = VH + 'px';
    S = Math.min(VW / W, VH / H);
    OX = (VW - W * S) / 2; OY = (VH - H * S) / 2;
    LX0 = -OX / S; LX1 = (VW - OX) / S; LY0 = -OY / S; LY1 = (VH - OY) / S;
    buildBackground();
  }

  function tuft(g, x, y, s) {
    g.strokeStyle = 'rgba(70,140,60,0.55)'; g.lineWidth = 2.2 * s; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - 6 * s, y); g.quadraticCurveTo(x - 7 * s, y - 8 * s, x - 10 * s, y - 13 * s);
    g.moveTo(x, y); g.quadraticCurveTo(x, y - 10 * s, x + 1 * s, y - 17 * s);
    g.moveTo(x + 6 * s, y); g.quadraticCurveTo(x + 7 * s, y - 8 * s, x + 11 * s, y - 12 * s);
    g.stroke();
  }

  function canopy(g, x, y, r, base, light, rnd) {
    g.fillStyle = base;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rnd();
      circ(g, x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.42, r * (0.5 + rnd() * 0.18)); g.fill();
    }
    circ(g, x, y, r * 0.7); g.fill();
    g.fillStyle = light;
    for (let i = 0; i < 4; i++) {
      circ(g, x - r * 0.3 + rnd() * r * 0.5, y - r * 0.35 + rnd() * r * 0.2, r * (0.18 + rnd() * 0.12)); g.fill();
    }
  }

  function drawLand(g) {
    const rnd = seeded(20261216);
    const x0 = LX0 - 30, x1 = LX1 + 30;
    // とおくの丘
    g.fillStyle = '#bfe5a3';
    g.beginPath(); g.moveTo(x0, HORIZON);
    for (let x = x0; x <= x1 + 20; x += 20) g.lineTo(x, 318 + Math.sin(x * 0.005) * 28 + Math.sin(x * 0.019 + 1) * 10);
    g.lineTo(x1 + 20, HORIZON); g.closePath(); g.fill();
    // 森（うしろ）
    for (let x = x0 - 40; x < x1 + 60; x += 52 + rnd() * 26) {
      const th = 120 + rnd() * 70;
      g.fillStyle = '#6b4a2f'; g.fillRect(x - 8, HORIZON - th * 0.55, 16, th * 0.55 + 4);
      canopy(g, x, HORIZON - th * 0.72, 44 + rnd() * 18, '#3f8743', '#4f9a4e', rnd);
    }
    // 森（まえ）
    for (let x = x0 - 20; x < x1 + 60; x += 60 + rnd() * 40) {
      const th = 70 + rnd() * 45;
      g.fillStyle = '#7b5636'; g.fillRect(x - 7, HORIZON - th * 0.5, 14, th * 0.5 + 4);
      canopy(g, x, HORIZON - th * 0.68, 34 + rnd() * 16, pick(['#559f50', '#5eab57']), '#79c46c', rnd);
    }
    // 地面
    const gg = g.createLinearGradient(0, HORIZON - 10, 0, Math.max(H, LY1));
    gg.addColorStop(0, '#8ccf6a'); gg.addColorStop(0.25, '#9fda7a'); gg.addColorStop(1, '#88ca63');
    g.fillStyle = gg; g.fillRect(x0, HORIZON - 8, x1 - x0, Math.max(H, LY1) - HORIZON + 12);
    const sg = g.createLinearGradient(0, HORIZON - 8, 0, HORIZON + 46);
    sg.addColorStop(0, 'rgba(40,90,40,0.38)'); sg.addColorStop(1, 'rgba(40,90,40,0)');
    g.fillStyle = sg; g.fillRect(x0, HORIZON - 8, x1 - x0, 54);
    // ひろば
    g.save(); g.translate(690, 800); g.scale(1, 0.4);
    const cg = g.createRadialGradient(0, 0, 40, 0, 0, 660);
    cg.addColorStop(0, 'rgba(240,246,178,0.9)'); cg.addColorStop(0.65, 'rgba(222,240,158,0.55)'); cg.addColorStop(1, 'rgba(222,240,158,0)');
    g.fillStyle = cg; circ(g, 0, 0, 660); g.fill(); g.restore();
    // 草
    for (let i = 0; i < 190; i++) {
      const x = x0 + rnd() * (x1 - x0), y = HORIZON + 24 + rnd() * (Math.max(H, LY1) - HORIZON);
      tuft(g, x, y, 0.6 + (y - HORIZON) / 650);
    }
    // 小石
    for (let i = 0; i < 26; i++) {
      const x = x0 + rnd() * (x1 - x0), y = HORIZON + 60 + rnd() * (H - HORIZON - 60);
      g.fillStyle = 'rgba(160,150,130,0.45)'; ell(g, x, y, 6 + rnd() * 6, 3 + rnd() * 3); g.fill();
    }
    // ふちの大きな木（左・右）
    bigTree(g, 92, 610, 1.0, rnd, true);
    bigTree(g, 1342, 560, 0.85, rnd, false);
  }

  function bigTree(g, x, baseY, s, rnd, left) {
    g.fillStyle = '#7a5232';
    g.beginPath();
    g.moveTo(x - 60 * s, baseY); g.quadraticCurveTo(x - 40 * s, baseY - 60 * s, x - 38 * s, baseY - 200 * s);
    g.lineTo(x - 30 * s, -60); g.lineTo(x + 34 * s, -60); g.lineTo(x + 38 * s, baseY - 200 * s);
    g.quadraticCurveTo(x + 42 * s, baseY - 60 * s, x + 66 * s, baseY); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(80,50,30,0.5)'; g.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const yy = baseY - 80 - i * 80;
      g.beginPath(); g.moveTo(x - 20 + rnd() * 20, yy); g.quadraticCurveTo(x + rnd() * 10, yy - 30, x - 10 + rnd() * 20, yy - 60); g.stroke();
    }
    const cx = left ? x - 10 : x + 10;
    canopy(g, cx, 40, 190 * s, '#3d8a42', '#57a653', rnd);
    canopy(g, cx + (left ? 120 : -120) * s, -10, 130 * s, '#468f45', '#5fae5a', rnd);
  }

  function buildBackground() {
    for (const cv of [skyCv, landCv]) { cv.width = canvas.width; cv.height = canvas.height; }
    let g = skyCv.getContext('2d');
    setWorld(g);
    const grd = g.createLinearGradient(0, Math.min(0, LY0), 0, HORIZON);
    grd.addColorStop(0, '#78c4f2'); grd.addColorStop(0.65, '#b8e3fa'); grd.addColorStop(1, '#e6f7ff');
    g.fillStyle = grd; g.fillRect(LX0 - 10, LY0 - 10, LX1 - LX0 + 20, LY1 - LY0 + 20);
    g = landCv.getContext('2d');
    setWorld(g);
    drawLand(g);
  }

  // しみ（だんだんうすくなる。うすく残る）
  let stainFadeT = 0;
  function fadeStains(dt) {
    stainFadeT += dt;
    if (stainFadeT > 2.5) {
      stainFadeT = 0;
      sctx.globalCompositeOperation = 'destination-out';
      sctx.fillStyle = 'rgba(0,0,0,0.035)';
      sctx.fillRect(0, 0, W, H);
      sctx.globalCompositeOperation = 'source-over';
    }
  }
  function stainBlob(x, y, r, col, a) {
    sctx.fillStyle = rgb(col, a);
    sctx.beginPath();
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const ang = (i / n) * TAU;
      const rr = r * (0.75 + Math.random() * 0.4);
      const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr * 0.55;
      if (i === 0) sctx.moveTo(px, py); else sctx.lineTo(px, py);
    }
    sctx.closePath(); sctx.fill();
    for (let i = 0; i < 3; i++) {
      const ang = Math.random() * TAU, d = r * (1.2 + Math.random() * 0.9);
      ell(sctx, x + Math.cos(ang) * d, y + Math.sin(ang) * d * 0.55, r * 0.22, r * 0.14);
      sctx.fill();
    }
  }
  function stainSoft(x, y, r, col, a) {
    sctx.save(); sctx.translate(x, y); sctx.scale(1, 0.5);
    const g = sctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, rgb(col, a)); g.addColorStop(1, rgb(col, 0));
    sctx.fillStyle = g; circ(sctx, 0, 0, r); sctx.fill();
    sctx.restore();
  }
  function stainLeaf(x, y, rot, col) {
    sctx.save(); sctx.translate(x, y); sctx.rotate(rot); sctx.scale(1, 0.6);
    sctx.fillStyle = rgb(col, 0.85);
    sctx.beginPath(); sctx.moveTo(-14, 0); sctx.quadraticCurveTo(0, -11, 14, 0); sctx.quadraticCurveTo(0, 11, -14, 0); sctx.fill();
    sctx.strokeStyle = 'rgba(90,110,40,0.5)'; sctx.lineWidth = 1.2; sctx.beginPath(); sctx.moveTo(-12, 0); sctx.lineTo(12, 0); sctx.stroke();
    sctx.restore();
  }

  // ------------------------------------------------------------
  // パーティクル
  // ------------------------------------------------------------
  const parts = [];
  function addP(o) {
    if (parts.length > 700) return null;
    const p = Object.assign({ vx: 0, vy: 0, g: 0, life: 1, age: 0, size: 6, rot: 0, vr: 0, drag: 0, col: [255, 255, 255] }, o);
    parts.push(p); return p;
  }
  function updateParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      p.vy += p.g * dt;
      if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; }
      if (p.sway) p.vx = Math.sin(p.age * p.sway + p.size) * 50;
      if (p.type === 'smell') { p.vx += p.dir * 26 * dt; p.vy *= Math.exp(-0.5 * dt); }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.landY !== undefined && p.vy > 0 && p.y >= p.landY) {
        p.y = p.landY;
        if (p.onLand) p.onLand(p);
        parts.splice(i, 1); continue;
      }
      if (p.age >= p.life) parts.splice(i, 1);
    }
  }
  function sparkBurst(x, y, n, cols, spd) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rand(0.3, 1) * (spd || 360);
      addP({ type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.5, life: rand(0.6, 1.1), size: rand(7, 15), col: pick(cols || [[255, 236, 120], [255, 255, 255], [255, 190, 210]]), vr: rand(-4, 4) });
    }
  }
  function dustPuff(x, y, n, col, spread) {
    for (let i = 0; i < n; i++) {
      addP({ type: 'dust', x: x + rand(-spread, spread), y: y + rand(-8, 8), vx: rand(-60, 60), vy: rand(-50, -10), drag: 2, life: rand(0.6, 1.2), size: rand(12, 26), col: col || [255, 255, 255] });
    }
  }
  function drawParts(layer) {
    const c = ctx;
    for (const p of parts) {
      if ((p.layer || 'air') !== layer) continue;
      const k = p.age / p.life;
      switch (p.type) {
        case 'spark': {
          c.globalAlpha = 1 - k; c.fillStyle = rgb(p.col);
          star(c, p.x, p.y, p.size * (1 - k * 0.4), p.rot); c.fill(); break;
        }
        case 'dust': {
          c.globalAlpha = (1 - k) * 0.55; c.fillStyle = rgb(p.col);
          circ(c, p.x, p.y, p.size * (1 + k * 1.4)); c.fill(); break;
        }
        case 'steam': {
          c.globalAlpha = Math.sin(Math.PI * k) * 0.42; c.fillStyle = '#ffffff';
          circ(c, p.x + Math.sin(p.age * 2 + p.size) * 10, p.y, p.size * (1 + k * 1.6)); c.fill(); break;
        }
        case 'smoke': {
          c.globalAlpha = (1 - k) * 0.4; c.fillStyle = '#9a8f88';
          circ(c, p.x, p.y, p.size * (1 + k * 2)); c.fill(); break;
        }
        case 'smell': {
          c.globalAlpha = Math.sin(Math.PI * k) * 0.9;
          c.lineCap = 'round'; c.lineJoin = 'round';
          c.beginPath();
          for (let i = 0; i <= 16; i++) {
            const u = i / 16;
            const px = p.x + p.dir * (u - 0.5) * 110;
            const py = p.y - u * 30 + Math.sin(u * TAU * 1.5 + p.age * 5) * 12;
            if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
          }
          c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 14; c.stroke();
          c.strokeStyle = rgb(p.col); c.lineWidth = 8; c.stroke();
          c.fillStyle = '#ffffff'; star(c, p.x + p.dir * 50, p.y - 30, 6, p.age * 3); c.fill();
          break;
        }
        case 'drop': {
          c.globalAlpha = 1; c.fillStyle = rgb(p.col);
          ell(c, p.x, p.y, p.size, p.size * 1.15); c.fill();
          c.fillStyle = 'rgba(255,255,255,0.7)'; circ(c, p.x - p.size * 0.3, p.y - p.size * 0.35, p.size * 0.3); c.fill();
          break;
        }
        case 'crumb': {
          c.globalAlpha = 1; c.fillStyle = rgb(p.col);
          c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8); c.restore();
          break;
        }
        case 'heart': {
          c.globalAlpha = 1 - k * k; c.fillStyle = '#ff7fa8';
          heart(c, p.x, p.y, p.size * (0.7 + k * 0.5)); c.fill(); break;
        }
        case 'leaf': {
          c.globalAlpha = 1; c.save(); c.translate(p.x, p.y); c.rotate(p.rot + Math.sin(p.age * 3) * 0.6);
          c.fillStyle = rgb(p.col);
          c.beginPath(); c.moveTo(-15, 0); c.quadraticCurveTo(0, -12, 15, 0); c.quadraticCurveTo(0, 12, -15, 0); c.fill();
          c.restore(); break;
        }
        case 'feather': {
          c.globalAlpha = 1; c.save(); c.translate(p.x, p.y); c.rotate(p.rot + Math.sin(p.age * 2.5) * 0.7);
          c.fillStyle = rgb(p.col); ell(c, 0, 0, 7, 20); c.fill();
          c.strokeStyle = 'rgba(120,150,190,0.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, -18); c.lineTo(0, 24); c.stroke();
          c.restore(); break;
        }
        case 'ember': {
          c.globalAlpha = 1 - k; c.fillStyle = k < 0.5 ? '#ffe27a' : '#ff8a3c';
          circ(c, p.x, p.y, p.size * (1 - k * 0.6)); c.fill(); break;
        }
        case 'ring': {
          c.globalAlpha = (1 - k) * 0.8; c.strokeStyle = rgb(p.col); c.lineWidth = 4 * (1 - k) + 1;
          ell(c, p.x, p.y, p.size * (0.3 + k), p.size * 0.32 * (0.3 + k)); c.stroke(); break;
        }
        case 'flour': {
          c.globalAlpha = 0.85; c.fillStyle = '#ffffff'; circ(c, p.x, p.y, p.size); c.fill(); break;
        }
        default: break;
      }
    }
    c.globalAlpha = 1;
  }

  // ------------------------------------------------------------
  // 地面の上のもの（からの殻・くず・花）
  // ------------------------------------------------------------
  const shells = [];   // {x,y,rot,half,s,a}
  const crumbs = [];   // {x,y,col,size,rot}
  const flowers = [];  // {x,y,age,col,kind,die}

  function addCrumb(x, y, col, size) {
    crumbs.push({ x, y, col, size, rot: Math.random() * TAU });
    if (crumbs.length > 160) crumbs.shift();
  }
  function addFlower(x, y) {
    flowers.push({ x, y, age: 0, col: pick([[255, 140, 180], [255, 215, 90], [180, 150, 255], [255, 255, 255], [255, 170, 110]]), kind: randi(0, 1), die: -1 });
    if (flowers.length > 36) { const f = flowers.find(f2 => f2.die < 0); if (f) f.die = 0; }
  }

  // ------------------------------------------------------------
  // たまご
  // ------------------------------------------------------------
  const EW = 136, EH = 172;
  const NEST = { x: 345, y: 950 };
  const EGG_HOMES = [[236, 910], [348, 930], [462, 908]];
  let eggs = [];

  function makeEgg(i) {
    const rnd = seeded(randi(1, 1e9));
    const specks = [];
    for (let k = 0; k < 9; k++) specks.push([rnd() - 0.5, rnd() * 0.8 - 0.4, 2 + rnd() * 3.5]);
    const cracks = [];
    const starts = [[0.02, -0.06], [-0.12, 0.16], [0.14, 0.2]];
    for (let k = 0; k < 3; k++) {
      const pts = [];
      const sx = starts[k][0] * EW, sy = starts[k][1] * EH;
      for (const side of [-1, 1]) {
        let px = sx, py = sy; const arr = [];
        const n = 3 + k;
        for (let j = 0; j < n; j++) {
          px += side * (11 + rnd() * 9);
          py += (j % 2 ? 1 : -1) * (5 + rnd() * 8) + (k === 1 ? 3 : 0);
          arr.push([px, py]);
        }
        if (side < 0) pts.push(...arr.reverse()); else { pts.push([sx, sy]); pts.push(...arr); }
      }
      cracks.push(pts);
    }
    const hx = EGG_HOMES[i][0], hy = EGG_HOMES[i][1];
    return { i, homeX: hx, homeY: hy, x: hx, y: -200, rot: 0, wob: 0, crack: 0, state: 'wait', vy: 0, sq: 0, t: 0, specks, cracks, fly: null, bounced: 0, hue: i, selfWiggle: rand(3, 6) };
  }

  function eggPath(c, w, h) {
    c.beginPath();
    c.moveTo(0, -h / 2);
    c.bezierCurveTo(w * 0.4, -h / 2, w / 2, -h * 0.08, w / 2, h * 0.1);
    c.bezierCurveTo(w / 2, h * 0.36, w * 0.28, h / 2, 0, h / 2);
    c.bezierCurveTo(-w * 0.28, h / 2, -w / 2, h * 0.36, -w / 2, h * 0.1);
    c.bezierCurveTo(-w / 2, -h * 0.08, -w * 0.4, -h / 2, 0, -h / 2);
    c.closePath();
  }
  function eggShade(c, w, h) {
    const g = c.createRadialGradient(-w * 0.18, -h * 0.2, 4, 0, 0, h * 0.62);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#fff4e2'); g.addColorStop(1, '#ebcfa6');
    return g;
  }
  function drawEggShape(c, e) {
    eggPath(c, EW, EH); c.fillStyle = eggShade(c, EW, EH); c.fill();
    c.lineWidth = 3.5; c.strokeStyle = '#d6b689'; c.stroke();
    c.save(); eggPath(c, EW, EH); c.clip();
    c.fillStyle = 'rgba(205,160,110,0.35)';
    for (const s of e.specks) { circ(c, s[0] * EW, s[1] * EH, s[2]); c.fill(); }
    for (let k = 0; k < Math.min(3, e.crack); k++) {
      const pts = e.cracks[k];
      c.lineJoin = 'round'; c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3;
      c.beginPath(); pts.forEach((p, j) => (j ? c.lineTo(p[0], p[1] + 2.5) : c.moveTo(p[0], p[1] + 2.5))); c.stroke();
      c.strokeStyle = '#8b6640'; c.lineWidth = 3.5;
      c.beginPath(); pts.forEach((p, j) => (j ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
    }
    c.restore();
    // ほっぺ（かわいく）
    c.fillStyle = 'rgba(255,170,170,0.0)';
  }
  function drawEgg(e) {
    if (e.state === 'wait' || e.state === 'gone') return;
    const c = ctx;
    c.save();
    c.translate(e.x, e.y);
    if (e.state === 'rest' || e.state === 'drag' || e.state === 'return' || e.state === 'prehop') {
      c.fillStyle = 'rgba(40,80,30,0.18)'; ell(c, 0, 2, EW * 0.42, 12); c.fill();
    }
    c.rotate(e.rot);
    c.scale(1 + e.sq * 0.18, 1 - e.sq * 0.2);
    c.translate(0, -EH / 2);
    drawEggShape(c, e);
    c.restore();
  }

  function zig(w) {
    const pts = []; const n = 8;
    for (let i = 0; i <= n; i++) pts.push([-w / 2 - 4 + ((w + 8) * i) / n, i % 2 ? -9 : 7]);
    return pts;
  }
  const ZIG = zig(EW);
  function drawShellHalf(c, half, alpha) {
    c.save();
    c.globalAlpha = alpha == null ? 1 : alpha;
    c.beginPath();
    if (half === 'top') { c.moveTo(-EW, -EH); c.lineTo(EW, -EH); } else { c.moveTo(-EW, EH); c.lineTo(EW, EH); }
    for (let i = ZIG.length - 1; i >= 0; i--) c.lineTo(ZIG[i][0], ZIG[i][1]);
    c.closePath();
    c.clip();
    eggPath(c, EW, EH); c.fillStyle = eggShade(c, EW, EH); c.fill();
    c.lineWidth = 3.5; c.strokeStyle = '#d6b689'; c.stroke();
    // 内側
    c.fillStyle = '#fbf1de'; ell(c, 0, 0, EW * 0.47, 13); c.fill();
    c.strokeStyle = '#e3c99f'; c.lineWidth = 3;
    c.beginPath(); ZIG.forEach((p, j) => (j ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke();
    c.restore();
  }

  const flyingShells = []; // {half,x,y,vx,vy,rot,vr,landY,s}
  const globs = [];        // {x,y,vy,ty,stretch}

  function crackIntoBowl(e) {
    e.state = 'gone';
    SND.play('crack');
    const cx = e.x, cy = e.y - EH * 0.55;
    sparkBurst(cx, cy, 10, [[255, 255, 255], [255, 236, 160]], 260);
    for (const half of ['top', 'bottom']) {
      const side = half === 'top' ? -1 : 1;
      const goLeft = (e.i + (half === 'top' ? 0 : 1)) % 2 === 0;
      const lx = goLeft ? rand(300, 420) : rand(990, 1060);
      flyingShells.push({ half, x: cx, y: cy + side * 20, vx: (lx - cx) / 0.9, vy: -520 + side * 60, rot: 0, vr: rand(4, 8) * (goLeft ? -1 : 1), landY: goLeft ? rand(780, 830) : rand(812, 846), s: 1 });
    }
    globs.push({ x: cx, y: cy, vy: 80, ty: bowlSurfaceWorldY() + rand(-6, 10), stretch: 0, yolkX: rand(-0.5, 0.5), idx: bowl.eggCount + globs.length });
    // ふちにたれる白身
    addBowlDrip(cx - bowl.x + rand(-30, 30), [250, 246, 228], 0.55, rand(30, 60));
  }

  function updateShellsGlobs(dt) {
    for (let i = flyingShells.length - 1; i >= 0; i--) {
      const s = flyingShells[i];
      s.vy += 1800 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt;
      s.s = Math.max(0.62, s.s - dt * 0.5);
      if (s.vy > 0 && s.y >= s.landY) {
        shells.push({ x: s.x, y: s.landY, rot: (s.half === 'top' ? Math.PI : 0) + rand(-0.35, 0.35), half: s.half, s: 0.62, a: 1 });
        if (shells.length > 14) shells.shift();
        addP({ type: 'ring', x: s.x, y: s.landY, size: 70, life: 0.5, col: [255, 255, 255], layer: 'ground' });
        SND.play('tick');
        flyingShells.splice(i, 1);
      }
    }
    for (let i = globs.length - 1; i >= 0; i--) {
      const g = globs[i];
      g.vy += 1600 * dt; g.y += g.vy * dt; g.stretch = Math.min(1, g.stretch + dt * 4);
      if (g.y >= g.ty) {
        SND.play('splash');
        const bx = g.x - bowl.x;
        const yi = g.idx % 3;
        bowl.yolks.push({ u: [-0.45, 0.06, 0.48][yi] + rand(-0.08, 0.08), v: [0.15, -0.35, 0.3][yi] + rand(-0.08, 0.08), r: rand(34, 40) });
        bowl.fill = Math.min(0.62, bowl.fill + 0.18);
        bowl.eggCount++;
        bowl.ripples.push({ u: bx, age: 0 });
        for (let k = 0; k < 14; k++) {
          const a = rand(-Math.PI * 0.95, -Math.PI * 0.05), v = rand(250, 520);
          spawnDrop(g.x + rand(-20, 20), g.ty - 6, Math.cos(a) * v, Math.sin(a) * v, [252, 244, 220], rand(5, 9));
        }
        globs.splice(i, 1);
      }
    }
  }

  function drawGlob(g) {
    const c = ctx;
    c.save(); c.translate(g.x, g.y);
    const st = 1 + g.stretch * 0.6;
    c.fillStyle = 'rgba(252,248,232,0.92)'; ell(c, 0, -10, 34 / st, 40 * st); c.fill();
    c.strokeStyle = 'rgba(230,220,190,0.8)'; c.lineWidth = 2; c.stroke();
    const yg = c.createRadialGradient(-8, -8, 2, 0, 0, 30);
    yg.addColorStop(0, '#ffe680'); yg.addColorStop(1, '#ffad1f');
    c.fillStyle = yg; circ(c, g.yolkX * 10, 6, 27); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.8)'; ell(c, -8 + g.yolkX * 10, -4, 8, 5); c.fill();
    c.restore();
  }

  // しずく（ボウルから飛ぶ）
  function spawnDrop(x, y, vx, vy, col, size) {
    const landY = rand(Math.max(y + 30, 640), 1000);
    addP({
      type: 'drop', x, y, vx, vy, g: 1700, life: 6, size, col, landY,
      onLand: p => {
        // ボウルの外側にあたったら外側をたれる
        if (bowl.state === 'home' && Math.abs(p.x - bowl.x) < BOWL.RX * 0.8 && p.y < bowl.y + BOWL.DEPTH * 0.8) {
          addBowlDrip(p.x - bowl.x, p.col, 0.95, rand(30, 70));
        } else {
          stainBlob(p.x, p.y, p.size * 1.6, p.col, 0.75);
        }
      },
    });
  }

  // ------------------------------------------------------------
  // ボウル
  // ------------------------------------------------------------
  const BOWL = { RX: 235, RY: 72, DEPTH: 240 };
  const EGG_WHITE = [251, 245, 224];
  const BATTER = [248, 212, 104];
  const bowl = {
    x: 720, y: 505, rot: 0, scale: 1, home: { x: 720, y: 505 }, park: { x: 410, y: 468, s: 0.42 },
    fill: 0, yolks: [], flour: 0, honey: 0, mix: 0, swirl: 0, eggCount: 0,
    residue: 0, drips: [], ripples: [], state: 'home', air: false, hop: 0,
    foam: [],
  };
  (function initFoam() {
    const rnd = seeded(99);
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.85;
      bowl.foam.push([Math.cos(a) * r, Math.sin(a) * r, 3 + rnd() * 6, rnd() * TAU]);
    }
  })();

  function addBowlDrip(lx, col, a, max) {
    lx = clamp(lx, -BOWL.RX * 0.82, BOWL.RX * 0.82);
    bowl.drips.push({ x: lx, len: 0, max, w: rand(7, 12), col, a });
    if (bowl.drips.length > 20) bowl.drips.shift();
  }

  function surfaceParams(f) {
    const k = 0.58 + 0.4 * f;
    return { sy: lerp(BOWL.RY * 0.78, -2, f), rx: BOWL.RX * k * 0.96, ry: BOWL.RY * k * 0.96 };
  }
  function bowlSurfaceWorldY() { return bowl.y + surfaceParams(bowl.fill).sy * bowl.scale; }

  function liquidColor() {
    let base = EGG_WHITE;
    if (bowl.eggCount === 0) base = [250, 240, 210];
    return mixC(base, BATTER, easeOut(clamp(bowl.mix, 0, 1)));
  }

  function drawBowlInside(c) {
    const { RX, RY } = BOWL;
    const b = bowl;
    // 内側
    let g = c.createLinearGradient(0, -RY, 0, RY);
    g.addColorStop(0, '#c9d4e2'); g.addColorStop(1, '#f6f9fc');
    c.fillStyle = g; ell(c, 0, 0, RX, RY); c.fill();
    c.save(); ell(c, 0, 0, RX - 7, RY - 5); c.clip();
    // こびりつき（流したあと）
    if (b.residue > 0.01) {
      c.globalAlpha = b.residue;
      c.fillStyle = rgb(BATTER);
      for (let i = 0; i < 9; i++) {
        const x = -RX * 0.8 + (i / 8) * RX * 1.6;
        const len = 18 + ((i * 37) % 30);
        rrect(c, x - 6, -RY + 4 + Math.abs(x) * 0.12, 12 + (i % 3) * 4, len, 6); c.fill();
      }
      c.globalAlpha = 1;
    }
    if (b.fill > 0.01) {
      const sp = surfaceParams(b.fill);
      const col = liquidColor();
      const lg = c.createRadialGradient(-sp.rx * 0.3, sp.sy - sp.ry * 0.3, 10, 0, sp.sy, sp.rx);
      lg.addColorStop(0, rgb(mixC(col, [255, 255, 255], 0.35)));
      lg.addColorStop(1, rgb(col));
      c.fillStyle = lg; ell(c, 0, sp.sy, sp.rx, sp.ry); c.fill();
      const mixA = clamp(1 - b.mix * 1.35, 0, 1);
      // こな
      if (b.flour > 0.01 && mixA > 0) {
        const a = 2.3 + b.swirl;
        const fx = Math.cos(a) * sp.rx * 0.38, fy = sp.sy + Math.sin(a) * sp.ry * 0.38;
        c.globalAlpha = mixA;
        c.fillStyle = '#ffffff';
        const fr = 70 * b.flour;
        for (let i = 0; i < 6; i++) { ell(c, fx + Math.cos(i) * fr * 0.5, fy + Math.sin(i * 1.7) * fr * 0.18, fr * 0.6, fr * 0.32); c.fill(); }
        c.fillStyle = 'rgba(230,230,235,0.8)'; ell(c, fx, fy + fr * 0.15, fr * 0.8, fr * 0.2); c.fill();
        c.globalAlpha = 1;
      }
      // はちみつ
      if (b.honey > 0.01 && mixA > 0) {
        const a = 0.5 + b.swirl;
        const hx = Math.cos(a) * sp.rx * 0.42, hy = sp.sy + Math.sin(a) * sp.ry * 0.42;
        c.globalAlpha = mixA * 0.95;
        c.strokeStyle = '#f0a51c'; c.lineWidth = 11; c.lineCap = 'round';
        c.beginPath();
        for (let i = 0; i <= 30; i++) {
          const t = i / 30, ang = t * TAU * 1.7 + b.swirl * 2, r = t * 46 * b.honey;
          const px = hx + Math.cos(ang) * r, py = hy + Math.sin(ang) * r * 0.36;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.stroke();
        c.globalAlpha = 1;
      }
      // きみ
      for (const y of b.yolks) {
        const a = Math.atan2(y.v, y.u) + b.swirl;
        const r = Math.hypot(y.u, y.v);
        const px = Math.cos(a) * r * sp.rx, py = sp.sy + Math.sin(a) * r * sp.ry;
        const smear = 1 + b.mix * 2.2;
        c.save(); c.translate(px, py); c.rotate(a + Math.PI / 2);
        c.globalAlpha = mixA;
        const yg = c.createRadialGradient(-8, -6, 2, 0, 0, y.r * smear);
        yg.addColorStop(0, '#ffe27a'); yg.addColorStop(1, '#ffa81c');
        c.fillStyle = yg; ell(c, 0, 0, y.r * smear, y.r * 0.62); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.75)'; ell(c, -8 * smear, -6, 9, 5); c.fill();
        c.restore();
      }
      c.globalAlpha = 1;
      // まざっていく渦
      if (b.mix > 0.02 && b.mix < 1) {
        const sa = Math.sin(Math.PI * b.mix) * 0.85;
        c.strokeStyle = 'rgba(255,190,40,' + sa + ')'; c.lineWidth = 9; c.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          c.beginPath();
          for (let i = 0; i <= 26; i++) {
            const t = i / 26, ang = b.swirl * 1.5 + k * 2.1 + t * 4.2, r = 0.15 + t * 0.7;
            const px = Math.cos(ang) * r * sp.rx, py = sp.sy + Math.sin(ang) * r * sp.ry;
            if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
          }
          c.stroke();
        }
      }
      // あわ
      const nf = Math.floor(b.mix * b.foam.length);
      for (let i = 0; i < nf; i++) {
        const f = b.foam[i];
        const fa = Math.atan2(f[1], f[0]) + b.swirl * 0.6, fr = Math.hypot(f[0], f[1]);
        const px = Math.cos(fa) * fr * sp.rx, py = sp.sy + Math.sin(fa) * fr * sp.ry;
        const rr = f[2] * (0.85 + 0.15 * Math.sin(T * 3 + f[3]));
        c.fillStyle = 'rgba(255,253,240,0.9)'; circ(c, px, py, rr); c.fill();
        c.strokeStyle = 'rgba(220,180,90,0.5)'; c.lineWidth = 1.2; c.stroke();
      }
      // 波紋
      for (const r of b.ripples) {
        const k = r.age / 1.2;
        c.strokeStyle = 'rgba(255,255,255,' + (1 - k) * 0.8 + ')'; c.lineWidth = 3;
        ell(c, r.u * 0.9, sp.sy, 20 + k * 120, (20 + k * 120) * sp.ry / sp.rx); c.stroke();
      }
      // 光
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.ellipse(0, sp.sy, sp.rx * 0.8, sp.ry * 0.7, 0, Math.PI * 1.08, Math.PI * 1.35); c.stroke();
    }
    c.restore();
  }

  function drawBowlFront(c) {
    const { RX, RY, DEPTH } = BOWL;
    c.beginPath(); c.moveTo(-RX, 0);
    c.ellipse(0, 0, RX, RY, 0, Math.PI, 0, true);
    c.bezierCurveTo(RX, DEPTH * 0.72, RX * 0.55, DEPTH, 0, DEPTH);
    c.bezierCurveTo(-RX * 0.55, DEPTH, -RX, DEPTH * 0.72, -RX, 0);
    c.closePath();
    const g = c.createLinearGradient(-RX, 0, RX, 0);
    g.addColorStop(0, '#e4ebf4'); g.addColorStop(0.32, '#ffffff'); g.addColorStop(1, '#bfcadb');
    c.fillStyle = g; c.fill();
    c.lineWidth = 4; c.strokeStyle = '#a9b6c8'; c.stroke();
    c.save(); c.clip();
    c.strokeStyle = '#86bdf0'; c.lineWidth = 24;
    c.beginPath(); c.ellipse(0, 46, RX * 0.99, RY + 22, 0, 0.02 * Math.PI, 0.98 * Math.PI); c.stroke();
    c.fillStyle = '#ffb6c9';
    for (let i = 0; i < 9; i++) {
      const a = 0.12 * Math.PI + (i / 8) * 0.76 * Math.PI;
      circ(c, Math.cos(a) * RX * 0.86, 128 + Math.sin(a) * 56 - 40, 9); c.fill();
    }
    // 外側のたれ
    for (const d of bowl.drips) {
      const y0 = RY * Math.sqrt(Math.max(0, 1 - (d.x / RX) * (d.x / RX)));
      c.globalAlpha = d.a;
      c.strokeStyle = rgb(d.col); c.lineWidth = d.w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(d.x, y0 - 2); c.lineTo(d.x + d.len * 0.04 * Math.sign(d.x), y0 + d.len); c.stroke();
      c.fillStyle = rgb(d.col); circ(c, d.x + d.len * 0.04 * Math.sign(d.x), y0 + d.len, d.w * 0.75); c.fill();
      c.globalAlpha = 1;
    }
    c.restore();
    // 足
    c.fillStyle = '#d3dcea'; ell(c, 0, DEPTH - 2, 92, 20); c.fill();
    c.strokeStyle = '#a9b6c8'; c.lineWidth = 3; c.stroke();
    // ふち
    c.lineWidth = 11; c.strokeStyle = '#ffffff'; ell(c, 0, 0, RX, RY); c.stroke();
    c.lineWidth = 3; c.strokeStyle = '#aebbcc'; ell(c, 0, 0, RX + 6, RY + 6); c.stroke();
  }

  function drawBowl() {
    const b = bowl, c = ctx;
    if (!b.air) {
      c.fillStyle = 'rgba(40,80,30,0.2)';
      ell(c, b.x, b.y + (BOWL.DEPTH + 4) * b.scale, 160 * b.scale, 26 * b.scale); c.fill();
    }
    c.save();
    c.translate(b.x, b.y - b.hop);
    c.rotate(b.rot);
    c.scale(b.scale, b.scale);
    drawBowlInside(c);
    if (whisk.state === 'in' || whisk.state === 'drop') drawWhiskInBowl(c);
    drawBowlFront(c);
    c.restore();
  }

  // ------------------------------------------------------------
  // あわだて器
  // ------------------------------------------------------------
  const whisk = { state: 'none', u: 0.2, v: 0, tu: 0.2, tv: 0, t: 0, ang: 0, auto: 0, batter: 0, gx: 0, gy: 0, from: null, a: 1 };

  function drawWhiskShape(c, tx, ty, hx, hy, batter, alpha) {
    const dx = hx - tx, dy = hy - ty, L = Math.hypot(dx, dy) || 1;
    const nx = dx / L, ny = dy / L, px = -ny, py = nx;
    const jx = tx + nx * 135, jy = ty + ny * 135;
    c.save(); c.globalAlpha = alpha == null ? 1 : alpha;
    c.lineCap = 'round';
    // 持ち手
    c.strokeStyle = '#9b6536'; c.lineWidth = 26; c.beginPath(); c.moveTo(jx, jy); c.lineTo(hx, hy); c.stroke();
    c.strokeStyle = '#d99a5b'; c.lineWidth = 20; c.beginPath(); c.moveTo(jx, jy); c.lineTo(hx, hy); c.stroke();
    c.strokeStyle = 'rgba(255,230,190,0.7)'; c.lineWidth = 5; c.beginPath(); c.moveTo(jx + px * 4, jy + py * 4); c.lineTo(hx + px * 4, hy + py * 4); c.stroke();
    // ワイヤー
    for (let k = -2; k <= 2; k++) {
      const c1x = jx + (tx - jx) * 0.3 + px * k * 13, c1y = jy + (ty - jy) * 0.3 + py * k * 13;
      const c2x = jx + (tx - jx) * 1.02 + px * k * 25, c2y = jy + (ty - jy) * 1.02 + py * k * 25;
      c.strokeStyle = '#7f8b98'; c.lineWidth = 7;
      c.beginPath(); c.moveTo(jx + px * k * 3, jy + py * k * 3); c.bezierCurveTo(c1x, c1y, c2x, c2y, tx + px * k * 2, ty + py * k * 2); c.stroke();
      c.strokeStyle = '#e3eaf0'; c.lineWidth = 3.5; c.stroke();
    }
    // 生地のつき
    if (batter > 0.05) {
      c.fillStyle = rgb(BATTER, Math.min(1, batter));
      for (let i = 0; i < 5; i++) { circ(c, tx + px * (i - 2) * 9 + nx * 22, ty + py * (i - 2) * 9 + ny * 22, 9); c.fill(); }
      ell(c, tx, ty + 4, 30, 14); c.fill();
    }
    // かね
    c.fillStyle = '#aab5c0'; circ(c, jx, jy, 15); c.fill();
    c.restore();
  }

  function whiskLocalTip() {
    const sp = surfaceParams(bowl.fill);
    return { x: whisk.u * sp.rx * 0.78, y: sp.sy + whisk.v * sp.ry * 0.78 };
  }
  function drawWhiskInBowl(c) {
    const tip = whiskLocalTip();
    let oy = 0;
    if (whisk.state === 'drop') oy = -(1 - easeOutBack(clamp(whisk.t / 0.8, 0, 1))) * 700;
    const tx = tip.x, ty = tip.y + oy;
    const hx = tx * 0.45 + 70, hy = ty - 330;
    drawWhiskShape(c, tx, ty, hx, hy, whisk.batter);
    if (whisk.state === 'in' && bowl.fill > 0.05) {
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3;
      ell(c, tx, ty + 4, 36 + Math.sin(T * 9) * 4, 12); c.stroke();
    }
  }

  // ------------------------------------------------------------
  // こなの袋・はちみつのびん
  // ------------------------------------------------------------
  function makeIng(kind, hx, hy) {
    return { kind, homeX: hx, homeY: hy, x: hx, y: -300, rot: 0, state: 'wait', t: 0, vy: 0, sq: 0, wob: 0, amount: 1, a: 1, restX: hx, restY: hy };
  }
  let sack = makeIng('sack', 248, 915), jar = makeIng('jar', 452, 930);

  function drawSack(s) {
    const c = ctx;
    c.save(); c.translate(s.x, s.y); c.globalAlpha = s.a;
    if (s.state === 'rest' || s.state === 'empty') { c.fillStyle = 'rgba(40,80,30,0.18)'; ell(c, 0, 2, 80, 14); c.fill(); }
    c.rotate(s.rot);
    const empty = s.state === 'empty';
    c.scale((1 + s.sq * 0.15) * (empty ? 1.2 : 1), (1 - s.sq * 0.18) * (empty ? 0.55 : 1));
    // 袋
    c.fillStyle = '#dcbf8d'; c.strokeStyle = '#a7865a'; c.lineWidth = 4;
    c.beginPath();
    c.moveTo(-50, -150); c.quadraticCurveTo(-92, -90, -80, -20); c.quadraticCurveTo(-76, 4, 0, 4);
    c.quadraticCurveTo(76, 4, 80, -20); c.quadraticCurveTo(92, -90, 50, -150); c.closePath();
    c.fill(); c.stroke();
    // 布目
    c.strokeStyle = 'rgba(150,115,70,0.25)'; c.lineWidth = 2;
    for (let i = -70; i <= 70; i += 14) { c.beginPath(); c.moveTo(i, -140); c.lineTo(i * 1.05, 0); c.stroke(); }
    // 口
    c.fillStyle = '#e8d1a6'; c.beginPath();
    c.moveTo(-50, -150); c.lineTo(-62, -186); c.quadraticCurveTo(0, -170, 62, -186); c.lineTo(50, -150); c.closePath(); c.fill(); c.strokeStyle = '#a7865a'; c.stroke();
    c.fillStyle = '#ffffff'; ell(c, 0, -178, 46, 10); c.fill();
    c.strokeStyle = '#c0392b'; c.lineWidth = 7; c.beginPath(); c.moveTo(-50, -152); c.quadraticCurveTo(0, -140, 50, -152); c.stroke();
    // むぎの絵
    c.strokeStyle = '#d8962a'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -20); c.lineTo(0, -110); c.stroke();
    c.fillStyle = '#e9ad3c';
    for (let i = 0; i < 4; i++) {
      ell(c, -9, -50 - i * 16, 8, 13, -0.5); c.fill();
      ell(c, 9, -50 - i * 16, 8, 13, 0.5); c.fill();
    }
    ell(c, 0, -116, 7, 13); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.7)'; circ(c, -40, -40, 10); c.fill(); circ(c, 30, -100, 7); c.fill();
    c.restore();
  }
  function drawJar(j) {
    const c = ctx;
    c.save(); c.translate(j.x, j.y); c.globalAlpha = j.a;
    if (j.state === 'rest' || j.state === 'empty') { c.fillStyle = 'rgba(40,80,30,0.18)'; ell(c, 0, 2, 62, 12); c.fill(); }
    c.rotate(j.rot);
    c.scale(1 + j.sq * 0.15, 1 - j.sq * 0.18);
    // びん
    c.fillStyle = 'rgba(255,244,220,0.55)'; c.strokeStyle = '#c99a4e'; c.lineWidth = 4;
    rrect(c, -58, -140, 116, 140, 34); c.fill(); c.stroke();
    // はちみつ
    const lvl = 120 * j.amount;
    if (lvl > 2) {
      c.save(); rrect(c, -54, -136, 108, 132, 30); c.clip();
      const g = c.createLinearGradient(0, -lvl, 0, 0);
      g.addColorStop(0, '#ffc93c'); g.addColorStop(1, '#e88a0e');
      c.fillStyle = g; c.fillRect(-60, -lvl - 4, 120, lvl + 4);
      c.restore();
    }
    // ふた布
    c.fillStyle = '#ff8fab'; c.beginPath();
    c.moveTo(-66, -136); c.quadraticCurveTo(0, -176, 66, -136); c.lineTo(58, -118); c.quadraticCurveTo(0, -126, -58, -118); c.closePath(); c.fill();
    c.fillStyle = '#ffffff'; for (let i = -3; i <= 3; i++) { circ(c, i * 16, -136 + Math.abs(i) * 1.5, 4); c.fill(); }
    c.strokeStyle = '#b5523b'; c.lineWidth = 5; c.beginPath(); c.moveTo(-60, -122); c.quadraticCurveTo(0, -112, 60, -122); c.stroke();
    // 蜂の巣もよう
    c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      const hx = -20 + k * 20, hy = -60 + (k % 2) * 17;
      c.beginPath();
      for (let i = 0; i <= 6; i++) { const a = (i / 6) * TAU; c.lineTo(hx + Math.cos(a) * 11, hy + Math.sin(a) * 11); }
      c.stroke();
    }
    // 外側のたれ
    if (j.drip > 0) {
      c.strokeStyle = '#f0a51c'; c.lineWidth = 10; c.lineCap = 'round';
      c.beginPath(); c.moveTo(40, -128); c.lineTo(44, -128 + j.drip * 90); c.stroke();
      c.fillStyle = '#f0a51c'; circ(c, 44, -128 + j.drip * 90, 8); c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.7)'; rrect(c, -44, -112, 12, 70, 6); c.fill();
    c.restore();
  }

  // 袋・びんの注ぐ動き
  function startIngPour(o) {
    if (o.state !== 'rest') return;
    o.state = 'go'; o.t = 0; o.fromX = o.x; o.fromY = o.y;
    SND.play('hop');
  }
  function updateIng(o, dt) {
    o.sq *= Math.exp(-8 * dt);
    o.wob *= Math.exp(-5 * dt);
    if (o.state === 'fall') {
      o.vy += 2000 * dt; o.y += o.vy * dt; o.x += (o.homeX - o.x) * Math.min(1, 5 * dt);
      if (o.y >= o.homeY) {
        o.y = o.homeY;
        if (o.vy > 300) { o.vy = -o.vy * 0.25; o.sq = 1; SND.play('thud'); dustPuff(o.x, o.y, 6, [230, 240, 200], 50); }
        else { o.vy = 0; o.state = 'rest'; }
      }
    } else if (o.state === 'rest') {
      o.rot = Math.sin(T * 18) * o.wob * 0.2;
    } else if (o.state === 'go') {
      o.t += dt;
      const k = clamp(o.t / 0.6, 0, 1), e = easeInOut(k);
      const tx = o.kind === 'sack' ? bowl.x - 70 : bowl.x + 40;
      const ty = o.kind === 'sack' ? bowl.y - 120 : bowl.y - 110;
      o.x = lerp(o.fromX, tx, e); o.y = lerp(o.fromY, ty, e) - Math.sin(Math.PI * k) * 160;
      o.rot = lerp(0, o.kind === 'sack' ? 2.25 : 2.0, e);
      if (k >= 1) { o.state = 'pour'; o.t = 0; SND.play(o.kind === 'sack' ? 'poof' : 'blub'); }
    } else if (o.state === 'pour') {
      o.t += dt;
      o.rot = (o.kind === 'sack' ? 2.25 : 2.0) + Math.sin(o.t * 12) * 0.05;
      const mouth = ingMouth(o);
      const sy = bowlSurfaceWorldY();
      if (o.kind === 'sack') {
        bowl.flour = Math.min(1, bowl.flour + dt / 1.6);
        bowl.fill = Math.min(0.72, bowl.fill + dt * 0.05);
        if (Math.random() < dt * 40) addP({ type: 'flour', x: mouth.x + rand(-18, 18), y: mouth.y, vy: rand(300, 500), vx: rand(-30, 30), g: 900, life: 2, size: rand(4, 8), landY: sy });
        if (Math.random() < dt * 14) {
          const dx = rand(-1, 1);
          addP({ type: 'dust', x: bowl.x + dx * 220, y: bowl.y - 10, vx: dx * rand(60, 160), vy: rand(-80, -20), drag: 1.2, life: rand(1, 1.8), size: rand(18, 34), col: [255, 255, 255] });
        }
        if (Math.random() < dt * 10) {
          const side = Math.random() < 0.5 ? -1 : 1;
          addP({ type: 'flour', x: bowl.x + side * rand(200, 260), y: bowl.y + 20, vx: side * rand(40, 160), vy: rand(-60, 40), g: 300, life: 4, size: rand(3, 6), landY: rand(700, 860), onLand: p => stainSoft(p.x, p.y, rand(30, 60), [255, 255, 250], 0.35) });
        }
      } else {
        bowl.honey = Math.min(1, bowl.honey + dt / 1.6);
        bowl.fill = Math.min(0.75, bowl.fill + dt * 0.03);
        o.amount = Math.max(0.15, 1 - o.t / 1.6);
        if (Math.random() < dt * 4) SND.tone(rand(180, 260), 150, 0.14, 'sine', 0.12);
      }
      if (o.t >= 1.7) {
        o.state = 'back'; o.t = 0; o.fromX = o.x; o.fromY = o.y;
        o.restX = o.kind === 'sack' ? 112 : 1240;
        o.restY = o.kind === 'sack' ? 992 : 1000;
        if (o.kind === 'jar') o.drip = 0.01;
      }
    } else if (o.state === 'back') {
      o.t += dt;
      const k = clamp(o.t / 0.7, 0, 1), e = easeInOut(k);
      o.x = lerp(o.fromX, o.restX, e); o.y = lerp(o.fromY, o.restY, e) - Math.sin(Math.PI * k) * 120;
      o.rot = lerp(o.kind === 'sack' ? 2.25 : 2.0, o.kind === 'sack' ? 0.25 : 0, e);
      if (k >= 1) {
        o.state = 'empty'; o.sq = 1; o.y = o.restY; SND.play('thud');
        if (o.kind === 'jar') stainSoft(o.x + 30, o.y + 4, 70, [240, 160, 30], 0.5);
        else stainSoft(o.x, o.y + 4, 110, [255, 255, 250], 0.55);
      }
    } else if (o.state === 'empty') {
      if (o.kind === 'jar' && o.drip < 1) o.drip = Math.min(1, o.drip + dt * 0.12);
    } else if (o.state === 'fade') {
      o.a = Math.max(0, o.a - dt * 0.8);
      if (o.a <= 0) o.state = 'wait';
    }
  }
  function ingMouth(o) {
    const ly = o.kind === 'sack' ? -180 : -140;
    return { x: o.x - Math.sin(o.rot) * ly, y: o.y + Math.cos(o.rot) * ly };
  }
  function drawIngStream(o) {
    if (o.state !== 'pour') return;
    const c = ctx, m = ingMouth(o), sy = bowlSurfaceWorldY();
    if (o.kind === 'sack') {
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.beginPath();
      c.moveTo(m.x - 26, m.y);
      for (let y = m.y; y <= sy; y += 12) c.lineTo(m.x - 22 + Math.sin(y * 0.08 + T * 20) * 4, y);
      for (let y = sy; y >= m.y; y -= 12) c.lineTo(m.x + 22 + Math.sin(y * 0.07 + T * 17) * 4, y);
      c.closePath(); c.fill();
    } else {
      c.strokeStyle = '#f2a922'; c.lineWidth = 16 + Math.sin(T * 8) * 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(m.x, m.y);
      for (let i = 1; i <= 10; i++) { const t = i / 10; c.lineTo(m.x + Math.sin(t * 9 + T * 6) * 7 * t, lerp(m.y, sy, t)); }
      c.stroke();
      c.strokeStyle = 'rgba(255,235,150,0.8)'; c.lineWidth = 4; c.stroke();
    }
  }

  // ------------------------------------------------------------
  // 大きな鳥（はこびや）
  // ------------------------------------------------------------
  const bird = { active: false, x: -300, y: 150, t: 0, carry: null, items: [], face: 1, spin: 0 };
  function startBird(carry) {
    bird.active = true; bird.x = LX0 - 260; bird.t = 0; bird.carry = carry; bird.spin = 0;
    bird.items = [];
    SND.play('bird');
    if (carry === 'eggs') {
      eggs = [0, 1, 2].map(makeEgg);
      eggs.forEach((e, i) => bird.items.push({ obj: e, dropX: e.homeX - 70 + i * 6, dropped: false, ox: (i - 1) * 34 }));
    } else {
      sack = makeIng('sack', 250, 915); jar = makeIng('jar', 452, 930);
      bird.items.push({ obj: sack, dropX: sack.homeX - 60, dropped: false, ox: -40 });
      bird.items.push({ obj: jar, dropX: jar.homeX - 60, dropped: false, ox: 40 });
    }
  }
  function updateBird(dt) {
    if (!bird.active) return;
    bird.t += dt;
    const sp = 380;
    bird.x += sp * dt;
    bird.y = 150 + Math.sin(bird.t * 2.2) * 18;
    if (bird.spin > 0) bird.spin = Math.max(0, bird.spin - dt);
    if (Math.random() < dt * 0.8) addP({ type: 'feather', x: bird.x + rand(-40, 40), y: bird.y + 30, vy: 95, g: 0, life: 14, size: 8, col: [205, 228, 255], rot: rand(0, TAU), landY: rand(560, 990), onLand: p => stainLeaf(p.x, p.y, p.rot, [215, 232, 255]) });
    for (const it of bird.items) {
      if (!it.dropped && bird.x >= it.dropX) {
        it.dropped = true;
        const o = it.obj;
        o.x = bird.x + it.ox; o.y = bird.y + 120; o.vy = 0; o.state = 'fall';
        SND.play('pop');
      }
    }
    if (bird.x > LX1 + 300) bird.active = false;
    if (Math.random() < dt * 2.5) SND.play('flap');
  }
  function drawBirdShadow() {
    if (!bird.active) return;
    const c = ctx;
    c.fillStyle = 'rgba(30,60,30,0.12)';
    ell(c, bird.x - 40, 700, 200, 34); c.fill();
  }
  function drawBird() {
    if (!bird.active) return;
    const c = ctx;
    c.save(); c.translate(bird.x, bird.y);
    if (bird.spin > 0) c.rotate((1 - bird.spin) * TAU);
    const flap = Math.sin(bird.t * 9);
    // 運んでいるもの
    for (const it of bird.items) {
      if (it.dropped) continue;
      c.strokeStyle = '#8b6a4a'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(it.ox * 0.4, 40); c.lineTo(it.ox, 90); c.stroke();
      c.save(); c.translate(it.ox, 150); c.scale(0.62, 0.62);
      if (it.obj.state !== undefined && bird.carry === 'eggs') { c.translate(0, -EH / 2); drawEggShape(c, it.obj); }
      c.restore();
    }
    if (bird.carry === 'ing') {
      for (const it of bird.items) {
        if (it.dropped) continue;
        const o = it.obj; const sx = o.x, sy = o.y, ss = o.state;
        o.x = it.ox; o.y = 200; o.state = 'carry';
        c.save(); c.scale(0.7, 0.7); c.translate(it.ox * 0.4, 0);
        if (o.kind === 'sack') drawSack(o); else drawJar(o);
        c.restore();
        o.x = sx; o.y = sy; o.state = ss;
      }
    }
    // つばさ（おく）
    c.fillStyle = '#7fb6ee';
    c.save(); c.translate(-10, -10); c.rotate(-0.3 - flap * 0.6);
    ell(c, -70, 0, 90, 34); c.fill(); c.restore();
    // からだ
    c.fillStyle = '#9ccdfa'; ell(c, 0, 0, 92, 70); c.fill();
    c.fillStyle = '#ffffff'; ell(c, 18, 22, 58, 42); c.fill();
    // しっぽ
    c.fillStyle = '#7fb6ee';
    c.beginPath(); c.moveTo(-80, -10); c.lineTo(-150, -40); c.lineTo(-140, 0); c.lineTo(-155, 30); c.lineTo(-80, 16); c.closePath(); c.fill();
    // あたま
    c.fillStyle = '#9ccdfa'; circ(c, 78, -42, 46); c.fill();
    c.fillStyle = '#ffa94d'; c.beginPath(); c.moveTo(118, -48); c.lineTo(160, -36); c.lineTo(118, -26); c.closePath(); c.fill();
    c.fillStyle = '#2b2b3b'; circ(c, 94, -54, 8); c.fill();
    c.fillStyle = '#ffffff'; circ(c, 97, -57, 3); c.fill();
    c.fillStyle = 'rgba(255,140,160,0.6)'; circ(c, 92, -30, 10); c.fill();
    // とさか
    c.fillStyle = '#ff8fab'; ell(c, 70, -92, 10, 18, -0.3); c.fill(); ell(c, 86, -90, 9, 15, 0.3); c.fill();
    // つばさ（まえ）
    c.fillStyle = '#b8dcff';
    c.save(); c.translate(0, -6); c.rotate(-0.2 + flap * 0.7);
    ell(c, -40, -6, 88, 32); c.fill();
    c.strokeStyle = 'rgba(120,160,210,0.6)'; c.lineWidth = 3;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-100 + i * 26, -10); c.lineTo(-86 + i * 26, 14); c.stroke(); }
    c.restore();
    c.restore();
  }

  // ------------------------------------------------------------
  // かまど と 木わく
  // ------------------------------------------------------------
  const HEARTH = { cx: 1110, x0: 942, x1: 1278, top: 562, bottom: 808, archX0: 1040, archX1: 1180, archTop: 676 };
  const FRAME = { x0: 968, x1: 1252, wall: 64, dep: 56, plate: 552 };
  const hearth = { boost: 0, soot: 0, ash: 0.15, logs: [], crackleT: 0, stones: null };
  const frame = { L: 0, bake: 0, state: 'empty', lift: 0, pits: [], extra: 0, a: 1 };
  (function initStones() {
    const rnd = seeded(31);
    const st = [];
    for (let row = 0; row < 5; row++) {
      const y = HEARTH.top + 8 + row * 48;
      let x = HEARTH.x0 + 4 - (row % 2) * 30;
      while (x < HEARTH.x1 - 6) {
        const w = 56 + rnd() * 34;
        st.push([Math.max(HEARTH.x0 + 4, x), y, Math.min(w, HEARTH.x1 - 4 - Math.max(HEARTH.x0 + 4, x)), 42, rnd()]);
        x += w + 4;
      }
    }
    hearth.stones = st;
  })();

  function topColor(p) {
    const raw = [250, 228, 150], gold = [238, 182, 82], brown = [176, 100, 42], deep = [138, 70, 28];
    if (p < 0.35) return mixC(raw, gold, p / 0.35);
    if (p < 0.85) return mixC(gold, brown, (p - 0.35) / 0.5);
    return mixC(brown, deep, Math.min(1, (p - 0.85) / 0.15) * 0.5 + frame.extra);
  }
  function fireIntensity() {
    if (phase === 'bake') return 0.65 + hearth.boost * 0.6;
    if (phase === 'pouring' || phase === 'unmold') return 0.5;
    return 0.22 + hearth.boost * 0.6;
  }
  function drawFire(c) {
    const { cx, archX0, archX1, archTop, bottom } = HEARTH;
    const it = fireIntensity();
    // かまどの口
    c.fillStyle = '#2b1a12';
    c.beginPath(); c.moveTo(archX0, bottom); c.lineTo(archX0, archTop + 40);
    c.arc(cx, archTop + 40, (archX1 - archX0) / 2, Math.PI, 0); c.lineTo(archX1, bottom); c.closePath(); c.fill();
    c.save(); c.clip();
    const gl = c.createRadialGradient(cx, bottom - 20, 5, cx, bottom - 30, 120);
    gl.addColorStop(0, 'rgba(255,170,60,' + (0.5 + it * 0.4) + ')'); gl.addColorStop(1, 'rgba(255,120,40,0)');
    c.fillStyle = gl; c.fillRect(archX0, archTop, archX1 - archX0, bottom - archTop);
    // まき
    c.fillStyle = '#5b3b24';
    rrect(c, cx - 60, bottom - 26, 120, 18, 8); c.fill();
    rrect(c, cx - 50, bottom - 40, 100, 16, 8); c.fill();
    // ほのお
    const cols = ['#ff6a2b', '#ffa63b', '#ffe08a'];
    for (let layer = 0; layer < 3; layer++) {
      c.fillStyle = cols[layer];
      for (let i = 0; i < 5; i++) {
        const fx = cx - 48 + i * 24;
        const h = (36 + it * 80) * (1 - layer * 0.28) * (0.75 + 0.25 * Math.sin(T * (7 + i) + i * 2));
        const w = (16 - layer * 4) * (0.8 + it * 0.4);
        const sway = Math.sin(T * 5 + i) * 6;
        c.beginPath();
        c.moveTo(fx - w, bottom - 30);
        c.quadraticCurveTo(fx - w, bottom - 30 - h * 0.6, fx + sway, bottom - 30 - h);
        c.quadraticCurveTo(fx + w, bottom - 30 - h * 0.6, fx + w, bottom - 30);
        c.closePath(); c.fill();
      }
    }
    // おき火
    for (let i = 0; i < 7; i++) {
      c.fillStyle = 'rgba(255,' + (120 + ((i * 40) % 100)) + ',40,' + (0.6 + 0.4 * Math.sin(T * 4 + i)) + ')';
      circ(c, cx - 54 + i * 18, bottom - 12, 7); c.fill();
    }
    c.restore();
  }
  function drawHearth() {
    const c = ctx;
    const { x0, x1, top, bottom, cx, archTop } = HEARTH;
    c.fillStyle = 'rgba(40,80,30,0.22)'; ell(c, cx, bottom + 4, 200, 24); c.fill();
    // 石
    c.fillStyle = '#8d7f72'; rrect(c, x0, top, x1 - x0, bottom - top, 14); c.fill();
    for (const s of hearth.stones) {
      const v = 175 + s[4] * 40;
      c.fillStyle = 'rgb(' + v + ',' + (v - 12) + ',' + (v - 26) + ')';
      rrect(c, s[0], s[1], s[2], s[3], 12); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.18)'; rrect(c, s[0] + 4, s[1] + 3, s[2] - 8, 8, 4); c.fill();
    }
    // すす（焼くたびに増える）
    if (hearth.soot > 0) {
      const sg = c.createRadialGradient(cx, archTop + 10, 10, cx, archTop + 10, 150);
      sg.addColorStop(0, 'rgba(40,30,25,' + hearth.soot + ')'); sg.addColorStop(1, 'rgba(40,30,25,0)');
      c.fillStyle = sg; c.fillRect(x0, top, x1 - x0, bottom - top);
    }
    drawFire(c);
    // 灰
    c.fillStyle = 'rgba(150,145,140,0.95)';
    ell(c, cx, bottom + 4, 50 + hearth.ash * 60, 8 + hearth.ash * 8); c.fill();
    c.fillStyle = 'rgba(190,185,180,0.9)'; ell(c, cx - 10, bottom + 1, 30 + hearth.ash * 40, 5 + hearth.ash * 5); c.fill();
    // 鉄板
    c.fillStyle = '#4b4c55'; rrect(c, x0 - 8, FRAME.plate, x1 - x0 + 16, 14, 5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x0 - 2, FRAME.plate + 2, x1 - x0 + 4, 3);
    drawFrame(c);
    // まきの山
    drawLogPile(c);
    // 熱のゆらぎ
    const it = fireIntensity();
    const fg = c.createRadialGradient(cx, bottom + 10, 5, cx, bottom + 10, 160);
    fg.addColorStop(0, 'rgba(255,170,80,' + 0.22 * it + ')'); fg.addColorStop(1, 'rgba(255,170,80,0)');
    c.fillStyle = fg; ell(c, cx, bottom + 10, 180, 50); c.fill();
  }
  function drawLogPile(c) {
    const bx = 1300, by = 822;
    for (let i = 0; i < 3; i++) {
      const lx = bx - 30 + i * 30 - (i === 2 ? 45 : 0), ly = by - (i === 2 ? 28 : 0);
      c.fillStyle = '#8a5a33'; rrect(c, lx - 34, ly - 16, 68, 30, 14); c.fill();
      c.fillStyle = '#e8c08a'; ell(c, lx + 30, ly - 1, 10, 15); c.fill();
      c.strokeStyle = '#b8864f'; c.lineWidth = 2; ell(c, lx + 30, ly - 1, 5, 8); c.stroke();
    }
  }
  function drawFrame(c) {
    const { x0, x1, wall, dep, plate } = FRAME;
    const lift = frame.lift;
    const a = frame.a;
    if (a <= 0) return;
    c.save(); c.globalAlpha = a;
    const yTopF = plate - wall, yTopB = plate - wall - dep;
    // うしろの板
    c.fillStyle = '#a5683a'; c.fillRect(x0 + 6, yTopB - lift * 80, x1 - x0 - 12, wall + 4);
    c.fillStyle = '#ffffff'; c.fillRect(x0 + 6, yTopB - 5 - lift * 80, x1 - x0 - 12, 6);
    // 中
    if (frame.state !== 'out' && (frame.L > 0.5 || frame.state === 'filling')) drawBatterInFrame(c);
    else if (lift <= 0) { c.fillStyle = '#f7f2e6'; c.fillRect(x0 + 8, plate - dep - 2, x1 - x0 - 16, dep - wall + 6); }
    // 横の板
    c.fillStyle = '#b97a45';
    c.beginPath(); c.moveTo(x0, plate - lift * 80); c.lineTo(x0, yTopF - lift * 80); c.lineTo(x0 + 8, yTopB - lift * 80); c.lineTo(x0 + 8, plate - dep - lift * 80); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(x1, plate - lift * 80); c.lineTo(x1, yTopF - lift * 80); c.lineTo(x1 - 8, yTopB - lift * 80); c.lineTo(x1 - 8, plate - dep - lift * 80); c.closePath(); c.fill();
    // まえの板
    const fy = yTopF - lift * 80;
    c.fillStyle = '#cf9257'; rrect(c, x0, fy, x1 - x0, wall, 6); c.fill();
    c.strokeStyle = 'rgba(140,90,50,0.45)'; c.lineWidth = 2.5;
    for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(x0 + 6, fy + i * wall / 3); c.lineTo(x1 - 6, fy + i * wall / 3); c.stroke(); }
    c.fillStyle = 'rgba(255,230,190,0.5)'; c.fillRect(x0 + 4, fy + 3, x1 - x0 - 8, 5);
    c.fillStyle = '#ffffff'; c.fillRect(x0 + 2, fy - 5, x1 - x0 - 4, 6);
    // くぎ
    c.fillStyle = '#7b5a3c';
    for (const nx of [x0 + 14, x1 - 14]) for (const ny of [fy + 16, fy + wall - 16]) { circ(c, nx, ny, 4); c.fill(); }
    c.restore();
  }
  function drawBatterInFrame(c) {
    const { x0, x1, wall, dep, plate } = FRAME;
    const L = frame.L;
    const p = frame.bake;
    const tc = frame.state === 'filling' ? [250, 226, 140] : topColor(p);
    const body = [247, 205, 92];
    const dome = Math.max(0, L - wall) * 0.55;
    const ix0 = x0 + 8, ix1 = x1 - 8;
    const yF = plate - L, yB = plate - L - dep;
    // 生地の前面（わくより上）
    if (L > wall) {
      c.fillStyle = rgb(body);
      c.beginPath(); c.moveTo(ix0, plate - wall + 2);
      c.lineTo(ix0, yF + dome * 0.2);
      c.quadraticCurveTo((ix0 + ix1) / 2, yF - dome, ix1, yF + dome * 0.2);
      c.lineTo(ix1, plate - wall + 2); c.closePath(); c.fill();
      // こげの帯
      c.strokeStyle = rgb(mixC(tc, [120, 60, 20], 0.2)); c.lineWidth = 10;
      c.beginPath(); c.moveTo(ix0 + 2, yF + dome * 0.2 + 4); c.quadraticCurveTo((ix0 + ix1) / 2, yF - dome + 4, ix1 - 2, yF + dome * 0.2 + 4); c.stroke();
    }
    // 上面
    c.fillStyle = rgb(tc);
    c.beginPath();
    c.moveTo(ix0, yF + dome * 0.2);
    c.quadraticCurveTo((ix0 + ix1) / 2, yF - dome, ix1, yF + dome * 0.2);
    c.lineTo(ix1 - 4, yB + dome * 0.2);
    c.quadraticCurveTo((ix0 + ix1) / 2, yB - dome, ix0 + 4, yB + dome * 0.2);
    c.closePath(); c.fill();
    // あな（あわがはじけたあと）
    for (const pt of frame.pits) {
      const px = lerp(ix0 + 20, ix1 - 20, pt.u);
      const py = lerp(yB, yF, pt.v) - dome * Math.sin(Math.PI * pt.u) * 0.9;
      if (pt.age < 0.4) {
        c.fillStyle = 'rgba(255,255,240,0.9)'; circ(c, px, py, pt.r * (0.5 + pt.age * 1.5)); c.fill();
      } else {
        c.fillStyle = rgb(mixC(tc, [90, 50, 20], 0.35), 0.6); ell(c, px, py, pt.r * 0.8, pt.r * 0.4); c.fill();
      }
    }
    // 光
    c.fillStyle = 'rgba(255,255,255,' + (0.25 * (1 - p)) + ')';
    ell(c, (ix0 + ix1) / 2 - 50, (yF + yB) / 2 - dome * 0.8, 60, 6); c.fill();
  }

  // ------------------------------------------------------------
  // カステラ（食べる・棚へ）
  // ------------------------------------------------------------
  const CW = 580, CHT = 250, CTOP = 56;
  const BOARD = { cx: 680, x0: 330, x1: 1030, top: 820, front: 848, bottom: 884 };
  const board = { oy: 400, show: false };
  const cas = { cv: null, g: null, state: 'none', x: BOARD.cx, y: BOARD.front - 4, s: 1, remain: 1, base: 0, alpha: null, gridW: 145, gridH: 63, hop: null, stamp: 0, stampT: 0, fly: null, crop: null, wob: 0 };
  const gridCv = document.createElement('canvas'); gridCv.width = cas.gridW; gridCv.height = cas.gridH;
  const gridCtx = gridCv.getContext('2d', { willReadFrequently: true });

  const STAMPS = ['heart', 'flower', 'star', 'paw', 'leaf', 'sun', 'egg', 'bear'];
  function drawStampShape(c, kind) {
    switch (kind) {
      case 'heart': heart(c, 0, 8, 26); c.fill(); break;
      case 'star': star(c, 0, 0, 30, 0); c.fill(); break;
      case 'flower':
        for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; circ(c, Math.cos(a) * 17, Math.sin(a) * 17, 13); c.fill(); }
        c.save(); c.globalCompositeOperation = 'destination-out'; circ(c, 0, 0, 7); c.fill(); c.restore(); break;
      case 'paw':
        ell(c, 0, 10, 18, 14); c.fill();
        for (let i = 0; i < 4; i++) { circ(c, -22 + i * 14.5, -12 - (i === 1 || i === 2 ? 8 : 0), 7.5); c.fill(); }
        break;
      case 'leaf':
        c.beginPath(); c.moveTo(-32, 6); c.quadraticCurveTo(0, -36, 32, -6); c.quadraticCurveTo(0, 36, -32, 6); c.fill();
        c.save(); c.globalCompositeOperation = 'destination-out'; c.lineWidth = 3; c.beginPath(); c.moveTo(-26, 4); c.lineTo(26, -4); c.stroke(); c.restore(); break;
      case 'sun':
        circ(c, 0, 0, 15); c.fill();
        c.lineWidth = 6; c.lineCap = 'round';
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.beginPath(); c.moveTo(Math.cos(a) * 21, Math.sin(a) * 21); c.lineTo(Math.cos(a) * 31, Math.sin(a) * 31); c.stroke(); }
        break;
      case 'egg': ell(c, 0, 0, 20, 27); c.fill(); break;
      case 'bear':
        circ(c, 0, 4, 22); c.fill(); circ(c, -18, -16, 9); c.fill(); circ(c, 18, -16, 9); c.fill();
        c.save(); c.globalCompositeOperation = 'destination-out'; circ(c, -8, 0, 3.5); c.fill(); circ(c, 8, 0, 3.5); c.fill(); ell(c, 0, 10, 6, 4); c.fill(); c.restore(); break;
      default: break;
    }
  }

  function renderCastella() {
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CHT;
    const g = cv.getContext('2d');
    const rnd = seeded(randi(1, 1e9));
    const tc = topColor(1);
    // 前面
    const sg = g.createLinearGradient(0, CTOP, 0, CHT);
    sg.addColorStop(0, '#f9d25b'); sg.addColorStop(0.5, '#fde27f'); sg.addColorStop(1, '#f6cc52');
    g.fillStyle = sg; rrect(g, 0, CTOP - 6, CW, CHT - CTOP + 6, 14); g.fill();
    // きじのあな
    for (let i = 0; i < 360; i++) {
      g.fillStyle = 'rgba(214,160,40,' + (0.18 + rnd() * 0.2) + ')';
      ell(g, rnd() * CW, CTOP + 30 + rnd() * (CHT - CTOP - 50), 1.5 + rnd() * 2.5, 1 + rnd() * 1.5); g.fill();
    }
    // 上の焼き色の帯
    g.fillStyle = rgb(mixC(tc, [100, 50, 20], 0.12));
    g.beginPath(); g.moveTo(0, CTOP - 4);
    g.lineTo(CW, CTOP - 4); g.lineTo(CW, CTOP + 24);
    for (let x = CW; x >= 0; x -= 20) g.lineTo(x, CTOP + 22 + Math.sin(x * 0.07) * 3 + rnd() * 3);
    g.closePath(); g.fill();
    // 下の焼き色とざらめ
    g.fillStyle = '#9a5a2a'; g.fillRect(0, CHT - 18, CW, 18);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.6 + rnd() * 0.4) + ')';
      const x = rnd() * CW, y = CHT - 20 + rnd() * 12;
      g.save(); g.translate(x, y); g.rotate(rnd() * TAU); g.fillRect(-3, -3, 6, 6); g.restore();
    }
    // 上面
    g.fillStyle = rgb(tc);
    g.beginPath(); g.moveTo(20, 4); g.lineTo(CW - 20, 4); g.lineTo(CW, CTOP); g.lineTo(0, CTOP); g.closePath(); g.fill();
    for (let i = 0; i < 40; i++) {
      g.fillStyle = rgb(mixC(tc, rnd() < 0.5 ? [90, 45, 15] : [230, 170, 90], 0.25), 0.4);
      ell(g, 30 + rnd() * (CW - 60), 10 + rnd() * (CTOP - 16), 8 + rnd() * 20, 2 + rnd() * 4); g.fill();
    }
    for (const pt of frame.pits) {
      g.fillStyle = rgb(mixC(tc, [80, 40, 15], 0.4), 0.55);
      ell(g, 40 + pt.u * (CW - 80), 8 + pt.v * (CTOP - 14), pt.r * 1.2, pt.r * 0.45); g.fill();
    }
    g.fillStyle = 'rgba(255,240,200,0.25)'; g.fillRect(24, 6, CW - 48, 5);
    cas.cv = cv; cas.g = g;
    cas.stamp = 0;
  }
  function applyStamp() {
    const g = cas.g; if (!g) return;
    g.save(); g.translate(CW / 2, CTOP / 2 + 3); g.scale(1.9, 0.72);
    g.fillStyle = 'rgba(70,32,10,0.88)'; g.strokeStyle = 'rgba(70,32,10,0.88)';
    drawStampShape(g, cas.stampKind);
    g.restore();
    cas.stamp = 1;
  }
  function updateCastGrid() {
    gridCtx.clearRect(0, 0, cas.gridW, cas.gridH);
    gridCtx.drawImage(cas.cv, 0, 0, cas.gridW, cas.gridH);
    const d = gridCtx.getImageData(0, 0, cas.gridW, cas.gridH).data;
    const a = new Uint8Array(cas.gridW * cas.gridH);
    if (!cas.base || !cas.eaten) cas.eaten = new Uint8Array(cas.gridW * cas.gridH);
    let cnt = 0;
    for (let i = 0; i < a.length; i++) { a[i] = d[i * 4 + 3]; if (a[i] > 120 && !cas.eaten[i]) cnt++; }
    cas.alpha = a;
    if (!cas.base) cas.base = cnt;
    cas.remain = cnt / cas.base;
  }
  function castLocal(wx, wy) { return { x: (wx - (cas.x - CW / 2)), y: (wy - (cas.y - CHT)) }; }
  function castWorld(lx, ly) { return { x: cas.x - CW / 2 + lx, y: cas.y - CHT + ly }; }
  function alphaAtLocal(lx, ly) {
    const gx = Math.floor((lx / CW) * cas.gridW), gy = Math.floor((ly / CHT) * cas.gridH);
    if (gx < 0 || gy < 0 || gx >= cas.gridW || gy >= cas.gridH) return 0;
    return cas.alpha[gy * cas.gridW + gx];
  }
  function nearestCake(lx, ly, maxD) {
    let best = null, bd = maxD * maxD;
    const sx = CW / cas.gridW, sy = CHT / cas.gridH;
    for (let gy = 0; gy < cas.gridH; gy++) {
      for (let gx = 0; gx < cas.gridW; gx++) {
        const gi = gy * cas.gridW + gx;
        if (cas.alpha[gi] < 140 || cas.eaten[gi]) continue;
        const px = (gx + 0.5) * sx, py = (gy + 0.5) * sy;
        const d = (px - lx) * (px - lx) + (py - ly) * (py - ly);
        if (d < bd) { bd = d; best = { x: px, y: py }; }
      }
    }
    return best;
  }
  function biteAt(lx, ly, dx, dy, r) {
    const g = cas.g;
    const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    const px = -dy, py = dx;
    const cs = [[lx, ly, r], [lx + px * r * 0.78 + dx * r * 0.3, ly + py * r * 0.78 + dy * r * 0.3, r * 0.72], [lx - px * r * 0.78 + dx * r * 0.3, ly - py * r * 0.78 + dy * r * 0.3, r * 0.72]];
    // ふちにかかる → 形がかける / まんなか → くぼみ（食べあと）
    let edge = false;
    for (const q of cs) {
      for (let k = 0; k < 12 && !edge; k++) {
        const ang = (k / 12) * TAU;
        if (alphaAtLocal(q[0] + Math.cos(ang) * q[2] * 1.15, q[1] + Math.sin(ang) * q[2] * 1.15) < 60) edge = true;
      }
    }
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = '#fbd866'; for (const q of cs) { circ(g, q[0], q[1], q[2] + 10); g.fill(); }
    g.fillStyle = '#e9b43e'; for (const q of cs) { circ(g, q[0], q[1], q[2] + 4); g.fill(); }
    if (edge) {
      g.globalCompositeOperation = 'destination-out';
      for (const q of cs) { circ(g, q[0], q[1], q[2]); g.fill(); }
    } else {
      g.fillStyle = '#dc9c34'; for (const q of cs) { circ(g, q[0], q[1], q[2]); g.fill(); }
      g.fillStyle = '#f0bf55'; for (const q of cs) { circ(g, q[0] + dx * 2, q[1] + q[2] * 0.18, q[2] * 0.82); g.fill(); }
      g.fillStyle = 'rgba(160,95,20,0.35)';
      for (let k = 0; k < 14; k++) { const q = cs[k % 3]; const ang = Math.random() * TAU, rr = Math.random() * q[2] * 0.7; ell(g, q[0] + Math.cos(ang) * rr, q[1] + q[2] * 0.15 + Math.sin(ang) * rr, 2.5, 1.6); g.fill(); }
      // くぼみは食べたぶんとして数える
      for (const q of cs) {
        const gx0 = Math.floor(((q[0] - q[2]) / CW) * cas.gridW), gx1 = Math.ceil(((q[0] + q[2]) / CW) * cas.gridW);
        const gy0 = Math.floor(((q[1] - q[2]) / CHT) * cas.gridH), gy1 = Math.ceil(((q[1] + q[2]) / CHT) * cas.gridH);
        for (let gy = Math.max(0, gy0); gy < Math.min(cas.gridH, gy1); gy++) for (let gx = Math.max(0, gx0); gx < Math.min(cas.gridW, gx1); gx++) {
          const px = (gx + 0.5) * (CW / cas.gridW), py = (gy + 0.5) * (CHT / cas.gridH);
          if ((px - q[0]) ** 2 + (py - q[1]) ** 2 < q[2] * q[2]) cas.eaten[gy * cas.gridW + gx] = 1;
        }
      }
    }
    g.restore();
    updateCastGrid();
    // くず
    const w = castWorld(lx, ly);
    for (let i = 0; i < 9; i++) {
      const col = Math.random() < 0.7 ? [250, 214, 100] : [150, 85, 35];
      addP({
        type: 'crumb', x: w.x + rand(-r, r), y: w.y + rand(-r * 0.5, r * 0.5), vx: rand(-140, 140), vy: rand(-260, -60), g: 1500, vr: rand(-8, 8), life: 5, size: rand(5, 10), col,
        landY: Math.max(w.y + 40, rand(BOARD.top + 6, 1000)),
        onLand: p => addCrumb(p.x, p.y, p.col, p.size),
      });
    }
    cas.wob = 1;
    SND.play('chomp');
  }

  function drawBoard() {
    if (!board.show) return;
    const c = ctx, oy = board.oy;
    c.save(); c.translate(0, oy);
    c.fillStyle = 'rgba(40,80,30,0.22)'; ell(c, BOARD.cx, BOARD.bottom + 6, 380, 26); c.fill();
    c.fillStyle = '#b77a43';
    c.beginPath(); c.moveTo(BOARD.x0 + 20, BOARD.top); c.lineTo(BOARD.x1 - 20, BOARD.top); c.lineTo(BOARD.x1, BOARD.front); c.lineTo(BOARD.x0, BOARD.front); c.closePath(); c.fill();
    c.fillStyle = '#d99c5e';
    c.beginPath(); c.moveTo(BOARD.x0 + 22, BOARD.top + 2); c.lineTo(BOARD.x1 - 22, BOARD.top + 2); c.lineTo(BOARD.x1 - 4, BOARD.front - 2); c.lineTo(BOARD.x0 + 4, BOARD.front - 2); c.closePath(); c.fill();
    c.fillStyle = '#a86c38'; rrect(c, BOARD.x0, BOARD.front, BOARD.x1 - BOARD.x0, BOARD.bottom - BOARD.front, 8); c.fill();
    c.strokeStyle = 'rgba(120,70,30,0.35)'; c.lineWidth = 2;
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(BOARD.x0 + 40 + i * 130, BOARD.top + 8); c.quadraticCurveTo(BOARD.x0 + 80 + i * 130, BOARD.top + 16, BOARD.x0 + 120 + i * 130, BOARD.front - 6); c.stroke(); }
    c.restore();
  }
  function drawCastellaAt(c, x, yBottom, s, img) {
    c.save(); c.translate(x, yBottom);
    const w = cas.wob;
    c.scale(s * (1 + Math.sin(T * 30) * w * 0.02), s * (1 - Math.sin(T * 30) * w * 0.02));
    c.drawImage(img || cas.cv, -CW / 2, -CHT);
    c.restore();
  }
  function drawCastella() {
    if (!cas.cv) return;
    if (cas.state === 'board' || cas.state === 'eat' || cas.state === 'cheer') drawCastellaAt(ctx, cas.x, cas.y, 1);
  }

  // スタンプのこて
  const iron = { active: false, t: 0, done: false };
  function drawIron() {
    if (!iron.active) return;
    const c = ctx, t = iron.t;
    const topY = cas.y - CHT + CTOP / 2;
    let y;
    if (t < 0.4) y = lerp(topY - 420, topY, easeIn(t / 0.4));
    else if (t < 0.75) y = topY;
    else y = lerp(topY, topY - 420, easeIn(clamp((t - 0.75) / 0.4, 0, 1)));
    c.save(); c.translate(cas.x, y);
    c.strokeStyle = '#6a6a72'; c.lineWidth = 10; c.beginPath(); c.moveTo(0, -10); c.lineTo(0, -150); c.stroke();
    c.fillStyle = '#c98b52'; rrect(c, -14, -260, 28, 120, 12); c.fill();
    c.fillStyle = '#55555e'; rrect(c, -46, -22, 92, 22, 6); c.fill();
    c.fillStyle = 'rgba(255,130,60,' + (0.4 + 0.3 * Math.sin(T * 10)) + ')'; c.fillRect(-42, -4, 84, 4);
    c.restore();
  }

  // ------------------------------------------------------------
  // 棚（たまっていく）
  // ------------------------------------------------------------
  const CUP = { x0: 18, x1: 250, top: 176, bottom: 764, boards: [340, 474, 608, 742] };
  const STORE_KEY = 'q08_castella_shelf_v1';
  const shelfItems = [];
  let shelfWig = 0;
  function loadShelf() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      if (Array.isArray(arr)) for (const url of arr.slice(-48)) {
        if (typeof url !== 'string' || url.indexOf('data:image/') !== 0) continue;
        const img = new Image(); const it = { img, url, ready: false, aspect: 2.3, glow: 0 };
        img.onload = () => { it.ready = true; it.aspect = img.width / img.height; };
        img.src = url; shelfItems.push(it);
      }
    } catch (e) { /* 保存なしでも動く */ }
  }
  function saveShelf() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(shelfItems.slice(-48).map(s => s.url))); } catch (e) { /* いっぱいでも止めない */ }
  }
  function shelfSlot(i, n) {
    const slot = i % 8, level = Math.floor(i / 8);
    const b = Math.floor(slot / 2), col = slot % 2;
    const inner = CUP.x1 - CUP.x0 - 34;
    const colW = inner / 2;
    const cx = CUP.x0 + 17 + colW * (col + 0.5);
    const count = n > slot ? Math.floor((n - 1 - slot) / 8) + 1 : 1;
    const itemH = 44;
    const sc = Math.min(1, 112 / (count * itemH));
    return { cx, bottom: CUP.boards[b] - level * itemH * sc, w: (colW - 10) * sc, h: itemH * sc };
  }
  function drawShelfItem(c, it, r, wig) {
    if (!it.ready) return;
    const asp = it.aspect || 2.3;
    let w = r.w, h = w / asp;
    if (h > r.h) { h = r.h; w = h * asp; }
    c.save(); c.translate(r.cx, r.bottom); c.rotate(Math.sin(T * 20) * wig * 0.08);
    c.drawImage(it.img, -w / 2, -h, w, h);
    if (it.glow > 0) {
      c.globalAlpha = it.glow * (0.5 + 0.5 * Math.sin(T * 8));
      c.fillStyle = '#fff6b0'; star(c, w / 2 - 6, -h - 4, 10, T * 2); c.fill();
    }
    c.restore();
  }
  function drawCupboard() {
    const c = ctx;
    const { x0, x1, top, bottom, boards } = CUP;
    c.fillStyle = 'rgba(40,80,30,0.22)'; ell(c, (x0 + x1) / 2, bottom + 4, 140, 18); c.fill();
    // 屋根
    c.fillStyle = '#a0612f';
    c.beginPath(); c.moveTo(x0 - 14, top + 16); c.quadraticCurveTo((x0 + x1) / 2, top - 70, x1 + 14, top + 16); c.lineTo(x1 + 14, top + 30); c.lineTo(x0 - 14, top + 30); c.closePath(); c.fill();
    c.fillStyle = '#ff8fab'; heart(c, (x0 + x1) / 2, top - 4, 16); c.fill();
    // 本体
    c.fillStyle = '#a0612f'; c.fillRect(x0 + 10, bottom - 8, 26, 16); c.fillRect(x1 - 36, bottom - 8, 26, 16);
    c.fillStyle = '#c4874e'; rrect(c, x0, top + 24, x1 - x0, bottom - top - 28, 10); c.fill();
    c.fillStyle = '#7e4f2b'; c.fillRect(x0 + 14, top + 40, x1 - x0 - 28, boards[3] - top - 40);
    // 板
    for (const by of boards) {
      c.fillStyle = '#dca56a'; c.fillRect(x0 + 8, by, x1 - x0 - 16, 12);
      c.fillStyle = '#a86b38'; c.fillRect(x0 + 8, by + 12, x1 - x0 - 16, 5);
    }
    // 中身
    const n = shelfItems.length;
    shelfItems.forEach((it, i) => drawShelfItem(c, it, shelfSlot(i, n), shelfWig));
  }

  // ------------------------------------------------------------
  // どうぶつ
  // ------------------------------------------------------------
  const BUSHES = [
    { x: 598, y: 486, r: 86, shake: 0 },
    { x: 862, y: 478, r: 74, shake: 0 },
    { x: 1338, y: 610, r: 96, shake: 0 },
  ];
  const ANIMAL_DEFS = [
    { kind: 'bear', bush: 0, spot: [282, 892], scale: 1.18, peek: [-30, -40], anchor: [-90, 150] },
    { kind: 'rabbit', bush: 0, spot: [536, 1000], scale: 1.0, peek: [34, -34], anchor: [-90, 215] },
    { kind: 'squirrel', bush: 1, spot: [846, 606], scale: 1.25, peek: [0, -40], anchor: [CW * 0.82, -90] },
    { kind: 'fox', bush: 2, spot: [1020, 992], scale: 1.05, peek: [-34, -50], anchor: [CW + 90, 150] },
    { kind: 'hedgehog', bush: 2, spot: [800, 1006], scale: 1.0, peek: [30, -20], anchor: [CW + 90, 215] },
  ];
  const animals = ANIMAL_DEFS.map((d, i) => ({
    i, kind: d.kind, def: d, x: BUSHES[d.bush].x, y: BUSHES[d.bush].y - 6, tx: 0, ty: 0, state: 'hidden', face: 1,
    t: rand(0, 5), hopH: 0, hopV: 0, chomp: 0, munch: 0, blink: 0, blinkT: rand(1, 4), eatT: rand(0.8, 2), lunge: 0, lx: 0, ly: 0, after: null, walkT: 0, sniff: 0, cheerT: 0,
  }));
  function depthScale(y) { return 0.6 + 0.4 * clamp((y - 460) / 540, 0, 1); }
  function animalHead(a) {
    const s = a.def.scale * depthScale(a.y);
    const hh = { bear: 150, rabbit: 118, squirrel: 92, fox: 122, hedgehog: 62 }[a.kind];
    return { x: a.x + a.face * 14 * s, y: a.y - hh * s - a.hopH, s };
  }
  function animalHop(a, h) {
    if (a.hopH > 2) return;
    a.hopV = h || 520; SND.play('hop');
  }
  function walkTo(a, x, y, after) { a.tx = x; a.ty = y; a.state = 'walk'; a.after = after; }
  function updateAnimal(a, dt) {
    a.t += dt;
    a.blinkT -= dt;
    if (a.blinkT <= 0) { a.blink = 0.14; a.blinkT = rand(2, 5); }
    a.blink = Math.max(0, a.blink - dt);
    if (a.hopV !== 0 || a.hopH > 0) {
      a.hopH += a.hopV * dt; a.hopV -= 1900 * dt;
      if (a.hopH <= 0) { a.hopH = 0; a.hopV = 0; }
    }
    a.chomp = Math.max(0, a.chomp - dt);
    a.munch = Math.max(0, a.munch - dt);
    a.lunge = Math.max(0, a.lunge - dt * 3);
    if (a.state === 'walk') {
      const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
      const sp = 190 * dt;
      if (Math.abs(dx) > 4) a.face = dx > 0 ? 1 : -1;
      a.walkT += dt;
      if (d <= sp) {
        a.x = a.tx; a.y = a.ty;
        const f = a.after; a.after = null; a.state = 'wait';
        if (f) f(a);
      } else { a.x += (dx / d) * sp; a.y += (dy / d) * sp; }
      if (Math.random() < dt * 3) {
        const b = BUSHES[a.def.bush];
        if (dist(a.x, a.y, b.x, b.y) < 80) b.shake = 1;
      }
    } else if (a.state === 'wait' || a.state === 'eat' || a.state === 'cheer') {
      a.face = (cas.x - a.x) >= 0 ? 1 : -1;
      if (a.kind === 'squirrel') a.face = Math.sin(T * 0.3) > 0 ? 1 : -1;
      if (a.state === 'wait') {
        a.sniff += dt;
        if (Math.random() < dt * 0.25) animalHop(a, 300);
      }
      if (a.state === 'cheer') {
        a.cheerT -= dt;
        if (a.hopH <= 0 && a.cheerT > 0) { a.hopV = 480; if (Math.random() < 0.5) addP({ type: 'heart', x: a.x + rand(-20, 20), y: a.y - 160 * depthScale(a.y), vy: -70, life: 1.4, size: 16 }); }
      }
      if (a.state === 'eat' && cas.state === 'eat') {
        a.eatT -= dt;
        if (a.eatT <= 0) {
          a.eatT = a.kind === 'squirrel' ? rand(2.2, 3.6) : rand(2.6, 4.4);
          animalBite(a, null);
        }
      }
    }
  }
  function animalBite(a, target) {
    if (!cas.alpha) return;
    const hd = animalHead(a);
    let tgt = target;
    const an = a.def.anchor;
    if (!tgt) tgt = nearestCake(an[0], an[1], 3000);
    if (!tgt) return;
    let dx, dy;
    if (target) { const w = castWorld(tgt.x, tgt.y); dx = w.x - hd.x; dy = w.y - hd.y; }
    else { dx = tgt.x - an[0]; dy = tgt.y - an[1]; }
    if (Math.hypot(dx, dy) < 1) { dx = 0; dy = 1; }
    const r = target ? 44 : 34;
    biteAt(tgt.x + (dx / (Math.hypot(dx, dy) || 1)) * r * 0.3, tgt.y + (dy / (Math.hypot(dx, dy) || 1)) * r * 0.3, dx, dy, r);
    a.chomp = 0.5; a.munch = 1.4; a.lunge = 1;
    a.lx = clamp(dx, -60, 60) * 0.5; a.ly = clamp(dy, -60, 60) * 0.3;
    if (Math.random() < 0.4) addP({ type: 'heart', x: hd.x, y: hd.y - 40, vy: -60, life: 1.2, size: 13 });
  }

  // 顔のパーツ（全員共通）
  function face(c, a, x, y, sc, nose) {
    const blink = a.blink > 0;
    c.fillStyle = '#2b1d14'; c.strokeStyle = '#2b1d14';
    if (blink) {
      c.lineWidth = 3 * sc; c.lineCap = 'round';
      c.beginPath(); c.arc(x - 15 * sc, y - 8 * sc, 6 * sc, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
      c.beginPath(); c.arc(x + 17 * sc, y - 8 * sc, 6 * sc, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
    } else {
      circ(c, x - 15 * sc, y - 8 * sc, 6.5 * sc); c.fill();
      circ(c, x + 17 * sc, y - 8 * sc, 6.5 * sc); c.fill();
      c.fillStyle = '#ffffff';
      circ(c, x - 13 * sc, y - 11 * sc, 2.4 * sc); c.fill();
      circ(c, x + 19 * sc, y - 11 * sc, 2.4 * sc); c.fill();
    }
    const puff = a.munch > 0 ? 1 + 0.35 * Math.abs(Math.sin(a.t * 12)) : 1;
    c.fillStyle = 'rgba(255,125,140,0.45)';
    circ(c, x - 26 * sc, y + 8 * sc, 9 * sc * puff); c.fill();
    circ(c, x + 30 * sc, y + 8 * sc, 9 * sc * puff); c.fill();
    const sn = a.state === 'wait' ? Math.sin(a.sniff * 14) * 1.5 * sc : 0;
    c.fillStyle = nose; ell(c, x + 2 * sc, y + 4 * sc + sn, 7 * sc, 5 * sc); c.fill();
    const open = a.chomp > 0 ? Math.abs(Math.sin(a.chomp * 20)) : (a.munch > 0 ? 0.25 * Math.abs(Math.sin(a.t * 14)) : 0);
    if (open > 0.08) {
      c.fillStyle = '#8a3535'; ell(c, x + 2 * sc, y + 16 * sc, 8 * sc, 9 * sc * open); c.fill();
    } else {
      c.strokeStyle = '#2b1d14'; c.lineWidth = 2.5 * sc; c.lineCap = 'round';
      c.beginPath(); c.arc(x - 3 * sc, y + 10 * sc, 5 * sc, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      c.beginPath(); c.arc(x + 7 * sc, y + 10 * sc, 5 * sc, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    }
  }
  function drawBear(c, a) {
    const br = '#a8723f', dk = '#7c512b', lt = '#e6c391';
    const arm = a.chomp > 0 ? 1 : 0;
    c.fillStyle = dk; ell(c, -26, -8, 24, 14); c.fill(); ell(c, 28, -8, 24, 14); c.fill();
    c.fillStyle = br; ell(c, 0, -66, 60, 62); c.fill(); c.strokeStyle = dk; c.lineWidth = 3; c.stroke();
    c.fillStyle = lt; ell(c, 8, -58, 36, 40); c.fill();
    c.fillStyle = br; ell(c, -46, -76, 17, 28, 0.5); c.fill(); c.stroke();
    ell(c, 48, -86 - arm * 16, 17, 28, -0.6 - arm * 0.6); c.fill(); c.stroke();
    const hy = -148;
    c.fillStyle = br; circ(c, -38, hy - 44, 20); c.fill(); c.stroke(); circ(c, 42, hy - 44, 20); c.fill(); c.stroke();
    c.fillStyle = lt; circ(c, -38, hy - 44, 10); c.fill(); circ(c, 42, hy - 44, 10); c.fill();
    c.fillStyle = br; circ(c, 4, hy, 56); c.fill(); c.stroke();
    c.fillStyle = lt; ell(c, 14, hy + 16, 30, 22); c.fill();
    face(c, a, 12, hy + 4, 1.1, '#3b2a20');
  }
  function drawRabbit(c, a) {
    const wt = '#fffdf8', ol = '#dccfc0', pk = '#ffb8c8';
    c.lineWidth = 3; c.strokeStyle = ol;
    c.fillStyle = wt; circ(c, -44, -36, 17); c.fill(); c.stroke();
    ell(c, -18, -8, 20, 12); c.fill(); c.stroke(); ell(c, 22, -8, 20, 12); c.fill(); c.stroke();
    ell(c, 0, -54, 46, 50); c.fill(); c.stroke();
    const hy = -118;
    const earW = Math.sin(a.t * 2) * 0.08;
    c.save(); c.translate(-14, hy - 34); c.rotate(-0.18 + earW); ell(c, 0, -44, 14, 46); c.fill(); c.stroke(); c.fillStyle = pk; ell(c, 0, -42, 7, 34); c.fill(); c.restore();
    c.fillStyle = wt;
    c.save(); c.translate(16, hy - 34); c.rotate(0.22 - earW); ell(c, 0, -44, 14, 46); c.fill(); c.stroke(); c.fillStyle = pk; ell(c, 0, -42, 7, 34); c.fill(); c.restore();
    c.fillStyle = wt; circ(c, 4, hy, 46); c.fill(); c.stroke();
    c.fillStyle = wt; ell(c, 40, -60 - (a.chomp > 0 ? 12 : 0), 12, 18, -0.4); c.fill(); c.stroke();
    face(c, a, 12, hy + 6, 0.95, '#ff8fa8');
  }
  function drawFox(c, a) {
    const or = '#f08a3a', dk = '#c8642a', wt = '#fff6ea';
    c.lineWidth = 3; c.strokeStyle = dk;
    // しっぽ
    c.fillStyle = or;
    c.save(); c.translate(-44, -40); c.rotate(-0.7 + Math.sin(a.t * 3) * 0.15);
    ell(c, -10, -36, 24, 52); c.fill(); c.stroke();
    c.fillStyle = wt; ell(c, -12, -78, 14, 16); c.fill();
    c.restore();
    c.fillStyle = '#5a3a28'; ell(c, -20, -8, 16, 11); c.fill(); ell(c, 22, -8, 16, 11); c.fill();
    c.fillStyle = or; ell(c, 0, -58, 46, 52); c.fill(); c.stroke();
    c.fillStyle = wt; ell(c, 12, -54, 24, 34); c.fill();
    const hy = -124;
    c.fillStyle = or;
    c.beginPath(); c.moveTo(-36, hy - 18); c.lineTo(-30, hy - 76); c.lineTo(0, hy - 36); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(8, hy - 38); c.lineTo(36, hy - 78); c.lineTo(42, hy - 18); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#4a2c1c';
    c.beginPath(); c.moveTo(-30, hy - 30); c.lineTo(-29, hy - 60); c.lineTo(-12, hy - 38); c.closePath(); c.fill();
    c.fillStyle = or; circ(c, 2, hy, 46); c.fill(); c.stroke();
    c.fillStyle = wt;
    c.beginPath(); c.moveTo(-30, hy + 10); c.quadraticCurveTo(10, hy + 52, 52, hy + 8); c.quadraticCurveTo(14, hy + 20, -30, hy + 10); c.fill();
    ell(c, 18, hy + 18, 28, 20); c.fill();
    face(c, a, 12, hy + 4, 1.0, '#2b1d14');
  }
  function drawSquirrel(c, a) {
    const br = '#c9733a', dk = '#9a5226', lt = '#f6d7b0';
    c.lineWidth = 3; c.strokeStyle = dk;
    c.fillStyle = br;
    c.save(); c.translate(-36, -50); c.rotate(Math.sin(a.t * 2.5) * 0.1);
    c.beginPath(); c.moveTo(0, 30); c.bezierCurveTo(-70, 20, -60, -110, 0, -110); c.bezierCurveTo(40, -110, 40, -60, 10, -60); c.bezierCurveTo(-20, -60, -10, 0, 20, 10); c.closePath(); c.fill(); c.stroke();
    c.restore();
    ell(c, 0, -40, 30, 38); c.fill(); c.stroke();
    c.fillStyle = lt; ell(c, 8, -36, 16, 24); c.fill();
    const hy = -88;
    c.fillStyle = br;
    c.beginPath(); c.moveTo(-22, hy - 22); c.lineTo(-18, hy - 52); c.lineTo(-2, hy - 30); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(10, hy - 32); c.lineTo(26, hy - 54); c.lineTo(28, hy - 22); c.closePath(); c.fill(); c.stroke();
    circ(c, 2, hy, 32); c.fill(); c.stroke();
    c.fillStyle = lt; ell(c, 12, hy + 12, 18, 13); c.fill();
    c.fillStyle = br; ell(c, 26, -52 - (a.chomp > 0 ? 8 : 0), 9, 12); c.fill(); c.stroke();
    face(c, a, 10, hy + 4, 0.72, '#4a2c1c');
  }
  function drawHedgehog(c, a) {
    const sp = '#8a6247', dk = '#5f4231', fc = '#f6dcb8';
    c.fillStyle = dk; ell(c, -20, -4, 14, 9); c.fill(); ell(c, 24, -4, 14, 9); c.fill();
    c.fillStyle = sp;
    c.beginPath();
    for (let i = 0; i <= 16; i++) {
      const ang = Math.PI + (i / 16) * Math.PI;
      const r = i % 2 ? 62 : 80;
      c.lineTo(-6 + Math.cos(ang) * r, -10 + Math.sin(ang) * r * 0.85);
    }
    c.closePath(); c.fill();
    c.fillStyle = '#a17758'; ell(c, -6, -24, 56, 30); c.fill();
    c.fillStyle = fc; ell(c, 34, -34, 34, 30); c.fill(); c.strokeStyle = '#d8b48c'; c.lineWidth = 3; c.stroke();
    c.fillStyle = fc; ell(c, 62, -30, 14, 10); c.fill();
    face(c, a, 40, -40, 0.75, '#2b1d14');
  }
  function drawAnimal(a) {
    if (a.state === 'hidden' || a.state === 'peek') return;
    const c = ctx;
    const s = a.def.scale * depthScale(a.y);
    const bob = a.state === 'walk' ? Math.abs(Math.sin(a.walkT * 10)) * 8 : 0;
    const lx = a.lunge * a.lx, ly = a.lunge * a.ly;
    c.fillStyle = 'rgba(40,80,30,0.2)'; ell(c, a.x, a.y, 52 * s * (1 - a.hopH / 500), 12 * s); c.fill();
    c.save();
    c.translate(a.x + lx, a.y + ly - a.hopH - bob);
    const sq = a.hopH > 0 ? 0.06 : 0;
    c.scale(s * a.face, s * (1 + sq));
    switch (a.kind) {
      case 'bear': drawBear(c, a); break;
      case 'rabbit': drawRabbit(c, a); break;
      case 'fox': drawFox(c, a); break;
      case 'squirrel': drawSquirrel(c, a); break;
      case 'hedgehog': drawHedgehog(c, a); break;
      default: break;
    }
    c.restore();
  }
  function drawBush(b, idx) {
    const c = ctx;
    const sx = Math.sin(T * 30) * b.shake * 5;
    c.save(); c.translate(b.x + sx, b.y);
    const r = b.r;
    c.fillStyle = '#3f8a3f';
    circ(c, -r * 0.6, -r * 0.35, r * 0.6); c.fill(); circ(c, r * 0.6, -r * 0.35, r * 0.62); c.fill();
    circ(c, 0, -r * 0.62, r * 0.7); c.fill();
    c.fillStyle = '#4e9d48'; ell(c, 0, -r * 0.2, r * 1.15, r * 0.42); c.fill();
    c.fillStyle = '#62b35a';
    circ(c, -r * 0.3, -r * 0.85, r * 0.22); c.fill(); circ(c, r * 0.35, -r * 0.62, r * 0.18); c.fill();
    c.fillStyle = '#ffd6e2'; for (let i = 0; i < 4; i++) { circ(c, -r * 0.7 + i * r * 0.45, -r * (0.35 + (i % 2) * 0.3), 5); c.fill(); }
    // のぞく目
    for (const a of animals) {
      if (a.def.bush !== idx || a.state !== 'peek') continue;
      const px = a.def.peek[0], py = a.def.peek[1] - 10;
      const op = a.blink > 0;
      c.fillStyle = '#ffffff';
      ell(c, px - 11, py, 9, op ? 2 : 10); c.fill(); ell(c, px + 11, py, 9, op ? 2 : 10); c.fill();
      if (!op) {
        c.fillStyle = '#2b1d14';
        const lookX = Math.sin(T * 1.3 + a.i) * 3;
        circ(c, px - 11 + lookX, py + 1, 5); c.fill(); circ(c, px + 11 + lookX, py + 1, 5); c.fill();
      }
    }
    c.restore();
  }

  // ------------------------------------------------------------
  // まわりの生きもの（ちょう・すずめ・雲・太陽）
  // ------------------------------------------------------------
  const clouds = [];
  for (let i = 0; i < 5; i++) clouds.push({ x: rand(0, W), y: rand(40, 230), s: rand(0.7, 1.3), v: rand(8, 18) });
  const butterflies = [
    { cx: 560, cy: 640, t: rand(0, 10), col: '#ffb3d1', flee: 0, x: 0, y: 0 },
    { cx: 980, cy: 420, t: rand(0, 10), col: '#ffe27a', flee: 0, x: 0, y: 0 },
    { cx: 300, cy: 520, t: rand(0, 10), col: '#b9d7ff', flee: 0, x: 0, y: 0 },
  ];
  const sparrows = [];
  let sparrowT = 8;
  const sun = { spin: 0 };

  function updateLife(dt) {
    for (const cl of clouds) {
      cl.x += cl.v * dt;
      if (cl.x > LX1 + 200) { cl.x = LX0 - 200; cl.y = rand(40, 230); }
    }
    for (const b of butterflies) {
      b.t += dt * (1 + b.flee * 3);
      b.flee = Math.max(0, b.flee - dt * 0.5);
      b.x = b.cx + Math.sin(b.t * 0.45) * 220 + Math.sin(b.t * 1.3) * 40;
      b.y = b.cy + Math.sin(b.t * 0.8) * 70 + Math.cos(b.t * 2.1) * 20 - b.flee * 120;
    }
    sun.spin = Math.max(0, sun.spin - dt);
    for (const b of BUSHES) b.shake = Math.max(0, b.shake - dt * 2);
    // 葉っぱが落ちる
    if (Math.random() < dt * 0.35) {
      const left = Math.random() < 0.5;
      addP({ type: 'leaf', x: left ? rand(40, 300) : rand(1180, 1366), y: rand(60, 200), vy: rand(40, 70), sway: rand(1.5, 2.5), life: 20, col: pick([[120, 190, 80], [235, 200, 80], [240, 150, 70], [150, 200, 90]]), rot: rand(0, TAU), landY: rand(600, 1010), onLand: p => stainLeaf(p.x, p.y, p.rot, p.col) });
    }
    // すずめ
    sparrowT -= dt;
    if (sparrowT <= 0 && sparrows.length < 3) {
      sparrowT = crumbs.length > 4 ? rand(3, 6) : rand(10, 18);
      const fromLeft = Math.random() < 0.5;
      const tgt = crumbs.length ? pick(crumbs) : { x: rand(420, 1000), y: rand(880, 1000) };
      sparrows.push({ x: fromLeft ? LX0 - 40 : LX1 + 40, y: rand(120, 260), state: 'in', tx: tgt.x, ty: tgt.y, t: 0, face: fromLeft ? 1 : -1, pecks: randi(2, 4), peckT: 0, sx: 0, sy: 0 });
      sparrows[sparrows.length - 1].sx = sparrows[sparrows.length - 1].x; sparrows[sparrows.length - 1].sy = sparrows[sparrows.length - 1].y;
    }
    for (let i = sparrows.length - 1; i >= 0; i--) {
      const s = sparrows[i];
      s.t += dt;
      if (s.state === 'in') {
        const k = clamp(s.t / 1.6, 0, 1);
        s.x = lerp(s.sx, s.tx, k); s.y = lerp(s.sy, s.ty, easeOut(k)) - Math.sin(Math.PI * k) * 60;
        if (k >= 1) { s.state = 'peck'; s.t = 0; }
      } else if (s.state === 'peck') {
        s.peckT += dt;
        if (s.peckT > 1.1) {
          s.peckT = 0;
          // くずを食べる
          let bi = -1, bd = 60;
          crumbs.forEach((cb, j) => { const d = dist(cb.x, cb.y, s.x, s.y); if (d < bd) { bd = d; bi = j; } });
          if (bi >= 0) crumbs.splice(bi, 1);
          if (Math.random() < 0.4) SND.play('chirp');
          s.pecks--;
          if (s.pecks <= 0) { s.state = 'out'; s.t = 0; s.sx = s.x; s.sy = s.y; s.face = Math.random() < 0.5 ? 1 : -1; }
          else {
            const nxt = crumbs.length ? crumbs.reduce((m, cb) => (dist(cb.x, cb.y, s.x, s.y) < dist(m.x, m.y, s.x, s.y) ? cb : m), crumbs[0]) : null;
            if (nxt && dist(nxt.x, nxt.y, s.x, s.y) < 260) { s.state = 'hopto'; s.t = 0; s.sx = s.x; s.sy = s.y; s.tx = nxt.x; s.ty = nxt.y; s.face = nxt.x > s.x ? 1 : -1; }
          }
        }
      } else if (s.state === 'hopto') {
        const k = clamp(s.t / 0.5, 0, 1);
        s.x = lerp(s.sx, s.tx, k); s.y = lerp(s.sy, s.ty, k) - Math.sin(Math.PI * k) * 26;
        if (k >= 1) { s.state = 'peck'; s.t = 0; s.peckT = 0.3; }
      } else if (s.state === 'out') {
        s.x = s.sx + s.face * s.t * 420; s.y = s.sy - s.t * 260;
        if (s.t > 3) sparrows.splice(i, 1);
      }
    }
  }
  function drawSun() {
    const c = ctx; const x = 1010, y = 96;
    c.save(); c.translate(x, y);
    c.rotate(T * 0.15 + sun.spin * 6);
    c.fillStyle = 'rgba(255,220,90,0.55)';
    for (let i = 0; i < 12; i++) { c.rotate(TAU / 12); c.beginPath(); c.moveTo(-10, -66); c.lineTo(0, -96 - Math.sin(T * 2 + i) * 6); c.lineTo(10, -66); c.closePath(); c.fill(); }
    c.restore();
    const g = c.createRadialGradient(x, y, 10, x, y, 62);
    g.addColorStop(0, '#fff6b0'); g.addColorStop(1, '#ffd54a');
    c.fillStyle = g; circ(c, x, y, 58); c.fill();
    c.strokeStyle = '#e0a020'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.arc(x - 20, y - 6, 9, 1.1 * Math.PI, 1.9 * Math.PI); c.stroke();
    c.beginPath(); c.arc(x + 20, y - 6, 9, 1.1 * Math.PI, 1.9 * Math.PI); c.stroke();
    c.beginPath(); c.arc(x, y + 10, 16, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    c.fillStyle = 'rgba(255,140,120,0.45)'; circ(c, x - 34, y + 12, 9); c.fill(); circ(c, x + 34, y + 12, 9); c.fill();
  }
  function drawCloud(cl) {
    const c = ctx; c.save(); c.translate(cl.x, cl.y); c.scale(cl.s, cl.s);
    c.fillStyle = 'rgba(255,255,255,0.92)';
    circ(c, -50, 10, 34); c.fill(); circ(c, 0, -8, 46); c.fill(); circ(c, 50, 8, 36); c.fill(); ell(c, 0, 22, 92, 24); c.fill();
    c.restore();
  }
  function drawButterfly(b) {
    const c = ctx; c.save(); c.translate(b.x, b.y);
    const f = Math.abs(Math.sin(b.t * 14));
    c.fillStyle = b.col; c.strokeStyle = 'rgba(120,80,100,0.5)'; c.lineWidth = 2;
    c.save(); c.scale(0.3 + f * 0.7, 1);
    ell(c, -16, -10, 16, 13); c.fill(); c.stroke(); ell(c, 16, -10, 16, 13); c.fill(); c.stroke();
    ell(c, -12, 8, 11, 9); c.fill(); ell(c, 12, 8, 11, 9); c.fill();
    c.restore();
    c.fillStyle = '#5a4050'; ell(c, 0, 0, 3.5, 13); c.fill();
    c.restore();
  }
  function drawSparrow(s) {
    const c = ctx; c.save(); c.translate(s.x, s.y); c.scale(s.face, 1);
    const flying = s.state === 'in' || s.state === 'out';
    const peck = s.state === 'peck' ? Math.max(0, Math.sin(s.peckT * 14)) * 8 : 0;
    if (!flying) { c.fillStyle = 'rgba(40,80,30,0.2)'; ell(c, 0, 2, 20, 5); c.fill(); }
    c.fillStyle = '#a77a52'; ell(c, 0, -18, 22, 16); c.fill();
    c.fillStyle = '#f3e2c8'; ell(c, 6, -13, 13, 9); c.fill();
    c.fillStyle = '#8a5f3c'; c.beginPath(); c.moveTo(-18, -22); c.lineTo(-34, -30); c.lineTo(-30, -16); c.closePath(); c.fill();
    c.fillStyle = '#a77a52'; circ(c, 18, -30 + peck, 12); c.fill();
    c.fillStyle = '#2b1d14'; circ(c, 22, -33 + peck, 2.6); c.fill();
    c.fillStyle = '#f0a43a'; c.beginPath(); c.moveTo(28, -31 + peck); c.lineTo(38, -28 + peck); c.lineTo(28, -25 + peck); c.closePath(); c.fill();
    c.fillStyle = '#7c5434';
    if (flying) { c.save(); c.translate(-4, -22); c.rotate(Math.sin(s.t * 30) * 0.8 - 0.5); ell(c, -8, -8, 16, 8); c.fill(); c.restore(); }
    else { ell(c, -4, -18, 14, 8, 0.2); c.fill(); c.strokeStyle = '#c08040'; c.lineWidth = 2; c.beginPath(); c.moveTo(-3, -3); c.lineTo(-4, 2); c.moveTo(5, -3); c.lineTo(6, 2); c.stroke(); }
    c.restore();
  }
  function drawFlower(f) {
    const c = ctx;
    const g = f.die >= 0 ? Math.max(0, 1 - f.die) : Math.min(1, f.age / 0.35);
    const s = easeOutBack(Math.min(1, g)) * 0.9;
    if (s <= 0.01) return;
    c.save(); c.translate(f.x, f.y); c.rotate(Math.sin(T * 1.6 + f.x) * 0.08);
    c.strokeStyle = '#4f9a42'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -34 * s); c.stroke();
    c.fillStyle = '#5fae52'; ell(c, -8 * s, -12 * s, 9 * s, 4 * s, -0.5); c.fill();
    c.translate(0, -36 * s);
    c.fillStyle = rgb(f.col);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; circ(c, Math.cos(a) * 10 * s, Math.sin(a) * 10 * s, 8 * s); c.fill(); }
    c.fillStyle = '#ffd23f'; circ(c, 0, 0, 6 * s); c.fill();
    c.restore();
  }
  function drawShellOnGround(sh) {
    const c = ctx; c.save(); c.translate(sh.x, sh.y); c.rotate(sh.rot); c.scale(sh.s, sh.s * 0.9);
    drawShellHalf(c, sh.half, sh.a);
    c.restore();
  }
  function drawCrumb(cb) {
    const c = ctx; c.fillStyle = rgb(cb.col);
    c.save(); c.translate(cb.x, cb.y); c.rotate(cb.rot); c.fillRect(-cb.size / 2, -cb.size * 0.35, cb.size, cb.size * 0.7); c.restore();
  }
  function drawNest() {
    const c = ctx; const { x, y } = NEST;
    c.fillStyle = 'rgba(40,80,30,0.2)'; ell(c, x, y + 10, 210, 40); c.fill();
    c.fillStyle = '#d9b46a'; ell(c, x, y, 200, 46); c.fill();
    c.fillStyle = '#c49a52'; ell(c, x, y - 6, 170, 30); c.fill();
    c.strokeStyle = '#a97f3e'; c.lineWidth = 3;
    const rnd = seeded(5);
    for (let i = 0; i < 40; i++) {
      const a = rnd() * TAU, r = 120 + rnd() * 80;
      c.beginPath(); c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.22); c.lineTo(x + Math.cos(a + 0.3) * (r - 30), y + Math.sin(a + 0.3) * (r - 30) * 0.22); c.stroke();
    }
  }

  // ------------------------------------------------------------
  // ヒントの手（文字のかわり）
  // ------------------------------------------------------------
  const hint = { kind: null, x: 0, y: 0, x2: 0, y2: 0, t: 0, a: 0 };
  function setHint(kind, x, y, x2, y2) {
    if (hint.kind !== kind || Math.abs(hint.x - x) > 1) { hint.t = 0; }
    hint.kind = kind; hint.x = x; hint.y = y; hint.x2 = x2 || x; hint.y2 = y2 || y;
  }
  function clearHint() { hint.kind = null; }
  function drawHand(c, x, y, press) {
    c.save(); c.translate(x, y); c.scale(1 - press * 0.12, 1 - press * 0.12); c.rotate(-0.35);
    c.fillStyle = '#ffffff'; c.strokeStyle = '#7b8aa0'; c.lineWidth = 4;
    rrect(c, -13, 0, 26, 70, 13); c.fill(); c.stroke();
    rrect(c, -30, 44, 72, 70, 26); c.fill(); c.stroke();
    rrect(c, 10, 36, 22, 42, 11); c.fill(); c.stroke();
    rrect(c, 28, 44, 20, 40, 10); c.fill(); c.stroke();
    rrect(c, -46, 56, 26, 44, 12); c.fill(); c.stroke();
    c.fillStyle = '#ffffff'; c.fillRect(-11, 44, 22, 30);
    c.restore();
  }
  function drawHint() {
    if (!hint.kind) { hint.a = Math.max(0, hint.a - 0.05); if (hint.a <= 0) return; }
    else hint.a = Math.min(1, hint.a + 0.05);
    const c = ctx; const t = hint.t;
    c.save(); c.globalAlpha = 0.85 * hint.a;
    if (hint.kind === 'tap' || hint.kind === null) {
      const k = (t % 1.2) / 1.2;
      const press = k < 0.25 ? Math.sin((k / 0.25) * Math.PI) : 0;
      if (k < 0.5) { c.strokeStyle = 'rgba(255,255,255,' + (1 - k * 2) + ')'; c.lineWidth = 6; circ(c, hint.x, hint.y, 20 + k * 90); c.stroke(); }
      drawHand(c, hint.x, hint.y - press * 10, press);
    } else if (hint.kind === 'circle') {
      const a = t * 4;
      const x = hint.x + Math.cos(a) * 120, y = hint.y + Math.sin(a) * 40;
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 8; c.setLineDash([16, 16]);
      ell(c, hint.x, hint.y, 120, 40); c.stroke(); c.setLineDash([]);
      drawHand(c, x, y, 0.3);
    } else if (hint.kind === 'drag') {
      const k = (t % 2) / 2;
      const e = easeInOut(clamp((k - 0.15) / 0.65, 0, 1));
      const x = lerp(hint.x, hint.x2, e), y = lerp(hint.y, hint.y2, e) - Math.sin(Math.PI * e) * 80;
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 8; c.setLineDash([14, 14]);
      c.beginPath(); c.moveTo(hint.x, hint.y); c.quadraticCurveTo((hint.x + hint.x2) / 2, Math.min(hint.y, hint.y2) - 160, hint.x2, hint.y2); c.stroke(); c.setLineDash([]);
      drawHand(c, x, y, k < 0.15 || k > 0.8 ? 0.6 : 0.2);
    }
    c.restore();
  }

  // ------------------------------------------------------------
  // ゲームの流れ
  // ------------------------------------------------------------
  let phase = 'start', pT = 0, cycle = 0;
  let mixDist = 0;
  const pour = { from: null, ribbon: 0 };
  function setPhase(p) { phase = p; pT = 0; }

  function resetForCycle() {
    bowl.fill = 0; bowl.yolks = []; bowl.flour = 0; bowl.honey = 0; bowl.mix = 0; bowl.swirl = 0; bowl.eggCount = 0;
    bowl.ripples = []; mixDist = 0;
    whisk.state = 'none'; whisk.batter = 0;
    frame.L = 0; frame.bake = 0; frame.state = 'empty'; frame.lift = 0; frame.pits = []; frame.extra = 0; frame.a = 1;
    cas.state = 'none'; cas.base = 0; cas.alpha = null;
  }

  function anyEggBusy() { return eggs.some(e => e.state === 'fly' || e.state === 'prehop' || e.state === 'drag' || e.state === 'return' || e.state === 'fall') || globs.length > 0; }

  function eggToBowl(e, delay) {
    e.state = delay ? 'prehop' : 'fly';
    e.t = 0;
    e.fly = { x0: e.x, y0: e.y, x1: bowl.x + clamp((e.x - bowl.x) * 0.25, -70, 70) + rand(-20, 20), y1: bowl.y - 30, dur: 0.75 };
    if (!delay) SND.play('whoosh');
  }
  function eggTapped(e) {
    e.crack++;
    e.wob = 1;
    SND.play('crack');
    sparkBurst(e.x, e.y - EH * 0.6, 6, [[255, 255, 255], [255, 230, 150]], 200);
    if (e.crack >= 3) eggToBowl(e, false);
  }
  function updateEgg(e, dt) {
    e.sq *= Math.exp(-9 * dt);
    if (e.state === 'fall') {
      e.vy += 2100 * dt; e.y += e.vy * dt; e.x += (e.homeX - e.x) * Math.min(1, 5 * dt);
      e.rot = Math.sin(T * 6 + e.i) * 0.2;
      if (e.y >= e.homeY) {
        e.y = e.homeY;
        if (e.vy > 260) {
          e.vy = -e.vy * 0.3; e.sq = 1;
          if (!e.bounced) { SND.play('thud'); dustPuff(e.x, e.y, 8, [235, 240, 200], 60); addP({ type: 'ring', x: e.x, y: e.y, size: 140, life: 0.6, col: [255, 255, 230], layer: 'ground' }); }
          e.bounced++;
        } else { e.vy = 0; e.state = 'rest'; e.x = e.homeX; }
      }
    } else if (e.state === 'rest') {
      e.wob *= Math.exp(-4 * dt);
      e.selfWiggle -= dt;
      if (e.selfWiggle <= 0) { e.selfWiggle = rand(4, 8); e.wob = Math.max(e.wob, 0.5); }
      e.rot = Math.sin(T * 16 + e.i) * e.wob * 0.25;
    } else if (e.state === 'drag') {
      e.x += (e.dragX - e.x) * Math.min(1, 18 * dt);
      e.y += (e.dragY - e.y) * Math.min(1, 18 * dt);
      e.rot = clamp((e.dragX - e.x) * 0.01, -0.5, 0.5);
      // ボウルに近づいたら勝手に入る（精密さは不要）
      if (Math.abs(e.x - bowl.x) < 300 && e.y < bowl.y + 230 && e.y > bowl.y - 260) {
        const pid = e.pid; e.pid = null;
        if (pid != null && pointers.has(pid)) pointers.get(pid).target = null;
        eggToBowl(e, false);
      }
    } else if (e.state === 'return') {
      e.t += dt;
      const k = clamp(e.t / 0.45, 0, 1);
      e.x = lerp(e.fx, e.homeX, easeOut(k)); e.y = lerp(e.fy, e.homeY, easeOut(k)) - Math.sin(Math.PI * k) * 40;
      e.rot = Math.sin(k * 12) * 0.2 * (1 - k);
      if (k >= 1) { e.state = 'rest'; e.sq = 0.6; SND.play('tick'); if (e.crack >= 3) eggToBowl(e, false); }
    } else if (e.state === 'prehop') {
      e.t += dt;
      e.rot = Math.sin(e.t * 30) * 0.18;
      e.sq = Math.max(e.sq, Math.sin(e.t * 9) * 0.3);
      if (e.t > 0.7) { e.crack = 3; e.state = 'fly'; e.t = 0; e.fly.x0 = e.x; e.fly.y0 = e.y; SND.play('boing'); }
    } else if (e.state === 'fly') {
      e.t += dt;
      const f = e.fly, k = clamp(e.t / f.dur, 0, 1);
      e.x = lerp(f.x0, f.x1, k);
      e.y = lerp(f.y0, f.y1, k) - Math.sin(Math.PI * k) * 220;
      e.rot += dt * 8;
      if (k >= 1) crackIntoBowl(e);
    }
  }

  function startPour() {
    if (phase !== 'mixed') return;
    setPhase('pouring');
    pour.from = { x: bowl.x, y: bowl.y, rot: bowl.rot, s: bowl.scale };
    bowl.air = true; bowl.state = 'move';
    clearHint();
    SND.play('whoosh');
  }
  function bowlLip() {
    const s = bowl.scale, r = bowl.rot;
    return { x: bowl.x + Math.cos(r) * BOWL.RX * s, y: bowl.y + Math.sin(r) * BOWL.RX * s };
  }

  function updatePhase(dt) {
    pT += dt;
    switch (phase) {
      case 'start':
        if (pT > (cycle === 0 ? 0.5 : 0.3)) { resetForCycle(); startBird('eggs'); setPhase('deliverEggs'); }
        break;
      case 'deliverEggs':
        if (eggs.length && eggs.every(e => e.state !== 'wait' && e.state !== 'fall')) setPhase('eggs');
        eggsHelp(dt);
        break;
      case 'eggs':
        eggsHelp(dt);
        if (bowl.eggCount >= 3 && !anyEggBusy()) {
          if (pT > 0.6 && !bird.active) { startBird('ing'); setPhase('deliverIng'); }
        }
        break;
      case 'deliverIng':
        if (sack.state === 'rest' && jar.state === 'rest') setPhase('ingredients');
        break;
      case 'ingredients': {
        const busy = sack.state === 'go' || sack.state === 'pour' || sack.state === 'back' || jar.state === 'go' || jar.state === 'pour' || jar.state === 'back';
        const w = Math.min(idle, pT);
        if (w > 3 && !busy) setHint('tap', sack.state === 'rest' ? sack.x : jar.x, (sack.state === 'rest' ? sack.y : jar.y) - 80);
        else if (busy || w < 3) clearHint();
        if (w > 5.5 && !busy) {
          if (sack.state === 'rest') startIngPour(sack); else if (jar.state === 'rest') startIngPour(jar);
          idle = 3.5;
        }
        if (sack.state === 'empty' && jar.state === 'empty') {
          clearHint();
          whisk.state = 'drop'; whisk.t = 0; whisk.u = 0.25; whisk.v = 0.1; whisk.tu = 0.25; whisk.tv = 0.1;
          SND.play('boing');
          setPhase('whiskIn');
        }
        break;
      }
      case 'whiskIn':
        whisk.t += dt;
        if (whisk.t > 0.8) {
          whisk.state = 'in'; setPhase('mix');
          bowl.ripples.push({ u: 0, age: 0 });
          SND.play('splash');
        }
        break;
      case 'mix': {
        const stirring = [...pointers.values()].some(p => p.target === 'stir');
        const w = Math.min(idle, pT);
        if (!stirring && w > 2.5) setHint('circle', bowl.x, bowl.y + surfaceParams(bowl.fill).sy);
        else clearHint();
        if (!stirring && w > 5) {
          whisk.auto += dt;
          const a = whisk.auto * 3.2;
          whisk.tu = Math.cos(a) * 0.6; whisk.tv = Math.sin(a) * 0.6;
        }
        updateWhiskMotion(dt, !stirring && w > 5 ? 2.2 : 1);
        if (bowl.mix >= 1) {
          bowl.mix = 1; setPhase('mixed'); clearHint();
          SND.play('jingle');
          sparkBurst(bowl.x, bowl.y, 26, null, 420);
          whisk.state = 'out'; whisk.t = 0;
          const tip = whiskLocalTip();
          whisk.from = { tx: bowl.x + tip.x, ty: bowl.y + tip.y, hx: bowl.x + tip.x * 0.45 + 70, hy: bowl.y + tip.y - 330 };
          SND.setLoop(SND.stirG, 0);
        }
        break;
      }
      case 'mixed': {
        const w = Math.min(idle, pT);
        if (w > 2.5 && !bowlDragging()) setHint('drag', bowl.x, bowl.y + 60, HEARTH.cx, FRAME.plate - 140);
        else clearHint();
        if (!bowlDragging()) {
          bowl.hop = Math.max(0, Math.sin(pT * 6)) * 14 * (Math.sin(pT * 1.5) > 0.3 ? 1 : 0);
          bowl.x += (bowl.home.x - bowl.x) * Math.min(1, 6 * dt);
          bowl.y += (bowl.home.y - bowl.y) * Math.min(1, 6 * dt);
          bowl.rot += (0 - bowl.rot) * Math.min(1, 6 * dt);
        } else bowl.hop = 0;
        if (w > 8 && !bowlDragging()) startPour();
        break;
      }
      case 'pouring': {
        bowl.hop = 0;
        const P = { x: 1000, y: 214, rot: 1.0, s: 0.88 };
        if (pT < 0.8) {
          const k = easeInOut(pT / 0.8);
          bowl.x = lerp(pour.from.x, P.x, k); bowl.y = lerp(pour.from.y, P.y, k) - Math.sin(Math.PI * k) * 60;
          bowl.rot = lerp(pour.from.rot, P.rot, k); bowl.scale = lerp(pour.from.s, P.s, k);
        } else if (pT < 3.4) {
          if (frame.state !== 'filling') { frame.state = 'filling'; SND.play('pour'); }
          const k = (pT - 0.8) / 2.6;
          bowl.x = P.x + Math.sin(pT * 9) * 2; bowl.y = P.y; bowl.rot = P.rot + Math.sin(pT * 4) * 0.04; bowl.scale = P.s;
          frame.L = lerp(0, 46, easeOut(k));
          bowl.fill = lerp(0.8, 0.08, k);
          bowl.residue = Math.min(1, k * 1.5);
          pour.ribbon = 1;
          if (Math.random() < dt * 6) {
            const sx = rand(FRAME.x0 + 30, FRAME.x1 - 30);
            addP({ type: 'ring', x: sx, y: FRAME.plate - frame.L - FRAME.dep * 0.5, size: 60, life: 0.6, col: [255, 255, 255] });
          }
          if (Math.random() < dt * 3) {
            const lip = bowlLip();
            addBowlDrip(BOWL.RX * 0.6, BATTER, 0.95, rand(40, 80));
            spawnDrop(lip.x, lip.y, rand(-80, 80), rand(-60, 0), BATTER, rand(5, 9));
          }
        } else if (pT < 4.6) {
          pour.ribbon = 0;
          if (frame.state === 'filling') { frame.state = 'raw'; board.show = true; }
          const k = easeInOut((pT - 3.4) / 1.2);
          bowl.x = lerp(P.x, bowl.park.x, k); bowl.y = lerp(P.y, bowl.park.y, k) - Math.sin(Math.PI * k) * 80;
          bowl.rot = lerp(P.rot, 0, k); bowl.scale = lerp(P.s, bowl.park.s, k);
          board.oy = lerp(400, 0, easeOut(k));
        } else {
          bowl.air = false; bowl.state = 'park'; board.oy = 0;
          SND.play('thud');
          frame.state = 'baking';
          setPhase('bake');
          for (let i = 0; i < 8; i++) addP({ type: 'ember', x: HEARTH.cx + rand(-50, 50), y: HEARTH.bottom - 40, vx: rand(-40, 40), vy: rand(-220, -120), life: rand(0.8, 1.4), size: rand(3, 6) });
        }
        break;
      }
      case 'bake': {
        const rate = (1 + hearth.boost * 1.6) / 17;
        frame.bake = Math.min(1, frame.bake + dt * rate);
        const p = frame.bake;
        frame.L = 46 + 72 * easeInOut(p);
        // あわ → あな
        if (p < 0.55 && Math.random() < dt * 3.5) frame.pits.push({ u: Math.random(), v: rand(0.2, 0.9), r: rand(4, 8), age: 0 });
        for (const pt of frame.pits) pt.age += dt;
        if (frame.pits.length > 40) frame.pits.shift();
        // 湯気とにおい
        if (Math.random() < dt * (3 + p * 6)) addP({ type: 'steam', x: rand(FRAME.x0 + 30, FRAME.x1 - 30), y: FRAME.plate - frame.L - FRAME.dep * 0.6, vy: rand(-60, -30), life: rand(1.6, 2.6), size: rand(12, 22) });
        if (p > 0.12 && Math.random() < dt * (0.8 + p * 1.6)) {
          const dir = Math.random() < 0.6 ? -1 : 1;
          addP({ type: 'smell', x: rand(FRAME.x0 + 40, FRAME.x1 - 40), y: FRAME.plate - frame.L - 60, vx: dir * rand(20, 50), vy: rand(-80, -50), dir, life: rand(5, 7), col: pick([[255, 130, 100], [255, 180, 40], [255, 110, 170]]) });
        }
        // どうぶつ
        animals.forEach((a, i) => {
          if (p > 0.22 + i * 0.05 && a.state === 'hidden') { a.state = 'peek'; BUSHES[a.def.bush].shake = 1; }
          if (p > 0.5 + i * 0.06 && a.state === 'peek') {
            a.x = BUSHES[a.def.bush].x + a.def.peek[0]; a.y = BUSHES[a.def.bush].y - 4;
            BUSHES[a.def.bush].shake = 1;
            walkTo(a, a.def.spot[0], a.def.spot[1], null);
            if (i === 0) SND.play('yay');
          }
        });
        if (Math.min(idle, pT) > 4 && hearth.boost < 0.1) setHint('tap', HEARTH.cx, HEARTH.bottom - 60); else clearHint();
        // 焼き上がりの音
        if (Math.random() < dt * 0.6) SND.play('sizzle');
        if (p >= 1) {
          clearHint();
          setPhase('unmold');
          SND.play('ding');
          SND.playSfx1(0.45);
          sparkBurst(HEARTH.cx, FRAME.plate - 120, 30, null, 480);
          renderCastella();
          cas.stampKind = STAMPS[cycle % STAMPS.length];
          hearth.soot = Math.min(0.55, hearth.soot + 0.09);
          hearth.ash = Math.min(1, hearth.ash + 0.18);
          animals.forEach(a => { if (a.state === 'peek') { a.x = BUSHES[a.def.bush].x; a.y = BUSHES[a.def.bush].y - 4; walkTo(a, a.def.spot[0], a.def.spot[1], null); } });
        }
        break;
      }
      case 'unmold': {
        if (pT < 0.5) { frame.lift = easeOut(pT / 0.5); }
        else if (pT < 1.5) {
          if (cas.state !== 'hop') { cas.state = 'hop'; frame.state = 'out'; SND.play('boing'); }
          frame.lift = 1; frame.a = Math.max(0, 1 - (pT - 0.5) * 3);
        } else if (pT < 1.7) {
          if (cas.state === 'hop') {
            cas.state = 'board'; cas.x = BOARD.cx; cas.y = BOARD.front - 4;
            SND.play('thud'); dustPuff(cas.x, cas.y, 16, [250, 220, 140], 260);
            animals.forEach(a => { if (a.state === 'wait' || a.state === 'walk') animalHop(a, 520); });
            frame.state = 'empty'; frame.L = 0; frame.lift = 0; frame.bake = 0;
          }
          frame.a = clamp((pT - 1.5) * 5, 0, 1);
        } else if (pT < 2.95) {
          frame.a = 1;
          if (!iron.active && !iron.done) { iron.active = true; iron.t = 0; iron.done = false; }
          iron.t += dt;
          if (iron.t >= 0.4 && !cas.stamp) {
            applyStamp(); SND.play('sizzle');
            for (let i = 0; i < 8; i++) addP({ type: 'smoke', x: cas.x + rand(-50, 50), y: cas.y - CHT + 30, vy: rand(-90, -40), vx: rand(-20, 20), life: rand(1, 1.6), size: rand(10, 18) });
          }
          if (iron.t > 1.2) { iron.active = false; iron.done = true; }
        } else {
          iron.active = false; iron.done = false;
          cas.state = 'eat'; cas.base = 0; cas.eaten = null; updateCastGrid();
          animals.forEach(a => { a.state = 'eat'; a.eatT = rand(0.4, 1.6); });
          setPhase('eat');
        }
        break;
      }
      case 'eat':
        if (Math.min(idle, pT) > 3) setHint('tap', cas.x + 60, cas.y - 120); else clearHint();
        animals.forEach(a => { if (a.state === 'wait') a.state = 'eat'; });
        if (cas.remain < 0.5 && pT > 1) {
          clearHint();
          setPhase('toShelf');
          cas.state = 'cheer';
          animals.forEach(a => { a.state = 'cheer'; a.cheerT = 1.6; });
          SND.play('yay');
        }
        break;
      case 'toShelf': {
        if (pT > 0.9 && cas.state === 'cheer') startCastellaFly();
        if (cas.state === 'fly') {
          const f = cas.fly;
          f.t += dt;
          if (f.t >= f.dur) {
            cas.state = 'gone';
            const item = { img: f.img, url: f.url, ready: true, aspect: f.img.width / f.img.height, glow: 1 };
            shelfItems.push(item);
            if (shelfItems.length > 48) shelfItems.shift();
            saveShelf();
            shelfWig = 1;
            SND.play('jingle');
            SND.playSfx2(0.55);
            const r = shelfSlot(shelfItems.length - 1, shelfItems.length);
            sparkBurst(r.cx, r.bottom - 20, 24, null, 300);
          }
        }
        if (cas.state === 'gone' && pT > 3.2) {
          setPhase('leave');
          animals.forEach(a => {
            a.state = 'walk';
            const b = BUSHES[a.def.bush];
            walkTo(a, b.x + rand(-20, 20), b.y - 4, an => { an.state = 'hidden'; BUSHES[an.def.bush].shake = 1; });
          });
          pour.from = { x: bowl.x, y: bowl.y, rot: 0, s: bowl.scale };
          bowl.air = true;
          if (sack.state === 'empty') sack.state = 'fade';
          if (jar.state === 'empty') jar.state = 'fade';
          if (whisk.state === 'ground') whisk.state = 'fadeGround';
        }
        break;
      }
      case 'leave': {
        const k = clamp(pT / 1.3, 0, 1), e = easeInOut(k);
        bowl.x = lerp(pour.from.x, bowl.home.x, e); bowl.y = lerp(pour.from.y, bowl.home.y, e) - Math.sin(Math.PI * k) * 90;
        bowl.scale = lerp(pour.from.s, 1, e);
        board.oy = lerp(0, 400, easeIn(k));
        if (k >= 1) { bowl.air = false; bowl.state = 'home'; board.show = false; }
        bowl.residue = Math.max(0, bowl.residue - dt * 0.15);
        bowl.fill = Math.max(0, bowl.fill - dt * 0.05);
        if (pT > 3.5 && animals.every(a => a.state === 'hidden')) {
          cycle++;
          setPhase('start');
        }
        break;
      }
      default: break;
    }
  }

  function eggsHelp(dt) {
    const resting = eggs.filter(e => e.state === 'rest');
    if (!resting.length) { clearHint(); return; }
    const w = Math.min(idle, pT);
    if (w > 3.5 && !anyEggBusy()) setHint('tap', resting[0].x, resting[0].y - EH * 0.55);
    else clearHint();
    if (w > 8 && !anyEggBusy()) {
      eggToBowl(resting[0], true);
      idle = 5;
    }
  }

  function startCastellaFly() {
    // 食べのこしを切りとる
    let gx0 = cas.gridW, gy0 = cas.gridH, gx1 = -1, gy1 = -1;
    for (let gy = 0; gy < cas.gridH; gy++) for (let gx = 0; gx < cas.gridW; gx++) {
      if (cas.alpha[gy * cas.gridW + gx] > 40) { gx0 = Math.min(gx0, gx); gy0 = Math.min(gy0, gy); gx1 = Math.max(gx1, gx); gy1 = Math.max(gy1, gy); }
    }
    if (gx1 < 0) { gx0 = 0; gy0 = 0; gx1 = cas.gridW - 1; gy1 = cas.gridH - 1; }
    const sx = CW / cas.gridW, sy = CHT / cas.gridH;
    const cx0 = Math.max(0, Math.floor(gx0 * sx) - 4), cy0 = Math.max(0, Math.floor(gy0 * sy) - 4);
    const cx1 = Math.min(CW, Math.ceil((gx1 + 1) * sx) + 4), cy1 = Math.min(CHT, Math.ceil((gy1 + 1) * sy) + 4);
    const cw = cx1 - cx0, ch = cy1 - cy0;
    const tw = Math.min(200, cw), th = Math.round((ch * tw) / cw);
    const tcv = document.createElement('canvas'); tcv.width = Math.max(1, Math.round(tw)); tcv.height = Math.max(1, th);
    tcv.getContext('2d').drawImage(cas.cv, cx0, cy0, cw, ch, 0, 0, tcv.width, tcv.height);
    let url = '';
    try { url = tcv.toDataURL('image/png'); } catch (e) { url = ''; }
    const n = shelfItems.length + 1;
    const r = shelfSlot(n - 1, n);
    const asp = cw / ch;
    let w = r.w, h = w / asp; if (h > r.h) { h = r.h; w = h * asp; }
    cas.fly = {
      img: tcv, url, t: 0, dur: 1.5,
      x0: cas.x - CW / 2 + cx0 + cw / 2, y0: cas.y - CHT + cy1, w0: cw, h0: ch,
      x1: r.cx, y1: r.bottom, w1: w, h1: h,
    };
    cas.state = 'fly';
    SND.play('whoosh');
  }
  function drawCastellaFly() {
    if (cas.state !== 'fly') return;
    const f = cas.fly, k = clamp(f.t / f.dur, 0, 1), e = easeInOut(k);
    const x = lerp(f.x0, f.x1, e), y = lerp(f.y0, f.y1, e) - Math.sin(Math.PI * k) * 260;
    const w = lerp(f.w0, f.w1, e), h = lerp(f.h0, f.h1, e);
    const c = ctx;
    c.save(); c.translate(x, y); c.rotate(Math.sin(k * Math.PI * 2) * 0.2);
    c.drawImage(f.img, -w / 2, -h, w, h);
    c.restore();
    if (Math.random() < 0.5) addP({ type: 'spark', x: x + rand(-20, 20), y: y - h / 2 + rand(-10, 10), life: 0.7, size: rand(6, 11), col: pick([[255, 236, 120], [255, 255, 255]]) });
  }
  function drawCastellaHop() {
    if (cas.state !== 'hop') return;
    const k = clamp((pT - 0.5) / 1.0, 0, 1), e = easeInOut(k);
    const s0 = (FRAME.x1 - FRAME.x0 - 16) / CW;
    const x = lerp(HEARTH.cx, BOARD.cx, e);
    const y = lerp(FRAME.plate, BOARD.front - 4, e) - Math.sin(Math.PI * k) * 260;
    const s = lerp(s0, 1, easeOut(k));
    const c = ctx;
    c.save(); c.translate(x, y); c.rotate(Math.sin(k * Math.PI) * -0.25); c.scale(s, s);
    c.drawImage(cas.cv, -CW / 2, -CHT);
    c.restore();
  }

  function updateWhiskMotion(dt, mult) {
    const pu = whisk.u, pv = whisk.v;
    whisk.u += (whisk.tu - whisk.u) * Math.min(1, 14 * dt);
    whisk.v += (whisk.tv - whisk.v) * Math.min(1, 14 * dt);
    const sp = surfaceParams(bowl.fill);
    const du = (whisk.u - pu) * sp.rx * 0.78, dv = (whisk.v - pv) * sp.ry * 0.78 * 2.6;
    const d = Math.hypot(du, dv);
    const pa = Math.atan2(pv, pu), na = Math.atan2(whisk.v, whisk.u);
    let da = na - pa; if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU;
    if (Math.hypot(whisk.u, whisk.v) > 0.15) bowl.swirl += da * 0.6;
    bowl.swirl += d * 0.002;
    mixDist += d * mult;
    bowl.mix = clamp(mixDist / 5200, 0, 1);
    bowl.fill = Math.max(bowl.fill, Math.min(0.86, 0.66 + bowl.mix * 0.2));
    whisk.batter = Math.min(1, whisk.batter + d * 0.002);
    const v = d / Math.max(dt, 0.001);
    SND.setLoop(SND.stirG, clamp(v / 2600, 0, 0.35), 900 + clamp(v, 0, 2000) * 0.6);
    if (v > 700 && Math.random() < dt * (v / 120)) {
      const tip = whiskLocalTip();
      const wx = bowl.x + tip.x, wy = bowl.y + tip.y;
      const ang = Math.atan2(dv, du) + rand(-0.6, 0.6);
      const sp2 = rand(260, 560);
      spawnDrop(wx, wy - 10, Math.cos(ang) * sp2 * 1.4, -rand(320, 620), mixC(liquidColor(), [255, 255, 255], 0.05), rand(6, 10));
    }
    if (d > 2 && Math.random() < dt * 4) SND.play('swish');
  }

  // ------------------------------------------------------------
  // 入力（タップとドラッグだけ）
  // ------------------------------------------------------------
  const pointers = new Map();
  function toWorld(ev) {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left - OX) / S, y: (ev.clientY - r.top - OY) / S };
  }
  function bowlDragging() { return [...pointers.values()].some(p => p.target === 'bowl'); }
  function hitBowl(x, y) {
    return ((x - bowl.x) / 300) ** 2 + ((y - (bowl.y + 100)) / 230) ** 2 < 1;
  }
  function onDown(ev) {
    ev.preventDefault();
    SND.unlock();
    idle = 0;
    const p = toWorld(ev);
    const ptr = { id: ev.pointerId, x: p.x, y: p.y, sx: p.x, sy: p.y, lx: p.x, ly: p.y, moved: 0, target: null, obj: null };
    pointers.set(ev.pointerId, ptr);
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* なくてもよい */ }

    // 1) 段階ごとの主役
    if (phase === 'deliverEggs' || phase === 'eggs') {
      let best = null, bd = 120;
      for (const e of eggs) {
        if (e.state !== 'rest') continue;
        const d = dist(p.x, p.y, e.x, e.y - EH * 0.5);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        ptr.target = 'egg'; ptr.obj = best; best.wob = 0.8; SND.play('tick');
        return;
      }
    }
    if (phase === 'ingredients') {
      for (const o of [sack, jar]) {
        if (o.state === 'rest' && Math.abs(p.x - o.x) < 115 && p.y > o.y - 230 && p.y < o.y + 40) { startIngPour(o); ptr.target = 'done'; return; }
      }
    }
    if (phase === 'mix') {
      ptr.target = 'stir'; whisk.auto = 0;
      setWhiskTarget(p.x, p.y);
      return;
    }
    if (phase === 'mixed' && hitBowl(p.x, p.y)) {
      ptr.target = 'bowl'; ptr.ox = bowl.x - p.x; ptr.oy = bowl.y - p.y; bowl.air = true;
      SND.play('hop');
      return;
    }
    if (phase === 'bake' && p.x > HEARTH.x0 - 30 && p.x < LX1 && p.y > 420 && p.y < 860 && !hitAnimal(p.x, p.y)) {
      addLog(); ptr.target = 'done'; return;
    }
    if (phase === 'eat' && cas.alpha) {
      const lm = castLocal(p.x, p.y);
      if (lm.x > -50 && lm.x < CW + 50 && lm.y > -60 && lm.y < CHT + 40) {
        const tgt = nearestCake(lm.x, lm.y, 110);
        if (tgt) {
          let near = null, nd = 1e9;
          for (const a of animals) { if (a.state !== 'eat') continue; const d = dist(a.x, a.y, p.x, p.y); if (d < nd) { nd = d; near = a; } }
          if (near) animalBite(near, tgt);
          else biteAt(tgt.x, tgt.y, 0, 1, 40);
          ptr.target = 'done';
          return;
        }
      }
    }
    // 2) いつでもさわれるもの
    const an = hitAnimal(p.x, p.y);
    if (an) { animalHop(an, 560); for (let i = 0; i < 2; i++) addP({ type: 'heart', x: an.x + rand(-20, 20), y: an.y - 150 * depthScale(an.y), vy: -80, life: 1.2, size: 15 }); ptr.target = 'done'; return; }
    for (const b of BUSHES) {
      if (dist(p.x, p.y, b.x, b.y - b.r * 0.4) < b.r) {
        b.shake = 1; SND.play('swish');
        const hiders = animals.filter(a => a.def.bush === BUSHES.indexOf(b) && (a.state === 'hidden' || a.state === 'peek'));
        if (hiders.length) {
          const a = pick(hiders);
          if (a.state === 'hidden') { a.state = 'peek'; a.peekT = 2.5; }
        } else {
          for (let i = 0; i < 4; i++) addP({ type: 'leaf', x: b.x + rand(-40, 40), y: b.y - b.r * 0.7, vx: rand(-60, 60), vy: rand(-160, -60), g: 300, life: 6, col: [110, 180, 80], rot: rand(0, TAU), landY: b.y + rand(10, 60), onLand: q => stainLeaf(q.x, q.y, q.rot, q.col) });
        }
        ptr.target = 'done'; return;
      }
    }
    for (const b of butterflies) if (dist(p.x, p.y, b.x, b.y) < 70) { b.flee = 1.5; sparkBurst(b.x, b.y, 8); SND.play('flower'); ptr.target = 'done'; return; }
    for (const s of sparrows) if (dist(p.x, p.y, s.x, s.y - 20) < 60 && s.state !== 'out') { s.state = 'out'; s.t = 0; s.sx = s.x; s.sy = s.y; SND.play('chirp'); ptr.target = 'done'; return; }
    if (bird.active && dist(p.x, p.y, bird.x, bird.y) < 150) { bird.spin = 1; SND.play('bird'); sparkBurst(bird.x, bird.y, 12); ptr.target = 'done'; return; }
    if (dist(p.x, p.y, 1010, 96) < 100) { sun.spin = 1; SND.play('sparkle'); sparkBurst(1010, 96, 16, [[255, 230, 100], [255, 255, 255]]); ptr.target = 'done'; return; }
    if (p.x > CUP.x0 && p.x < CUP.x1 && p.y > CUP.top - 40 && p.y < CUP.bottom) {
      shelfWig = 1; SND.play(shelfItems.length ? 'sparkle' : 'tick');
      sparkBurst(p.x, p.y, 8); ptr.target = 'done'; return;
    }
    if (phase !== 'bake' && p.x > HEARTH.x0 && p.x < HEARTH.x1 && p.y > HEARTH.top - 120 && p.y < HEARTH.bottom) {
      addLog(); ptr.target = 'done'; return;
    }
    // 3) なにもないところ → 花・きらきら
    if (p.y > HORIZON + 30) {
      addFlower(p.x, p.y); SND.play('flower');
      sparkBurst(p.x, p.y - 30, 5, [[255, 255, 255], [255, 220, 240]], 160);
    } else {
      sparkBurst(p.x, p.y, 10, [[255, 255, 255], [255, 240, 150]], 220); SND.play('sparkle');
    }
    ptr.target = 'done';
  }
  function hitAnimal(x, y) {
    for (const a of animals) {
      if (a.state === 'hidden' || a.state === 'peek') continue;
      const s = a.def.scale * depthScale(a.y);
      if (dist(x, y, a.x, a.y - 80 * s) < 95 * s) return a;
    }
    return null;
  }
  function setWhiskTarget(x, y) {
    const sp = surfaceParams(bowl.fill);
    let u = (x - bowl.x) / (sp.rx * 0.78 * 1.25);
    let v = (y - (bowl.y + sp.sy)) / (sp.ry * 0.78 * 2.2);
    const L = Math.hypot(u, v);
    if (L > 1) { u /= L; v /= L; }
    whisk.tu = u; whisk.tv = v;
  }
  function addLog() {
    hearth.boost = 1;
    SND.play('log');
    hearth.logs.push({ t: 0 });
    for (let i = 0; i < 16; i++) addP({ type: 'ember', x: HEARTH.cx + rand(-60, 60), y: HEARTH.bottom - 50, vx: rand(-90, 90), vy: rand(-360, -160), g: 120, life: rand(0.8, 1.6), size: rand(3, 7) });
    if (phase === 'bake') frame.extra = Math.min(0.25, frame.extra + 0.02);
  }
  function onMove(ev) {
    const ptr = pointers.get(ev.pointerId);
    if (!ptr) return;
    ev.preventDefault();
    idle = 0;
    const p = toWorld(ev);
    ptr.moved += dist(p.x, p.y, ptr.lx, ptr.ly);
    ptr.lx = p.x; ptr.ly = p.y; ptr.x = p.x; ptr.y = p.y;
    if (ptr.target === 'egg') {
      const e = ptr.obj;
      if (e.state === 'rest' && dist(p.x, p.y, ptr.sx, ptr.sy) > 18) { e.state = 'drag'; e.pid = ev.pointerId; SND.play('pop'); }
      if (e.state === 'drag') { e.dragX = p.x; e.dragY = p.y + EH * 0.5; }
    } else if (ptr.target === 'stir') {
      setWhiskTarget(p.x, p.y);
    } else if (ptr.target === 'bowl' && phase === 'mixed') {
      bowl.x = clamp(p.x + ptr.ox, 500, 1150);
      bowl.y = clamp(p.y + ptr.oy, 200, 560);
      bowl.rot = clamp((bowl.x - 760) / 320, 0, 1) * 0.8;
      if (bowl.x > 930 || (bowl.x > 860 && bowl.y < 420)) { ptr.target = 'done'; startPour(); }
    }
  }
  function onUp(ev) {
    const ptr = pointers.get(ev.pointerId);
    if (!ptr) return;
    ev.preventDefault();
    pointers.delete(ev.pointerId);
    if (ptr.target === 'egg') {
      const e = ptr.obj;
      if (e.state === 'rest') eggTapped(e);
      else if (e.state === 'drag') {
        e.pid = null; e.state = 'return'; e.t = 0; e.fx = e.x; e.fy = e.y; e.crack = Math.min(3, e.crack + 1); e.wob = 1; SND.play('crack');
      }
    } else if (ptr.target === 'bowl' && phase === 'mixed') {
      bowl.air = false;
      if (ptr.moved < 25 || bowl.x > 820) startPour();
    }
  }

  canvas.addEventListener('pointerdown', onDown, { passive: false });
  canvas.addEventListener('pointermove', onMove, { passive: false });
  canvas.addEventListener('pointerup', onUp, { passive: false });
  canvas.addEventListener('pointercancel', onUp, { passive: false });
  ['touchstart', 'touchmove', 'touchend'].forEach(n => document.addEventListener(n, e => { e.preventDefault(); }, { passive: false }));
  document.addEventListener('touchend', () => SND.unlock(), { passive: true });
  document.addEventListener('gesturestart', e => e.preventDefault());
  document.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  // ------------------------------------------------------------
  // 更新と描画
  // ------------------------------------------------------------
  let ambientT = 6;
  function update(dt) {
    T += dt;
    idle += dt;
    updatePhase(dt);
    updateBird(dt);
    for (const e of eggs) updateEgg(e, dt);
    updateShellsGlobs(dt);
    updateIng(sack, dt); updateIng(jar, dt);
    for (const a of animals) {
      updateAnimal(a, dt);
      if (a.state === 'peek' && a.peekT !== undefined) { a.peekT -= dt; if (a.peekT <= 0) { a.peekT = undefined; if (phase !== 'bake') a.state = 'hidden'; } }
    }
    updateParts(dt);
    updateLife(dt);
    fadeStains(dt);
    // ボウルのたれ
    for (const d of bowl.drips) if (d.len < d.max) d.len = Math.min(d.max, d.len + dt * 30 * (1 - d.len / d.max + 0.1));
    for (let i = bowl.ripples.length - 1; i >= 0; i--) { bowl.ripples[i].age += dt; if (bowl.ripples[i].age > 1.2) bowl.ripples.splice(i, 1); }
    // かまど
    hearth.boost = Math.max(0, hearth.boost - dt * 0.35);
    const fi = fireIntensity();
    SND.setLoop(SND.fireG, fi * 0.12);
    SND.updateMusic(phase, pT, frame.bake);
    hearth.crackleT -= dt;
    if (hearth.crackleT <= 0) { hearth.crackleT = rand(0.08, 0.5) / (fi * 1.5); if (SND.ac) SND.play('crackle'); }
    if (Math.random() < dt * fi * 4) addP({ type: 'ember', x: HEARTH.cx + rand(-50, 50), y: HEARTH.bottom - 60, vx: rand(-30, 30), vy: rand(-160, -80), life: rand(0.6, 1.2), size: rand(2, 4) });
    // あわだて器（終わったあと）
    if (whisk.state === 'out') {
      whisk.t += dt;
      if (whisk.t > 0.9) { whisk.state = 'ground'; SND.play('tick'); stainBlob(560, 832, 26, BATTER, 0.85); }
    } else if (whisk.state === 'ground') {
      if (Math.random() < dt * 0.5) stainBlob(562 + rand(-6, 6), 832 + rand(-4, 4), rand(8, 14), BATTER, 0.6);
    } else if (whisk.state === 'fadeGround') {
      whisk.a = Math.max(0, (whisk.a == null ? 1 : whisk.a) - dt);
      if (whisk.a <= 0) { whisk.state = 'none'; whisk.a = 1; }
    }
    // 棚
    shelfWig = Math.max(0, shelfWig - dt * 1.5);
    for (const it of shelfItems) it.glow = Math.max(0, it.glow - dt * 0.12);
    cas.wob = Math.max(0, cas.wob - dt * 3);
    // 殻はゆっくり土にかえる
    if (shells.length > 9) for (let i = 0; i < shells.length - 9; i++) shells[i].a = Math.max(0.25, shells[i].a - dt * 0.02);
    for (let i = flowers.length - 1; i >= 0; i--) {
      const f = flowers[i]; f.age += dt;
      if (f.die >= 0) { f.die += dt * 1.5; if (f.die >= 1) flowers.splice(i, 1); }
    }
    if (hint.kind) hint.t += dt;
    // 森の小鳥の声
    ambientT -= dt;
    if (ambientT <= 0) { ambientT = rand(7, 15); SND.play('chirp'); }
  }

  function render() {
    const c = ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(skyCv, 0, 0);
    setWorld(c);
    drawSun();
    for (const cl of clouds) drawCloud(cl);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(landCv, 0, 0);
    setWorld(c);
    c.drawImage(stainCv, 0, 0);
    // 地面
    drawNest();
    drawBirdShadow();
    for (const sh of shells) drawShellOnGround(sh);
    for (const cb of crumbs) drawCrumb(cb);
    drawParts('ground');
    // 奥行きでならべる
    const list = [];
    list.push({ y: CUP.bottom, f: drawCupboard });
    BUSHES.forEach((b, i) => list.push({ y: b.y, f: () => drawBush(b, i) }));
    if (!bowl.air) list.push({ y: bowl.y + BOWL.DEPTH * bowl.scale, f: drawBowl });
    for (const e of eggs) if (e.state !== 'fly' && e.state !== 'fall') list.push({ y: e.y, f: () => drawEgg(e) });
    for (const o of [sack, jar]) if (o.state === 'rest' || o.state === 'empty' || o.state === 'fade') list.push({ y: o.y, f: () => (o.kind === 'sack' ? drawSack(o) : drawJar(o)) });
    list.push({ y: HEARTH.bottom, f: drawHearth });
    if (board.show) list.push({ y: BOARD.bottom + board.oy, f: () => { drawBoard(); if (board.oy < 1) drawCastella(); } });
    for (const a of animals) list.push({ y: a.y, f: () => drawAnimal(a) });
    for (const s of sparrows) if (s.state !== 'in' && s.state !== 'out') list.push({ y: s.y, f: () => drawSparrow(s) });
    for (const f of flowers) list.push({ y: f.y, f: () => drawFlower(f) });
    if (whisk.state === 'ground' || whisk.state === 'fadeGround') list.push({ y: 836, f: () => drawWhiskShape(ctx, 560, 832, 400, 770, 1, whisk.a == null ? 1 : whisk.a) });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) it.f();
    // 空中
    if (whisk.state === 'out') {
      const f = whisk.from, k = easeInOut(clamp(whisk.t / 0.9, 0, 1));
      const lift = Math.sin(Math.PI * k) * 160;
      drawWhiskShape(ctx, lerp(f.tx, 560, k), lerp(f.ty, 832, k) - lift, lerp(f.hx, 400, k), lerp(f.hy, 770, k) - lift, 1);
    }
    for (const o of [sack, jar]) if (o.state === 'fall' || o.state === 'go' || o.state === 'pour' || o.state === 'back') { drawIngStream(o); if (o.kind === 'sack') drawSack(o); else drawJar(o); }
    if (bowl.air) drawBowl();
    if (phase === 'pouring' && pour.ribbon > 0) drawRibbon();
    for (const e of eggs) if (e.state === 'fly' || e.state === 'fall') drawEgg(e);
    for (const g of globs) drawGlob(g);
    for (const s of flyingShells) { c.save(); c.translate(s.x, s.y); c.rotate(s.rot); c.scale(s.s, s.s); drawShellHalf(c, s.half, 1); c.restore(); }
    drawCastellaHop();
    drawIron();
    drawCastellaFly();
    drawParts('air');
    for (const s of sparrows) if (s.state === 'in' || s.state === 'out') drawSparrow(s);
    for (const b of butterflies) drawButterfly(b);
    drawBird();
    drawHint();
  }
  function drawRibbon() {
    const c = ctx, lip = bowlLip();
    const ty = FRAME.plate - frame.L - FRAME.dep * 0.5;
    const tx = HEARTH.cx + 10;
    c.strokeStyle = rgb(BATTER); c.lineWidth = 30 + Math.sin(T * 10) * 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(lip.x - 6, lip.y + 4);
    c.bezierCurveTo(lip.x + 20, lip.y + 30, tx + Math.sin(T * 6) * 8, lerp(lip.y, ty, 0.5), tx, ty);
    c.stroke();
    c.strokeStyle = 'rgba(255,250,220,0.7)'; c.lineWidth = 7; c.stroke();
    c.fillStyle = rgb(BATTER); ell(c, tx, ty + 4, 46 + Math.sin(T * 12) * 6, 12); c.fill();
  }

  // ------------------------------------------------------------
  // ループ
  // ------------------------------------------------------------
  let last = performance.now();
  let errorCount = 0;
  function frameLoop(now) {
    let dt = (now - last) / 1000; last = now;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    try {
      const steps = Math.max(1, Math.round(speed));
      for (let i = 0; i < steps; i++) update(dt * (speed / steps));
      render();
    } catch (err) {
      errorCount++;
      if (errorCount < 5) console.error(err);
    }
    requestAnimationFrame(frameLoop);
  }
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  loadShelf();
  resize();
  requestAnimationFrame(frameLoop);

  // テスト用（画面には出ない）
  window.__q08 = {
    get phase() { return phase; },
    get cycle() { return cycle; },
    get shelf() { return shelfItems.length; },
    get remain() { return cas.remain; },
    get mix() { return bowl.mix; },
    get bake() { return frame.bake; },
    get errors() { return errorCount; },
    get music() { return SND.mAddMaster ? { bgm: SND.mBgmPhase.gain.value, bgmDuck: SND.mBgmDuck.gain.value, scene: SND.mScenePhase.gain.value, sfx1: SND.mSfx1Gain.gain.value, sfx2: SND.mSfx2Gain.gain.value, buf: Object.keys(SND.mBuf || {}), ctx: SND.ac ? SND.ac.state : null } : null; },
    setSpeed(v) { speed = v; },
    world(x, y) { const r = canvas.getBoundingClientRect(); return { x: r.left + OX + x * S, y: r.top + OY + y * S }; },
    eggPos() { return eggs.filter(e => e.state === 'rest').map(e => ({ x: e.x, y: e.y - EH * 0.5 })); },
    bowlPos() { return { x: bowl.x, y: bowl.y }; },
  };
})();
