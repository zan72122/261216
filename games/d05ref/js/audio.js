'use strict';
// やさしい音（WebAudio で合成。最初のタップで初期化）
(function () {
  const D5 = window.D5;
  const { rng, clamp } = D5;

  const A = (D5.audio = {
    ctx: null,
    ready: false,
    bufs: {},
    voices: 0,
    lastPlay: {},
  });

  A.init = function () {
    if (A.ctx) {
      if (A.ctx.state !== 'running') A.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (A.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    const master = (A.master = ctx.createGain());
    master.gain.value = 0.55;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 9000;
    master.connect(soft);
    soft.connect(comp);
    comp.connect(ctx.destination);
    // BGM バス（Lyria 4 参照生成レイヤー。効果音＞BGM の階層で master の下に置く）
    A._bgmDuck = ctx.createGain();
    A._bgmDuck.gain.value = 1.0;
    A._bgmDuck.connect(master);
    bgmLoad('normal', 'audio/bgm_normal.mp3');
    bgmLoad('contemplation', 'audio/bgm_contemplation.mp3');
    // iOS の無音解除用の空バッファ
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
    A.build();
    A.startAmbient();
    A.ready = true;
    if (ctx.state !== 'running') ctx.resume();
  };

  function makeBuf(dur, fn) {
    const ctx = A.ctx, sr = ctx.sampleRate;
    const n = Math.max(1, Math.floor(dur * sr));
    const b = ctx.createBuffer(1, n, sr);
    const d = b.getChannelData(0);
    fn(d, sr, n);
    let mx = 0;
    for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(d[i]));
    if (mx > 0) for (let i = 0; i < n; i++) d[i] /= mx;
    return b;
  }

  // ざくっ：細かな氷の割れる音の集まり + 土の低い音
  function crunch(seed, dur, density, bright, thump) {
    return makeBuf(dur, (d, sr, n) => {
      const R = rng(seed);
      let t = 0;
      while (t < dur * 0.92) {
        const env = Math.exp(-t / (dur * 0.38));
        const amp = (0.25 + 0.75 * R()) * (0.3 + 0.7 * env);
        const len = Math.floor((0.0005 + R() * 0.0025) * sr);
        const st = Math.floor(t * sr);
        let prev = 0, lp = 0;
        const hp = bright * (0.7 + 0.3 * R());
        for (let k = 0; k < len && st + k < n; k++) {
          const x = R() * 2 - 1;
          const y = x - prev * hp;
          prev = x;
          lp += (y - lp) * 0.55;
          d[st + k] += lp * amp * Math.exp(-k / (len * 0.28));
        }
        t += -Math.log(1 - R() * 0.999) / (density * (0.25 + env));
      }
      if (thump) {
        for (let k = 0; k < n; k++) {
          const tt = k / sr;
          d[k] += Math.sin(2 * Math.PI * (70 + 40 * Math.exp(-tt * 30)) * tt) * Math.exp(-tt / 0.035) * thump;
        }
      }
    });
  }

  A.build = function () {
    const B = A.bufs;
    B.crunch = [];
    for (let i = 0; i < 6; i++) B.crunch.push(crunch(100 + i, 0.24 + i * 0.015, 260, 0.92, 0.5));
    B.crackle = [];
    for (let i = 0; i < 6; i++) B.crackle.push(crunch(200 + i, 0.1 + i * 0.01, 300, 0.97, 0));
    B.shari = [];
    for (let i = 0; i < 4; i++) B.shari.push(crunch(300 + i, 0.18, 520, 0.8, 0.25));
    B.tiny = [];
    for (let i = 0; i < 4; i++) B.tiny.push(crunch(400 + i, 0.06, 140, 0.98, 0));
    // ぺちゃ：湿った土
    B.wet = [];
    for (let v = 0; v < 3; v++)
      B.wet.push(makeBuf(0.16, (d, sr, n) => {
        const R = rng(500 + v);
        let lp = 0, bp1 = 0, bp2 = 0;
        for (let k = 0; k < n; k++) {
          const t = k / sr;
          const x = R() * 2 - 1;
          lp += (x - lp) * 0.18;
          const f = 380 + 900 * (t / 0.16);
          const w = (2 * Math.PI * f) / sr;
          bp1 += w * (lp - bp1 - bp2 * 0.3);
          bp2 += w * bp1;
          d[k] = (bp1 * 1.2 + lp * 0.4) * Math.exp(-t / 0.05) * (1 - Math.exp(-t / 0.004));
        }
      }));
    // ぴちゃん：水しぶき
    B.splash = makeBuf(0.3, (d, sr, n) => {
      const R = rng(600);
      let lp = 0;
      for (let k = 0; k < n; k++) {
        const t = k / sr;
        const x = R() * 2 - 1;
        lp += (x - lp) * 0.35;
        d[k] = lp * Math.exp(-t / 0.06) * 0.8;
      }
      for (let j = 0; j < 5; j++) {
        const st = 0.02 + R() * 0.2, f0 = 900 + R() * 900;
        for (let k = Math.floor(st * sr); k < n; k++) {
          const t = k / sr - st;
          if (t > 0.05) break;
          d[k] += Math.sin(2 * Math.PI * f0 * (1 + t * 14) * t) * Math.exp(-t / 0.015) * 0.35;
        }
      }
    });
    // ぽちゃん：しずく
    B.drip = [];
    for (let v = 0; v < 3; v++)
      B.drip.push(makeBuf(0.14, (d, sr, n) => {
        const f0 = 620 + v * 140;
        let ph = 0;
        for (let k = 0; k < n; k++) {
          const t = k / sr;
          const f = f0 * (1 + 1.6 * (1 - Math.exp(-t / 0.03)));
          ph += (2 * Math.PI * f) / sr;
          d[k] = Math.sin(ph) * Math.exp(-t / 0.035) * (1 - Math.exp(-t / 0.002));
        }
      }));
    // ぽこっ：芽が出る
    B.pop = makeBuf(0.35, (d, sr, n) => {
      let ph = 0, ph2 = 0;
      for (let k = 0; k < n; k++) {
        const t = k / sr;
        const f = 420 + 380 * (1 - Math.exp(-t / 0.04));
        ph += (2 * Math.PI * f) / sr;
        ph2 += (2 * Math.PI * f * 2.01) / sr;
        d[k] = (Math.sin(ph) + 0.25 * Math.sin(ph2)) * Math.exp(-t / 0.09) * (1 - Math.exp(-t / 0.004));
      }
    });
    // ちりん：鈴のようなきらめき
    B.bell = [];
    const notes = [1568, 1760, 2093, 2349, 2637];
    for (const f of notes)
      B.bell.push(makeBuf(1.6, (d, sr, n) => {
        for (let k = 0; k < n; k++) {
          const t = k / sr;
          d[k] = (Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.55) + 0.3 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t / 0.18) + 0.12 * Math.sin(2 * Math.PI * f * 5.4 * t) * Math.exp(-t / 0.07)) * (1 - Math.exp(-t / 0.003));
        }
      }));
    // ちゅん：すずめ
    B.bird = [];
    for (let v = 0; v < 3; v++)
      B.bird.push(makeBuf(0.5, (d, sr, n) => {
        const R = rng(700 + v);
        const chirps = 2 + Math.floor(R() * 2);
        let ph = 0;
        for (let c = 0; c < chirps; c++) {
          const st = c * (0.11 + R() * 0.05), len = 0.05 + R() * 0.03, f0 = 3600 + R() * 900;
          for (let k = Math.floor(st * sr); k < Math.min(n, Math.floor((st + len) * sr)); k++) {
            const t = (k / sr - st) / len;
            const f = f0 * (1 + 0.35 * Math.sin(t * Math.PI)) * (1 - 0.15 * t);
            ph += (2 * Math.PI * f) / sr;
            d[k] += Math.sin(ph) * Math.sin(t * Math.PI) * (0.8 + 0.2 * Math.sin(t * 60));
          }
        }
      }));
    // 風（ループ）
    B.wind = makeBuf(6, (d, sr, n) => {
      const R = rng(800);
      let b = 0, lp = 0;
      for (let k = 0; k < n; k++) {
        b = (b + (R() * 2 - 1) * 0.02) * 0.998;
        lp += (b - lp) * 0.05;
        d[k] = lp;
      }
      // つなぎ目をなめらかに
      const fade = Math.floor(sr * 0.5);
      for (let k = 0; k < fade; k++) {
        const t = k / fade;
        d[k] = d[k] * t + d[n - fade + k] * (1 - t);
      }
    });
  };

  A.play = function (buf, opt) {
    if (!A.ready || !buf) return;
    opt = opt || {};
    const ctx = A.ctx;
    if (A.voices > 14) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = opt.rate || 1;
    const g = ctx.createGain();
    g.gain.value = clamp(opt.gain == null ? 0.3 : opt.gain, 0, 0.8);
    let node = src;
    if (opt.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opt.lp;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    let out = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(opt.pan || 0, -0.8, 0.8);
      g.connect(p);
      out = p;
    }
    out.connect(A.master);
    A.voices++;
    src.onended = () => { A.voices--; };
    src.start(ctx.currentTime + (opt.delay || 0));
  };

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function throttle(name, gap) {
    const now = performance.now() / 1000;
    if (A.lastPlay[name] && now - A.lastPlay[name] < gap) return false;
    A.lastPlay[name] = now;
    return true;
  }

  // ---- 場面ごとの音 ----
  A.step = function (info, pan) {
    if (!A.ready) return;
    // 踏む・崩れるが dense な間は BGM を −4.4dB ダッキング（BIBLE）
    if (info.ice > 0.00002 || info.crushed > 0.1) bgmDenseDuck();
    if (info.ice > 0.00002) {
      A.play(pick(A.bufs.crackle), { gain: 0.22, rate: 1.4 + Math.random() * 0.3, pan, lp: 9000 });
      A.play(pick(A.bufs.crunch), { gain: 0.14, rate: 1.2, pan, lp: 6000, delay: 0.02 });
    } else if (info.splash > 0.00002) {
      A.play(A.bufs.splash, { gain: 0.22, rate: 0.9 + Math.random() * 0.2, pan, lp: 5000 });
    } else if (info.crushed > 0.02) {
      A.play(pick(A.bufs.crunch), { gain: clamp(0.18 + info.crushed * 0.9, 0.18, 0.42), rate: 0.85 + Math.random() * 0.25, pan, lp: 7000 });
    } else if (info.pressed > 0.0005) {
      A.play(pick(A.bufs.shari), { gain: 0.2, rate: 0.95 + Math.random() * 0.2, pan, lp: 6500 });
    } else if (info.wet > 0.4) {
      A.play(pick(A.bufs.wet), { gain: 0.22, rate: 0.9 + Math.random() * 0.25, pan, lp: 3000 });
    } else {
      A.play(pick(A.bufs.shari), { gain: 0.12, rate: 1.1 + Math.random() * 0.2, pan, lp: 6000 });
    }
  };
  A.collapse = function (ev, pan) {
    if (!A.ready || ev.gen === 0) return;
    if (!throttle('collapse', 0.055)) return;
    bgmDenseDuck();
    A.play(pick(A.bufs.crackle), { gain: clamp(ev.lost * 3.2, 0.04, 0.16), rate: 0.9 + Math.random() * 0.4, pan, lp: 8000, delay: Math.random() * 0.02 });
  };
  A.drip = function (pan) {
    if (!A.ready || !throttle('drip', 0.9)) return;
    A.play(pick(A.bufs.drip), { gain: 0.09, rate: 0.9 + Math.random() * 0.3, pan, lp: 4000 });
  };
  A.pop = function (pan) {
    if (!A.ready) return;
    A.play(A.bufs.pop, { gain: 0.2, rate: 0.95 + Math.random() * 0.15, pan });
  };
  A.twinkle = function (pan) {
    if (!A.ready || !throttle('twinkle', 2.5)) return;
    A.play(pick(A.bufs.bell), { gain: 0.035, pan, lp: 6000 });
  };
  A.regrow = function (pan) {
    if (!A.ready || !throttle('regrow', 2.2)) return;
    A.play(pick(A.bufs.tiny), { gain: 0.05, rate: 1.2 + Math.random() * 0.4, pan, lp: 7000 });
  };
  A.bird = function () {
    if (!A.ready) return;
    A.play(pick(A.bufs.bird), { gain: 0.035, pan: Math.random() * 1.4 - 0.7, rate: 0.9 + Math.random() * 0.2, lp: 7000 });
  };
  A.rustle = function (pan) {
    if (!A.ready || !throttle('rustle', 1)) return;
    A.play(pick(A.bufs.tiny), { gain: 0.03, rate: 0.6, pan, lp: 2500 });
  };
  // 朝日：あたたかい和音と鈴の上昇
  A.sunrise = function () {
    if (!A.ready) return;
    bgmTempDuck(0.56, 0.3, 7.0, 2.0); // 朝日の間は BGM を −5dB、朝日パッド＋ベル上昇を山として聞かせる（BIBLE）
    const ctx = A.ctx, t0 = ctx.currentTime + 0.05;
    const pad = ctx.createGain();
    pad.gain.setValueAtTime(0, t0);
    pad.gain.linearRampToValueAtTime(0.06, t0 + 2.5);
    pad.gain.linearRampToValueAtTime(0.0, t0 + 8);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    pad.connect(lp);
    lp.connect(A.master);
    for (const f of [261.6, 329.6, 392.0, 523.3]) {
      for (const det of [-3, 3]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(pad);
        o.start(t0);
        o.stop(t0 + 8.2);
      }
    }
    const seq = [0, 1, 2, 4];
    seq.forEach((ni, i) => A.play(A.bufs.bell[ni], { gain: 0.05, delay: 1.2 + i * 0.45, pan: -0.3 + i * 0.2 }));
  };
  A.startAmbient = function () {
    const ctx = A.ctx;
    const src = ctx.createBufferSource();
    src.buffer = A.bufs.wind;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    const g = (A.windGain = ctx.createGain());
    g.gain.value = 0.05;
    src.connect(lp);
    lp.connect(g);
    g.connect(A.master);
    src.start();
  };
  A.setWind = function (v) {
    if (!A.ready) return;
    A.windGain.gain.setTargetAtTime(0.03 + v * 0.05, A.ctx.currentTime, 0.8);
  };
  A.suspend = function () { if (A.ctx && A.ctx.state === 'running') A.ctx.suspend(); };
  A.resume = function () { if (A.ctx && A.ctx.state !== 'running') A.ctx.resume(); };

  // ---- Lyria 4 参照生成 BGM（追加レイヤー。既存の合成音は変更しない） ----
  // 通常曲（Gentle Toybox／84 BPM）と眺める曲（Lullaby Journey／60 BPM）の2曲を
  // クロスフェードで切り替える。場面定義は BIBLE.md：無操作が続く時間が「眺める」。
  // 音量階層は効果音＞BGM。通常バスは現行 Lyria 配置の BGM_BASE 0.126 を上限目安とし、
  // 眺める場面は一段静かにする。朝日は −5dB、踏む・崩れるが dense な間は −4.4dB、
  // 雲の間は少し沈めるダッキングをかける。
  const BGM = {
    bufs: {}, started: {}, mode: 'normal', gains: {}, temp: [], cloudEntry: null,
    base: { normal: 0.126, contemplation: 0.09 },
    loop: { normal: [7.0, 98.5], contemplation: [11.0, 78.5] }, // mp3 デコード波形の実測で選んだ静かな窓
    lastCheck: 0, lastDense: -10,
  };
  function bgmLoad(name, url) {
    fetch(url).then((r) => r.arrayBuffer()).then((ab) => A.ctx.decodeAudioData(ab))
      .then((b) => { BGM.bufs[name] = b; bgmStart(name); }).catch(() => {});
  }
  function bgmStart(name) {
    if (BGM.started[name] || !BGM.bufs[name] || !A.ctx || !A._bgmDuck) return;
    BGM.started[name] = true;
    const ctx = A.ctx;
    const s = ctx.createBufferSource();
    s.buffer = BGM.bufs[name];
    s.loop = true;
    s.loopStart = BGM.loop[name][0];
    s.loopEnd = BGM.loop[name][1];
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    s.connect(g); g.connect(A._bgmDuck);
    s.start();
    BGM.gains[name] = g;
    if (name === BGM.mode) {
      const t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(BGM.base[name], t + 1.8);
    }
  }
  function bgmSetMode(mode, fadeSec) {
    if (BGM.mode === mode) return;
    BGM.mode = mode;
    if (!A.ctx) return;
    const t = A.ctx.currentTime, f = fadeSec || 2.5;
    for (const name of ['normal', 'contemplation']) {
      const g = BGM.gains[name];
      if (!g) continue;
      const target = name === mode ? BGM.base[name] : 0.0001;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(target, t + f);
    }
  }
  function bgmApplyDuck(rampSec) {
    if (!A._bgmDuck || !A.ctx) return;
    const t = A.ctx.currentTime;
    let target = 1.0;
    for (let i = BGM.temp.length - 1; i >= 0; i--) {
      if (BGM.temp[i].until <= t) BGM.temp.splice(i, 1);
      else target = Math.min(target, BGM.temp[i].level);
    }
    A._bgmDuck.gain.cancelScheduledValues(t);
    A._bgmDuck.gain.setValueAtTime(Math.max(0.0001, A._bgmDuck.gain.value), t);
    A._bgmDuck.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), t + Math.max(0.01, rampSec || 0.15));
  }
  function bgmTempDuck(level, attack, holdSec, release) {
    if (!A.ctx || !A._bgmDuck) return;
    const e = { level, until: A.ctx.currentTime + holdSec, release: release || 0.8 };
    BGM.temp.push(e);
    bgmApplyDuck(attack);
    setTimeout(() => bgmApplyDuck(e.release), holdSec * 1000 + 40);
  }
  function bgmDenseDuck() {
    if (!A.ctx) return;
    const t = A.ctx.currentTime;
    if (t - BGM.lastDense < 0.3) return;
    BGM.lastDense = t;
    bgmTempDuck(0.6, 0.03, 0.5, 0.7);
  }
  // main.js の更新ループから毎フレーム呼ばれる場面レポーター（内部で 0.5 秒に間引き）
  A.bgmScene = function (idleSec, cloud) {
    if (!A.ctx) return;
    const t = A.ctx.currentTime;
    if (t - BGM.lastCheck < 0.5) return;
    BGM.lastCheck = t;
    // 雲の間は BGM を少し沈める（持続エントリで管理。BIBLE）
    if (cloud > 0.3) {
      if (!BGM.cloudEntry) { BGM.cloudEntry = { level: 0.8, until: Infinity, release: 1.2 }; BGM.temp.push(BGM.cloudEntry); bgmApplyDuck(1.2); }
    } else if (BGM.cloudEntry) {
      const ci = BGM.temp.indexOf(BGM.cloudEntry); if (ci >= 0) BGM.temp.splice(ci, 1);
      BGM.cloudEntry = null; bgmApplyDuck(1.2);
    }
    if (BGM.mode === 'normal' && idleSec >= 20) bgmSetMode('contemplation', 2.5);
    else if (BGM.mode === 'contemplation' && idleSec < 2) bgmSetMode('normal', 1.5);
    // ダックの自己回復：期限切れエントリの掃除と目標値への再ランプを定期的に行い、
    // setTimeout 側の回復が音声時計の進み方とずれて早発しても固着しないようにする
    if (BGM.temp.length || (A._bgmDuck && Math.abs(A._bgmDuck.gain.value - 1) > 0.01)) bgmApplyDuck(0.4);
  };
  // 検証用：現在の BGM 状態を返す
  A.bgmDebug = function () {
    const o = { mode: BGM.mode, loaded: {}, started: {}, gains: {} };
    for (const name of ['normal', 'contemplation']) {
      o.loaded[name] = !!BGM.bufs[name];
      o.started[name] = !!BGM.started[name];
      o.gains[name] = BGM.gains[name] ? +BGM.gains[name].gain.value.toFixed(4) : null;
    }
    o.duck = A._bgmDuck ? +A._bgmDuck.gain.value.toFixed(3) : null;
    return o;
  };
})();
