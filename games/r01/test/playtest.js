// 自己プレイテスト（Playwright + Chromium、iPad Pro 11 横画面を再現、タッチ操作は CDP で送る）
// 使い方: node games/r01/test/playtest.js <mode> <outdir> [dpr]
//   mode: first  … 最初の1分（ヒントの手に従う子ども）＋スクリーンショット
//         random … でたらめに触る子ども（失敗やエラーが出ないか）
//         long   … 速回しで1日（朝もや→夜→次の朝）を通す
//         multi  … 2本指・画面のはしへ・タッチ中断・連打・画面の回転
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const mode = process.argv[2] || 'first';
const out = process.argv[3] || path.join(__dirname, 'out');
const dpr = +(process.argv[4] || 1);
fs.mkdirSync(out, { recursive: true });
const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ ...devices['iPad Pro 11 landscape'], deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', m => { if (m.type() === 'error') logs.push('console.error: ' + m.text()); });
  page.on('pageerror', e => logs.push('pageerror: ' + e.message));
  const q = mode === 'long' ? '?seed=7&speed=8' : mode === 'shots' ? '?seed=3&speed=' + (process.env.SPEED || 2) : '?seed=3&speed=' + (process.env.SPEED || 3);
  await page.goto(url + q);
  await page.waitForFunction(() => window.R01 && R01.state().W > 0);
  const cdp = await ctx.newCDPSession(page);
  const st = () => page.evaluate(() => R01.state());
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  async function drag(x0, y0, x1, y1, ms, opts = {}) {
    const steps = Math.max(6, Math.round(ms / 40));
    await touch('touchStart', [{ x: x0, y: y0, id: 1, radiusX: 12, radiusY: 12 }]);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = t * t * (3 - 2 * t);
      const x = x0 + (x1 - x0) * e + (opts.wobble ? Math.sin(t * 9) * opts.wobble : 0);
      const y = y0 + (y1 - y0) * e;
      await touch('touchMove', [{ x, y, id: 1, radiusX: 12, radiusY: 12 }]);
      if (opts.midShot && i === Math.round(steps * 0.8)) await page.screenshot({ path: opts.midShot });
      await sleep(ms / steps);
    }
    await touch('touchEnd', []);
  }
  async function tap(x, y) { await touch('touchStart', [{ x, y, id: 1 }]); await sleep(60); await touch('touchEnd', []); }
  async function doBest(ms, midShot) {
    const m = await page.evaluate(() => R01.bestMove());
    if (!m) return false;
    const before = await st();
    await drag(m.ax, m.ay, m.bx, m.by, ms, { midShot, wobble: 6 });
    const after = await st();
    if (process.env.DEBUG) console.log('move', JSON.stringify(m), 'nests', before.stats.nests, '->', after.stats.nests, 'merges', before.stats.merges, '->', after.stats.merges, 'drops', after.stats.drops, 'pieces', JSON.stringify(after.pieces.map(p => [p.id, p.x, p.y, p.tier, p.mask, p.anim])));
    return true;
  }
  const t0 = Date.now();
  const report = { mode, url: url + q, events: [] };
  const note = async (label) => { const s = await st(); report.events.push({ label, realSec: +((Date.now() - t0) / 1000).toFixed(1), playT: s.playT, stage: s.stage, pieces: s.pieces.length, stats: s.stats }); return s; };

  if (mode === 'first') {
    await sleep(2600);
    const s0 = await note('start (no touch yet)');
    await page.screenshot({ path: path.join(out, '01_start.png') });
    report.hintAtStart = s0.hint;
    // 1手目：ヒントの手と同じ動き（しべを 花びらの輪へ）。途中でスクショ
    await sleep(400);
    await doBest(1400, path.join(out, '02_dragging.png'));
    await sleep(1800); await note('after move 1');
    await page.screenshot({ path: path.join(out, '03_first_bloom.png') });
    for (let k = 0; k < 6; k++) {
      await sleep(1500);
      await doBest(1100);
      const s = await note('after move ' + (k + 2));
      if (s.stage >= 1) break;
    }
    await sleep(3500);
    const s1 = await note('after sunrise');
    await page.screenshot({ path: path.join(out, '04_sunrise.png') });
    await sleep(3000);
    await page.screenshot({ path: path.join(out, '05_morning.png') });
    report.firstBigChangePlayT = s1.stats.firstBigChange;
  }

  if (mode === 'shots') {
    // 納品用スクリーンショット（iPad Pro 11 横・2倍）。前半は本物のタッチ操作
    await page.waitForFunction(() => { const s = R01.state(); return s.hint && s.time > 2.3; }, null, { timeout: 120000 });
    await sleep(300);
    await page.screenshot({ path: path.join(out, '01_start.png') });
    await note('01 start');
    await page.waitForFunction(() => !R01.state().hint, null, { timeout: 120000 });
    await doBest(1400, path.join(out, '02_dragging.png'));
    await note('02 dragging');
    await page.waitForFunction(() => R01.state().stats.blooms >= 1, null, { timeout: 60000 });
    await sleep(700);
    await page.screenshot({ path: path.join(out, '03_first_bloom.png') });
    await note('03 bloom');
    for (let k = 0; k < 6; k++) {
      await sleep(600);
      await doBest(900);
      const s = await st();
      if (s.stats.merges >= 1) break;
    }
    await page.waitForFunction(() => R01.state().stage >= 1, null, { timeout: 60000 });
    await sleep(900);
    await page.screenshot({ path: path.join(out, '04_change_sunrise.png') });
    await note('04 sunrise');
    await sleep(5000);
    await page.screenshot({ path: path.join(out, '05_morning.png') });
    await note('05 morning');
    // 後半：テスト用の自動手で 先へ進める
    const goTo = async (stage, label, extra) => {
      for (let k = 0; k < 200; k++) {
        const s = await st();
        if (s.stage >= stage) break;
        await page.evaluate(() => R01.autoStep());
        await sleep(350);
      }
      await sleep(extra || 4500);
      await page.screenshot({ path: path.join(out, label) });
      await note(label);
    };
    await goTo(2, '06_noon_iris.png');
    await goTo(3, '07_sunset.png');
    await goTo(4, '08_night_finale.png', 9000);
  }

  if (mode === 'random') {
    // 小さい子のように：でたらめに引っぱる・はなす・たたく・水をなでる
    const W = 1194, H = 834;
    let minMoves = 99, maxPieces = 0, bad = [];
    for (let k = 0; k < 90; k++) {
      const s = await st();
      maxPieces = Math.max(maxPieces, s.pieces.length);
      if (!s.anyMove) bad.push({ k, why: 'no move available', playT: s.playT });
      s.pieces.forEach(p => { if (!isFinite(p.x) || !isFinite(p.y)) bad.push({ k, why: 'NaN pos', p }); if (!p.docked && (p.x < 0 || p.x > W || p.y < 0 || p.y > H)) bad.push({ k, why: 'outside', p }); });
      const r = Math.random();
      const ps = s.pieces.filter(p => !p.docked);
      if (r < 0.45 && ps.length) {
        const a = ps[Math.floor(Math.random() * ps.length)];
        const b = ps[Math.floor(Math.random() * ps.length)];
        const tx = Math.random() < 0.5 ? b.x : 80 + Math.random() * (W - 160), ty = Math.random() < 0.5 ? b.y : 80 + Math.random() * (H - 160);
        await drag(a.x, a.y, tx, ty, 300 + Math.random() * 900, { wobble: 10 });
      } else if (r < 0.65) {
        await doBest(500 + Math.random() * 700);
      } else if (r < 0.85) {
        await tap(60 + Math.random() * (W - 120), 60 + Math.random() * (H - 120));
      } else {
        await drag(100 + Math.random() * 900, 100 + Math.random() * 600, 100 + Math.random() * 900, 100 + Math.random() * 600, 600);
      }
      await sleep(150 + Math.random() * 500);
    }
    await note('end of random play');
    await page.screenshot({ path: path.join(out, 'random_end.png') });
    report.maxPieces = maxPieces; report.problems = bad.slice(0, 20); report.problemCount = bad.length;
  }

  if (mode === 'multi') {
    // 小さい子がやりがちな「ふつうでない」さわり方
    const W = 1194, H = 834, bad = [];
    const check = async (label) => {
      const s = await note(label);
      s.pieces.forEach(p => {
        if (!isFinite(p.x) || !isFinite(p.y)) bad.push({ label, why: 'NaN', p });
        if (!p.docked && (p.x < 0 || p.x > s.W || p.y < 0 || p.y > s.H)) bad.push({ label, why: 'outside', p });
        if (p.dragging) bad.push({ label, why: 'stuck dragging', p });
      });
      if (!s.anyMove) bad.push({ label, why: 'no move' });
      if (s.errors.length) bad.push({ label, why: 'errors', e: s.errors });
    };
    await sleep(1500);
    // 1) 2本の指で 別々の花を同時に引っぱり、同じ所で離す
    let s = await st();
    let ps = s.pieces.filter(p => !p.docked);
    const A = ps[0], B = ps[1], C = ps[2];
    const mx = (A.x + C.x) / 2, my = (A.y + C.y) / 2;
    await touch('touchStart', [{ x: A.x, y: A.y, id: 1 }, { x: B.x, y: B.y, id: 2 }]);
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      await touch('touchMove', [{ x: A.x + (mx - A.x) * t, y: A.y + (my - A.y) * t, id: 1 }, { x: B.x + (mx - B.x) * t, y: B.y + (my - B.y) * t, id: 2 }]);
      await sleep(60);
    }
    await touch('touchEnd', [{ x: mx, y: my, id: 2 }]);
    await touch('touchEnd', []);
    await sleep(1500); await check('two fingers, two pieces');
    // 2) 2本の指で 同じ花をつまむ
    s = await st(); ps = s.pieces.filter(p => !p.docked);
    const D = ps[0];
    await touch('touchStart', [{ x: D.x - 10, y: D.y, id: 1 }, { x: D.x + 10, y: D.y, id: 2 }]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: D.x - 10 - i * 15, y: D.y, id: 1 }, { x: D.x + 10 + i * 15, y: D.y, id: 2 }]); await sleep(60); }
    await touch('touchEnd', []);
    await sleep(1200); await check('pinch one piece');
    // 3) 画面のすみまで引っぱって離す（岸の外）
    s = await st(); ps = s.pieces.filter(p => !p.docked);
    await drag(ps[0].x, ps[0].y, W - 2, 2, 600);
    await drag(ps[1].x, ps[1].y, 2, H - 2, 600);
    await sleep(3000); await check('drag to screen corners');
    // 4) 引っぱっている途中でタッチが中断される
    s = await st(); ps = s.pieces.filter(p => !p.docked);
    await touch('touchStart', [{ x: ps[0].x, y: ps[0].y, id: 1 }]);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: ps[0].x + i * 20, y: ps[0].y + i * 10, id: 1 }]); await sleep(60); }
    await touch('touchCancel', []);
    await sleep(1200); await check('touch cancel mid-drag');
    // 5) 同じ花を30回 連打、水を20回 連打
    s = await st(); ps = s.pieces.filter(p => !p.docked);
    for (let i = 0; i < 30; i++) { await tap(ps[0].x, ps[0].y); await sleep(30); }
    for (let i = 0; i < 20; i++) { await tap(200 + Math.random() * 800, 150 + Math.random() * 500); await sleep(30); }
    await sleep(1500); await check('rapid taps');
    // 6) 画面の回転（縦→横）
    await page.setViewportSize({ width: 834, height: 1194 });
    await sleep(1500); await check('portrait');
    await page.screenshot({ path: path.join(out, 'multi_portrait.png') });
    await page.setViewportSize({ width: 1194, height: 834 });
    await sleep(1500); await check('back to landscape');
    // 7) そのあと ふつうに遊べるか
    let nests0 = (await st()).stats.nests + (await st()).stats.merges;
    for (let k = 0; k < 4; k++) { await doBest(900); await sleep(900); }
    const s2 = await st();
    if (s2.stats.nests + s2.stats.merges <= nests0) bad.push({ why: 'cannot combine after stress' });
    await check('normal play after stress');
    await page.screenshot({ path: path.join(out, 'multi_end.png') });
    report.problems = bad.slice(0, 20); report.problemCount = bad.length;
  }

  if (mode === 'long') {
    // 速回し（ゲーム内時間4倍）。ヒントの手が示す手を 次々にやる
    let lastStage = 0, shots = {};
    for (let k = 0; k < 400; k++) {
      const ok = await doBest(260);
      await sleep(ok ? 380 : 900);
      const s = await st();
      if (s.stage !== lastStage) {
        report.events.push({ label: 'stage ' + lastStage + ' -> ' + s.stage, move: k, playT: s.playT, stats: s.stats });
        lastStage = s.stage;
        if (!shots[s.stage]) { shots[s.stage] = 1; await sleep(1800); await page.screenshot({ path: path.join(out, 'long_stage' + s.stage + '.png') }); }
      }
      if (s.stats.maxTier >= 5 && s.stage === 0 && s.cycle >= 1) { await note('new day reached'); break; }
    }
    await note('end of long run');
    await page.screenshot({ path: path.join(out, 'long_end.png') });
  }

  const fin = await st();
  report.final = { stage: fin.stage, cycle: fin.cycle, pieces: fin.pieces.length, koi: fin.koi, flies: fin.flies, fireflies: fin.fireflies, occupancy: fin.occupancy, anyMove: fin.anyMove, errors: fin.errors, gl: fin.gl, glError: fin.glError };
  report.fps = +(await page.evaluate(() => R01.state().stats.frames)) / ((Date.now() - t0) / 1000);
  report.logs = logs;
  fs.writeFileSync(path.join(out, 'report_' + mode + '.json'), JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ mode, final: report.final, firstBigChange: report.firstBigChangePlayT, problems: report.problemCount, logs: logs.slice(0, 5), fps: report.fps.toFixed(1) }, null, 1));
  await browser.close();
})();
