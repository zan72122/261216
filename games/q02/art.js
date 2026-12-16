// art.js — 貝・ヒトデ・花・かに の絵（キャンバスで描いてテクスチャにする）と道具アイコン
const CELL = 256;

function outline(ctx, color, w) { ctx.lineWidth = w; ctx.strokeStyle = color; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke(); }

function scallop(ctx, c1, c2, line) {
  const cx = 128, cy = 206, R = 112;
  const ribs = 11;
  const a0 = Math.PI + 0.32, a1 = Math.PI * 2 - 0.32;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy + 8);
  for (let k = 0; k <= ribs * 8; k++) {
    const t = k / (ribs * 8);
    const a = a0 + (a1 - a0) * t;
    const bump = Math.abs(Math.sin(t * ribs * Math.PI)) * 9;
    ctx.lineTo(cx + Math.cos(a) * (R + bump), cy + Math.sin(a) * (R + bump) + 6);
  }
  ctx.lineTo(cx + 26, cy + 8);
  ctx.closePath();
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, R + 10);
  g.addColorStop(0, c2); g.addColorStop(1, c1);
  ctx.fillStyle = g; ctx.fill();
  outline(ctx, line, 6);
  // すじ
  ctx.save();
  ctx.clip();
  for (let k = 1; k < ribs; k++) {
    const a = a0 + (a1 - a0) * k / ribs;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 4);
    ctx.lineTo(cx + Math.cos(a) * (R + 12), cy + Math.sin(a) * (R + 12));
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 3, cy + 4);
    ctx.lineTo(cx + Math.cos(a + 0.04) * (R + 12), cy + Math.sin(a + 0.04) * (R + 12));
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(120,60,60,0.18)'; ctx.stroke();
  }
  ctx.restore();
  // ちょうつがいの耳
  ctx.beginPath();
  ctx.moveTo(cx - 40, cy - 6); ctx.lineTo(cx + 40, cy - 6); ctx.lineTo(cx + 30, cy + 22); ctx.lineTo(cx - 30, cy + 22); ctx.closePath();
  ctx.fillStyle = c1; ctx.fill(); outline(ctx, line, 6);
  // つや
  ctx.beginPath(); ctx.ellipse(cx - 34, cy - 70, 16, 9, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
}

function spiral(ctx) {
  const cx = 128, cy = 128;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(-0.5);
  // からだ（とがったまき貝）
  ctx.beginPath();
  ctx.moveTo(0, -112);
  ctx.bezierCurveTo(52, -70, 82, 10, 60, 70);
  ctx.bezierCurveTo(44, 108, -44, 108, -60, 70);
  ctx.bezierCurveTo(-82, 10, -52, -70, 0, -112);
  ctx.closePath();
  const g = ctx.createLinearGradient(-70, 0, 70, 0);
  g.addColorStop(0, '#fff3e2'); g.addColorStop(0.6, '#ffd9b8'); g.addColorStop(1, '#f2b48c');
  ctx.fillStyle = g; ctx.fill(); outline(ctx, '#b0704e', 6);
  ctx.save(); ctx.clip();
  for (let k = 0; k < 6; k++) {
    const y = -88 + k * 30;
    ctx.beginPath();
    ctx.moveTo(-90, y + 22); ctx.quadraticCurveTo(0, y - 10, 90, y + 30);
    ctx.lineWidth = 7; ctx.strokeStyle = k % 2 ? 'rgba(214,120,90,0.55)' : 'rgba(255,255,255,0.6)'; ctx.stroke();
  }
  ctx.restore();
  // 入り口（ピンク）
  ctx.beginPath(); ctx.ellipse(6, 52, 30, 40, 0.15, 0, Math.PI * 2);
  const g2 = ctx.createRadialGradient(6, 52, 4, 6, 52, 40);
  g2.addColorStop(0, '#ff9fb4'); g2.addColorStop(1, '#ffd0d8');
  ctx.fillStyle = g2; ctx.fill(); outline(ctx, '#b0704e', 5);
  ctx.beginPath(); ctx.ellipse(-26, -40, 9, 18, 0.3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
  ctx.restore();
}

function starfish(ctx, c1, c2, line) {
  const cx = 128, cy = 132, R = 112, r = 44;
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + k * Math.PI * 2 / 5;
    const ai = a + Math.PI / 5;
    const tx = cx + Math.cos(a) * R, ty = cy + Math.sin(a) * R;
    const ix = cx + Math.cos(ai) * r, iy = cy + Math.sin(ai) * r;
    if (k === 0) ctx.moveTo(cx + Math.cos(a - 0.12) * (R - 8), cy + Math.sin(a - 0.12) * (R - 8));
    ctx.quadraticCurveTo(tx + Math.cos(a) * 14, ty + Math.sin(a) * 14, cx + Math.cos(a + 0.12) * (R - 8), cy + Math.sin(a + 0.12) * (R - 8));
    const na = a + Math.PI * 2 / 5;
    ctx.quadraticCurveTo(ix, iy, cx + Math.cos(na - 0.12) * (R - 8), cy + Math.sin(na - 0.12) * (R - 8));
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, R);
  g.addColorStop(0, c2); g.addColorStop(1, c1);
  ctx.fillStyle = g; ctx.fill(); outline(ctx, line, 6);
  // つぶつぶ
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + k * Math.PI * 2 / 5;
    for (let q = 1; q <= 3; q++) {
      const rr = 24 + q * 22;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 7 - q, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
}

function seaglass(ctx) {
  const cx = 128, cy = 128;
  ctx.beginPath();
  const pts = 9;
  for (let k = 0; k <= pts; k++) {
    const a = k / pts * Math.PI * 2;
    const rr = 88 + Math.sin(k * 2.3) * 14;
    const x = cx + Math.cos(a) * rr * 1.1, y = cy + Math.sin(a) * rr * 0.85;
    if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(cx - 20, cy - 20, 10, cx, cy, 110);
  g.addColorStop(0, 'rgba(210,255,245,0.95)'); g.addColorStop(1, 'rgba(70,200,190,0.9)');
  ctx.fillStyle = g; ctx.fill(); outline(ctx, 'rgba(30,130,130,0.9)', 6);
  ctx.beginPath(); ctx.ellipse(cx - 34, cy - 30, 26, 12, -0.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + 38, cy + 30, 10, 6, -0.5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill();
}

function clam(ctx) {
  const cx = 128, cy = 140;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 98);
  ctx.bezierCurveTo(cx + 80, cy - 96, cx + 112, cy + 10, cx + 84, cy + 62);
  ctx.bezierCurveTo(cx + 50, cy + 104, cx - 50, cy + 104, cx - 84, cy + 62);
  ctx.bezierCurveTo(cx - 112, cy + 10, cx - 80, cy - 96, cx, cy - 98);
  ctx.closePath();
  const g = ctx.createRadialGradient(cx, cy - 80, 10, cx, cy, 120);
  g.addColorStop(0, '#fbeeff'); g.addColorStop(1, '#c9a6f0');
  ctx.fillStyle = g; ctx.fill(); outline(ctx, '#7f5aa8', 6);
  ctx.save(); ctx.clip();
  for (let k = 1; k < 6; k++) {
    ctx.beginPath(); ctx.ellipse(cx, cy - 98, 28 * k, 34 * k, 0, 0.2, Math.PI - 0.2);
    ctx.lineWidth = 5; ctx.strokeStyle = k % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(127,90,168,0.3)'; ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(cx - 40, cy - 30, 14, 8, -0.7, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
}

function flower(ctx, petal, petalDark, center, kind) {
  // くき
  ctx.beginPath();
  ctx.moveTo(128, 252); ctx.quadraticCurveTo(118, 180, 128, 104);
  ctx.lineWidth = 12; ctx.strokeStyle = '#4fa64a'; ctx.lineCap = 'round'; ctx.stroke();
  ctx.lineWidth = 5; ctx.strokeStyle = '#7dd16f'; ctx.stroke();
  // 葉
  const leaf = (x, y, s, a) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(30, -26, 62, 0); ctx.quadraticCurveTo(30, 22, 0, 0); ctx.closePath();
    ctx.fillStyle = '#5cbf55'; ctx.fill(); outline(ctx, '#2f7d33', 5);
    ctx.restore();
  };
  leaf(124, 210, 1.0, -0.5); leaf(126, 176, 0.85, Math.PI + 0.5);
  // 花
  const cx = 128, cy = 82;
  const n = kind === 'daisy' ? 10 : 5;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 - Math.PI / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    ctx.beginPath();
    if (kind === 'daisy') ctx.ellipse(40, 0, 36, 13, 0, 0, Math.PI * 2);
    else ctx.ellipse(40, 0, 42, 32, 0, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(10, 0, 4, 40, 0, 48);
    g.addColorStop(0, petalDark); g.addColorStop(1, petal);
    ctx.fillStyle = g; ctx.fill(); outline(ctx, 'rgba(90,50,70,0.55)', 4);
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(cx, cy, kind === 'daisy' ? 24 : 20, 0, Math.PI * 2);
  ctx.fillStyle = center; ctx.fill(); outline(ctx, 'rgba(120,80,20,0.6)', 4);
  ctx.beginPath(); ctx.arc(cx - 7, cy - 7, 6, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
}

function crab(ctx, frame) {
  const cx = 128, cy = 136;
  const leg = (sx, k) => {
    const y = cy - 6 + k * 22;
    const swing = (frame ? 1 : -1) * (k % 2 ? 1 : -1) * 8;
    ctx.beginPath();
    ctx.moveTo(cx + sx * 50, y);
    ctx.lineTo(cx + sx * 86, y + swing - 8);
    ctx.lineTo(cx + sx * 104, y + swing + 14);
    ctx.lineWidth = 11; ctx.strokeStyle = '#d9483b'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
  };
  for (let k = 0; k < 3; k++) { leg(-1, k); leg(1, k); }
  // はさみ
  const claw = (sx) => {
    ctx.beginPath(); ctx.moveTo(cx + sx * 40, cy - 30); ctx.lineTo(cx + sx * 70, cy - 62);
    ctx.lineWidth = 12; ctx.strokeStyle = '#d9483b'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + sx * 78, cy - 78, 24, 20, sx * 0.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6a55'; ctx.fill(); outline(ctx, '#a32a22', 5);
    ctx.beginPath(); ctx.moveTo(cx + sx * 78, cy - 78); ctx.lineTo(cx + sx * 92, cy - 100);
    ctx.lineWidth = 6; ctx.strokeStyle = '#a32a22'; ctx.stroke();
  };
  claw(-1); claw(1);
  // からだ
  ctx.beginPath(); ctx.ellipse(cx, cy, 64, 50, 0, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(cx - 14, cy - 18, 6, cx, cy, 70);
  g.addColorStop(0, '#ff9a7e'); g.addColorStop(1, '#f0533f');
  ctx.fillStyle = g; ctx.fill(); outline(ctx, '#a32a22', 6);
  // 目
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(cx + sx * 20, cy - 40); ctx.lineTo(cx + sx * 24, cy - 62);
    ctx.lineWidth = 7; ctx.strokeStyle = '#d9483b'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + sx * 24, cy - 68, 14, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); outline(ctx, '#a32a22', 4);
    ctx.beginPath(); ctx.arc(cx + sx * 25, cy - 66, 7, 0, Math.PI * 2); ctx.fillStyle = '#222'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx + sx * 22, cy - 70, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  }
  // ほっぺとにっこり
  ctx.beginPath(); ctx.arc(cx - 34, cy + 4, 9, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,190,200,0.8)'; ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 34, cy + 4, 9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy - 2, 16, 0.25, Math.PI - 0.25);
  ctx.lineWidth = 5; ctx.strokeStyle = '#7a1f19'; ctx.stroke();
}

function blob(ctx) {
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
  g.addColorStop(0, 'rgba(40,25,10,0.55)'); g.addColorStop(0.6, 'rgba(40,25,10,0.25)'); g.addColorStop(1, 'rgba(40,25,10,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
}

export function makeAtlas() {
  const cv = document.createElement('canvas');
  cv.width = CELL * 4; cv.height = CELL * 4;
  const ctx = cv.getContext('2d');
  const draws = [
    c => scallop(c, '#ff8fab', '#fff0f4', '#c4516f'),
    c => scallop(c, '#f6e3c4', '#fffaf0', '#a8835a'),
    c => scallop(c, '#ffb26b', '#fff1dd', '#c46d2d'),
    c => spiral(c),
    c => starfish(c, '#ff8a3d', '#ffc27a', '#b8501c'),
    c => starfish(c, '#ff77a8', '#ffc4dc', '#b33a6c'),
    c => seaglass(c),
    c => clam(c),
    c => flower(c, '#ff9ccf', '#ff5fae', '#fff27a', 'round'),
    c => flower(c, '#ffe066', '#ffb703', '#f58a07', 'round'),
    c => flower(c, '#ffffff', '#f0f0ff', '#ffd23f', 'daisy'),
    c => flower(c, '#c9a2ff', '#9b5de5', '#fff27a', 'round'),
    c => flower(c, '#ff8b7a', '#ff4f5e', '#ffe08a', 'round'),
    c => crab(c, 0),
    c => crab(c, 1),
    c => blob(c),
  ];
  draws.forEach((fn, k) => {
    ctx.save();
    ctx.translate((k % 4) * CELL, ((k / 4) | 0) * CELL);
    ctx.beginPath(); ctx.rect(0, 0, CELL, CELL); ctx.clip();
    // 少し内側に縮めて、にじみ防止の余白をとる
    ctx.translate(CELL / 2, CELL / 2); ctx.scale(0.9, 0.9); ctx.translate(-CELL / 2, -CELL / 2);
    fn(ctx);
    ctx.restore();
  });
  return cv;
}

// ---------- 道具アイコン（SVG・文字なし） ----------
function pail(sandColor, sandDark, extra = '') {
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M24 34 Q50 4 76 34" fill="none" stroke="#5b7fb8" stroke-width="5" stroke-linecap="round"/>
    <path d="M18 40 L82 40 L74 90 Q50 96 26 90 Z" fill="#7fb2ff" stroke="#3d6bb3" stroke-width="4" stroke-linejoin="round"/>
    <path d="M22 52 L78 52" stroke="#a9ccff" stroke-width="5"/>
    <ellipse cx="50" cy="40" rx="32" ry="7" fill="${sandDark}" stroke="#3d6bb3" stroke-width="4"/>
    <path d="M22 40 Q36 14 50 16 Q66 16 78 40 Z" fill="${sandColor}" stroke="${sandDark}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="40" cy="28" r="2.6" fill="#fff" opacity=".8"/><circle cx="58" cy="24" r="2" fill="#fff" opacity=".8"/><circle cx="64" cy="33" r="2.2" fill="#fff" opacity=".6"/>
    ${extra}
  </svg>`;
}
export const TOOL_ICONS = [
  pail('#f5dcaa', '#d2ad6c'),
  pail('#ffa6c1', '#e2678f'),
  pail('#bfa8ff', '#8b6ad8'),
  `<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M24 34 Q50 4 76 34" fill="none" stroke="#5b7fb8" stroke-width="5" stroke-linecap="round"/>
    <path d="M18 40 L82 40 L74 90 Q50 96 26 90 Z" fill="#ffd166" stroke="#c99a1e" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="50" cy="40" rx="32" ry="7" fill="#5ec8f0" stroke="#2a8fc0" stroke-width="4"/>
    <path d="M50 46 Q40 60 50 66 Q60 60 50 46 Z" fill="#5ec8f0" stroke="#2a8fc0" stroke-width="3"/>
    <path d="M30 56 Q24 66 30 70 Q36 66 30 56 Z" fill="#5ec8f0" stroke="#2a8fc0" stroke-width="3"/>
    <path d="M70 58 Q64 68 70 72 Q76 68 70 58 Z" fill="#5ec8f0" stroke="#2a8fc0" stroke-width="3"/>
    <ellipse cx="40" cy="38" rx="7" ry="2.5" fill="#fff" opacity=".8"/>
  </svg>`,
  `<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M50 86 L18 52 Q14 22 50 12 Q86 22 82 52 Z" fill="#ff9fba" stroke="#c4516f" stroke-width="4" stroke-linejoin="round"/>
    <path d="M50 84 L30 22 M50 84 L42 14 M50 84 L58 14 M50 84 L70 22 M50 84 L20 40 M50 84 L80 40" stroke="#fff" stroke-width="3.5" opacity=".75"/>
    <path d="M36 80 L64 80 L60 92 L40 92 Z" fill="#ff9fba" stroke="#c4516f" stroke-width="4" stroke-linejoin="round"/>
    <ellipse cx="36" cy="30" rx="6" ry="3.5" fill="#fff" opacity=".85" transform="rotate(-35 36 30)"/>
  </svg>`,
  `<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M50 96 Q46 74 50 56" stroke="#4fa64a" stroke-width="6" fill="none" stroke-linecap="round"/>
    <path d="M49 80 Q30 70 26 80 Q36 90 49 80 Z" fill="#5cbf55" stroke="#2f7d33" stroke-width="3"/>
    <g transform="translate(50 40)">
      <g fill="#ff8cc6" stroke="#c84e8c" stroke-width="3">
        <ellipse cx="0" cy="-17" rx="13" ry="16"/>
        <ellipse cx="0" cy="-17" rx="13" ry="16" transform="rotate(72)"/>
        <ellipse cx="0" cy="-17" rx="13" ry="16" transform="rotate(144)"/>
        <ellipse cx="0" cy="-17" rx="13" ry="16" transform="rotate(216)"/>
        <ellipse cx="0" cy="-17" rx="13" ry="16" transform="rotate(288)"/>
      </g>
      <circle r="10" fill="#fff27a" stroke="#d1a21e" stroke-width="3"/>
      <circle cx="-3" cy="-3" r="3" fill="#fff"/>
    </g>
  </svg>`,
];

export const HAND_SVG = `<svg viewBox="0 0 120 140" aria-hidden="true">
  <path d="M44 128 Q26 112 22 92 Q18 78 28 76 Q36 76 42 88 L42 30 Q42 18 52 18 Q62 18 62 30 L62 66 Q64 58 72 58 Q80 58 81 68 Q84 62 91 63 Q99 65 99 76 Q104 72 109 76 Q114 80 112 94 Q110 116 96 128 Z"
    fill="#fff" stroke="#6b4a3a" stroke-width="5" stroke-linejoin="round"/>
  <path d="M62 66 L62 86 M81 68 L81 88 M99 76 L99 92" stroke="#6b4a3a" stroke-width="3.5" stroke-linecap="round" opacity=".5"/>
</svg>`;
