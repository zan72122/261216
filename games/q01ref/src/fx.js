/* q01 エフェクト：しずく・キラキラ・ハート・Zzz・にじ */
(function () {
  'use strict';
  const Q = window.Q;
  const F = (Q.fx = { list: [] });
  const STAR_COLS = [
    [255, 220, 80],
    [255, 236, 140],
    [255, 150, 190],
    [130, 205, 255],
    [150, 230, 150],
    [200, 160, 255],
  ];

  F.drop = function (x, y, vx, vy, color, surface, landY, vol) {
    F.list.push({ type: 'drop', x, y, vx, vy, color: color.slice(), surface, landY, vol: vol || 0.0015, r: Q.rand(3, 6), life: 3 });
  };
  F.star = function (x, y, vx, vy, r, life, col) {
    F.list.push({ type: 'star', x, y, vx, vy, r, life, max: life, rot: Math.random() * 6, spin: Q.rand(-4, 4), col: col || Q.pick(STAR_COLS) });
  };
  F.burst = function (x, y, n, power) {
    power = power || 1;
    for (let i = 0; i < n; i++) {
      const a = Q.rand(0, Math.PI * 2);
      const sp = Q.rand(120, 380) * power;
      F.star(x + Q.rand(-20, 20), y + Q.rand(-10, 10), Math.cos(a) * sp, Math.sin(a) * sp - 120 * power, Q.rand(8, 18) * (0.7 + power * 0.3), Q.rand(0.8, 1.6));
    }
  };
  F.glint = function (x, y, r, life, delay) {
    F.list.push({ type: 'glint', x, y, r, life: life + (delay || 0), max: life, delay: delay || 0, rot: Math.random() });
  };
  F.heart = function (x, y) {
    F.list.push({ type: 'heart', x, y, vx: Q.rand(-15, 15), vy: -70, life: 1.6, max: 1.6, ph: Math.random() * 6, s: Q.rand(12, 17) });
  };
  F.zz = function (x, y) {
    F.list.push({ type: 'zz', x, y, vx: 12, vy: -26, life: 2.6, max: 2.6, ph: Math.random() * 6 });
  };
  F.ring = function (x, y, col) {
    F.list.push({ type: 'ring', x, y, life: 0.6, max: 0.6, col: col || [255, 255, 255] });
  };
  F.rainbow = function (x, y) {
    F.list.push({ type: 'rainbow', x, y, life: 3.2, max: 3.2 });
  };

  F.update = function (dt) {
    for (const p of F.list) {
      p.life -= dt;
      if (p.type === 'drop') {
        p.vy += 1500 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.vy > 0 && p.y >= p.landY) {
          p.life = 0;
          if (p.surface === 'table' || p.surface === 'floor') {
            Q.puddles.add(p.x, p.landY, p.surface, p.vol, p.color);
            if (Math.random() < 0.4) Q.audio.plip(0.03);
          }
        }
      } else if (p.type === 'star') {
        p.vy += 260 * dt;
        p.vx *= Math.exp(-1.5 * dt);
        p.vy *= Math.exp(-1.0 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
      } else if (p.type === 'heart' || p.type === 'zz') {
        p.x += (p.vx + Math.sin(p.life * 4 + p.ph) * 20) * dt;
        p.y += p.vy * dt;
      }
    }
    F.list = F.list.filter((p) => p.life > 0);
  };

  // pre: 牛乳のしずく（夜のおおいの下） / post: 光るもの
  F.draw = function (ctx, layer, T) {
    for (const p of F.list) {
      if (layer === 'pre') {
        if (p.type !== 'drop') continue;
        ctx.fillStyle = Q.rgba(p.color);
        ctx.beginPath();
        Q.ell(ctx, p.x, p.y, p.r * 0.85, p.r * 1.15);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.4, p.r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (p.type === 'drop') continue;
      const k = Q.clamp(p.life / (p.max || 1), 0, 1);
      if (p.type === 'star') {
        const r = p.r * (k < 0.3 ? k / 0.3 : 1);
        ctx.fillStyle = Q.rgba(p.col, 0.16 * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = Q.rgba(p.col, Math.min(1, k * 1.5));
        Q.sparklePath(ctx, p.x, p.y, r, p.rot);
        ctx.fill();
        ctx.strokeStyle = Q.rgba(Q.darken(p.col, 0.25), 0.5 * k);
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (p.type === 'glint') {
        if (p.life > p.max) continue;
        const u = 1 - p.life / p.max;
        const r = p.r * Math.sin(u * Math.PI);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.4);
        g.addColorStop(0, 'rgba(255,250,200,0.45)');
        g.addColorStop(1, 'rgba(255,255,230,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(255,248,190,0.98)';
        Q.sparklePath(ctx, p.x, p.y, r, p.rot + u * 0.8);
        ctx.fill();
        ctx.strokeStyle = 'rgba(235,175,60,0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (p.type === 'heart') {
        const a = Math.min(1, k * 2);
        const s = p.s * (1 + (1 - k) * 0.3);
        ctx.fillStyle = 'rgba(255,105,150,' + a.toFixed(3) + ')';
        Q.heartPath(ctx, p.x, p.y, s);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.7).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x - s * 0.4, p.y - s * 0.45, s * 0.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'zz') {
        const a = Math.min(1, k * 2) * 0.8;
        const r = 5 + (1 - k) * 10;
        ctx.strokeStyle = 'rgba(180,200,255,' + a.toFixed(3) + ')';
        ctx.fillStyle = 'rgba(255,255,255,' + (a * 0.35).toFixed(3) + ')';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (p.type === 'ring') {
        const u = 1 - k;
        ctx.strokeStyle = Q.rgba(p.col, 0.8 * k);
        ctx.lineWidth = 4 * k + 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10 + u * 40, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.type === 'rainbow') {
        const u = 1 - k;
        const a = Math.min(1, u * 4) * Math.min(1, k * 2.5) * 0.55;
        const cols = ['#ff7b9c', '#ffb36b', '#ffe66b', '#8fe08a', '#7cc8ff', '#b58cff'];
        const grow = Q.easeOut(Math.min(1, u * 2.2));
        ctx.save();
        ctx.lineCap = 'round';
        cols.forEach((c, i) => {
          ctx.strokeStyle = c;
          ctx.globalAlpha = a;
          ctx.lineWidth = 13;
          ctx.beginPath();
          ctx.arc(p.x, p.y + 60, 230 - i * 13, Math.PI, Math.PI + Math.PI * grow);
          ctx.stroke();
        });
        ctx.restore();
      }
    }
  };

  // ガイドの手（文字のかわり）
  F.drawHand = function (ctx, x, y, s, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(80,60,60,0.25)';
    ctx.beginPath();
    Q.ell(ctx, 6, 50, 30, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#d48aa0';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // ゆび
    ctx.moveTo(-8, 0);
    ctx.lineTo(-8, -40);
    ctx.quadraticCurveTo(0, -52, 8, -40);
    ctx.lineTo(8, -6);
    // にぎり
    ctx.quadraticCurveTo(30, -14, 34, 6);
    ctx.quadraticCurveTo(38, 34, 18, 46);
    ctx.lineTo(-14, 46);
    ctx.quadraticCurveTo(-30, 34, -32, 14);
    ctx.quadraticCurveTo(-34, 0, -20, 2);
    ctx.quadraticCurveTo(-14, 4, -8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(212,138,160,0.6)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(10, 8);
    ctx.lineTo(10, 22);
    ctx.moveTo(22, 8);
    ctx.lineTo(22, 22);
    ctx.stroke();
    ctx.restore();
  };
})();
