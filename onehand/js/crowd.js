'use strict';
// 관중: 앉아 있다가 골이 들어가면 일어나 환호한다. 2D·3D 화면이 함께 쓴다
// 옵션 cfg.crowd: full(뛰면서 환호, 꽃가루 많이) | calm(일어나서 손만 들고 꽃가루 조금) | off(관중 없음)
const Crowd = (() => {
  const LEN = 5.4;   // 환호가 이어지는 시간(초)
  const SKIN = ['#f1c9a5', '#e8b48c', '#d79a6e', '#a8714a', '#7a4d30'], HAIR = ['#1d1612', '#2b1d14', '#4a2f1c', '#6d4a2a', '#8b8b8b', '#c9a45c'];
  const SHIRT = ['#e8e8ea', '#5b6472', '#c98b2e', '#3f7f5a', '#8a5aa8', '#c75c7a', '#4b8fb3', '#d9c27a'];
  const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  let at = -1e9, team = 0;

  // fan: 응원하는 팀(side 0·1, 2는 중립), 옷 색(team이면 팀 색), 일어나는 때
  function fan(rnd, side) {
    const pick = a => a[Math.floor(rnd() * a.length)];
    return { side: rnd() < 0.22 ? 2 : side, own: rnd() < 0.68, shirt: pick(SHIRT), skin: pick(SKIN), hair: pick(HAIR), join: rnd() < 0.7, late: rnd() * 0.45, end: rnd() * 0.9, beat: rnd() * 6.28, speed: 6 + rnd() * 3, wave: rnd() };
  }
  const shirtOf = f => f.side < 2 && f.own ? COLORS[f.side] : f.shirt;
  const active = now => now - at < (LEN + 1) * 1000;
  // up: 0 앉음 ~ 1 일어섬, hop: 뛰어오른 높이 0~1, sway: 손 흔들기 -1~1
  function pose(f, now) {
    const t = (now - at) / 1000 - f.late;
    if (t < 0 || t > LEN + 1 || !(f.side === team || f.side === 2 && f.join)) return { up: 0, hop: 0, sway: 0 };
    const up = smooth(t / 0.4) * (1 - smooth((t - LEN + 1.4 + f.end - f.late) / 0.7)), full = cfg.crowd === 'full';
    return { up, hop: full ? up * Math.abs(Math.sin(t * f.speed / 2 + f.beat)) : 0, sway: up * Math.sin(t * (full ? f.speed : 2.4) + f.beat) };
  }

  // ---- 위에서 내려다보는 2D 관중석: 위쪽 두 줄, 화면 옆이 남으면 양옆에도 ----
  const STAND = 1.5;
  let seats = null, base = null, sit = null, key = '';
  const depth = () => cfg.crowd === 'off' ? 0 : STAND;
  function build(M, side) {
    const rnd = seeded(23), list = [], W = R.L + M * 2, H = R.W + M * 2;
    const add = (x, y, a) => { if (rnd() < 0.86) list.push({ ...fan(rnd, x < R.L / 2 ? 0 : 1), x: x + (rnd() - 0.5) * 0.1, y: y + (rnd() - 0.5) * 0.08, a }); };
    for (let r = 1; r >= 0; r--) for (let i = 0; i < Math.floor(W / 0.62); i++) add(-M + 0.36 + i * 0.62, -M - 0.42 - r * 0.66, Math.PI / 2);
    for (let r = 0; r < Math.min(3, Math.floor((side - 0.1) / 0.66)); r++) for (let i = 0; i < Math.floor(H / 0.62); i++) {
      add(-M - 0.42 - r * 0.66, -M + 0.36 + i * 0.62, 0); add(R.L + M + 0.42 + r * 0.66, -M + 0.36 + i * 0.62, Math.PI);
    }
    return list;
  }
  function drawFan(c, f, p) {
    const k = 1 + p.up * 0.2 + p.hop * 0.16;
    c.save(); c.translate(f.x, f.y); c.rotate(f.a);
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(0.04 + p.up * 0.1, 0.05 + p.up * 0.1, 0.18 * k, 0.27 * k, 0, 0, 7); c.fill();
    c.translate(p.up * 0.12, 0); c.scale(k, k);
    if (p.up > 0.05) {   // 앞으로 뻗어 흔드는 팔
      c.strokeStyle = f.skin; c.lineWidth = 0.09; c.lineCap = 'round';
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0.02, s * 0.22); c.lineTo(0.02 + 0.3 * p.up, s * (0.27 + 0.05 * p.up) + p.sway * 0.09); c.stroke(); }
    }
    c.fillStyle = shirtOf(f); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 0.025;
    c.beginPath(); c.ellipse(0, 0, 0.15, 0.26, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = f.skin; c.beginPath(); c.arc(0.05, 0, 0.125, 0, 7); c.fill();
    c.fillStyle = f.hair; c.beginPath(); c.arc(0.015, 0, 0.125, 0, 7); c.fill();
    c.restore();
  }
  // ctx는 경기장 좌표(m)로 맞춰진 상태. s: 1m의 픽셀 수, side: 경기장 밖 양옆에 남은 너비(m)
  function draw2(ctx, M, s, side, now) {
    if (!depth()) return;
    const W = R.L + M * 2, H = R.W + M * 2, k = [s, side.toFixed(2), ...COLORS].join(), sx = Math.min(side, 2.2);
    const X = -M - sx, Y = -M - STAND, w = W + sx * 2, h = H + STAND;
    if (k !== key) {
      key = k; seats = build(M, side);
      const layer = () => { const c = canvasOf(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))), g = c.getContext('2d'); g.setTransform(s, 0, 0, s, -X * s, -Y * s); return [c, g]; };
      const [b, g] = layer();
      g.beginPath(); g.rect(X, Y, w, h); g.rect(-M, -M + H, W, -H); g.fillStyle = '#22314d'; g.fill('evenodd');
      g.strokeStyle = 'rgba(255,255,255,.1)'; g.lineWidth = 0.04;
      for (let r = 0; r < 2; r++) { g.beginPath(); g.moveTo(X, -M - 0.08 - r * 0.66); g.lineTo(X + w, -M - 0.08 - r * 0.66); g.stroke(); }
      base = b; const [c2, g2] = layer(); sit = c2; g2.drawImage(b, X, Y, w, h);
      for (const f of seats) drawFan(g2, f, { up: 0, hop: 0, sway: 0 });
    }
    const on = active(now);
    ctx.drawImage(on ? base : sit, X, Y, w, h);
    if (on) for (const f of seats) drawFan(ctx, f, pose(f, now));
  }

  // ---- 꽃가루: 화면 위에 겹친 캔버스에 뿌린다 ----
  let paper = null, bits = [], run = 0;
  function confetti(t) {
    const field = document.querySelector('.field');
    if (!paper) { paper = document.createElement('canvas'); paper.id = 'confetti'; field.insertBefore(paper, $('goalFx')); }
    const w = paper.width = field.clientWidth, h = paper.height = field.clientHeight, full = cfg.crowd === 'full', c = paper.getContext('2d');
    const colors = [COLORS[t], COLORS[t], '#ffffff', '#ffd83d', '#d9f21c'];
    bits = Array.from({ length: full ? 170 : 55 }, () => ({ x: Math.random() * w, y: -Math.random() * h * (full ? 0.9 : 0.6) - 10, v: h * (0.28 + Math.random() * 0.22), r: 4 + Math.random() * 5, a: Math.random() * 6, spin: (Math.random() - 0.5) * (full ? 9 : 2), sway: Math.random() * 6, color: colors[Math.floor(Math.random() * colors.length)] }));
    const id = ++run, start = performance.now(); let last = start; paper.hidden = false;
    (function step(now) {
      if (id !== run) return;
      const dt = Math.min(0.05, Math.max(0, now - last) / 1000), age = (now - start) / 1000; last = now;
      c.clearRect(0, 0, w, h);
      if (age > LEN) { paper.hidden = true; return; }
      c.globalAlpha = clamp((LEN - age) / 0.8, 0, 1);
      for (const b of bits) {
        b.y += b.v * dt; b.a += b.spin * dt; b.sway += dt * 2.5;
        c.save(); c.translate(b.x + Math.sin(b.sway) * 14, b.y); c.rotate(b.a); c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(b.sway * 1.7)));
        c.fillStyle = b.color; c.fillRect(-b.r, -b.r * 0.6, b.r * 2, b.r * 1.2); c.restore();
      }
      requestAnimationFrame(step);
    })(start);
  }

  return {
    LEN, fan, shirtOf, pose, active, depth, draw: draw2,
    // t팀이 득점했다. ours: 화면을 보는 사람의 팀이면 조금 더 크게
    cheer(t, ours) {
      if (cfg.crowd === 'off') return;
      at = performance.now(); team = t; confetti(t); SFX.play('cheer', ours ? 0.95 : 0.65);
    },
    clear() { at = -1e9; run++; if (paper) paper.hidden = true; },
  };
})();
