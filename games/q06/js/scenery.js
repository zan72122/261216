'use strict';
(function (Q) {
  const TAU = Q.TAU;
  const SC = Q.scenery = {};

  function rockPath(g, x, y, r, rng, sx, sy) {
    const n = 13;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rng() * 0.2;
      const rr = r * (0.8 + 0.32 * rng());
      pts.push([x + Math.cos(a) * rr * sx, y + Math.sin(a) * rr * sy]);
    }
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = pts[i % n], q = pts[(i + 1) % n];
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(p[0], p[1], mx, my);
    }
    g.closePath();
  }

  const ROCK_TONES = [
    ['#b3a998', '#857c6e', '#4f4840'],
    ['#a9a39a', '#7b766e', '#48443f'],
    ['#b8a58c', '#8a785f', '#544736'],
    ['#9fa3a0', '#737874', '#424644']
  ];

  function drawRock(g, x, y, r, seed, u) {
    const rng = Q.mulberry(seed);
    const sx = 1.12 + rng() * 0.2, sy = 0.88 + rng() * 0.12;
    const tone = ROCK_TONES[Math.floor(rng() * ROCK_TONES.length)];
    // drop shadow (into water)
    g.save(); g.translate(5 * u, 9 * u);
    rockPath(g, x, y, r, Q.mulberry(seed), sx, sy);
    g.fillStyle = 'rgba(15,45,55,0.35)'; g.fill();
    g.restore();
    rockPath(g, x, y, r, Q.mulberry(seed), sx, sy);
    const rg = g.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.08, x, y, r * 1.25);
    rg.addColorStop(0, tone[0]); rg.addColorStop(0.55, tone[1]); rg.addColorStop(1, tone[2]);
    g.fillStyle = rg; g.fill();
    g.save(); g.clip();
    // speckles / lichen
    for (let i = 0; i < r * 0.9; i++) {
      const a = rng() * TAU, d = Math.sqrt(rng()) * r;
      const px = x + Math.cos(a) * d * sx, py = y + Math.sin(a) * d * sy;
      const t = rng();
      g.fillStyle = t < 0.4 ? 'rgba(255,255,245,0.16)' : (t < 0.75 ? 'rgba(30,25,20,0.16)' : 'rgba(220,190,120,0.2)');
      g.beginPath(); g.arc(px, py, (0.8 + rng() * 2.4) * u, 0, TAU); g.fill();
    }
    // pink coralline + green algae patches along the lower side
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * (0.15 + rng() * 0.7), d = r * (0.55 + rng() * 0.4);
      const px = x + Math.cos(a) * d * sx, py = y + Math.sin(a) * d * sy;
      const pr = r * (0.18 + rng() * 0.22);
      const prg = g.createRadialGradient(px, py, 1, px, py, pr);
      const col = rng() < 0.55 ? '232,140,160' : '110,170,90';
      prg.addColorStop(0, 'rgba(' + col + ',0.55)'); prg.addColorStop(1, 'rgba(' + col + ',0)');
      g.fillStyle = prg; g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
    // crack lines
    g.strokeStyle = 'rgba(40,34,28,0.28)'; g.lineWidth = 1.6 * u; g.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const a = rng() * TAU;
      const px = x + Math.cos(a) * r * 0.3, py = y + Math.sin(a) * r * 0.3;
      g.beginPath(); g.moveTo(px, py);
      g.quadraticCurveTo(px + (rng() - 0.5) * r * 0.6, py + (rng() - 0.5) * r * 0.6, px + (rng() - 0.5) * r, py + (rng() - 0.5) * r * 0.8);
      g.stroke();
    }
    // wet highlight
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.beginPath(); g.ellipse(x - r * 0.35 * sx, y - r * 0.45 * sy, r * 0.35, r * 0.14, -0.5, 0, TAU); g.fill();
    g.restore();
    rockPath(g, x, y, r, Q.mulberry(seed), sx, sy);
    g.strokeStyle = 'rgba(35,30,26,0.45)'; g.lineWidth = 2 * u; g.stroke();
    return rng;
  }

  function barnacles(g, x, y, n, u, rng) {
    for (let i = 0; i < n; i++) {
      const px = x + (rng() - 0.5) * 34 * u, py = y + (rng() - 0.5) * 22 * u, r = (3 + rng() * 3.5) * u;
      g.fillStyle = '#e8e2d6';
      g.beginPath(); g.arc(px, py, r, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(90,80,70,0.6)'; g.lineWidth = 1.2 * u; g.stroke();
      g.fillStyle = '#7d7266';
      g.beginPath(); g.ellipse(px, py, r * 0.35, r * 0.22, rng(), 0, TAU); g.fill();
    }
  }
  function limpet(g, x, y, r, u, rng) {
    const rg = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    rg.addColorStop(0, '#f4e8d6'); rg.addColorStop(1, '#a8906e');
    g.fillStyle = rg; g.beginPath(); g.ellipse(x, y, r, r * 0.82, rng(), 0, TAU); g.fill();
    g.strokeStyle = 'rgba(110,80,50,0.55)'; g.lineWidth = 1 * u;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.8); g.stroke();
    }
    g.beginPath(); g.ellipse(x, y, r, r * 0.82, 0, 0, TAU); g.stroke();
  }

  // points along the (grown) pool edge, evenly spaced by distance
  function ringPts(grow, spacing) {
    const out = [];
    let last = null, first = null;
    for (let i = 0; i <= 2000; i++) {
      const a = i / 2000 * TAU;
      const p = Q.boundaryPt(a, grow);
      if (!last || Q.dist(p[0], p[1], last[0], last[1]) >= spacing) {
        if (first && Q.dist(p[0], p[1], first[0], first[1]) < spacing * 0.6) break;
        last = [p[0], p[1], a];
        if (!first) first = last;
        out.push(last);
      }
    }
    return out;
  }

  SC.build = function () {
    const L = Q.L, u = L.u, W = L.W, H = L.H;
    const c = Q.makeCanvas(W * L.dpr, H * L.dpr);
    const g = c.getContext('2d');
    g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    const rng = Q.mulberry(4242);

    // base fill of rock outside pool, then cut out pool / sea gap / beach
    g.fillStyle = '#5a534a';
    g.fillRect(-20, -20, W + 40, H + 40);
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    const steps = 120;
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const p = Q.boundaryPt(i / steps * TAU, 12 * u);
      if (i === 0) g.moveTo(p[0], p[1]); else g.lineTo(p[0], p[1]);
    }
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(L.gapX0 - 10 * u, -30);
    g.bezierCurveTo(L.gapX0 + 10 * u, L.ptop * 0.6, L.gapX0 - 30 * u, L.ptop + 30 * u, L.gapX0 - 60 * u, L.ptop + 60 * u);
    g.lineTo(L.gapX1 + 60 * u, L.ptop + 60 * u);
    g.bezierCurveTo(L.gapX1 + 30 * u, L.ptop + 30 * u, L.gapX1 - 10 * u, L.ptop * 0.6, L.gapX1 + 10 * u, -30);
    g.closePath(); g.fill();
    g.fillRect(W * 0.13, L.pcy, W * 0.74, H);
    g.globalCompositeOperation = 'source-over';

    SC.rocks = [];
    const skip = function (x, y) {
      if (y < L.pcy && x > L.gapX0 + 4 * u && x < L.gapX1 - 4 * u) return true;
      if (y > L.pcy + L.pry * 0.45 && Math.abs(x - L.pcx) < L.prx * 0.78) return true;
      return false;
    };
    // far ring (fills the screen edges), then outer ring – spaced evenly along the edge
    ringPts(165 * u, 120 * u).forEach(function (p) {
      if (skip(p[0], p[1])) return;
      SC.rocks.push({ x: p[0], y: p[1], r: (95 + rng() * 40) * u, seed: Q.randi(1, 1e9) });
    });
    ringPts(78 * u, 88 * u).forEach(function (p) {
      if (skip(p[0], p[1])) return;
      SC.rocks.push({ x: p[0], y: p[1], r: (72 + rng() * 40) * u, seed: Q.randi(1, 1e9) });
    });
    // gap side rocks
    SC.rocks.push({ x: L.gapX0 - 40 * u, y: 10 * u, r: 70 * u, seed: 11 });
    SC.rocks.push({ x: L.gapX1 + 40 * u, y: 14 * u, r: 74 * u, seed: 12 });
    // corner clusters at the beach
    SC.rocks.push({ x: 20 * u, y: L.shoreY + 30 * u, r: 95 * u, seed: 31 });
    SC.rocks.push({ x: W - 20 * u, y: L.shoreY + 34 * u, r: 98 * u, seed: 32 });
    SC.rocks.push({ x: 40 * u, y: H - 10 * u, r: 80 * u, seed: 33 });
    SC.rocks.push({ x: W - 50 * u, y: H - 8 * u, r: 82 * u, seed: 34 });
    // columns along both ends of the beach, so the beach edge is rocky, not straight
    for (let y = L.shoreY - 20 * u, k = 0; y < H + 60 * u; y += 70 * u, k++) {
      SC.rocks.push({ x: W * 0.115 - (k % 2) * 18 * u, y: y, r: (62 + (k % 3) * 8) * u, seed: 70 + k });
      SC.rocks.push({ x: W * 0.885 + (k % 2) * 18 * u, y: y + 20 * u, r: (64 + (k % 2) * 10) * u, seed: 90 + k });
    }
    // inner ring
    const inner = [];
    ringPts(26 * u, 62 * u).forEach(function (p) {
      if (skip(p[0], p[1])) return;
      inner.push({ x: p[0], y: p[1], r: (40 + rng() * 26) * u, seed: Q.randi(1, 1e9), a: p[2] });
    });
    // gap edge rocks
    inner.push({ x: L.gapX0 - 8 * u, y: L.ptop - 22 * u, r: 44 * u, seed: 51 });
    inner.push({ x: L.gapX1 + 8 * u, y: L.ptop - 20 * u, r: 46 * u, seed: 52 });
    // bottom-corner inner rocks
    inner.push({ x: W * 0.115, y: L.shoreY - 8 * u, r: 52 * u, seed: 61 });
    inner.push({ x: W * 0.885, y: L.shoreY - 6 * u, r: 54 * u, seed: 62 });

    SC.rocks.forEach(function (r) { drawRock(g, r.x, r.y, r.r, r.seed, u); });
    inner.forEach(function (r) {
      const rr = drawRock(g, r.x, r.y, r.r, r.seed, u);
      if (rr() < 0.4) barnacles(g, r.x + (rr() - 0.5) * r.r * 0.6, r.y - r.r * 0.3, 4 + Math.floor(rr() * 5), u, rr);
      if (rr() < 0.25) limpet(g, r.x + (rr() - 0.5) * r.r * 0.6, r.y + (rr() - 0.5) * r.r * 0.4, (6 + rr() * 4) * u, u, rr);
    });
    SC.inner = inner;
    SC.canvas = c;

    // anchors for animated weeds / anemones (on the inner rocks, facing the pool)
    SC.weeds = []; SC.anems = [];
    const cand = inner.filter(function (r) { return r.a !== undefined; });
    const wrng = Q.mulberry(77);
    for (let i = 0; i < cand.length; i++) {
      const r = cand[i];
      const dx = L.pcx - r.x, dy = L.pcy - r.y, d = Math.hypot(dx, dy);
      const px = r.x + dx / d * r.r * 0.75, py = r.y + dy / d * r.r * 0.75;
      const roll = wrng();
      if (i % 3 === 0) SC.anems.push({ x: px, y: py, c: Q.art.ANEMONE_COLORS[SC.anems.length % 5], r: (13 + wrng() * 6) * u, open: 0.3, close: 0, ph: wrng() * 6 });
      else if (roll < 0.5) SC.weeds.push({ x: px, y: py, len: (26 + wrng() * 16) * u, ph: wrng() * 6, col: wrng() < 0.6 ? ['#7cc46a', '#3f7d3a'] : ['#c97a8f', '#8a3f56'], ang: Math.atan2(dy, dx) + Math.PI / 2 });
    }
  };

  SC.drawLive = function (g, t, lively) {
    const L = Q.L, u = L.u;
    for (let i = 0; i < SC.weeds.length; i++) {
      const w = SC.weeds[i];
      g.save(); g.translate(w.x, w.y); g.rotate(w.ang); g.scale(u, u);
      Q.art.weed(g, w.len / u, t, w.ph, w.col);
      g.restore();
    }
    for (let i = 0; i < SC.anems.length; i++) {
      const a = SC.anems[i];
      const target = Q.clamp(0.25 + lively * 0.09 - i * 0.05, 0.2, 1) * (1 - a.close);
      a.open += (target - a.open) * 0.02;
      a.close = Math.max(0, a.close - 0.008);
      g.save(); g.translate(a.x, a.y);
      Q.art.anemone(g, a.c, a.open, t + a.ph, a.r);
      g.restore();
    }
  };
})(window.Q6);
