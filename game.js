'use strict';
// 물리와 심판
const CY = R.W / 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const CHAIR = { hl: 0.62, hw: 0.38 };

function createGame(cfg) {
  const g = {
    cfg, time: 0, half: 1, halfLen: cfg.minutes * 60, score: [0, 0], dir: [1, -1],
    players: [], ball: { x: R.L / 2, y: CY, vx: 0, vy: 0 },
    state: 'setpiece', restart: null, banner: null, pause: 0, after: null,
    lastTouch: null, indirect: null, taker: null, two: [0, 0], area: [0, 0], stuck: 0,
    stats: {}, events: [],
    kicks: 0, ctrl: [], auto: cfg.switch === 'auto', switchedFor: null,
  };
  // friend: 2인 접속한 상대 { mode: 'versus' | 'coop', me, tactic, squad }
  const friend = cfg.friend, versus = friend && friend.mode === 'versus';
  const oppTactic = versus ? friend.tactic : cfg.oppTactic || Object.keys(TACTICS)[Math.floor(Math.random() * 4)];
  g.tactic = [cfg.tactic, oppTactic];
  g.teams = [cfg.team, cfg.opp]; g.colors = teamColors(cfg.team, cfg.opp);
  for (let t = 0; t < 2; t++) for (let i = 0; i < R.TEAM; i++) {
    const s = t === 0 ? cfg.squad[i] : versus ? friend.squad[i] : { role: TACTICS[oppTactic].roles[i] };
    g.players.push({ id: t * R.TEAM + i, team: t, num: i + 1, role: s.role, ...playerStats(g.teams[t], s.role),
      user: false, owner: -1, flash: 0, x: 0, y: 0, a: 0, v: 0, w: 0, vx: 0, vy: 0,
      kick: null, cool: 0, noBall: 0, fouls: 0, yellow: 0, off: false, ramCool: 0, inArea: -1, think: 0, plan: null,
      gauge: null, gaugeT: 0, gaugeP: 0, shot: null });
  }
  g.ctrl.push({ team: 0, me: cfg.me, cool: 0 });
  if (versus) g.ctrl.push({ team: 1, me: R.TEAM + friend.me, cool: 0 });
  else if (friend) g.ctrl.push({ team: 0, me: friend.me !== cfg.me ? friend.me : (cfg.me + 3) % R.TEAM, cool: 0 });
  markUsers(g);
  kickoff(g, 0, 'start');
  return g;
}

function markUsers(g) {
  for (const p of g.players) { p.owner = g.ctrl.findIndex(c => c.me === p.id); p.user = p.owner >= 0; }
}

const active = (g, t) => g.players.filter(p => !p.off && (t === undefined || p.team === t));
const ownGoalX = (g, t) => g.dir[t] === 1 ? 0 : R.L;
const oppGoalX = (g, t) => g.dir[t] === 1 ? R.L : 0;
const inArea = (g, t, pt) => Math.abs(pt.x - ownGoalX(g, t)) <= R.AREA_D && Math.abs(pt.y - CY) <= R.AREA_W / 2;
// 공격 방향 기준 좌표 (u: 우리 골라인 0 → 상대 골라인 1, v: 왼쪽 0 → 오른쪽 1)
const toWorld = (g, t, u, v) => g.dir[t] === 1 ? { x: u * R.L, y: v * R.W } : { x: (1 - u) * R.L, y: (1 - v) * R.W };
const toU = (g, t, pt) => g.dir[t] === 1 ? pt.x / R.L : 1 - pt.x / R.L;

function say(g, title, sub, secs) { g.banner = { title, sub: sub || '', t: secs || 2 }; }
function count(g, k) { g.stats[k] = (g.stats[k] || 0) + 1; }

function place(p, x, y, a) { p.x = x; p.y = y; p.a = a; p.v = p.w = p.vx = p.vy = 0; p.kick = null; p.cool = p.noBall = 0; }

function kickoff(g, team, whistle) {
  for (const p of active(g)) {
    let s;
    if (p.role === 'GK') s = toWorld(g, p.team, 0.04, 0.5);
    else {
      const r = ROLES[p.role];
      s = toWorld(g, p.team, clamp(0.5 + r.off * 0.6 - 0.14, 0.14, 0.44), r.v);
    }
    place(p, s.x, s.y, g.dir[p.team] === 1 ? 0 : Math.PI);
  }
  setPiece(g, 'kickoff', team, { x: R.L / 2, y: CY });
  g.events.push(whistle);
}

const NAMES = { kickoff: '킥오프', kickin: '킥인', goalkick: '골킥', corner: '코너킥',
  direct: '직접 프리킥', indirect: '간접 프리킥', penalty: '페널티킥', dropped: '드롭볼' };

const TIMED = ['direct', 'indirect', 'corner'];

function setPiece(g, type, team, spot, reason) {
  const b = g.ball;
  b.x = spot.x; b.y = spot.y; b.vx = b.vy = 0;
  g.two = [0, 0]; g.area = [0, 0]; g.stuck = 0; g.indirect = null; g.taker = null;
  for (const p of g.players) { p.kick = null; p.inArea = -1; }
  if (type !== 'kickoff') g.events.push('stop');
  g.state = 'setpiece';
  g.restart = { type, team, spot: { ...spot }, wait: 0, taker: null };
  g.guard = null;
  if (type !== 'dropped') pickTaker(g);
  setGuard(g);
  if (type === 'penalty') setKeeper(g);
  const who = type === 'dropped' ? '' : '@' + team;
  say(g, reason || NAMES[type], reason ? NAMES[type] + (who && ' · ' + who) : who, 2);
}

function pickTaker(g) {
  const rs = g.restart, t = rs.team, list = active(g, t);
  const mine = p => p.user && !g.auto;   // 선수 고정일 때만 내 선수를 키커로 우선
  let pool = list;
  if (rs.type === 'goalkick') pool = list.filter(p => p.role === 'GK' || mine(p));
  else if (rs.type !== 'penalty') pool = list.filter(p => p.role !== 'GK');
  if (!pool.length) pool = list;
  const score = p => {
    if (rs.type === 'kickoff') return mine(p) ? 0 : 10 - (ROLES[p.role].off || 0);
    if (rs.type === 'penalty') return mine(p) ? 0 : (p.role === 'FW' ? 1 : p.role === 'GK' ? 9 : 2);
    return dist(p, rs.spot) * (mine(p) ? 0.6 : 1);
  };
  const p = pool.slice().sort((a, b) => score(a) - score(b))[0];
  rs.taker = p.id;
  // 키커를 공 뒤에 세운다
  let tx = oppGoalX(g, t), ty = CY;
  if (rs.type === 'kickin') { tx = rs.spot.x + g.dir[t] * 4; ty = CY; }
  if (rs.type === 'corner') { tx = tx === 0 ? 3.5 : R.L - 3.5; }
  if (rs.type === 'kickoff') { tx = R.L / 2 + g.dir[t] * 5; ty = CY - 2; }
  const a = Math.atan2(ty - rs.spot.y, tx - rs.spot.x);
  place(p, rs.spot.x - Math.cos(a) * 1.05, rs.spot.y - Math.sin(a) * 1.05, a);
}

// 자기 진영에서 상대의 프리킥·코너킥: 골키퍼와 수비수 1명이 골라인에 선다
// (골 에어리어는 2명까지라 나머지는 밖에서 수비)
const DEF_ROLES = ['DF', 'LD', 'RD', 'CM'];
function setGuard(g) {
  const rs = g.restart, t = 1 - rs.team;
  if (!['direct', 'indirect', 'corner'].includes(rs.type)) return;
  const gx = ownGoalX(g, t);
  if (Math.abs(rs.spot.x - gx) > R.L / 2) return;
  const list = active(g, t);
  const keeper = list.find(p => p.role === 'GK');
  const defender = list.filter(p => DEF_ROLES.includes(p.role))
    .sort((a, b) => (g.auto ? 0 : b.user - a.user) || Math.abs(a.x - gx) - Math.abs(b.x - gx))[0];
  const side = rs.spot.y >= CY ? 1 : -1;
  g.guard = { team: t, spots: {}, left: 2.5 };
  for (const [p, y] of [[keeper, CY - side * 0.8], [defender, CY + side * 1.7]]) {
    if (!p) continue;
    const spot = { x: gx + g.dir[t] * 0.65, y };
    g.guard.spots[p.id] = spot;
    place(p, spot.x, spot.y, Math.atan2(rs.spot.y - y, rs.spot.x - spot.x));
  }
}

// 페널티킥: 골키퍼를 골라인 가운데에 세운다. 골키퍼가 퇴장당했으면 골대에서 가장 가까운 선수가 대신한다
const LINE_X = 0.4;   // 골라인에서 앞으로 나온 거리 (m)
function setKeeper(g) {
  const rs = g.restart, t = 1 - rs.team, gx = ownGoalX(g, t), list = active(g, t);
  const p = list.find(q => q.role === 'GK') || list.sort((a, b) => Math.abs(a.x - gx) - Math.abs(b.x - gx))[0];
  if (!p) return;
  rs.keeper = p.id;
  place(p, gx + g.dir[t] * LINE_X, CY, Math.atan2(rs.spot.y - CY, rs.spot.x - gx));
}

// 공에서 휠체어 가장 가까운 부분까지의 거리
function chairDist(p, pt) {
  const c = Math.cos(p.a), s = Math.sin(p.a), dx = pt.x - p.x, dy = pt.y - p.y;
  const lx = dx * c + dy * s, ly = -dx * s + dy * c;
  return Math.hypot(lx - clamp(lx, -CHAIR.hl, CHAIR.hl), ly - clamp(ly, -CHAIR.hw, CHAIR.hw));
}

// 세트피스 중 거리 규정
function enforceDistances(g) {
  const rs = g.restart, s = rs.spot;
  for (const p of active(g)) {
    if (p.id === rs.taker) continue;
    if (p.id === rs.keeper) {   // 찰 때까지 골라인을 벗어나지 못하고 좌우로만 움직인다
      const x = ownGoalX(g, p.team) + g.dir[p.team] * LINE_X, half = R.GOAL_W / 2 - 0.4;
      if (Math.abs(p.x - x) > 0.3) { p.x = clamp(p.x, x - 0.3, x + 0.3); p.v = 0; }
      if (Math.abs(p.y - CY) > half) { p.y = clamp(p.y, CY - half, CY + half); p.v = 0; }
      continue;
    }
    let min = 0;
    if (rs.type === 'dropped') min = 2;
    else if (p.team !== rs.team) min = R.FK_DIST;
    else min = 2;
    const gx = ownGoalX(g, p.team);
    const onLine = p.team !== rs.team && Math.abs(p.x - gx) < 0.9 && Math.abs(p.y - CY) <= R.GOAL_W / 2 && rs.type !== 'penalty';
    if (rs.type === 'penalty') {
      // 키커와 골키퍼 외에는 공 뒤쪽
      const back = oppGoalX(g, rs.team) === 0 ? 1 : -1;
      if ((p.x - s.x) * back < 0.6) p.x = s.x + back * 0.6;
    }
    if (onLine) continue;
    let dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
    // 상대 팀은 휠체어 전체가 5m 밖
    const gap = min === R.FK_DIST ? chairDist(p, s) : d;
    if (gap >= min) continue;
    if (min === R.FK_DIST) min = d + (min - gap) + 0.01;
    if (d < 0.01) { dx = R.L / 2 - s.x || 1; dy = 0.1; d = Math.hypot(dx, dy); }
    p.x = s.x + dx / d * min; p.y = s.y + dy / d * min; p.v = 0;
    if (p.x < -0.5 || p.x > R.L + 0.5 || p.y < -0.5 || p.y > R.W + 0.5) {
      const a = Math.atan2(CY - s.y, R.L / 2 - s.x) + (p.id % 4 - 1.5) * 0.35;
      const far = rs.type === 'dropped' || p.team === rs.team ? min : R.FK_DIST + CHAIR.hl;
      p.x = s.x + Math.cos(a) * far; p.y = s.y + Math.sin(a) * far;
    }
  }
  // 골라인 수비 2명 외의 수비 선수는 골 에어리어 밖, 공에서 5m 밖에 선다
  if (!g.guard) return;
  const t = g.guard.team, gx = ownGoalX(g, t), x = gx + g.dir[t] * (R.AREA_D + 0.25);
  const need = R.FK_DIST + Math.hypot(CHAIR.hl, CHAIR.hw) + 0.02;
  for (const p of active(g, t)) {
    if (g.guard.spots[p.id] || !inArea(g, t, p)) continue;
    const half = Math.sqrt(Math.max(0, need * need - (x - s.x) * (x - s.x)));
    const ys = [s.y - half, s.y + half].filter(y => y > 0 && y < R.W);
    let y = half === 0 ? p.y : ys.sort((a, c) => Math.abs(a - p.y) - Math.abs(c - p.y))[0];
    if (y === undefined) y = s.y < CY ? R.W - 0.5 : 0.5;
    p.x = x; p.y = y; p.v = 0;
  }
}

function touch(g, p) {
  const b = g.ball;
  if (g.state === 'setpiece') {
    const rs = g.restart;
    if (rs.type !== 'dropped' && p.id !== rs.taker) return false;
    g.state = 'play';
    if (rs.type !== 'dropped') g.taker = { id: p.id, apart: 0 };
    if (rs.type === 'indirect') g.indirect = p.id;
    g.lastTouch = p;
    return true;
  }
  if (g.taker) {
    if (g.taker.id !== p.id) g.taker = null;
    else if (g.taker.apart > 0.35) {   // 키커의 재접촉 (2회 터치)
      count(g, 'double');
      setPiece(g, 'indirect', 1 - p.team, { x: clamp(b.x, 0.3, R.L - 0.3), y: clamp(b.y, 0.3, R.W - 0.3) }, '키커 2회 터치');
      return false;
    }
  }
  if (g.indirect !== null && g.indirect !== p.id) g.indirect = null;
  g.lastTouch = p;
  return true;
}

// 지금 속도로 굴러가면 공이 지나갈 길 (stepBall과 같은 감속). 선 밖으로 나가면 거기서 끝
function predictBall(b, horizon = 2.5, dt = 0.1) {
  let { x, y, vx, vy } = b;
  const path = [{ x, y, t: 0 }];
  for (let i = 1; i * dt <= horizon + 1e-9; i++) {
    const sp = Math.hypot(vx, vy);
    if (sp < 0.05) break;
    const n = Math.max(0, sp - (0.8 + 0.22 * sp) * dt) / sp;
    vx *= n; vy *= n; x += vx * dt; y += vy * dt;
    const out = x < 0 || x > R.L || y < 0 || y > R.W;
    path.push({ x: clamp(x, 0, R.L), y: clamp(y, 0, R.W), t: i * dt });
    if (out) break;
  }
  return path;
}

// side: -1 왼쪽(반시계) 회전, 1 오른쪽(시계) 회전
function startKick(g, p, type, side) {
  if (p.off || p.kick || p.cool > 0) return false;
  const b = g.ball;
  if (type === 'spin') {
    side = side || (angDiff(Math.atan2(b.y - p.y, b.x - p.x), p.a) >= 0 ? 1 : -1);
    const time = p.user ? R.USER_SPIN : R.SPIN;
    p.kick = { type, t: time, time, turned: 0, a0: p.a, side, done: false, power: 1 };
    if (p.user) {   // 키를 누른 순간의 게이지가 세기가 된다
      const v = p.gauge === null ? 0.5 : p.gauge, perfect = v >= R.PERFECT;
      p.kick.power = perfect ? 1.1 : 0.4 + 0.6 * v;
      p.kick.perfect = perfect;
      if (p.gauge !== null) p.shot = { v, perfect, t: 0.8 };
      p.gauge = null;
    }
    p.cool = p.user ? R.USER_SPIN_COOL : R.SPIN_COOL;
  } else {
    p.kick = { type, t: 0.3, done: false };
    p.cool = 0.7;
  }
  return true;
}

// 사람이 조종하는 선수가 공을 받으면 게이지가 오르내린다. 오래 끌수록 빨라진다
function stepGauge(g, p, dt) {
  if (p.shot && (p.shot.t -= dt) <= 0) p.shot = null;
  const d = dist(p, g.ball);
  if (!p.user || p.kick || p.cool > 0 || g.state !== 'play' && !(g.restart && g.restart.taker === p.id) ||
      d > (p.gauge === null ? R.GAUGE_ON : R.GAUGE_OFF)) { p.gauge = null; return; }
  if (p.gauge === null) p.gaugeT = p.gaugeP = 0;
  p.gaugeT += dt;
  p.gaugeP = (p.gaugeP + dt / (R.GAUGE_SLOW + (R.GAUGE_FAST - R.GAUGE_SLOW) * Math.min(1, p.gaugeT / 4))) % 1;
  p.gauge = 1 - Math.abs(1 - 2 * p.gaugeP);
}

const kickSpeed = (p, type) => type === 'spin' ? 3 + 9 * p.spin / 100 : 2 + 6.5 * p.fwd / 100;

function strike(g, p, angle, speed) {
  if (!touch(g, p)) return;
  const b = g.ball;
  // 수비력: 상대가 가까이 붙으면 킥이 더 흔들린다
  const press = Math.max(0, ...active(g, 1 - p.team).filter(q => dist(q, g.ball) < 2.5).map(q => q.def - 62));
  angle += (Math.random() - 0.5) * (p.err + press * 0.012);
  if (!p.user && Math.random() < p.miss) { angle += (Math.random() - 0.5) * 3; speed *= 0.5; count(g, 'miss'); }
  if (p.kick.cap) speed = Math.min(speed, p.kick.cap);
  b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed;
  p.noBall = 0.3; p.kick.done = true;
  g.kicks++;
  count(g, p.kick.type);
  g.events.push(`kick:${speed.toFixed(1)}:${p.user ? 1 : 0}:${p.kick.perfect ? 1 : 0}`);
}

// cmd: { turn(-1..1), throttle(-1..1) }
function stepPlayer(g, p, cmd, dt) {
  p.cool = Math.max(0, p.cool - dt); p.noBall = Math.max(0, p.noBall - dt); p.ramCool = Math.max(0, p.ramCool - dt);
  const max = R.VMAX;   // 최고 속도는 모든 팀이 같다
  const ox = p.x, oy = p.y, b = g.ball, k = p.kick;
  if (k && k.type === 'spin') {
    const rate = Math.PI * 2 / k.time;
    k.t -= dt; k.turned += rate * dt;
    p.a = k.a0 + k.side * Math.min(k.turned, Math.PI * 2);
    p.v *= 0.8; p.w = k.side * rate;
    if (!k.done && dist(p, b) <= 1.35) {
      const bearing = Math.atan2(b.y - p.y, b.x - p.x);
      // 공은 회전하는 쪽(접선 방향)으로 튕겨 나간다
      if (p.user || Math.abs(angDiff(p.a, bearing)) < Math.max(0.3, rate * dt / 2) || k.t <= 0) strike(g, p, bearing + k.side * Math.PI / 2, kickSpeed(p, 'spin') * k.power);
    }
    if (p.kick && k.t <= 0) { p.kick = null; p.a = k.a0; p.w = 0; }
  } else {
    p.w = cmd.turn * 3.6 * p.turn;
    p.a += p.w * dt;
    let target = clamp(cmd.throttle, -0.6, 1) * max;
    if (k) target = max;
    const acc = (k ? 14 : 5.5 * p.acc) * dt;
    p.v += clamp(target - p.v, -acc, acc);
    if (k) {
      k.t -= dt;
      const dx = b.x - p.x, dy = b.y - p.y, c = Math.cos(p.a), s = Math.sin(p.a);
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      if (!k.done && lx > 0.2 && lx < CHAIR.hl + 0.6 && Math.abs(ly) < 0.55)
        strike(g, p, p.a + clamp(ly, -0.4, 0.4) * 0.35, kickSpeed(p, 'fwd'));
      if (p.kick && k.t <= 0) p.kick = null;
    }
  }
  p.x = clamp(p.x + Math.cos(p.a) * p.v * dt, -0.9, R.L + 0.9);
  p.y = clamp(p.y + Math.sin(p.a) * p.v * dt, -0.9, R.W + 0.9);
  p.vx = (p.x - ox) / dt; p.vy = (p.y - oy) / dt;
}

function ramFoul(g, off, victim, why) {
  if (g.state !== 'play' || off.ramCool > 0) return;
  off.ramCool = 4; off.fouls++; count(g, 'ram');
  let note = why;
  if (off.fouls % 3 === 0) {
    off.yellow++; count(g, 'yellow');
    note += ' · ' + off.num + '번 경고';
    if (off.yellow >= 2) { off.off = true; note = why + ' · ' + off.num + '번 퇴장'; }
  }
  const spot = { x: clamp(victim.x, 0.3, R.L - 0.3), y: clamp(victim.y, 0.3, R.W - 0.3) };
  if (inArea(g, off.team, spot))
    setPiece(g, 'penalty', victim.team, { x: ownGoalX(g, off.team) + g.dir[off.team] * R.PEN, y: CY }, note);
  else setPiece(g, 'direct', victim.team, spot, note);
}

function collidePlayers(g) {
  const list = active(g);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const p = list[i], q = list[j];
    if (Math.abs(p.x - q.x) > 2 || Math.abs(p.y - q.y) > 2) continue;
    let hit = null;
    for (const m of [-0.25, 0.25]) for (const n of [-0.25, 0.25]) {
      const dx = q.x + Math.cos(q.a) * n - p.x - Math.cos(p.a) * m;
      const dy = q.y + Math.sin(q.a) * n - p.y - Math.sin(p.a) * m;
      const d = Math.hypot(dx, dy) || 0.001;
      if (d < 0.76 && (!hit || 0.76 - d > hit.o)) hit = { o: 0.76 - d, nx: dx / d, ny: dy / d };
    }
    if (!hit) continue;
    p.x -= hit.nx * hit.o / 2; p.y -= hit.ny * hit.o / 2;
    q.x += hit.nx * hit.o / 2; q.y += hit.ny * hit.o / 2;
    if (p.team === q.team || g.state !== 'play') continue;
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
    const pin = p.vx * nx + p.vy * ny, qin = -(q.vx * nx + q.vy * ny);
    const [a, v, speed, sx, sy] = pin > qin ? [p, q, pin, -nx, -ny] : [q, p, qin, nx, ny];
    const spinner = [p, q].find(c => c.kick && c.kick.type === 'spin');
    // 풋가드끼리의 접촉은 정상 플레이, 옆·뒤를 세게 들이받으면 반칙
    const front = Math.cos(v.a) * sx + Math.sin(v.a) * sy;
    if (spinner) ramFoul(g, spinner, spinner === p ? q : p, '회전킥 중 상대 접촉');
    else if (speed > 2.3 && front < 0.5 && dist(v, g.ball) > 1.0) ramFoul(g, a, v, '래밍(고의 충돌) 반칙');
    if (g.state !== 'play') return;
    p.v *= 0.97; q.v *= 0.97;
  }
}

function collideBall(g) {
  const b = g.ball, r = R.BALL_R;
  for (const p of active(g)) {
    if (p.noBall > 0 || (p.kick && p.kick.type === 'spin')) continue;
    const c = Math.cos(p.a), s = Math.sin(p.a), dx = b.x - p.x, dy = b.y - p.y;
    const lx = dx * c + dy * s, ly = -dx * s + dy * c;
    let cx = clamp(lx, -CHAIR.hl, CHAIR.hl), cy = clamp(ly, -CHAIR.hw, CHAIR.hw);
    let nx = lx - cx, ny = ly - cy, d = Math.hypot(nx, ny);
    if (d >= r) continue;
    if (d < 1e-6) { nx = lx >= 0 ? 1 : -1; ny = 0; cx = nx * CHAIR.hl; d = 1; } else { nx /= d; ny /= d; }
    if (!touch(g, p)) continue;
    const wx = nx * c - ny * s, wy = nx * s + ny * c;
    const rx = cx * c - cy * s, ry = cx * s + cy * c;
    b.x = p.x + rx + wx * r; b.y = p.y + ry + wy * r;
    const sx = p.vx - p.w * ry, sy = p.vy + p.w * rx;
    const vn = (b.vx - sx) * wx + (b.vy - sy) * wy;
    if (vn < 0) { b.vx -= 1.2 * vn * wx; b.vy -= 1.2 * vn * wy; }
  }
}

function goal(g, team) {
  g.score[team]++; count(g, 'goal');
  say(g, '골!', '@' + team + ' 득점', 2.2);
  g.events.push('stop', 'goal:' + team);
  g.pause = 2.2;
  g.after = g.golden ? () => { g.state = 'over'; g.banner = null; g.events.push('end'); } : () => kickoff(g, 1 - team, 'resume');
}

function stepBall(g, dt) {
  const b = g.ball, sp = Math.hypot(b.vx, b.vy);
  if (sp > 0) {
    const n = Math.max(0, sp - (0.8 + 0.22 * sp) * dt) / sp;
    b.vx *= n; b.vy *= n;
  }
  b.x += b.vx * dt; b.y += b.vy * dt;
  for (const x of [0, R.L]) for (const y of [CY - R.GOAL_W / 2, CY + R.GOAL_W / 2]) {
    const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy), m = R.BALL_R + 0.1;
    if (d < m && d > 0) {
      const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
      b.x = x + nx * m; b.y = y + ny * m;
      if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; }
    }
  }
}

// 공 전체가 선을 넘어야 아웃
function checkOut(g) {
  const b = g.ball, r = R.BALL_R;
  const last = g.lastTouch ? g.lastTouch.team : 0;
  if (b.x < -r || b.x > R.L + r) {
    const gx = b.x < 0 ? 0 : R.L;
    const defend = g.dir[0] === (gx === 0 ? 1 : -1) ? 0 : 1;
    if (Math.abs(b.y - CY) < R.GOAL_W / 2) {
      if (g.indirect !== null) {       // 간접 프리킥은 바로 득점 불가
        const kicker = g.players[g.indirect].team;
        if (kicker !== defend) return setPiece(g, 'goalkick', defend, { x: gx === 0 ? 2.5 : R.L - 2.5, y: CY }, '간접 프리킥 직접 득점 불가');
        return setPiece(g, 'corner', 1 - defend, { x: gx === 0 ? 0.25 : R.L - 0.25, y: b.y < CY ? 0.25 : R.W - 0.25 });
      }
      return goal(g, 1 - defend);
    }
    if (last === defend) { count(g, 'corner'); setPiece(g, 'corner', 1 - defend, { x: gx === 0 ? 0.25 : R.L - 0.25, y: b.y < CY ? 0.25 : R.W - 0.25 }); }
    else { count(g, 'goalkick'); setPiece(g, 'goalkick', defend, { x: gx === 0 ? 2.5 : R.L - 2.5, y: b.y < CY ? CY - 2 : CY + 2 }); }
  } else if (b.y < -r || b.y > R.W + r) {
    count(g, 'kickin');
    setPiece(g, 'kickin', 1 - last, { x: clamp(b.x, 0.3, R.L - 0.3), y: b.y < 0 ? 0.1 : R.W - 0.1 });
  }
}

function referee(g, dt) {
  const b = g.ball;
  const near = active(g).filter(p => dist(p, b) <= R.ZONE);
  // 2-on-1
  for (let t = 0; t < 2; t++) {
    const mates = near.filter(p => p.team === t && !(p.role === 'GK' && inArea(g, t, p)));
    if (mates.length >= 2 && near.some(p => p.team !== t)) g.two[t] += dt;
    else g.two[t] = Math.max(0, g.two[t] - dt * 2);
    if (g.two[t] >= R.TWO_GRACE) {
      count(g, 'two');
      return setPiece(g, 'indirect', 1 - t, { x: clamp(b.x, 0.3, R.L - 0.3), y: clamp(b.y, 0.3, R.W - 0.3) }, '2-on-1 반칙');
    }
  }
  // 3-in-the-goal-area
  for (let t = 0; t < 2; t++) {
    const inside = active(g, t).filter(p => {
      const is = inArea(g, t, p);
      if (!is) p.inArea = -1; else if (p.inArea < 0) p.inArea = g.time;
      return is;
    });
    g.area[t] = inside.length >= 3 ? g.area[t] + dt : 0;
    if (g.area[t] >= R.AREA_GRACE) {
      count(g, 'three');
      const late = inside.sort((a, c) => c.inArea - a.inArea)[0];
      return setPiece(g, 'indirect', 1 - t, { x: clamp(late.x, 0.3, R.L - 0.3), y: clamp(late.y, 0.3, R.W - 0.3) }, '골 에어리어 3인 반칙');
    }
  }
  // 공이 양 팀 사이에 끼면 드롭볼
  const touching = active(g).filter(p => dist(p, b) < 1.3);
  if (Math.hypot(b.vx, b.vy) < 0.6 && touching.some(p => p.team === 0) && touching.some(p => p.team === 1)) g.stuck += dt;
  else g.stuck = 0;
  if (g.stuck > 2.5) { count(g, 'dropped'); setPiece(g, 'dropped', 0, { x: clamp(b.x, 1, R.L - 1), y: clamp(b.y, 1, R.W - 1) }); }
}

function step(g, dt, cmds) {
  if (g.banner && (g.banner.t -= dt) <= 0) g.banner = null;
  if (g.state === 'halftime' || g.state === 'over') return;
  if (g.pause > 0) {
    if ((g.pause -= dt) <= 0) { const f = g.after; g.after = null; f && f(); }
    return;
  }
  if (g.state === 'play') {
    g.time += dt;
    if (g.guard && (g.guard.left -= dt) <= 0) g.guard = null;
  }
  for (const p of active(g)) {
    const c = cmds[p.id] || { turn: 0, throttle: 0 };
    if (c.kick && !(g.state === 'setpiece' && g.restart.wait < R.READY) && startKick(g, p, c.kick, c.side)) p.kick.cap = c.cap;
    stepPlayer(g, p, c, dt);
    stepGauge(g, p, dt);
  }
  collidePlayers(g);
  if (g.state === 'setpiece') {
    const rs = g.restart;
    // 반칙 뒤에는 준비가 되면 재개 호루라기
    if (['direct', 'indirect', 'penalty', 'dropped'].includes(rs.type) && rs.wait < R.READY && rs.wait + dt >= R.READY) g.events.push('resume');
    rs.wait += dt;
    enforceDistances(g);
    if (TIMED.includes(rs.type)) {
      rs.left = R.KICK_LIMIT - Math.max(0, rs.wait - R.READY);
      // 3초 안에 못 차면 상대의 간접 프리킥 (차는 동작 중이면 끝까지 본다)
      if (rs.left <= 0 && !g.players[rs.taker].kick) {
        count(g, 'late');
        return setPiece(g, 'indirect', 1 - rs.team, rs.spot, '3초 안에 차지 못함');
      }
    }
    if (rs.type === 'dropped') { if (rs.wait > 1.5) g.state = 'play'; }
    else if (rs.wait >= R.READY) collideBall(g);
    else { const t = g.players[rs.taker]; if (dist(t, g.ball) < 0.85) { t.x -= Math.cos(t.a) * t.v * dt; t.y -= Math.sin(t.a) * t.v * dt; t.v = 0; } }
  } else collideBall(g);
  if (g.state === 'play') {
    stepBall(g, dt);
    if (g.taker) {
      const p = g.players[g.taker.id];
      if (dist(p, g.ball) > 1.05) g.taker.apart += dt;
    }
    checkOut(g);
    if (g.state === 'play' && g.pause <= 0) referee(g, dt);
    if (g.pause <= 0 && !g.golden && g.time >= g.halfLen * g.half) {
      if (g.half === 1) { g.state = 'halftime'; g.banner = null; g.events.push('half'); }
      else if (g.cfg.ko && g.score[0] === g.score[1]) { g.golden = true; say(g, '연장전', '먼저 넣는 팀이 승리', 3); g.events.push('stop', 'resume'); }
      else { g.state = 'over'; g.banner = null; g.events.push('end'); }
    }
  }
}

function secondHalf(g) {
  g.half = 2; g.dir = [-1, 1]; g.lastTouch = null;
  kickoff(g, 1, 'start');
}
