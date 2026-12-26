'use strict';
// 체육관 마룻바닥. 실제 단풍나무 코트처럼 좁은 널을 길이 방향으로 깐다 (단위: m)
function seeded(n) { return () => { n = (n * 16807) % 2147483647; return n / 2147483647; }; }

function paintWood(c, x0, y0, w, h, seed) {
  const rnd = seeded(seed || 7), board = 0.115;
  c.fillStyle = '#d2a469'; c.fillRect(x0, y0, w, h);
  for (let y = y0; y < y0 + h; y += board) {
    let x = x0 - rnd() * 1.6;
    while (x < x0 + w) {
      const len = 0.7 + rnd() * 1.7, k = rnd();
      const l = 57 + (rnd() + rnd() - 1) * 6, hue = 31 + rnd() * 5;
      c.fillStyle = `hsl(${hue},${46 + k * 10}%,${l}%)`;
      c.fillRect(x, y, len, board + 0.01);
      // 나뭇결
      for (let i = 0; i < 3; i++) {
        c.fillStyle = `rgba(96,54,18,${0.03 + rnd() * 0.07})`;
        c.fillRect(x + rnd() * len * 0.4, y + rnd() * board, len * (0.3 + rnd() * 0.5), 0.008 + rnd() * 0.012);
      }
      c.fillStyle = 'rgba(70,38,12,.38)'; c.fillRect(x, y, 0.012, board);
      x += len;
    }
    c.fillStyle = 'rgba(70,38,12,.26)'; c.fillRect(x0, y, w, 0.012);
  }
}

// 코트 전체를 한 번만 그려 두고 매 프레임 그대로 복사한다
function paintCourt(c, M) {
  const X = -M, Y = -M, W = R.L + M * 2, H = R.W + M * 2, mid = R.W / 2;
  paintWood(c, X, Y, W, H, 11);
  // 코트 밖 도색 (널의 결이 비치도록 곱하기로 칠한다)
  c.save();
  c.globalCompositeOperation = 'multiply'; c.fillStyle = '#3c78a8';
  c.beginPath(); c.rect(X, Y, W, H); c.rect(0, R.W, R.L, -R.W); c.fill('evenodd');
  c.restore();

  const seg = (a, b, d, e) => { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); };
  const arc = (x, y, r, a, b) => { c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); };
  // 체육관 바닥에 원래 있는 농구 라인 (흐리게)
  c.strokeStyle = 'rgba(36,58,84,.3)'; c.lineWidth = 0.05;
  arc(R.L / 2, mid, 1.8, 0, 7);
  for (const [x, d] of [[0, 1], [R.L, -1]]) {
    c.fillStyle = 'rgba(36,58,84,.07)'; c.fillRect(Math.min(x, x + d * 5.8), mid - 2.45, 5.8, 4.9);
    c.strokeRect(Math.min(x, x + d * 5.8), mid - 2.45, 5.8, 4.9);
    const a = d === 1 ? -Math.PI / 2 : Math.PI / 2;
    arc(x + d * 5.8, mid, 1.8, a, a + Math.PI);
    const t = Math.acos(1.415 / 6.75), from = d === 1 ? -t : Math.PI - t;
    arc(x + d * 1.575, mid, 6.75, from, from + t * 2);
    for (const y of [0.9, R.W - 0.9]) seg(x, y, x + d * 2.99, y);
  }

  // 파워축구 라인: 흰 테이프
  const tape = () => {
    c.strokeRect(0, 0, R.L, R.W);
    seg(R.L / 2, 0, R.L / 2, R.W);
    for (const [x, d] of [[0, 1], [R.L, -1]])
      c.strokeRect(Math.min(x, x + d * R.AREA_D), mid - R.AREA_W / 2, R.AREA_D, R.AREA_W);
  };
  c.strokeStyle = 'rgba(60,32,10,.35)'; c.lineWidth = 0.115; tape();
  c.strokeStyle = '#f7f6f0'; c.lineWidth = 0.08; tape();
  c.fillStyle = '#f7f6f0';
  for (const x of [R.PEN, R.L / 2, R.L - R.PEN]) { c.beginPath(); c.arc(x, mid, 0.11, 0, 7); c.fill(); }

  // 천장 조명이 바닥 코팅에 비친 빛
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 5; i++) for (const y of [mid - 4.4, mid + 4.4]) {
    c.save(); c.translate(2.8 + i * 5.6, y); c.scale(1.9, 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1.7);
    g.addColorStop(0, 'rgba(255,246,226,.36)'); g.addColorStop(0.3, 'rgba(255,240,212,.17)'); g.addColorStop(1, 'rgba(255,240,212,0)');
    c.fillStyle = g; c.fillRect(-1.7, -1.7, 3.4, 3.4); c.restore();
  }
  c.restore();
  // 가장자리로 갈수록 어둡게
  c.save(); c.translate(R.L / 2, mid); c.scale(W / H, 1);
  const v = c.createRadialGradient(0, 0, H * 0.32, 0, 0, H * 0.74);
  v.addColorStop(0, 'rgba(20,10,4,0)'); v.addColorStop(1, 'rgba(20,10,4,.42)');
  c.fillStyle = v; c.fillRect(-H / 2, -H / 2, H, H); c.restore();
}
