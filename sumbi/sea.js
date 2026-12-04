'use strict';
/* 물질 화면: 물 위·물속을 떠다니는 향조 물방울과, 그것을 건지는 해녀.
   그림은 모두 캔버스에 코드로 그린다(옆에서 본 바다/호수). */
const Sea = (() => {
  const TIER_COLOR = { top: '#ffe08a', middle: '#ffc2d1', base: '#cdbaff' };
  const TIER_SHADE = { top: '#e8b84a', middle: '#e88aa3', base: '#9a82e0' };
  const TIER_MARK = { top: 'T', middle: 'M', base: 'B' };
  const INK = '#5b4636';
  const FONT = '12px "Galmuri11", "Noto Sans KR", sans-serif';

  /* ── 해녀 도트 (오른쪽을 보고 헤엄치는 모습, 고무 잠수복 + 큰 물안경 + 분홍 오리발) ── */
  const PAL = {
    K: '#3d3d63', k: '#5a5c8f', S: '#ffd2b0', G: '#bdf0ff', g: '#7fd3f0',
    W: '#ffffff', F: '#ff9db5', f: '#e2667a', R: '#ff8a5c',
  };
  const DIVER = [
    [
      '................KKKKK...',
      '..............KKKKkkKK..',
      'FF...........KKKKKWGGW..',
      'fFF....kkkkkkKKKKKWGgW..',
      '.fFKKKKKKKKKKKKKKKWWWWS.',
      '..FKKKKKKKKKKKKKKKKKK.SS',
      '......KKKK...SSKKK......',
      '..............SS........',
    ],
    [
      '................KKKKK...',
      '..............KKKKkkKK..',
      '.............KKKKKWGGW..',
      '.......kkkkkkKKKKKWGgW..',
      '..FKKKKKKKKKKKKKKKWWWWS.',
      '.fFKKKKKKKKKKKKKKKKKK.SS',
      'fFF...KKKK...SSKKK......',
      'FF............SS........',
    ],
  ];
  const DW = 24, DH = 8;

  function drawArt(ctx, art, x, y, s, flip) {
    const w = art[0].length;
    for (let r = 0; r < art.length; r++) {
      const row = art[r];
      for (let c = 0; c < w; c++) {
        const ch = row[c];
        if (ch === '.') continue;
        ctx.fillStyle = PAL[ch];
        const cx = flip ? (w - 1 - c) : c;
        ctx.fillRect(Math.round(x + cx * s), Math.round(y + r * s), s, s);
      }
    }
  }

  /* 테왁(주황 부표)과 망사리(그물망) */
  function drawTewak(ctx, x, y, s, dots) {
    // 망사리: 테왁 아래로 늘어진 그물
    const nw = 9 * s, nh = 10 * s;
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x - nw / 2, y + 2 * s, nw, nh);
    ctx.fillStyle = '#6b8f71';
    for (let i = 0; i <= 3; i++) ctx.fillRect(Math.round(x - nw / 2 + i * nw / 3) - 1, y + 2 * s, 2, nh);
    for (let j = 1; j <= 3; j++) ctx.fillRect(x - nw / 2, Math.round(y + 2 * s + j * nh / 3) - 1, nw, 2);
    // 그물 안의 건진 향조 (최근 것부터)
    dots.slice(-9).forEach((t, i) => {
      ctx.fillStyle = TIER_COLOR[t];
      const cx = x - nw / 2 + s + (i % 3) * 3 * s;
      const cy = y + nh - s * 1.5 - Math.floor(i / 3) * 3 * s;
      ctx.fillRect(Math.round(cx), Math.round(cy), 2 * s, 2 * s);
    });
    // 테왁: 계단 모서리 주황 공 + 흰 띠
    const shape = ['..RRRRR..', '.RRRRRRR.', 'RWWRRRRRR', 'RRRRRRRRR', '.RRRRRRR.', '..RRRRR..'];
    shape.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '.') continue;
        ctx.fillStyle = row[c] === 'W' ? '#fff4e6' : (r >= 4 ? '#e86d3c' : PAL.R);
        ctx.fillRect(Math.round(x - 4.5 * s + c * s), Math.round(y - 4 * s + r * s), s, s);
      }
    });
  }

  /* ── 상태 ── */
  let cv, ctx, W = 0, H = 0, dpr = 1, surface = 80, raf = 0, last = 0, t = 0;
  let scene = 'sea', bg = null;
  let floats = [], flying = [], popups = [], bubbles = [], fishes = [], clouds = [];
  let diver, tewak, speech = null, deep = false;
  let target = null, holding = false;
  const keys = {};
  let api = {};          // { onCatch(note), caughtTiers() }
  let ro = null;

  const rand = (a, b) => a + Math.random() * (b - a);
  const S = () => (W < 520 ? 2 : W < 760 ? 3 : 4);   // 도트 한 칸 크기

  function measure(label) {
    ctx.font = FONT;
    return Math.ceil(ctx.measureText(label).width);
  }

  // 긴 문장 조각은 물방울에 줄여서 보여 준다 (전체 글은 망사리에 나온다)
  const short = l => (l.length > 12 ? l.slice(0, 11) + '…' : l);

  function spawn(note, nearX) {
    const tw = measure(short(note.label));
    const w = tw + 36, h = 28;
    const atSurface = Math.random() < Math.min(0.4, 6 / Math.max(1, floats.length + 1));
    const f = {
      note, w, h,
      x: nearX != null ? nearX : rand(w / 2 + 10, Math.max(w / 2 + 11, W - w / 2 - 10)),
      baseY: atSurface ? surface - 2 : rand(surface + 50, Math.max(surface + 51, H - 70)),
      vx: (Math.random() < 0.5 ? -1 : 1) * rand(8, 22),
      phase: rand(0, Math.PI * 2),
      surf: atSurface,
      born: t,
    };
    f.y = f.baseY;
    floats.push(f);
  }

  function resize() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const oldH = H, oldW = W;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const oldSurface = surface;
    surface = Math.round(Math.max(70, H * 0.2));
    floats.forEach(f => {
      if (oldW) f.x *= W / oldW;   // 폭이 바뀌면 같은 비율 자리로 옮긴다
      f.x = Math.min(Math.max(f.x, f.w / 2), W - f.w / 2);
      if (f.surf) f.baseY = surface - 2;
      else if (oldH) f.baseY = surface + 50 + (f.baseY - oldSurface - 50) * (H - surface - 120) / Math.max(1, oldH - oldSurface - 120);
      f.baseY = Math.min(f.baseY, H - 60);
    });
    if (diver) { diver.x = Math.min(diver.x, W - 30); diver.y = Math.min(diver.y, H - 30); }
    buildBg();
  }

  /* ── 배경(정적) ── */
  const SCENES = {
    sea: {
      sky: ['#fde2e4', '#fde9dc', '#e6f4ff', '#d4eeff'],
      water: ['#a6e1f7', '#90d4f1', '#7cc6ea', '#69b7e1', '#58a7d6', '#4c98ca'],
      floor: '#f6deb0', floorDark: '#e6c48d',
      weed: ['#7cc98a', '#5fb06f'],
    },
    lake: {
      sky: ['#ffe4cf', '#ffeedd', '#f3f7e4', '#e4f4e2'],
      water: ['#bdebdb', '#a6e0cc', '#90d3bd', '#7cc5ae', '#6ab6a0', '#5ba893'],
      floor: '#cbb795', floorDark: '#b09a74',
      weed: ['#8fbf6a', '#6f9e4f'],
    },
  };

  function buildBg() {
    const P = SCENES[scene];
    bg = document.createElement('canvas');
    bg.width = cv.width; bg.height = cv.height;
    const b = bg.getContext('2d');
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.imageSmoothingEnabled = false;
    // 하늘: 계단식 띠
    P.sky.forEach((c, i) => {
      b.fillStyle = c;
      const y0 = Math.round(surface * i / P.sky.length);
      b.fillRect(0, y0, W, Math.ceil(surface / P.sky.length) + 1);
    });
    // 해/달 대신 동그란 해
    const s = S();
    const sun = ['..YYY..', '.YYYYY.', 'YYYYYYY', 'YYYYYYY', 'YYYYYYY', '.YYYYY.', '..YYY..'];
    sun.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) if (row[c] === 'Y') {
        b.fillStyle = r < 2 ? '#fff1a8' : '#ffd970';
        b.fillRect(W - 70 + c * s, 14 + r * s, s, s);
      }
    });
    // 물: 계단식 띠
    const wh = H - surface;
    P.water.forEach((c, i) => {
      b.fillStyle = c;
      b.fillRect(0, Math.round(surface + wh * i / P.water.length), W, Math.ceil(wh / P.water.length) + 1);
    });
    // 햇살 줄기
    b.fillStyle = 'rgba(255,255,255,0.10)';
    for (let i = 0; i < 4; i++) {
      const x = W * (0.12 + i * 0.24);
      b.beginPath();
      b.moveTo(x, surface); b.lineTo(x + 40, surface);
      b.lineTo(x + 120, H); b.lineTo(x + 50, H);
      b.fill();
    }
    // 바닥: 울퉁불퉁한 모래/진흙
    for (let x = 0; x < W; x += 8) {
      const hgt = 18 + Math.round((Math.sin(x * 0.02) + Math.sin(x * 0.053)) * 4 / 4) * 4;
      b.fillStyle = P.floor;
      b.fillRect(x, H - hgt, 8, hgt);
      b.fillStyle = P.floorDark;
      if ((x / 8) % 5 === 0) b.fillRect(x + 2, H - hgt + 6, 4, 4);
    }
    // 바위
    [[0.08, 34, 22], [0.62, 46, 28], [0.9, 30, 18]].forEach(([fx, w, hgt]) => {
      const x = Math.round(W * fx);
      b.fillStyle = scene === 'sea' ? '#8a8fa6' : '#8d8a78';
      b.fillRect(x, H - 16 - hgt, w, hgt);
      b.fillRect(x + 4, H - 20 - hgt, w - 8, 4);
      b.fillStyle = 'rgba(255,255,255,0.25)';
      b.fillRect(x + 6, H - 16 - hgt, 8, 4);
    });
  }

  /* ── 움직이는 장식 ── */
  function drawWaves() {
    const P = SCENES[scene];
    const s = 4;
    for (let x = 0; x < W; x += s) {
      const y = Math.round((Math.sin(x * 0.03 + t * 1.6) * 3 + Math.sin(x * 0.011 - t) * 2) / 2) * 2;
      ctx.fillStyle = P.water[0];
      ctx.fillRect(x, surface - 4 + y, s, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillRect(x, surface - 4 + y, s, 2);
    }
  }

  function drawWeeds() {
    const P = SCENES[scene];
    const s = 4;
    const spots = scene === 'sea' ? [0.04, 0.2, 0.36, 0.5, 0.74, 0.86] : [0.15, 0.45, 0.7];
    spots.forEach((fx, i) => {
      const x0 = Math.round(W * fx);
      const n = 8 + (i % 3) * 3;
      for (let k = 0; k < n; k++) {
        const sway = Math.round(Math.sin(t * 1.2 + k * 0.45 + i) * k * 0.5);
        ctx.fillStyle = P.weed[k % 2];
        ctx.fillRect(x0 + sway * s / 2, H - 18 - k * s * 2, s, s * 2);
      }
    });
    if (scene === 'lake') {
      // 갈대: 양옆에서 물 위로 솟는다
      [12, 24, 36, W - 20, W - 34].forEach((x, i) => {
        const top = surface - 50 - (i % 3) * 12;
        const sway = Math.round(Math.sin(t + i) * 2);
        ctx.fillStyle = '#8fbf6a';
        ctx.fillRect(x + sway, top, 3, H - 20 - top);
        ctx.fillStyle = '#a07a52';
        ctx.fillRect(x + sway - 2, top - 14, 7, 16);
      });
      // 연잎과 연꽃
      [0.28, 0.58, 0.82].forEach((fx, i) => {
        const x = Math.round(W * fx), y = surface - 2 + Math.round(Math.sin(t * 1.5 + i) * 1.5);
        ctx.fillStyle = '#6fbf73';
        ctx.fillRect(x - 18, y, 36, 6); ctx.fillRect(x - 12, y - 2, 24, 2);
        ctx.fillStyle = '#4fa058'; ctx.fillRect(x - 2, y, 8, 2);
        if (i !== 1) {
          ctx.fillStyle = '#ffb3c1'; ctx.fillRect(x - 6, y - 10, 12, 8);
          ctx.fillStyle = '#ff8aa8'; ctx.fillRect(x - 2, y - 14, 4, 6);
          ctx.fillStyle = '#ffe08a'; ctx.fillRect(x - 2, y - 6, 4, 2);
        }
      });
    }
  }

  function drawClouds(dt) {
    clouds.forEach(c => {
      c.x += c.v * dt;
      if (c.x > W + 60) c.x = -80;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      const x = Math.round(c.x), y = c.y;
      ctx.fillRect(x, y + 8, 56, 10);
      ctx.fillRect(x + 8, y + 2, 24, 8);
      ctx.fillRect(x + 28, y, 16, 10);
    });
  }

  function drawFish(dt) {
    if (scene !== 'sea') return;
    fishes.forEach(f => {
      f.x += f.v * dt;
      if (f.x > W + 30) { f.x = -30; f.y = rand(surface + 60, H - 80); }
      if (f.x < -30) { f.x = W + 30; f.y = rand(surface + 60, H - 80); }
      const x = Math.round(f.x), y = Math.round(f.y + Math.sin(t * 2 + f.p) * 3);
      const d = Math.sign(f.v);
      ctx.fillStyle = f.c;
      ctx.fillRect(x - 6, y - 3, 12, 6);
      ctx.fillRect(x - 6 - d * 4, y - 5, 4, 10);   // 꼬리
      ctx.fillStyle = INK;
      ctx.fillRect(x + d * 3, y - 2, 2, 2);
    });
  }

  /* ── 향조 물방울 ── */
  function drawPill(x, y, w, h, fill, shade) {
    x = Math.round(x - w / 2); y = Math.round(y - h / 2);
    ctx.fillStyle = INK;
    ctx.fillRect(x + 4, y, w - 8, h);
    ctx.fillRect(x, y + 4, w, h - 8);
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = fill;
    ctx.fillRect(x + 4, y + 2, w - 8, h - 4);
    ctx.fillRect(x + 2, y + 4, w - 4, h - 8);
    ctx.fillStyle = shade;
    ctx.fillRect(x + 4, y + h - 6, w - 8, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x + 6, y + 5, 4, 4);
  }

  function drawFloat(f) {
    const tier = f.note.tier;
    const age = Math.min(1, (t - f.born) * 3);
    ctx.save();
    ctx.globalAlpha = age;
    drawPill(f.x, f.y, f.w, f.h, TIER_COLOR[tier], TIER_SHADE[tier]);
    ctx.fillStyle = INK;
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(short(f.note.label), Math.round(f.x) + 6, Math.round(f.y));
    ctx.font = '9px "Galmuri9", "Galmuri11", sans-serif';
    ctx.fillStyle = TIER_SHADE[tier];
    ctx.fillText(TIER_MARK[tier], Math.round(f.x - f.w / 2) + 13, Math.round(f.y) + 1);
    ctx.restore();
  }

  /* ── 담기: 물방울을 직접 눌러 망사리에 담는다 ── */
  function hitFloat(p) {
    // 위에 그려진 것(물 위 → 물속 나중 것)부터 찾는다
    const order = floats.filter(f => f.surf).concat(floats.filter(f => !f.surf)).reverse();
    return order.find(f => Math.abs(p.x - f.x) < f.w / 2 + 4 && Math.abs(p.y - f.y) < f.h / 2 + 4);
  }
  function catchFloat(f) {
    floats.splice(floats.indexOf(f), 1);
    flying.push({ note: f.note, w: f.w, h: f.h, sx: f.x, sy: f.y, k: 0 });
    popups.push({ text: '+' + short(f.note.label), x: f.x, y: f.y - 20, k: 0 });
    if (api.onCatch) api.onCatch(f.note);
  }

  /* ── 갱신 ── */
  function update(dt) {
    const s = S();
    // 해녀 이동
    let ax = 0, ay = 0;
    const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (kx || ky) {
      ax = kx; ay = ky; target = null;
    } else if (target) {
      const dx = target.x - diver.x, dy = target.y - diver.y;
      const d = Math.hypot(dx, dy);
      if (d < 8 && !holding) target = null;
      else if (d > 1) { const k = Math.min(1, d / 70); ax = dx / d * k; ay = dy / d * k; }
    }
    const acc = 900, max = 210;
    diver.vx += ax * acc * dt;
    diver.vy += ay * acc * dt;
    if (!ax && !ay && diver.y > surface + 10) diver.vy -= 40 * dt;   // 가만히 있으면 천천히 떠오른다
    const damp = Math.pow(0.04, dt);
    diver.vx *= damp; diver.vy *= damp;
    const sp = Math.hypot(diver.vx, diver.vy);
    if (sp > max) { diver.vx *= max / sp; diver.vy *= max / sp; }
    diver.x += diver.vx * dt;
    diver.y += diver.vy * dt;
    const halfW = DW * s / 2;
    diver.x = Math.min(Math.max(diver.x, halfW), W - halfW);
    diver.y = Math.min(Math.max(diver.y, surface - 2), H - 26 - DH * s / 2);
    if (Math.abs(diver.vx) > 12) diver.face = diver.vx > 0 ? 1 : -1;
    diver.anim += dt * (sp > 20 ? 6 : 1.5);

    // 숨비소리: 깊이 들어갔다가 물 위로 나오면 "호오이~"
    if (diver.y > surface + 70) deep = true;
    if (deep && diver.y < surface + 6) {
      deep = false;
      speech = { text: '호오이~', until: t + 1.6 };
    }
    // 숨방울
    if (diver.y > surface + 16 && Math.random() < dt * 2.2) {
      bubbles.push({ x: diver.x + diver.face * halfW * 0.7, y: diver.y - 8, r: Math.random() < 0.5 ? 2 : 4 });
    }
    bubbles.forEach(b => { b.y -= 40 * dt; b.x += Math.sin(t * 4 + b.y * 0.1) * 0.3; });
    bubbles = bubbles.filter(b => b.y > surface);

    // 테왁은 해녀를 느리게 따라온다
    tewak.x += (diver.x - diver.face * 20 - tewak.x) * Math.min(1, dt * 1.4);
    tewak.x = Math.min(Math.max(tewak.x, 24), W - 24);

    // 물방울 떠다니기
    floats.forEach(f => {
      f.x += f.vx * dt;
      if (f.x < f.w / 2 + 4) { f.x = f.w / 2 + 4; f.vx = Math.abs(f.vx); }
      if (f.x > W - f.w / 2 - 4) { f.x = W - f.w / 2 - 4; f.vx = -Math.abs(f.vx); }
      f.y = f.baseY + Math.sin(t * (f.surf ? 2 : 1.1) + f.phase) * (f.surf ? 2.5 : 7);
    });
    // 겹치면 살짝 밀어낸다
    for (let i = 0; i < floats.length; i++) {
      for (let j = i + 1; j < floats.length; j++) {
        const a = floats[i], b = floats[j];
        const ox = (a.w + b.w) / 2 + 6 - Math.abs(a.x - b.x);
        const oy = (a.h + b.h) / 2 + 4 - Math.abs(a.y - b.y);
        if (ox > 0 && oy > 0) {
          const dir = a.x < b.x ? -1 : 1;
          a.x += dir * Math.min(ox, 40) * dt * 2;
          b.x -= dir * Math.min(ox, 40) * dt * 2;
          if (!a.surf && !b.surf) {
            const vd = a.baseY < b.baseY ? -1 : 1;
            a.baseY = Math.min(Math.max(a.baseY + vd * 20 * dt, surface + 40), H - 60);
            b.baseY = Math.min(Math.max(b.baseY - vd * 20 * dt, surface + 40), H - 60);
          }
        }
      }
    }

    flying.forEach(fl => { fl.k += dt / 0.6; });
    flying = flying.filter(fl => fl.k < 1);
    popups.forEach(p => { p.k += dt / 1.1; p.y -= 24 * dt; });
    popups = popups.filter(p => p.k < 1);
    if (target && !holding && Math.hypot(target.x - diver.x, target.y - diver.y) < 8) target = null;
  }

  /* ── 그리기 ── */
  function draw(dt) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    const s = S();

    drawClouds(dt);
    drawFish(dt);
    drawWeeds();

    // 목표 지점 표시
    if (target) {
      const tx = Math.round(target.x), ty = Math.round(target.y);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(tx - 6, ty - 1, 4, 2); ctx.fillRect(tx + 2, ty - 1, 4, 2);
      ctx.fillRect(tx - 1, ty - 6, 2, 4); ctx.fillRect(tx - 1, ty + 2, 2, 4);
    }

    // 물속 물방울(아래 것부터)
    floats.filter(f => !f.surf).forEach(drawFloat);

    // 숨방울
    bubbles.forEach(b => {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(Math.round(b.x), Math.round(b.y), b.r, b.r);
    });

    // 테왁 줄
    const ty = surface - 2 + Math.round(Math.sin(t * 2) * 2);
    const bx = diver.x - diver.face * DW * s * 0.25, by = diver.y - 2;
    ctx.strokeStyle = 'rgba(91,70,54,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tewak.x, ty + 4);
    ctx.quadraticCurveTo((tewak.x + bx) / 2, Math.max(ty, by) + 30, bx, by);
    ctx.stroke();

    drawWaves();
    drawTewak(ctx, Math.round(tewak.x), ty, Math.min(s, 3), api.caughtTiers ? api.caughtTiers() : []);

    // 해녀
    const frame = Math.abs(Math.floor(diver.anim)) % 2;
    const dx = diver.x - DW * s / 2, dy = diver.y - DH * s / 2 + Math.round(Math.sin(t * 3) * 1);
    drawArt(ctx, DIVER[frame], dx, dy, s, diver.face < 0);

    // 물 위 물방울은 해녀 앞에
    floats.filter(f => f.surf).forEach(drawFloat);

    // 건져서 망사리로 날아가는 물방울
    flying.forEach(fl => {
      const e = 1 - Math.pow(1 - fl.k, 3);
      const ex = tewak.x, ey = ty + 16;
      const x = fl.sx + (ex - fl.sx) * e;
      const y = fl.sy + (ey - fl.sy) * e - Math.sin(e * Math.PI) * 50;
      const sc = 1 - e * 0.75;
      drawPill(x, y, Math.max(12, fl.w * sc), Math.max(10, fl.h * sc), TIER_COLOR[fl.note.tier], TIER_SHADE[fl.note.tier]);
    });

    // +향조 글씨
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    popups.forEach(p => {
      ctx.globalAlpha = 1 - p.k;
      ctx.fillStyle = '#fffdf8';
      ctx.fillText(p.text, Math.round(p.x) + 1, Math.round(p.y) + 1);
      ctx.fillStyle = '#e2667a';
      ctx.fillText(p.text, Math.round(p.x), Math.round(p.y));
    });
    ctx.globalAlpha = 1;

    // 숨비소리 말풍선
    if (speech && t < speech.until) {
      const w = measure(speech.text) + 16;
      const x = Math.round(diver.x - w / 2), y = Math.round(diver.y - DH * s - 34);
      ctx.fillStyle = INK; ctx.fillRect(x - 2, y - 2, w + 4, 26);
      ctx.fillStyle = '#fffdf8'; ctx.fillRect(x, y, w, 22);
      ctx.fillStyle = INK; ctx.fillRect(Math.round(diver.x) - 2, y + 24, 4, 4);
      ctx.fillStyle = INK;
      ctx.fillText(speech.text, x + w / 2, y + 11);
    }

    // 다 건졌을 때
    if (!floats.length && !flying.length && api.total && api.total() > 0) {
      const msg = '🧺 모두 건졌어요! 레시피를 확인해 보세요';
      ctx.font = '16px "Galmuri14", "Galmuri11", sans-serif';
      const w = Math.ceil(ctx.measureText(msg).width) + 40;
      drawPill(W / 2, surface + 70, Math.min(W - 20, w), 40, '#fffdf8', '#ecdccb');
      ctx.fillStyle = INK;
      ctx.fillText(msg, W / 2, surface + 69);
    }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    // 첫 프레임의 rAF 시각은 mount 때 잰 시각보다 이를 수 있어 음수가 되지 않게 막는다
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000 || 0));
    last = now;
    t += dt;
    if (!W) { resize(); if (!W) return; }
    update(dt);
    draw(dt);
  }

  /* ── 입력 ── */
  function toLocal(e) {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  const inWater = p => ({ x: p.x, y: Math.max(surface, p.y) });
  function onDown(e) {
    const p = toLocal(e);
    const f = hitFloat(p);
    if (f) { catchFloat(f); return; }          // 물방울을 누르면 담는다
    holding = true; target = inWater(p);        // 빈 물을 누르면 해녀가 헤엄쳐 간다(구경용)
    cv.setPointerCapture?.(e.pointerId);
  }
  function onMove(e) {
    const p = toLocal(e);
    if (holding) target = inWater(p);
    else cv.style.cursor = hitFloat(p) ? 'pointer' : '';
  }
  function onUp() { holding = false; }
  const KEYMAP = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };
  function onKey(e) {
    const k = KEYMAP[e.key];
    if (!k) return;
    if (e.target.closest && e.target.closest('input, textarea')) return;
    keys[k] = e.type === 'keydown';
    e.preventDefault();
  }

  /* ── 공개 ── */
  function mount(canvas, notes, opts) {
    unmount();
    cv = canvas; ctx = cv.getContext('2d');
    api = opts || {};
    scene = api.scene || 'sea';
    W = 0; H = 0; t = 0; last = performance.now();
    floats = []; flying = []; popups = []; bubbles = [];
    resize();
    diver = { x: W * 0.5, y: surface + 40, vx: 0, vy: 0, face: 1, anim: 0 };
    tewak = { x: diver.x - 30 };
    speech = { text: '물질 시작!', until: 1.6 };
    target = null; holding = false; deep = false;
    fishes = Array.from({ length: 3 }, (_, i) => ({ x: rand(0, W), y: rand(surface + 60, H - 80), v: (i % 2 ? -1 : 1) * rand(20, 40), p: rand(0, 6), c: ['#ffb36b', '#ff9db5', '#ffe08a'][i] }));
    clouds = [{ x: W * 0.15, y: 16, v: 6 }, { x: W * 0.55, y: 34, v: 4 }];
    notes.filter(n => !n.caught).forEach(n => spawn(n));
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    ro = new ResizeObserver(() => resize());
    ro.observe(cv);
    raf = requestAnimationFrame(loop);
  }

  function unmount() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (!cv) return;
    cv.removeEventListener('pointerdown', onDown);
    cv.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    if (ro) ro.disconnect();
    Object.keys(keys).forEach(k => { keys[k] = false; });
    cv = null;
  }

  function setScene(s) { scene = s; if (cv) buildBg(); }
  // 물에 떠 있는 향조 중 하나를 아무거나 담는다 (담은 게 없으면 false)
  function catchRandom() {
    if (!cv || !floats.length) return false;
    catchFloat(floats[Math.floor(Math.random() * floats.length)]);
    return true;
  }
  // 망사리에서 뺀 향조는 다시 물에 띄운다
  function release(note) { if (cv) spawn(note); }
  function recolor() { /* 단계가 바뀐 물방울은 다음 프레임에 새 색으로 그려진다 */ }

  /* ── 랜딩 화면의 작은 바다 ── */
  let heroRaf = 0;
  function hero(canvas) {
    cancelAnimationFrame(heroRaf);
    const c = canvas.getContext('2d');
    let start = performance.now();
    const tiers = ['top', 'middle', 'base', 'middle', 'top'];
    const words = ['베르가못', '로즈', '머스크', '자스민', '마린'];
    function frame(now) {
      if (!canvas.isConnected || canvas.offsetParent === null) { heroRaf = 0; return; }
      heroRaf = requestAnimationFrame(frame);
      const r = canvas.getBoundingClientRect();
      const d = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(r.width * d)) { canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d); }
      c.setTransform(d, 0, 0, d, 0, 0);
      c.imageSmoothingEnabled = false;
      const w = r.width, h = r.height, tt = (now - start) / 1000;
      const sf = 62;
      c.clearRect(0, 0, w, h);
      ['#a6e1f7', '#90d4f1', '#7cc6ea'].forEach((col, i) => {
        c.fillStyle = col;
        c.fillRect(0, sf + i * (h - sf) / 3, w, (h - sf) / 3 + 1);
      });
      for (let x = 0; x < w; x += 4) {
        const y = Math.round(Math.sin(x * 0.04 + tt * 1.6) * 2);
        c.fillStyle = '#a6e1f7'; c.fillRect(x, sf - 4 + y, 4, 6);
        c.fillStyle = '#fff'; c.fillRect(x, sf - 4 + y, 4, 2);
      }
      // 떠다니는 향조
      const saveCtx = ctx; ctx = c;
      words.forEach((wd, i) => {
        c.font = FONT;
        const tw = Math.ceil(c.measureText(wd).width) + 30;
        const x = ((i * 130 + tt * (12 + i * 3)) % (w + 120)) - 60;
        const y = (i % 2 ? sf - 2 : sf + 40) + Math.sin(tt * 1.5 + i) * 3;
        drawPill(x, y, tw, 26, TIER_COLOR[tiers[i]], TIER_SHADE[tiers[i]]);
        c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(wd, Math.round(x) + 4, Math.round(y));
      });
      ctx = saveCtx;
      // 해녀 + 테왁
      const dxp = w / 2 + Math.sin(tt * 0.6) * 60;
      const face = Math.cos(tt * 0.6) >= 0 ? 1 : -1;
      const ty = sf - 2 + Math.round(Math.sin(tt * 2) * 2);
      c.strokeStyle = 'rgba(91,70,54,0.55)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(dxp - face * 40, ty + 4); c.quadraticCurveTo(dxp - face * 30, sf + 40, dxp - face * 18, sf + 50); c.stroke();
      drawTewak(c, Math.round(dxp - face * 40), ty, 3, ['top', 'middle', 'base']);
      drawArt(c, DIVER[Math.floor(tt * 4) % 2], dxp - 36, sf + 42 + Math.sin(tt * 3) * 2, 3, face < 0);
    }
    heroRaf = requestAnimationFrame(frame);
  }

  return { mount, unmount, setScene, release, catchRandom, recolor, hero, TIER_COLOR };
})();
