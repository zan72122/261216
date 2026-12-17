'use strict';
// =====================================================================
//  Art : 絵（バスボム・花・貝・泡・かご・背景）を Canvas 2D で描く
// =====================================================================
window.Art = (function () {
  const A = {};
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hsl = (h, s, l, a) => a === undefined ? `hsl(${h},${s}%,${l}%)` : `hsla(${h},${s}%,${l}%,${a})`;

  function mk(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  // 決まった乱数（同じ絵をくり返し作れるように）
  function seeded(seed) {
    let s = (seed * 9301 + 49297) % 233280;
    return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }

  // ------------------------------------------------------------ バスボムの種類
  A.PALS = [
    { id: 'berry', base: '#ff9cc0', second: '#ffffff', dark: '#e0588c', specks: ['#ffffff', '#ff5d95', '#ffd5e4', '#d9437a'], trail: [342, 12, 45, 318], items: ['sakura', 'sakura', 'flower', 'pearl', 'sakura', 'heart'] },
    { id: 'ocean', base: '#7cc9f4', second: '#c4f5e9', dark: '#3a8fcf', specks: ['#ffffff', '#2f7fc4', '#d9f7ff', '#5fd6c8'], trail: [205, 175, 140, 240], items: ['scallop', 'spiral', 'pearl', 'scallop', 'star', 'spiral'] },
    { id: 'lemon', base: '#ffde5c', second: '#ffffff', dark: '#f0a422', specks: ['#ffffff', '#ff9d2e', '#fff3b0', '#f5c400'], trail: [52, 28, 95, 12], items: ['daisy', 'flower', 'daisy', 'flower', 'star'] },
    { id: 'lavender', base: '#bea2ff', second: '#ffc6ea', dark: '#8a63e8', specks: ['#ffffff', '#7d52e0', '#f0e2ff', '#ff8fd0'], trail: [272, 305, 335, 230], items: ['rose', 'flower', 'sakura', 'pearl', 'rose'] },
    { id: 'mint', base: '#93efc6', second: '#fff7ad', dark: '#3cc493', specks: ['#ffffff', '#33b889', '#e8fff5', '#ffe066'], trail: [152, 110, 70, 190], items: ['flower', 'daisy', 'scallop', 'spiral', 'flower'] },
    { id: 'rainbow', base: '#ffffff', second: '#ffffff', dark: '#b58cff', specks: ['#ffffff', '#ffd1e8', '#d1f0ff', '#fff2b8'], trail: null, items: ['star', 'flower', 'scallop', 'sakura', 'pearl', 'rose', 'heart'] },
  ];

  // ------------------------------------------------------------ バスボム
  A.bombSprite = function (pal, R, dpr, seed) {
    const pad = 2;
    const S = (R + pad) * 2;
    const c = mk(S * dpr, S * dpr);
    const g = c.getContext('2d');
    const rand = seeded(seed || 7);
    g.scale(dpr, dpr); g.translate(R + pad, R + pad);
    g.save();
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
    if (pal.id === 'rainbow') {
      const hues = [350, 28, 52, 140, 200, 270];
      const bw = (R * 2) / hues.length;
      g.save(); g.rotate(-0.5);
      hues.forEach((h, i) => {
        g.fillStyle = hsl(h, 88, 78);
        g.beginPath();
        const y0 = -R * 1.4 + i * bw * 1.4;
        g.moveTo(-R * 1.5, y0);
        for (let x = -R * 1.5; x <= R * 1.5; x += R * 0.1) g.lineTo(x, y0 + Math.sin(x / R * 3 + i) * R * 0.08);
        g.lineTo(R * 1.5, y0 + bw * 1.5); g.lineTo(-R * 1.5, y0 + bw * 1.5); g.closePath(); g.fill();
      });
      g.restore();
    } else {
      g.fillStyle = pal.base; g.fillRect(-R, -R, R * 2, R * 2);
      // うず模様
      g.strokeStyle = pal.second; g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        g.globalAlpha = 0.75 + rand() * 0.25;
        g.lineWidth = R * (0.16 + rand() * 0.14);
        g.beginPath();
        const y0 = (rand() - 0.5) * R * 1.4, ph = rand() * TAU, amp = R * (0.18 + rand() * 0.25);
        for (let x = -R * 1.2; x <= R * 1.2; x += R * 0.08) {
          const y = y0 + Math.sin(x / R * 2.6 + ph) * amp;
          if (x === -R * 1.2) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    // こなっぽい質感
    for (let i = 0; i < 420; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * R;
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(90,60,80,0.07)';
      g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.2, 1.2);
    }
    // 粒
    for (let i = 0; i < 46; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * R * 0.98;
      g.fillStyle = pal.specks[(rand() * pal.specks.length) | 0];
      g.globalAlpha = 0.55 + rand() * 0.45;
      g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, R * (0.018 + rand() * 0.035), 0, TAU); g.fill();
    }
    // 花びらのかけら
    const petalCols = pal.id === 'ocean' ? ['#fff4e6', '#ffd9c2'] : pal.id === 'lemon' ? ['#fff', '#ffb02e'] : ['#ff7fae', '#ffd1e3', '#ffe27a'];
    for (let i = 0; i < 5; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * R * 0.75;
      g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(rand() * TAU);
      g.fillStyle = petalCols[(rand() * petalCols.length) | 0]; g.globalAlpha = 0.9;
      g.beginPath(); g.ellipse(0, 0, R * 0.09, R * 0.05, 0, 0, TAU); g.fill();
      g.restore();
    }
    // ラメ
    for (let i = 0; i < 26; i++) {
      const a = rand() * TAU, r = Math.sqrt(rand()) * R * 0.95;
      g.fillStyle = rand() < 0.6 ? '#ffffff' : '#ffe9a8'; g.globalAlpha = 0.9;
      g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.6, 1.6);
    }
    g.globalAlpha = 1;
    g.restore();
    return c;
  };

  // バスボムの陰影（回転しない光）を描く： path はすでに作ってある前提
  A.bombShade = function (g, r, alpha) {
    const hg = g.createRadialGradient(-r * 0.38, -r * 0.42, r * 0.05, -r * 0.2, -r * 0.2, r * 1.1);
    hg.addColorStop(0, `rgba(255,255,255,${0.55 * alpha})`);
    hg.addColorStop(0.35, `rgba(255,255,255,${0.12 * alpha})`);
    hg.addColorStop(0.75, 'rgba(255,255,255,0)');
    hg.addColorStop(1, `rgba(70,40,70,${0.30 * alpha})`);
    g.fillStyle = hg; g.fill();
  };

  // ------------------------------------------------------------ 花・貝
  function petalPath(g, s) {
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-s * 0.48, -s * 0.28, -s * 0.52, -s * 0.86, -s * 0.13, -s * 0.98);
    g.lineTo(0, -s * 0.84);
    g.lineTo(s * 0.13, -s * 0.98);
    g.bezierCurveTo(s * 0.52, -s * 0.86, s * 0.48, -s * 0.28, 0, 0);
    g.closePath();
  }
  const ITEM_DRAW = {
    sakura(g, s, rand) {
      const h = 340 + rand() * 18;
      for (let k = 0; k < 5; k++) {
        g.save(); g.rotate(k * TAU / 5);
        const gr = g.createLinearGradient(0, 0, 0, -s);
        gr.addColorStop(0, hsl(h, 80, 72)); gr.addColorStop(1, hsl(h, 90, 92));
        g.fillStyle = gr; petalPath(g, s); g.fill();
        g.strokeStyle = hsl(h, 70, 70, 0.6); g.lineWidth = s * 0.03; g.stroke();
        g.restore();
      }
      g.fillStyle = hsl(345, 80, 62);
      g.beginPath(); g.arc(0, 0, s * 0.16, 0, TAU); g.fill();
      for (let k = 0; k < 7; k++) {
        const a = k / 7 * TAU;
        g.strokeStyle = hsl(340, 70, 55, 0.8); g.lineWidth = s * 0.03;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3); g.stroke();
        g.fillStyle = '#ffe36b'; g.beginPath(); g.arc(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3, s * 0.045, 0, TAU); g.fill();
      }
    },
    flower(g, s, rand) {
      const cols = [[48, 95, 70], [200, 85, 78], [290, 75, 80], [15, 95, 75], [160, 60, 72]];
      const c = cols[(rand() * cols.length) | 0];
      for (let k = 0; k < 5; k++) {
        const a = k * TAU / 5 - Math.PI / 2;
        const x = Math.cos(a) * s * 0.5, y = Math.sin(a) * s * 0.5;
        const gr = g.createRadialGradient(x * 0.4, y * 0.4, 0, x, y, s * 0.5);
        gr.addColorStop(0, hsl(c[0], c[1], c[2] - 8)); gr.addColorStop(1, hsl(c[0], c[1], Math.min(95, c[2] + 12)));
        g.fillStyle = gr;
        g.beginPath(); g.arc(x, y, s * 0.44, 0, TAU); g.fill();
        g.strokeStyle = hsl(c[0], c[1], c[2] - 15, 0.5); g.lineWidth = s * 0.03; g.stroke();
      }
      const cg = g.createRadialGradient(-s * 0.05, -s * 0.06, 0, 0, 0, s * 0.26);
      cg.addColorStop(0, '#fff3a0'); cg.addColorStop(1, '#f5a623');
      g.fillStyle = cg; g.beginPath(); g.arc(0, 0, s * 0.25, 0, TAU); g.fill();
      g.fillStyle = 'rgba(180,90,10,0.5)';
      for (let k = 0; k < 8; k++) { const a = rand() * TAU, r = rand() * s * 0.17; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, s * 0.025, 0, TAU); g.fill(); }
    },
    daisy(g, s, rand) {
      const n = 14;
      for (let k = 0; k < n; k++) {
        g.save(); g.rotate(k / n * TAU + rand() * 0.08);
        g.fillStyle = '#ffffff';
        g.beginPath(); g.ellipse(0, -s * 0.55, s * 0.13, s * 0.42, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(170,180,200,0.7)'; g.lineWidth = s * 0.025; g.stroke();
        g.restore();
      }
      const cg = g.createRadialGradient(-s * 0.06, -s * 0.08, 0, 0, 0, s * 0.3);
      cg.addColorStop(0, '#fff06a'); cg.addColorStop(1, '#f0a000');
      g.fillStyle = cg; g.beginPath(); g.arc(0, 0, s * 0.27, 0, TAU); g.fill();
    },
    rose(g, s, rand) {
      const h = rand() < 0.5 ? 345 : 330;
      // 葉
      g.fillStyle = '#7fcf8a';
      for (const a of [0.6, 2.4]) {
        g.save(); g.rotate(a);
        g.beginPath(); g.ellipse(s * 0.82, 0, s * 0.42, s * 0.2, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(60,140,80,0.6)'; g.lineWidth = s * 0.04;
        g.beginPath(); g.moveTo(s * 0.45, 0); g.lineTo(s * 1.15, 0); g.stroke();
        g.restore();
      }
      g.fillStyle = hsl(h, 80, 72);
      g.beginPath(); g.arc(0, 0, s * 0.8, 0, TAU); g.fill();
      for (let k = 0; k < 8; k++) {
        const t = k / 8;
        const r = s * (0.78 - t * 0.66);
        const a0 = k * 2.25;
        g.fillStyle = hsl(h, 85, 70 + t * 14);
        g.beginPath(); g.arc(0, 0, r, a0, a0 + Math.PI * 1.3); g.closePath(); g.fill();
        g.strokeStyle = hsl(h, 75, 52, 0.75); g.lineWidth = s * 0.05;
        g.beginPath(); g.arc(0, 0, r, a0, a0 + Math.PI * 1.15); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = s * 0.025;
        g.beginPath(); g.arc(0, 0, r - s * 0.04, a0 + 0.2, a0 + Math.PI * 0.8); g.stroke();
      }
      g.strokeStyle = hsl(h, 70, 50, 0.6); g.lineWidth = s * 0.04;
      g.beginPath(); g.arc(0, 0, s * 0.8, 0, TAU); g.stroke();
    },
    scallop(g, s, rand) {
      const hueBase = [18, 30, 345][(rand() * 3) | 0];
      g.save(); g.translate(0, s * 0.1);
      const gr = g.createRadialGradient(0, s * 0.7, s * 0.1, 0, s * 0.3, s * 1.2);
      gr.addColorStop(0, hsl(hueBase, 70, 72)); gr.addColorStop(1, hsl(hueBase + 10, 90, 92));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, s * 0.72);
      const n = 9;
      for (let k = 0; k <= n; k++) {
        const a = Math.PI * (1.12 + k / n * 0.76);
        const x = Math.cos(a) * s * 0.98, y = Math.sin(a) * s * 0.98 + s * 0.1;
        if (k === 0) g.lineTo(x, y);
        else {
          const ap = Math.PI * (1.12 + (k - 0.5) / n * 0.76);
          g.quadraticCurveTo(Math.cos(ap) * s * 1.1, Math.sin(ap) * s * 1.1 + s * 0.1, x, y);
        }
      }
      g.closePath(); g.fill();
      g.strokeStyle = hsl(hueBase, 50, 55, 0.6); g.lineWidth = s * 0.035;
      for (let k = 0; k <= n; k++) {
        const a = Math.PI * (1.12 + k / n * 0.76);
        g.beginPath(); g.moveTo(0, s * 0.7); g.lineTo(Math.cos(a) * s * 0.95, Math.sin(a) * s * 0.95 + s * 0.1); g.stroke();
      }
      // 耳
      g.fillStyle = hsl(hueBase, 70, 76);
      g.beginPath(); g.moveTo(-s * 0.32, s * 0.62); g.lineTo(s * 0.32, s * 0.62); g.lineTo(s * 0.22, s * 0.86); g.lineTo(-s * 0.22, s * 0.86); g.closePath(); g.fill();
      g.strokeStyle = hsl(hueBase, 50, 55, 0.6); g.stroke();
      g.restore();
    },
    spiral(g, s, rand) {
      const h = rand() < 0.5 ? 32 : 18;
      g.fillStyle = hsl(h, 60, 86);
      g.beginPath(); g.ellipse(0, 0, s * 0.95, s * 0.8, 0, 0, TAU); g.fill();
      g.lineCap = 'round';
      for (let k = 0; k < 2; k++) {
        g.strokeStyle = k === 0 ? hsl(h, 55, 62) : hsl(h, 70, 96);
        g.lineWidth = s * (k === 0 ? 0.14 : 0.05);
        g.beginPath();
        for (let a = 0; a < TAU * 2.6; a += 0.12) {
          const r = s * 0.85 * Math.exp(-a * 0.2);
          const x = Math.cos(a) * r * 1.05, y = Math.sin(a) * r * 0.88;
          if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
      g.fillStyle = hsl(h, 50, 55, 0.9);
      g.beginPath(); g.arc(0, 0, s * 0.08, 0, TAU); g.fill();
    },
    star(g, s, rand) {
      const h = [18, 8, 35, 330][(rand() * 4) | 0];
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * TAU - Math.PI / 2;
        const r = k % 2 === 0 ? s : s * 0.45;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.lineJoin = 'round'; g.lineWidth = s * 0.28; g.strokeStyle = hsl(h, 85, 66); g.stroke();
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, s);
      gr.addColorStop(0, hsl(h, 90, 76)); gr.addColorStop(1, hsl(h, 85, 64));
      g.fillStyle = gr; g.fill();
      g.fillStyle = hsl(h, 90, 88);
      for (let k = 0; k < 5; k++) {
        const a = k / 5 * TAU - Math.PI / 2;
        for (let j = 1; j <= 3; j++) { g.beginPath(); g.arc(Math.cos(a) * s * 0.22 * j, Math.sin(a) * s * 0.22 * j, s * 0.055, 0, TAU); g.fill(); }
      }
    },
    pearl(g, s) {
      const r = s * 0.62;
      const gr = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#f6eef2'); gr.addColorStop(0.85, '#e3d3e6'); gr.addColorStop(1, '#c8b8d6');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,200,230,0.35)'; g.beginPath(); g.arc(r * 0.25, r * 0.3, r * 0.45, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(-r * 0.35, -r * 0.38, r * 0.2, r * 0.13, -0.6, 0, TAU); g.fill();
    },
    heart(g, s, rand) {
      const h = [345, 330, 0][(rand() * 3) | 0];
      g.beginPath();
      g.moveTo(0, s * 0.75);
      g.bezierCurveTo(-s * 1.1, s * 0.0, -s * 0.6, -s * 0.95, 0, -s * 0.38);
      g.bezierCurveTo(s * 0.6, -s * 0.95, s * 1.1, s * 0.0, 0, s * 0.75);
      const gr = g.createRadialGradient(-s * 0.3, -s * 0.3, 0, 0, 0, s);
      gr.addColorStop(0, hsl(h, 95, 86)); gr.addColorStop(1, hsl(h, 85, 66));
      g.fillStyle = gr; g.fill();
      g.strokeStyle = hsl(h, 70, 58, 0.6); g.lineWidth = s * 0.05; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(-s * 0.35, -s * 0.3, s * 0.13, s * 0.08, -0.6, 0, TAU); g.fill();
    },
  };
  A.ITEM_SIZE = { sakura: 1.0, flower: 0.95, daisy: 1.0, rose: 0.95, scallop: 0.95, spiral: 0.85, star: 1.0, pearl: 0.6, heart: 0.75 };
  A.itemSprite = function (type, s, dpr, seed) {
    const S = s * 2.4;
    const c = mk(S * dpr, S * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr); g.translate(S / 2, S / 2);
    const rand = seeded(seed || 3);
    (ITEM_DRAW[type] || ITEM_DRAW.flower)(g, s, rand);
    c._half = S / 2;
    return c;
  };

  // ------------------------------------------------------------ 小物スプライト
  A.foamBall = function (dpr) {
    const R = 32, c = mk(R * 2 * dpr, R * 2 * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr);
    const gr = g.createRadialGradient(R * 0.7, R * 0.62, R * 0.05, R, R, R);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#fbfbfd'); gr.addColorStop(0.85, '#e4e9f1'); gr.addColorStop(1, 'rgba(205,214,228,0.9)');
    g.fillStyle = gr; g.beginPath(); g.arc(R, R, R - 0.5, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(180,190,210,0.5)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.ellipse(R * 0.62, R * 0.55, R * 0.16, R * 0.1, -0.6, 0, TAU); g.fill();
    return c;
  };
  A.softPuff = function (dpr) {
    const R = 64, c = mk(R * 2 * dpr, R * 2 * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr);
    const gr = g.createRadialGradient(R, R, 0, R, R, R);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, R * 2, R * 2);
    return c;
  };
  A.sparkle = function (dpr) {
    const R = 32, c = mk(R * 2 * dpr, R * 2 * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr); g.translate(R, R);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.6);
    gr.addColorStop(0, 'rgba(255,255,240,0.9)'); gr.addColorStop(1, 'rgba(255,255,240,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R * 0.6, 0, TAU); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU, r = k % 2 === 0 ? R : R * 0.16;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath(); g.fill();
    return c;
  };
  A.tinyBubble = function (dpr) {
    const R = 16, c = mk(R * 2 * dpr, R * 2 * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr); g.translate(R, R);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(0, 0, R - 1.5, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 2.2; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-R * 0.35, -R * 0.35, R * 0.22, 0, TAU); g.fill();
    return c;
  };
  A.airBubble = function (dpr) {
    const R = 48, c = mk(R * 2 * dpr, R * 2 * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr); g.translate(R, R);
    const body = g.createRadialGradient(0, 0, R * 0.55, 0, 0, R);
    body.addColorStop(0, 'rgba(255,255,255,0.04)'); body.addColorStop(0.8, 'rgba(255,255,255,0.18)'); body.addColorStop(1, 'rgba(255,255,255,0.55)');
    g.fillStyle = body; g.beginPath(); g.arc(0, 0, R - 1, 0, TAU); g.fill();
    // 虹色のふち
    const hues = [300, 200, 160, 60, 20, 330];
    g.lineWidth = R * 0.09;
    for (let k = 0; k < 24; k++) {
      const a0 = k / 24 * TAU, a1 = (k + 1) / 24 * TAU + 0.02;
      g.strokeStyle = hsl(hues[k % hues.length], 95, 70, 0.55);
      g.beginPath(); g.arc(0, 0, R * 0.9, a0, a1); g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, R - 1.5, 0, TAU); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath(); g.ellipse(-R * 0.4, -R * 0.42, R * 0.2, R * 0.12, -0.7, 0, TAU); g.fill();
    g.beginPath(); g.arc(R * 0.42, R * 0.4, R * 0.07, 0, TAU); g.fill();
    return c;
  };

  // ------------------------------------------------------------ 背景
  // L : layout
  A.drawBackground = function (g, L) {
    const { W, H } = L;
    // タイルの床
    g.fillStyle = '#e7f3f1'; g.fillRect(0, 0, W, H);
    const ts = Math.round(Math.min(W, H) * 0.085);
    const rand = seeded(11);
    for (let y = 0, j = 0; y < H + ts; y += ts, j++) {
      for (let x = 0, i = 0; x < W + ts; x += ts, i++) {
        let col;
        const k = (i * 7 + j * 3) % 11;
        if (k === 0) col = [355, 70, 93]; else if (k === 5) col = [190, 55, 90]; else col = [170, 30, 95 + rand() * 2];
        const gr = g.createLinearGradient(x, y, x + ts, y + ts);
        gr.addColorStop(0, hsl(col[0], col[1], Math.min(99, col[2] + 2)));
        gr.addColorStop(1, hsl(col[0], col[1], col[2] - 3));
        g.fillStyle = gr;
        g.fillRect(x + 1.5, y + 1.5, ts - 3, ts - 3);
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 3, y + 3, ts * 0.35, 2);
      }
    }
    g.strokeStyle = 'rgba(160,190,186,0.55)'; g.lineWidth = 2;
    for (let x = 0; x < W + ts; x += ts) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H + ts; y += ts) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    // 部屋の光（左上から）
    const lg = g.createRadialGradient(W * 0.1, H * 0.0, 0, W * 0.3, H * 0.3, Math.max(W, H) * 1.1);
    lg.addColorStop(0, 'rgba(255,250,235,0.35)'); lg.addColorStop(0.6, 'rgba(255,250,235,0)'); lg.addColorStop(1, 'rgba(40,70,80,0.18)');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);

    drawTowel(g, L);
    drawTub(g, L);
    drawBasketBack(g, L);
  };

  function drawTowel(g, L) {
    const t = L.towel; if (!t) return;
    g.save();
    g.translate(t.x, t.y); g.rotate(-0.08);
    g.fillStyle = 'rgba(40,60,70,0.16)';
    roundRect(g, 6, 10, t.w, t.h, 18); g.fill();
    const gr = g.createLinearGradient(0, 0, 0, t.h);
    gr.addColorStop(0, '#ffd3dd'); gr.addColorStop(1, '#f7b2c4');
    g.fillStyle = gr; roundRect(g, 0, 0, t.w, t.h, 18); g.fill();
    g.save(); roundRect(g, 0, 0, t.w, t.h, 18); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(0, t.h * 0.18, t.w, t.h * 0.07); g.fillRect(0, t.h * 0.3, t.w, t.h * 0.03);
    g.fillRect(0, t.h * 0.72, t.w, t.h * 0.07); g.fillRect(0, t.h * 0.84, t.w, t.h * 0.03);
    // 折り目
    g.fillStyle = 'rgba(200,110,140,0.18)'; g.fillRect(0, t.h * 0.48, t.w, t.h * 0.05);
    // パイルの質感
    const rand = seeded(5);
    for (let i = 0; i < 500; i++) { g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(190,90,120,0.10)'; g.fillRect(rand() * t.w, rand() * t.h, 2, 2); }
    g.restore();
    // あひる
    const dx = t.w * 0.58, dy = t.h * 0.42, s = t.h * 0.30;
    g.fillStyle = 'rgba(120,60,20,0.18)'; g.beginPath(); g.ellipse(dx + s * 0.2, dy + s * 0.55, s * 1.1, s * 0.45, 0, 0, TAU); g.fill();
    const bg = g.createRadialGradient(dx - s * 0.3, dy - s * 0.2, s * 0.1, dx, dy, s * 1.2);
    bg.addColorStop(0, '#fff4a0'); bg.addColorStop(1, '#ffc93c');
    g.fillStyle = bg; g.beginPath(); g.ellipse(dx, dy + s * 0.15, s * 1.05, s * 0.68, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(dx + s * 0.8, dy); g.quadraticCurveTo(dx + s * 1.35, dy - s * 0.35, dx + s * 1.2, dy + s * 0.25); g.fill();
    g.beginPath(); g.arc(dx - s * 0.55, dy - s * 0.45, s * 0.52, 0, TAU); g.fill();
    g.fillStyle = '#ff8a3d'; g.beginPath(); g.ellipse(dx - s * 1.08, dy - s * 0.38, s * 0.3, s * 0.15, 0.15, 0, TAU); g.fill();
    g.fillStyle = '#3b2a20'; g.beginPath(); g.arc(dx - s * 0.68, dy - s * 0.58, s * 0.07, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(dx - s * 0.7, dy - s * 0.61, s * 0.025, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,170,60,0.55)'; g.beginPath(); g.ellipse(dx + s * 0.15, dy + s * 0.05, s * 0.45, s * 0.25, -0.3, 0, TAU); g.fill();
    g.restore();
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  A.roundRect = roundRect;

  function drawTub(g, L) {
    const T = L.tub, ri = L.rimIn, wa = L.water;
    const { cx, cy, Rx, Ry, wallH } = T;
    const bRx = Rx * 0.9, bRy = Ry * 0.9, bcy = cy + wallH;
    // 床の影
    g.save();
    g.filter = 'blur(' + Math.round(Rx * 0.05) + 'px)';
    g.fillStyle = 'rgba(30,60,70,0.30)';
    g.beginPath(); g.ellipse(cx + Rx * 0.06, bcy + Ry * 0.06, bRx * 1.04, bRy * 1.0, 0, 0, TAU); g.fill();
    g.restore();
    g.filter = 'none';
    // 外がわの壁（手前に見える）
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, Rx, Ry, 0, Math.PI, 0, true);
    g.lineTo(cx + bRx, bcy);
    g.ellipse(cx, bcy, bRx, bRy, 0, 0, Math.PI, false);
    g.closePath();
    const wg = g.createLinearGradient(cx - Rx, 0, cx + Rx, 0);
    wg.addColorStop(0, '#9aa3a6'); wg.addColorStop(0.18, '#dfe4e4'); wg.addColorStop(0.32, '#c3cacb');
    wg.addColorStop(0.55, '#eef1f0'); wg.addColorStop(0.75, '#b5bdbf'); wg.addColorStop(0.92, '#cfd5d6'); wg.addColorStop(1, '#8e979a');
    g.fillStyle = wg; g.fill();
    g.clip();
    // 外壁の段（リブ）
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      const ey = cy + wallH * f, erx = Rx + (bRx - Rx) * f, ery = Ry + (bRy - Ry) * f;
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(cx, ey - 1.5, erx, ery, 0, 0.05, Math.PI - 0.05); g.stroke();
      g.strokeStyle = 'rgba(80,90,95,0.35)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(cx, ey + 1.5, erx, ery, 0, 0.05, Math.PI - 0.05); g.stroke();
    }
    // 亜鉛のまだら
    const rand = seeded(23);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,70,80,0.06)';
      const x = cx + (rand() * 2 - 1) * Rx, y = cy + rand() * (wallH + Ry);
      g.beginPath(); g.ellipse(x, y, 4 + rand() * 10, 3 + rand() * 6, rand() * 3, 0, TAU); g.fill();
    }
    g.restore();

    // 取っ手
    drawHandle(g, cx - Rx, cy, -1, Rx);
    drawHandle(g, cx + Rx, cy, 1, Rx);

    // ふち（まるめた縁）
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, Rx, Ry, 0, 0, TAU);
    g.ellipse(ri.cx, ri.cy, ri.ax, ri.ay, 0, 0, TAU, true);
    const rg = g.createLinearGradient(cx - Rx * 0.6, cy - Ry, cx + Rx * 0.6, cy + Ry);
    rg.addColorStop(0, '#f8fafa'); rg.addColorStop(0.45, '#d5dbdc'); rg.addColorStop(0.7, '#eef1f1'); rg.addColorStop(1, '#a9b2b5');
    g.fillStyle = rg; g.fill('evenodd');
    g.restore();
    // ふちのハイライトと影
    const rimW = Rx - ri.ax;
    g.lineWidth = Math.max(1.5, rimW * 0.22);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.beginPath(); g.ellipse(cx, cy - rimW * 0.12, Rx - rimW * 0.45, Ry - rimW * 0.42, 0, Math.PI * 1.05, Math.PI * 1.75); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.ellipse(cx, cy - rimW * 0.12, Rx - rimW * 0.45, Ry - rimW * 0.42, 0, Math.PI * 0.05, Math.PI * 0.95); g.stroke();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(90,100,105,0.55)';
    g.beginPath(); g.ellipse(cx, cy, Rx, Ry, 0, 0, TAU); g.stroke();

    // 内がわの壁（奥が見える）
    g.save();
    g.beginPath(); g.ellipse(ri.cx, ri.cy, ri.ax, ri.ay, 0, 0, TAU); g.clip();
    const ig = g.createLinearGradient(0, ri.cy - ri.ay, 0, wa.cy);
    ig.addColorStop(0, '#c9d0d2'); ig.addColorStop(0.5, '#b7bfc2'); ig.addColorStop(1, '#a3acaf');
    g.fillStyle = ig; g.fillRect(cx - Rx, cy - Ry, Rx * 2, Ry * 2);
    const sg = g.createLinearGradient(ri.cx - ri.ax, 0, ri.cx + ri.ax, 0);
    sg.addColorStop(0, 'rgba(60,70,80,0.28)'); sg.addColorStop(0.45, 'rgba(60,70,80,0.0)'); sg.addColorStop(1, 'rgba(255,255,255,0.18)');
    g.fillStyle = sg; g.fillRect(cx - Rx, cy - Ry, Rx * 2, Ry * 2);
    // 内壁の段
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      const ey = ri.cy + (wa.cy - ri.cy) * f, erx = ri.ax + (wa.ax - ri.ax) * f, ery = ri.ay + (wa.ay - ri.ay) * f;
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(cx, ey + 1.2, erx, ery, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
      g.strokeStyle = 'rgba(70,80,90,0.25)'; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(cx, ey - 1.2, erx, ery, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
    }
    // 水の下になる部分（WebGL が無いときの色）
    g.fillStyle = '#b9d6dc';
    g.beginPath(); g.ellipse(wa.cx, wa.cy, wa.ax, wa.ay, 0, 0, TAU); g.fill();
    // ふちの内側の影
    g.lineWidth = rimW * 0.5; g.strokeStyle = 'rgba(40,50,60,0.18)';
    g.beginPath(); g.ellipse(ri.cx, ri.cy, ri.ax - rimW * 0.15, ri.ay - rimW * 0.15, 0, Math.PI * 0.9, Math.PI * 2.1); g.stroke();
    g.restore();
  }

  function drawHandle(g, x, y, side, Rx) {
    const s = Rx * 0.075;
    g.save();
    g.translate(x, y); g.scale(side, 1);
    g.fillStyle = 'rgba(30,60,70,0.18)';
    g.beginPath(); g.ellipse(s * 1.4, s * 0.6, s * 1.1, s * 1.5, 0, 0, TAU); g.fill();
    const gr = g.createLinearGradient(0, -s, 0, s);
    gr.addColorStop(0, '#f2f4f4'); gr.addColorStop(1, '#9aa3a7');
    g.fillStyle = gr;
    roundRect(g, -s * 0.4, -s * 0.9, s * 1.1, s * 1.8, s * 0.3); g.fill();
    g.strokeStyle = '#8f989b'; g.lineWidth = s * 0.35;
    g.beginPath(); g.ellipse(s * 0.9, 0, s * 0.75, s * 1.05, 0, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = s * 0.12;
    g.beginPath(); g.ellipse(s * 0.9, -s * 0.05, s * 0.75, s * 1.05, 0, -Math.PI * 0.45, Math.PI * 0.1); g.stroke();
    g.restore();
  }

  // ------------------------------------------------------------ かご
  function wicker(g, x0, y0, w, h, rand) {
    // 編み目
    const rowH = Math.max(6, h / 9);
    for (let y = y0, j = 0; y < y0 + h + rowH; y += rowH, j++) {
      const off = (j % 2) * rowH * 0.9;
      for (let x = x0 - rowH * 2 + off; x < x0 + w + rowH * 2; x += rowH * 1.8) {
        const gr = g.createLinearGradient(x, y, x, y + rowH);
        gr.addColorStop(0, '#e9c48b'); gr.addColorStop(0.5, '#d4a565'); gr.addColorStop(1, '#a8743a');
        g.fillStyle = gr;
        g.beginPath(); g.ellipse(x + rowH * 0.9, y + rowH * 0.5, rowH * 0.95, rowH * 0.46, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(110,70,30,0.35)'; g.lineWidth = 1; g.stroke();
        g.fillStyle = 'rgba(255,240,210,0.35)';
        g.beginPath(); g.ellipse(x + rowH * 0.7, y + rowH * 0.32, rowH * 0.45, rowH * 0.1, 0, 0, TAU); g.fill();
      }
    }
  }
  function basketBodyPath(g, B) {
    const { x, oy, rx, ry, by, brx } = B;
    g.beginPath();
    g.moveTo(x - rx, oy);
    g.ellipse(x, oy, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(x + brx, by - ry * 0.4);
    g.ellipse(x, by - ry * 0.4, brx, ry * 0.75, 0, 0, Math.PI, false);
    g.closePath();
  }
  function drawBasketBack(g, L) {
    const B = L.basket;
    g.save();
    g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(30,60,70,0.28)';
    g.beginPath(); g.ellipse(B.x + B.rx * 0.12, B.by + B.ry * 0.1, B.brx * 1.15, B.ry * 0.9, 0, 0, TAU); g.fill();
    g.restore(); g.filter = 'none';
    // 奥のふち
    g.save();
    g.beginPath(); g.ellipse(B.x, B.oy, B.rx, B.ry, 0, 0, TAU); g.clip();
    wicker(g, B.x - B.rx, B.oy - B.ry, B.rx * 2, B.ry * 2, seeded(3));
    // 中（布）
    g.fillStyle = '#fff6f0';
    g.beginPath(); g.ellipse(B.x, B.oy + B.ry * 0.12, B.rx * 0.9, B.ry * 0.8, 0, 0, TAU); g.fill();
    g.save();
    g.beginPath(); g.ellipse(B.x, B.oy + B.ry * 0.12, B.rx * 0.9, B.ry * 0.8, 0, 0, TAU); g.clip();
    g.fillStyle = 'rgba(140,200,230,0.35)';
    const cs = B.rx * 0.16;
    for (let x = B.x - B.rx; x < B.x + B.rx; x += cs * 2) g.fillRect(x, B.oy - B.ry, cs, B.ry * 2);
    for (let y = B.oy - B.ry; y < B.oy + B.ry; y += cs * 2) g.fillRect(B.x - B.rx, y, B.rx * 2, cs);
    const ig = g.createRadialGradient(B.x, B.oy + B.ry * 0.4, B.rx * 0.2, B.x, B.oy, B.rx);
    ig.addColorStop(0, 'rgba(80,50,30,0)'); ig.addColorStop(1, 'rgba(80,50,30,0.35)');
    g.fillStyle = ig; g.fillRect(B.x - B.rx, B.oy - B.ry, B.rx * 2, B.ry * 2);
    g.restore();
    g.restore();
  }
  // かごの手前側（バスボムの上に重ねる）
  A.basketFront = function (L, dpr) {
    const B = L.basket;
    const x0 = B.x - B.rx - 6, y0 = B.oy - 6, w = B.rx * 2 + 12, h = B.by + B.ry * 0.6 - B.oy + 12;
    const c = mk(w * dpr, h * dpr), g = c.getContext('2d');
    g.scale(dpr, dpr); g.translate(-x0, -y0);
    g.save();
    basketBodyPath(g, B); g.clip();
    wicker(g, B.x - B.rx, B.oy, B.rx * 2, B.by - B.oy + B.ry, seeded(9));
    const sh = g.createLinearGradient(B.x - B.rx, 0, B.x + B.rx, 0);
    sh.addColorStop(0, 'rgba(80,45,15,0.35)'); sh.addColorStop(0.4, 'rgba(80,45,15,0)'); sh.addColorStop(1, 'rgba(80,45,15,0.30)');
    g.fillStyle = sh; g.fillRect(B.x - B.rx, B.oy, B.rx * 2, B.by);
    const vg = g.createLinearGradient(0, B.oy, 0, B.by + B.ry * 0.4);
    vg.addColorStop(0, 'rgba(80,45,15,0)'); vg.addColorStop(1, 'rgba(80,45,15,0.32)');
    g.fillStyle = vg; g.fillRect(B.x - B.rx, B.oy, B.rx * 2, B.by);
    g.restore();
    // 手前のふち（太い編みひも）
    g.lineCap = 'round';
    g.strokeStyle = '#b98246'; g.lineWidth = B.ry * 0.26;
    g.beginPath(); g.ellipse(B.x, B.oy, B.rx, B.ry, 0, 0.02, Math.PI - 0.02); g.stroke();
    g.strokeStyle = '#e8c48e'; g.lineWidth = B.ry * 0.12;
    g.beginPath(); g.ellipse(B.x, B.oy - B.ry * 0.03, B.rx, B.ry, 0, 0.1, Math.PI - 0.1); g.stroke();
    g.strokeStyle = 'rgba(120,75,30,0.5)'; g.lineWidth = 2;
    for (let k = 0; k < 18; k++) {
      const a = 0.1 + k / 18 * (Math.PI - 0.2);
      const px = B.x + Math.cos(a) * B.rx, py = B.oy + Math.sin(a) * B.ry;
      g.beginPath(); g.moveTo(px - 5, py - B.ry * 0.1); g.lineTo(px + 5, py + B.ry * 0.1); g.stroke();
    }
    return { canvas: c, x: x0, y: y0, w, h };
  };

  return A;
})();
