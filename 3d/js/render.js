'use strict';
let COLORS = ['#1f63d8', '#d8322b'];   // 경기마다 두 나라의 유니폼 색
const light = c => parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5), 16) * 0.11 > 150;
const BALL_COLOR = '#d9f21c';
const BALL_DRAW_R = 0.3;   // 눈에 잘 띄도록 판정 크기(R.BALL_R)보다 크게 그린다

// 공이 굴러갈 길을 점선과 화살촉으로 표시
function drawBallPath(ctx, g) {
  const b = g.ball;
  if (g.state !== 'play' || Math.hypot(b.vx, b.vy) < 1) return;
  const path = predictBall(b), end = path[path.length - 1], prev = path[path.length - 2];
  if (!prev || dist(b, end) < 0.8) return;
  const a = Math.atan2(end.y - prev.y, end.x - prev.x);
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [color, width] of [['rgba(0,0,0,.45)', 0.17], [BALL_COLOR, 0.08]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.setLineDash([0.25, 0.3]);
    ctx.beginPath(); ctx.moveTo(b.x, b.y);
    for (const q of path) ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const [i, side] of [-1, 1].entries())
      ctx[i ? 'lineTo' : 'moveTo'](end.x - Math.cos(a + side * 0.5) * 0.5, end.y - Math.sin(a + side * 0.5) * 0.5);
    ctx.lineTo(end.x, end.y); ctx.closePath(); ctx.stroke();
  }
  ctx.restore();
}

// 굴러간 거리와 방향대로 공의 무늬를 3차원으로 돌린다
const SPOTS = (() => {
  const t = (1 + Math.sqrt(5)) / 2, n = Math.hypot(1, t), out = [];
  for (const a of [-1, 1]) for (const c of [-t, t]) out.push([0, a / n, c / n], [a / n, c / n, 0], [c / n, 0, a / n]);
  return out;
})();
let ballAt = null;
function rollBall(b) {
  const dx = ballAt ? b.x - ballAt.x : 0, dy = ballAt ? b.y - ballAt.y : 0, d = Math.hypot(dx, dy);
  ballAt = { x: b.x, y: b.y };
  if (d < 1e-4 || d > 2) return;
  const ux = -dy / d, uy = dx / d, a = d / BALL_DRAW_R, c = Math.cos(a), s = Math.sin(a);
  for (const p of SPOTS) {
    const [x, y, z] = p, dot = (ux * x + uy * y) * (1 - c);
    p[0] = x * c + uy * z * s + ux * dot;
    p[1] = y * c - ux * z * s + uy * dot;
    p[2] = z * c + (ux * y - uy * x) * s;
  }
}
function drawBall(ctx, b) {
  const r = BALL_DRAW_R, sp = Math.hypot(b.vx, b.vy);
  const disc = (x, y, rad, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); };
  rollBall(b);
  // 잔상: 빠를수록 길다
  if (sp > 1) for (let i = 4; i >= 1; i--)
    disc(b.x - b.vx * i * 0.03, b.y - b.vy * i * 0.03, r * (1 - i * 0.14), `rgba(230,255,90,${0.32 - i * 0.065})`);
  // 바닥 그림자
  const sh = ctx.createRadialGradient(b.x + 0.1, b.y + 0.14, r * 0.3, b.x + 0.1, b.y + 0.14, r * 1.45);
  sh.addColorStop(0, 'rgba(30,14,4,.6)'); sh.addColorStop(1, 'rgba(30,14,4,0)');
  disc(b.x + 0.1, b.y + 0.14, r * 1.45, sh);
  disc(b.x, b.y, r, BALL_COLOR);
  ctx.save();
  ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, 7); ctx.clip();
  for (const [x, y, z] of SPOTS) {
    if (z < 0.05) continue;
    ctx.save(); ctx.translate(b.x + x * r, b.y + y * r); ctx.rotate(Math.atan2(y, x)); ctx.scale(z, 1);
    disc(0, 0, r * 0.27, '#1f2a30'); ctx.restore();
  }
  const g = ctx.createRadialGradient(b.x - r * 0.35, b.y - r * 0.4, r * 0.05, b.x, b.y, r);
  g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.3, 'rgba(255,255,255,.12)');
  g.addColorStop(0.7, 'rgba(40,50,0,.1)'); g.addColorStop(1, 'rgba(25,32,0,.6)');
  disc(b.x, b.y, r, g);
  ctx.restore();
  // 공을 놓치지 않도록 깜빡이는 테두리
  const pulse = (Math.sin(performance.now() / 180) + 1) / 2;
  ctx.strokeStyle = `rgba(255,255,255,${0.85 - pulse * 0.5})`; ctx.lineWidth = 0.06;
  ctx.beginPath(); ctx.arc(b.x, b.y, r + 0.14 + pulse * 0.12, 0, 7); ctx.stroke();
}

// ---- 경기용 휠체어 이미지 ----
// chairN.webp: 유니폼·차체가 흰색인 이미지, chairN-mask.webp: 팀 색을 입힐 부분
const SPRITE_M = 1.5;   // 이미지 한 변의 실제 길이(m)
const CHAIRS = [1, 2, 3, 4].map(n => ['', '-mask'].map(k => {
  const im = new Image(); im.src = `images/chair${n}${k}.webp`; return im;
}));
const sprites = new Map();
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function shrink(src, size) {   // 절반씩 줄여야 작은 크기에서도 또렷하다
  let cur = src;
  while (cur.width / 2 >= size) { const c = canvasOf(cur.width / 2, cur.width / 2); c.getContext('2d').drawImage(cur, 0, 0, c.width, c.height); cur = c; }
  const c = canvasOf(size, size), k = c.getContext('2d');
  k.imageSmoothingQuality = 'high'; k.drawImage(cur, 0, 0, size, size);
  return c;
}
// shirt: 상의만 다른 색일 때 (골키퍼). 차체는 팀 색 그대로
function chairSprite(n, color, scale, shirt = color) {
  const size = Math.max(24, Math.min(384, Math.round(SPRITE_M * scale))), key = n + color + shirt + size;
  if (sprites.has(key)) return sprites.get(key);
  const [base, mask] = CHAIRS[n];
  if (![base, mask].every(i => i.complete && i.naturalWidth)) return null;
  if (sprites.size > 40) sprites.clear();
  const N = 384, layer = canvasOf(N, N), k = layer.getContext('2d'), inv = canvasOf(N, N), v = inv.getContext('2d');
  k.drawImage(mask, 0, 0, N, N); k.globalCompositeOperation = 'multiply'; k.fillStyle = color; k.fillRect(0, 0, N, N);
  if (shirt !== color) {   // 어깨와 소매가 있는 자리만 다시 칠한다
    k.save(); k.beginPath(); k.rect(N * 0.275, N * 0.314, N * 0.23, N * 0.373); k.clip();
    k.globalCompositeOperation = 'source-over'; k.drawImage(mask, 0, 0, N, N); k.globalCompositeOperation = 'multiply'; k.fillStyle = shirt; k.fillRect(0, 0, N, N); k.restore();
  }
 
  v.fillStyle = '#fff'; v.fillRect(0, 0, N, N); v.globalCompositeOperation = 'difference'; v.drawImage(mask, 0, 0, N, N);
  k.globalCompositeOperation = 'lighter'; k.drawImage(inv, 0, 0);
  const out = canvasOf(N, N), o = out.getContext('2d');
  o.drawImage(base, 0, 0, N, N); o.globalCompositeOperation = 'multiply'; o.drawImage(layer, 0, 0);
  o.globalCompositeOperation = 'destination-in'; o.drawImage(base, 0, 0, N, N);
  // 부드러운 바닥 그림자: 작게 줄인 윤곽을 다시 늘린다
  const shade = shrink(base, 30), d = shade.getContext('2d');
  d.globalCompositeOperation = 'source-in'; d.fillStyle = 'rgba(32,15,4,.62)'; d.fillRect(0, 0, 30, 30);
  const s = { body: shrink(out, size), shade };
  sprites.set(key, s);
  return s;
}

const shirtColor = p => p.role === 'GK' ? keeperColors(COLORS)[p.team] : COLORS[p.team];

function drawTag(ctx, p, view, self, ballX) {
  const label = p.role === 'GK' ? 'GK' : String(p.num);
  const text = p.user ? `${label} ${view.duo ? p.owner + 1 + 'P' : self ? '나' : '친구'} · ${ROLES[p.role].name}` : p.team === view.team && p.role !== 'GK' ? `${label} ${ROLES[p.role].name}` : label;
  ctx.font = 'bold 0.52px system-ui, "Malgun Gothic", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 0.3, h = 0.66, top = p.y < 0.2;   // 위쪽 끝에서는 공을 가리지 않게 옆에 단다
  const y = top ? 0 : -1.16, x = top ? (p.x < R.L / 2 ? 1 : -1) * (w / 2 + 1.05) * (Math.abs(ballX - p.x) > 0.3 && (ballX > p.x) === (p.x < R.L / 2) ? -1 : 1) : 0;
  ctx.save(); ctx.translate(x, 0);
  ctx.fillStyle = self ? '#ffe600' : p.user ? '#3cff8f' : shirtColor(p);
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-w / 2, y - h / 2, w, h, 0.12) : ctx.rect(-w / 2, y - h / 2, w, h); ctx.fill();
  if (p.role === 'GK') { ctx.strokeStyle = COLORS[p.team]; ctx.lineWidth = 0.08; ctx.stroke(); }   // 골키퍼 이름표는 팀 색 테두리
  ctx.fillStyle = p.user || light(shirtColor(p)) ? '#111' : '#fff'; ctx.fillText(text, 0, y + 0.02);
  if (p.yellow) { ctx.fillStyle = '#ffd400'; ctx.fillRect(w / 2 + 0.07, y - 0.2, 0.26, 0.4); }
  ctx.restore();
}

// 회전킥 게이지: 공 반대쪽에 세운다. 차고 나면 멈춘 값을 잠깐 보여 준다
function drawGauge(ctx, p, b) {
  const v = p.shot ? p.shot.v : p.gauge;
  if (v === null || v === undefined) return;
  const w = 0.34, h = 1.9, hit = p.shot ? p.shot.perfect : v >= R.PERFECT;
  let side = b.x > p.x ? -1 : 1;
  if (p.x + side * 1.4 < -1 || p.x + side * 1.4 > R.L + 1) side = -side;
  const x = side * 1.3 - w / 2, y = clamp(p.y - h / 2, -1.1, R.W + 1.1 - h) - p.y;
  ctx.globalAlpha = p.shot ? Math.min(1, p.shot.t / 0.3) : 1;
  ctx.fillStyle = 'rgba(10,14,16,.88)'; ctx.fillRect(x - 0.08, y - 0.08, w + 0.16, h + 0.16);
  ctx.fillStyle = 'rgba(255,59,48,.45)'; ctx.fillRect(x, y, w, h * (1 - R.PERFECT));   // 강타 구간
  const g = ctx.createLinearGradient(0, y + h, 0, y);
  g.addColorStop(0, '#36d26a'); g.addColorStop(0.55, '#ffe600'); g.addColorStop(R.PERFECT, '#ff8a00'); g.addColorStop(1, '#ff3b30');
  ctx.fillStyle = g; ctx.fillRect(x, y + h * (1 - v), w, h * v);
  ctx.fillStyle = '#fff'; ctx.fillRect(x - 0.08, y + h * (1 - v) - 0.035, w + 0.16, 0.07);
  ctx.strokeStyle = hit ? '#fff' : 'rgba(255,255,255,.45)'; ctx.lineWidth = hit ? 0.09 : 0.04;
  ctx.strokeRect(x - 0.08, y - 0.08, w + 0.16, h + 0.16);
  if (p.shot) {
    const text = hit ? '강타!' : Math.round(v * 100) + '%', ty = y > -1.1 ? y + h + 0.42 : y - 0.4;
    const ly = p.y + ty > R.W + 1.1 ? y - 0.4 : ty;
    ctx.font = `bold ${hit ? 0.75 : 0.5}px system-ui, "Malgun Gothic", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = 0.18; ctx.strokeStyle = 'rgba(20,12,4,.85)';
    ctx.strokeText(text, x + w / 2, ly); ctx.fillStyle = hit ? '#ff5a4d' : '#fff'; ctx.fillText(text, x + w / 2, ly);
  }
  ctx.globalAlpha = 1;
}

function drawPost(ctx, x, y) {   // 쿠션을 감싼 골포스트
  ctx.fillStyle = 'rgba(32,15,4,.4)';
  ctx.beginPath(); ctx.ellipse(x + 0.2, y + 0.26, 0.42, 0.2, 0.92, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(x - 0.07, y - 0.08, 0.02, x, y, 0.2);
  g.addColorStop(0, '#ffc07a'); g.addColorStop(0.5, '#ff7d14'); g.addColorStop(1, '#a84300');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 0.2, 0, 7); ctx.fill();
}

let court = null;
function courtImage(s, M) {
  if (court && court.s === s) return court.c;
  const c = canvasOf(Math.max(1, Math.round((R.L + M * 2) * s)), Math.max(1, Math.round((R.W + M * 2) * s))), k = c.getContext('2d');
  k.setTransform(s, 0, 0, s, M * s, M * s);
  paintCourt(k, M);
  court = { s, c };
  return c;
}

// 코너킥 방향을 굵은 화살표로. stroke(점들, 색, 굵기)와 fill(점들, 색)만 있으면 2D·3D 어디에나 그린다
function drawCorner(pts, stroke, fill) {
  const [p, q] = pts, d = dist(p, q), ux = (q.x - p.x) / d, uy = (q.y - p.y) / d, at = (r, w = 0) => [p.x + ux * r - uy * w, p.y + uy * r + ux * w];
  const head = [at(d), at(d - 1.05, 0.62), at(d - 1.05, -0.62)], body = [at(0.35), at(d - 0.95)];
  stroke(body, '#fff', 0.56); stroke([...head, head[0], head[1]], '#fff', 0.28); stroke(body, '#e60023', 0.32); fill(head, '#e60023');
}

// view: 화면을 보는 사람 { k: 조종 번호, team }
function draw(ctx, cv, g, showZone, keyName, view) {
  if (g.colors) COLORS = g.colors;
  const M = 1.4, W = R.L + M * 2, H = R.W + M * 2;
  const up = Crowd.depth(), s = Math.min(cv.width / W, cv.height / (H + up));   // up: 위쪽 관중석
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(s, 0, 0, s, (cv.width - W * s) / 2 + M * s, (cv.height - (H + up) * s) / 2 + (M + up) * s);
  Crowd.draw(ctx, M, s, (cv.width / s - W) / 2, performance.now());
  ctx.drawImage(courtImage(s, M), -M, -M, W, H);
  const line = (a, b, c, d) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); };
  const circle = (x, y, r, fill) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); fill ? ctx.fill() : ctx.stroke(); };
  const b = g.ball;
  ctx.setLineDash([0.3, 0.25]);
  if (g.state === 'setpiece' && g.restart.type !== 'dropped') {
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; circle(b.x, b.y, R.FK_DIST);
  } else if (showZone) {
    const hot = Math.max(g.two[0], g.two[1]) / R.TWO_GRACE;
    ctx.strokeStyle = hot > 0.05 ? `rgba(220,30,30,${0.4 + hot * 0.6})` : 'rgba(255,255,255,.35)';
    circle(b.x, b.y, R.ZONE);
  }
  ctx.setLineDash([]);
  const corner = cornerPath(g);
  if (corner) {
    const trace = q => { ctx.beginPath(); q.forEach((o, i) => ctx[i ? 'lineTo' : 'moveTo'](...o)); };
    ctx.lineCap = ctx.lineJoin = 'round';
    drawCorner(corner, (q, c, w) => { trace(q); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }, (q, c) => { trace(q); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); });
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.lineWidth = 0.06;
  } else drawBallPath(ctx, g);
  const list = g.players.filter(p => !p.off);
  const H2 = SPRITE_M / 2, art = new Map(list.map(p => [p, chairSprite(p.num - 1, COLORS[p.team], s, shirtColor(p))]));
  // 그림자를 먼저 깔아야 다른 휠체어 위에 얹히지 않는다
  for (const p of list) if (art.get(p)) {
    ctx.save(); ctx.translate(p.x + 0.1, p.y + 0.15); ctx.rotate(p.a);
    ctx.drawImage(art.get(p).shade, -H2, -H2, SPRITE_M, SPRITE_M); ctx.restore();
  }
  for (const p of list) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const self = p.user && p.owner === view.k;   // 2인 대전에서는 1P 노랑, 2P 초록
    if (p.user) {
      ctx.fillStyle = self ? 'rgba(255,230,0,.2)' : 'rgba(60,255,143,.2)'; circle(0, 0, 0.88 + p.flash, true);
      ctx.strokeStyle = self ? '#ffe600' : '#3cff8f'; ctx.lineWidth = 0.09; circle(0, 0, 0.88 + p.flash);
    }
    ctx.rotate(p.a);
    if (p.kick && p.kick.type === 'spin') {   // 회전 궤적
      ctx.lineWidth = 0.1; ctx.strokeStyle = 'rgba(255,255,255,.65)';
      for (const a of [0, Math.PI]) { ctx.beginPath(); ctx.arc(0, 0, 0.8, a - 0.9, a + 0.3); ctx.stroke(); }
    }
    if (art.get(p)) ctx.drawImage(art.get(p).body, -H2, -H2, SPRITE_M, SPRITE_M);
    else { ctx.fillStyle = COLORS[p.team]; ctx.fillRect(-0.6, -0.36, 1.2, 0.72); }   // 이미지를 받는 동안
    if (p.kick) { ctx.strokeStyle = '#ffe600'; ctx.lineWidth = 0.07; ctx.beginPath(); ctx.moveTo(0.42, -0.37); ctx.quadraticCurveTo(0.68, -0.3, 0.64, 0); ctx.quadraticCurveTo(0.68, 0.3, 0.42, 0.37); ctx.stroke(); }
    ctx.restore();
  }
  for (const x of [0, R.L]) for (const side of [-1, 1]) drawPost(ctx, x, CY + side * R.GOAL_W / 2);
  for (const p of list) { ctx.save(); ctx.translate(p.x, p.y); drawTag(ctx, p, view, p.user && p.owner === view.k, b.x); if (p.user && (view.duo || p.owner === view.k)) drawGauge(ctx, p, b); ctx.restore(); }
  // 회전킥 거리 안이면 1번·5번 구역을 두 번 탭했을 때 공이 나갈 방향을 안내. 노란색은 2~4번 구역의 자동 방향
  for (const me of g.players.filter(p => p.user && (view.duo || p.owner === view.k) && !p.off)) if (!me.kick && dist(me, b) <= 1.35) {
    const bearing = Math.atan2(b.y - me.y, b.x - me.x), p2 = view.duo && me.owner === 1, auto = p2 ? 0 : autoSide(g, me);   // 2P는 키나 버튼 이름으로
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.font = 'bold 0.6px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [side, label] of p2 ? [[1, keyName('spinR', 1)], [-1, keyName('spinL', 1)]] : [[1, '1'], [-1, '5']]) {
      const a = bearing + side * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
      for (const [color, width] of [['rgba(20,12,4,.8)', 0.22], [side === auto ? '#ffe600' : '#fff', 0.1]]) {
        ctx.strokeStyle = ctx.fillStyle = color; ctx.lineWidth = width;
        line(b.x + c * 0.35, b.y + s * 0.35, b.x + c * 1.5, b.y + s * 1.5);
        for (const d of [0.22, -0.22]) line(b.x + c * 1.5, b.y + s * 1.5, b.x + Math.cos(a + d) * 1.15, b.y + Math.sin(a + d) * 1.15);
        ctx[width > 0.2 ? 'strokeText' : 'fillText'](label, b.x + c * 1.95, b.y + s * 1.95);
      }
    }
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
  }
  drawBall(ctx, b);
  const rs = g.state === 'setpiece' ? g.restart : null;
  if (!rs || rs.taker === null) return;
  const kicker = g.players[rs.taker], myKick = kicker.user && (view.duo || kicker.owner === view.k), who = view.duo ? kicker.owner : 0;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tx = clamp(b.x, 4, R.L - 4), ty = b.y < 3.5 ? b.y + 2.2 : b.y - 2.2;
  if (myKick) {
    const tip = !who ? `${view.duo ? '1P: ' : ''}탭: 전진슛 · 두 번 탭: 회전슛` : `2P: ${keyName('fwd', who)} · ${keyName('spinL', who)} · ${keyName('spinR', who)} ${who && padP2() ? '버튼으로' : '키로'} 차세요`;
    ctx.fillStyle = '#ffe600'; ctx.font = 'bold 0.6px sans-serif';
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(20,12,4,.85)'; ctx.lineWidth = 0.18; ctx.strokeText(tip, tx, ty);
    ctx.fillText(tip, tx, ty);
  }
  if (rs.left === undefined) return;
  // 제한 시간 카운트다운
  const n = Math.max(1, Math.ceil(rs.left));
  const size = myKick ? 2.6 : 1.3, cy = myKick ? CY : ty;
  ctx.font = `bold ${size}px sans-serif`;
  ctx.lineWidth = size * 0.12; ctx.strokeStyle = 'rgba(0,0,0,.75)';
  ctx.fillStyle = rs.left <= 1 ? '#ff3b30' : myKick ? '#ffe600' : '#fff';
  const cx = myKick ? R.L / 2 : clamp(b.x, 1, R.L - 1), y = myKick ? cy : ty + (b.y < 3.5 ? 1.1 : -1.1);
  ctx.strokeText(n, cx, y); ctx.fillText(n, cx, y);
  if (myKick) {
    ctx.font = 'bold 0.7px sans-serif'; ctx.lineWidth = 0.1;
    const call = view.duo ? who + 1 + 'P 킥!' : '내 킥!';
    ctx.strokeText(call, cx, y - 1.9); ctx.fillText(call, cx, y - 1.9);
  }
}
