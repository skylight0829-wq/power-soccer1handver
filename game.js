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
    lastTouch: null, indirect: null, taker: null, struck: null, two: [0, 0], area: [0, 0], stuck: 0,
    stats: {}, events: [], log: [], saved: null, ask: null, duel: null, shootout: null, pens: null, corner: null,   // log: 골·경고 기록, saved: 골대로 가던 상대 슛을 막은 기록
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
      kick: null, cool: 0, noBall: 0, fouls: 0, yellow: 0, off: false, back: 0, ramCool: 0, inArea: -1, think: 0, plan: null,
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
// 경기 기록 한 줄. type: goal | own(자책골) | yellow(경고) | off(퇴장), side: 기록을 보여 줄 팀
function note(g, type, p, side) {
  const from = g.golden ? g.halfLen * 2 : g.halfLen * (g.half - 1);
  g.log.push({ type, side, team: p.team, num: p.num, part: g.golden ? '연장' : g.half === 1 ? '전반' : '후반', min: Math.floor(Math.max(0, g.time - from) / 60) + 1 });
}
function count(g, k) { g.stats[k] = (g.stats[k] || 0) + 1; }

function place(p, x, y, a) { p.x = x; p.y = y; p.a = a; p.v = p.w = p.vx = p.vy = 0; p.kick = null; p.cool = p.noBall = 0; }

function kickoff(g, team, whistle) {
  // 전술마다 정해진 대형으로 우리 진영에 선다
  for (const p of active(g)) {
    const T = TACTICS[g.tactic[p.team]], r = ROLES[p.role], own = p.team === team;
    const at = p.role === 'GK' ? [0.04, 0.5] : own && p.role === T.kicker ? [0.46, 0.5] : (own ? T.kick : T.wait)[p.role] || [clamp(0.36 + r.off * 0.6, 0.18, 0.29), r.v];
    const s = toWorld(g, p.team, at[0], at[1]);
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
  g.two = [0, 0]; g.area = [0, 0]; g.stuck = 0; g.indirect = null; g.taker = null; g.struck = null; g.saved = null; g.duel = null; g.corner = null;
  for (const p of g.players) { p.kick = null; p.inArea = -1; }
  if (type !== 'kickoff') g.events.push('stop');
  g.state = 'setpiece';
  g.restart = { type, team, spot: { ...spot }, wait: 0, taker: null };
  g.guard = null; g.ask = null;
  if (type !== 'dropped') pickTaker(g);
  setGuard(g);
  const who = type === 'dropped' ? '' : '@' + team;
  say(g, reason || NAMES[type], reason ? NAMES[type] + (who && ' · ' + who) : who, 2);
  if (type === 'penalty') startDuel(g);
}

function pickTaker(g) {
  const rs = g.restart, t = rs.team, list = active(g, t);
  const mine = p => p.user && !g.auto;   // 선수 고정일 때만 내 선수를 키커로 우선
  let pool = list;
  if (rs.type === 'goalkick') pool = list.filter(p => p.role === 'GK' || mine(p));
  else if (rs.type !== 'penalty') pool = list.filter(p => p.role !== 'GK');
  if (!pool.length) pool = list;
  const score = p => {
    if (rs.type === 'kickoff') return mine(p) ? 0 : p.role === TACTICS[g.tactic[t]].kicker ? 1 : 10 - (ROLES[p.role].off || 0);
    if (rs.type === 'penalty') return mine(p) ? 0 : (p.role === 'FW' ? 1 : p.role === 'GK' ? 9 : 2);
    return dist(p, rs.spot) * (mine(p) ? 0.6 : 1);
  };
  const p = g.shootout ? g.players[g.shootout.kicker] : pool.slice().sort((a, b) => score(a) - score(b))[0];
  rs.taker = p.id;
  // 다른 선수가 킥오프를 차면(선수 고정) 원래 찰 선수가 그 자리를 대신 채워 대형을 지킨다
  const first = rs.type === 'kickoff' && list.find(q => q.role === TACTICS[g.tactic[t]].kicker);
  if (first && first !== p && p.role !== 'GK') place(first, p.x, p.y, p.a);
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
  // 사람이 조종하는 팀의 프리킥·코너킥 수비는 고를 수 있다
  if (g.ctrl.some(c => c.team === t && c.me >= 0)) {
    const want = (rs.type === 'corner' ? g.cfg.corner : g.cfg.wall) || 'line';
    if (want === 'ask') { g.ask = { team: t, kind: 'line', home: g.players.map(p => ({ x: p.x, y: p.y, a: p.a })) }; }
    else if (want !== 'line' && setWall(g, want)) return;
  }
  for (const [p, y] of [[keeper, CY - side * 0.8], [defender, CY + side * (rs.type === 'corner' ? 1.55 : 1.7)]]) {
    if (!p) continue;
    const spot = { x: gx + g.dir[t] * 0.65, y };
    g.guard.spots[p.id] = spot;
    place(p, spot.x, spot.y, Math.atan2(rs.spot.y - y, rs.spot.x - spot.x));
  }
}

// 프리킥 수비 모양. 규칙에 맞게 공에서 5m(골포스트 사이 골라인은 예외), 골 에어리어에는 두 명까지만 선다
const WALLS = {
  pair:  { name: '나란히 벽', desc: '골라인 앞에 휠체어를 가로로 나란히' },
  layer: { name: '앞뒤 두 겹', desc: '공을 보고 앞뒤 한 줄, 골키퍼가 뒤' },
  line:  { name: '골라인 나눠 막기', desc: '골키퍼와 수비수가 골대 양쪽에' },
};
const LINE_GAP = 1.7;   // 앞뒤 두 겹에서 두 사람 사이(휠체어 가운데끼리, m)
// 코너킥 수비 모양. 코너킥에서는 골라인 위라도 골키퍼까지 모두 5m 밖에 선다
const CORNERS = {
  angle: { name: 'ㄱ자 수비', desc: '골키퍼는 가로, 수비수는 세로로 붙어 서기' },
  line:  { name: '골라인 나눠 막기', desc: '골키퍼와 수비수가 골대 양쪽에' },
};
const wallSet = g => g.restart.type === 'corner' ? CORNERS : WALLS;
// 고른 모양에서 누가 어디에 서는지. 규칙에 맞게 설 수 없으면 까닭(글)을 돌려준다
function wallPlan(g, kind) {
  const rs = g.restart, t = 1 - rs.team, s = rs.spot, gx = ownGoalX(g, t), dir = g.dir[t], list = active(g, t);
  const depth = p => Math.abs(p.x - gx), keeper = list.find(p => p.role === 'GK') || list.slice().sort((a, b) => depth(a) - depth(b))[0];
  const field = list.filter(p => p !== keeper).sort((a, b) => DEF_ROLES.includes(b.role) - DEF_ROLES.includes(a.role) || depth(a) - depth(b));
  if (!keeper || !field[0]) return '선수가 모자랍니다';
  if (kind === 'angle') {
    // ㄱ자: 골키퍼는 골라인 앞에 가로로, 수비수는 그 바로 앞에 세로로. 둘 다 5m 바로 밖(먼 쪽 골포스트 방향)
    const side = s.y >= CY ? 1 : -1, edge = R.FK_DIST + 0.03;
    return [[keeper, { x: gx + dir * (CHAIR.hl + 0.04), y: s.y - side * (edge + CHAIR.hw), a: dir === 1 ? 0 : Math.PI }],
      [field[0], { x: gx + dir * (CHAIR.hl * 2 + CHAIR.hw + 0.08), y: s.y - side * (edge + CHAIR.hl), a: side * Math.PI / 2 }]];
  }
  // 공에서 두 골포스트를 본 각도의 한가운데로 슛이 온다고 보고, 그 길에 선다
  const half = R.GOAL_W / 2, post = k => Math.atan2(CY + k * half - s.y, gx - s.x), a = post(-1) + angDiff(post(1), post(-1)) / 2;
  const hit = x => s.y + Math.tan(a) * (x - s.x);   // 그 길이 골라인에서 x만큼 앞선 곳을 지나는 자리
  if (kind === 'pair') {
    // 나란히 벽: 골라인 바로 앞에 휠체어를 가로로(골라인과 나란히) 이어 세운다. 골키퍼가 공에서 먼 쪽
    const x = gx + dir * 0.55, gap = CHAIR.hl + 0.04, mid = clamp(hit(x), CY - half + gap * 2, CY + half - gap * 2), far = s.y >= CY ? -1 : 1;
    const face = -far * Math.PI / 2;
    return [[keeper, { x, y: mid + far * gap, a: face }], [field[0], { x, y: mid - far * gap, a: face }]];
  }
  // 앞뒤 두 겹: 프리킥이 오는 길 위에 앞뒤 한 줄로 서서 공을 바라본다. 골키퍼는 골라인 앞, 수비수는 그 앞
  const back = { x: gx + dir * 0.8, y: clamp(hit(gx + dir * 0.8), CY - half + 0.4, CY + half - 0.4) };
  const l = Math.hypot(s.x - back.x, s.y - back.y), k = LINE_GAP / l;
  if (l - LINE_GAP < R.FK_DIST + CHAIR.hl + 0.05) return '공이 골대와 너무 가깝습니다';
  return [[keeper, back], [field[0], { x: back.x + (s.x - back.x) * k, y: back.y + (s.y - back.y) * k }]];
}
function setWall(g, kind) {
  const plan = kind === 'line' ? null : wallPlan(g, kind), s = g.restart.spot, t = g.guard.team;
  if (!Array.isArray(plan)) return false;
  g.guard.spots = {}; g.guard.left = 1.2;   // 공이 나간 뒤 벽을 푸는 시간
  for (const [p, { x, y, a = Math.atan2(s.y - y, s.x - x) }] of plan) {
    g.guard.spots[p.id] = { x, y, a };
    place(p, x, y, a);
  }
  // 벽 자리에 있던 다른 선수는 옆으로 비켜 세운다
  for (const p of active(g)) {
    if (g.guard.spots[p.id] || p.id === g.restart.taker) continue;
    for (const { x, y } of Object.values(g.guard.spots)) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < 1.4) { const a = d > 0.05 ? Math.atan2(p.y - y, p.x - x) : g.dir[t] === 1 ? 0 : Math.PI; p.x = clamp(x + Math.cos(a) * 1.4, 0.5, R.L - 0.5); p.y = clamp(y + Math.sin(a) * 1.4, 0.5, R.W - 0.5); }
    }
  }
  enforceDistances(g);
  return true;
}
// 고르는 동안(g.ask) 경기는 멈춰 있고, 고른 모양을 미리 세워 본다. done이면 그 모양으로 재개
function chooseWall(g, kind, done) {
  if (!g.ask) return;
  const { home } = g.ask;
  g.players.forEach((p, i) => { if (!p.off && p.id !== g.restart.taker) place(p, home[i].x, home[i].y, home[i].a); });
  if (kind === 'line' || typeof wallPlan(g, kind) === 'string') { g.ask = null; const { wall, corner } = g.cfg; g.cfg.wall = g.cfg.corner = 'line'; setGuard(g); Object.assign(g.cfg, { wall, corner }); g.ask = { team: g.guard.team, kind: 'line', home }; enforceDistances(g); }
  else { setWall(g, kind); g.ask.kind = kind; }
  if (done) { g.ask = null; g.switchedFor = null; }   // 조종할 선수도 새 자리에서 다시 고른다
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
    const onLine = p.team !== rs.team && Math.abs(p.x - gx) < 0.9 && Math.abs(p.y - CY) <= R.GOAL_W / 2 && rs.type !== 'penalty' && rs.type !== 'corner';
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
  // 킥오프: 공을 차기 전에는 아무도(차는 선수도) 휠체어가 하프라인을 넘지 못한다
  if (rs.type === 'kickoff') for (const p of active(g)) {
    const reach = Math.abs(Math.cos(p.a)) * CHAIR.hl + Math.abs(Math.sin(p.a)) * CHAIR.hw, over = (p.x - R.L / 2) * g.dir[p.team] + reach;
    if (over > 0) { p.x -= over * g.dir[p.team]; p.v = 0; }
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

// 투터치: 이 선수가 지금 하면 안 되는 것. 'touch' 공에 닿기(세트피스 키커), 'kick' 다시 차기(경기 중), null 제한 없음
function barred(g, p) {
  if (noFouls(g) || g.duel || g.state !== 'play') return null;
  if (g.taker && g.taker.id === p.id) return 'touch';
  return g.struck === p.id && g.cfg.double !== 'set' ? 'kick' : null;
}

// 2-on-1 위치: 공 3m 안에 상대가 있고 같은 팀 두 명 이상이 있으면 그 선수들. 자기 골 에어리어의 골키퍼는 세지 않는다
function twoOnOne(g, t) {
  const near = active(g).filter(p => chairDist(p, g.ball) <= R.ZONE);
  if (!near.some(p => p.team !== t)) return [];
  const mates = near.filter(p => p.team === t && !(p.role === 'GK' && inArea(g, t, p)));
  return mates.length >= 2 ? mates : [];
}

function ballFoul(g, t, kind, why) {
  const b = g.ball;
  count(g, kind);
  setPiece(g, 'indirect', 1 - t, { x: clamp(b.x, 0.3, R.L - 0.3), y: clamp(b.y, 0.3, R.W - 0.3) }, why);
  return false;
}

// kick: 몸에 닿은 것이 아니라 전진킥·회전킥으로 찬 것
function touch(g, p, kick) {
  const b = g.ball;
  if (g.state === 'setpiece') {
    const rs = g.restart;
    if (rs.type !== 'dropped' && p.id !== rs.taker) return false;
    g.state = 'play';
    if (rs.type !== 'dropped') g.taker = { id: p.id, apart: 0, t: 0 };
    if (rs.type === 'indirect') g.indirect = p.id;
    g.corner = rs.type === 'corner' ? { by: p.id } : null;
    g.lastTouch = p;
    return true;
  }
  if (g.duel && p.id === g.duel.taker && !(g.taker && g.taker.apart <= 0.35)) return false;   // 1대1에서는 한 번만 찬다
  if (g.corner && g.corner.by !== p.id) g.corner = null;
  if (g.taker) {
    if (g.taker.id !== p.id) g.taker = null;
    else if (noFouls(g)) { if (g.taker.apart > 0.35) g.taker = null; }
    else if (!g.duel && g.taker.t > R.TOUCH_ONE) return ballFoul(g, p.team, 'double', `투터치 반칙 · ${p.num}번`);
  }
  if (kick && barred(g, p) === 'kick') return ballFoul(g, p.team, 'double', `투터치 반칙 · ${p.num}번`);
  if (g.struck !== p.id) g.struck = null;
  // 2-on-1 위치에서 동료가 건드린 공을 이어서 건드리면 바로 반칙
  const mate = g.lastTouch;
  if (!noFouls(g) && !g.duel && mate && mate !== p && mate.team === p.team) {
    const two = twoOnOne(g, p.team);
    if (two.includes(p) && two.includes(mate)) return ballFoul(g, p.team, 'two', '2-on-1 반칙');
  }
  if (g.indirect !== null && g.indirect !== p.id) g.indirect = null;
  // 골대로 가던 상대 슛에 닿은 것이면 막으려던 것이므로, 그대로 들어가도 자책골이 아니다
  if (g.lastTouch && g.lastTouch.team !== p.team) g.saved = onTarget(g, p.team) ? { by: g.lastTouch, team: p.team, time: g.time } : null;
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

// 공이 지금 그대로 굴러가면 t팀 골대로 들어가는지
function onTarget(g, t) {
  const path = predictBall(g.ball), end = path[path.length - 1];
  return Math.abs(end.x - ownGoalX(g, t)) < 0.05 && Math.abs(end.y - CY) < R.GOAL_W / 2;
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
  if (!touch(g, p, true)) return;
  g.struck = p.id;
  g.saved = null;   // 직접 찬 공은 막은 것이 아니다
  const b = g.ball;
  // 수비력: 상대가 가까이 붙으면 킥이 더 흔들린다
  const press = Math.max(0, ...active(g, 1 - p.team).filter(q => dist(q, g.ball) < 2.5).map(q => q.def - 62));
  angle += (Math.random() - 0.5) * (p.err + press * 0.012);
  if (!p.user && Math.random() < p.miss) { angle += (Math.random() - 0.5) * 3; speed *= 0.5; count(g, 'miss'); }
  if (p.kick.cap) speed = Math.min(speed, p.kick.cap);
  if (g.duel) speed = Math.min(12, speed * R.DUEL_SHOT);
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
    let target = clamp(cmd.throttle, g.duel && g.duel.keeper === p.id ? -1 : -0.6, 1) * max;
    if (k) target = max;
    const acc = (k ? 14 : 5.5 * p.acc) * dt;
    p.v += clamp(target - p.v, -acc, acc);
    if (k) {
      k.t -= dt;
      const dx = b.x - p.x, dy = b.y - p.y, c = Math.cos(p.a), s = Math.sin(p.a);
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;
      if (!k.done && lx > 0.2 && lx < CHAIR.hl + 0.6 && Math.abs(ly) < 0.55)
        strike(g, p, g.duel ? duelAngle(g, p) : p.a + clamp(ly, -0.4, 0.4) * 0.35, kickSpeed(p, 'fwd'));
      if (p.kick && k.t <= 0) p.kick = null;
    }
  }
  p.x = clamp(p.x + Math.cos(p.a) * p.v * dt, -0.9, R.L + 0.9);
  p.y = clamp(p.y + Math.sin(p.a) * p.v * dt, -0.9, R.W + 0.9);
  p.vx = (p.x - ox) / dt; p.vy = (p.y - oy) / dt;
}

const noFouls = g => g.cfg.fouls === false;   // 옵션에서 반칙을 끈 경기

// 경고 2번: 30초(경기 시간) 동안 빠졌다가 돌아온다. 게임에만 있는 규칙으로 실제 경기와는 무관하다
function sendOff(g, p) {
  p.off = true; p.back = g.time + R.OUT_TIME;
  coverGoal(g);
  // 선수 고정이면 조종하던 사람이 비지 않게 가까운 동료를 맡긴다 (자동 전환은 알아서 바뀐다)
  const c = g.ctrl.find(o => o.me === p.id);
  const mate = active(g, p.team).filter(q => !g.ctrl.some(o => o.me === q.id)).sort((a, b) => dist(a, g.ball) - dist(b, g.ball))[0];
  if (c && !g.auto && mate) { c.fixed = c.fixed ?? p.id; setControl(g, c, mate); }
}
// 골키퍼가 퇴장한 동안 골대에서 가장 가까운 동료가 대신 지키고, 돌아오면 원래 포지션으로 간다 (stand: 원래 포지션)
function coverGoal(g) {
  for (let t = 0; t < 2; t++) {
    const team = g.players.filter(p => p.team === t), list = active(g, t);
    for (const p of team) if (p.stand && p.role !== 'GK') p.stand = null;   // 경기 중에 포지션을 다시 정한 경우
    const real = list.some(p => p.role === 'GK' && !p.stand);
    for (const p of team) if (p.stand && (real || p.off)) { p.role = p.stand; p.stand = null; p.plan = null; }
    if (list.some(p => p.role === 'GK')) continue;
    const goalD = p => Math.hypot(p.x - ownGoalX(g, t), p.y - CY);
    const p = list.sort((a, b) => a.user - b.user || goalD(a) - goalD(b))[0];   // 사람이 조종하지 않는 선수 먼저
    if (p) { p.stand = p.role; p.role = 'GK'; p.plan = null; }
  }
}
// 경기를 잠시 멈추고 옆줄에서 들어온다: 자기 진영에서 공과 다른 선수에게서 가장 먼 자리
function comeBack(g, p) {
  const room = s => Math.min(dist(s, g.ball) - 2, ...active(g).map(q => dist(s, q)));
  const s = [0.2, 0.3, 0.4].flatMap(u => [0.05, 0.95].map(v => toWorld(g, p.team, u, v))).sort((a, b) => room(b) - room(a))[0];
  p.off = false; coverGoal(g); p.yellow = 0; p.plan = null; p.inArea = -1; p.gauge = p.shot = null;
  place(p, s.x, s.y, g.dir[p.team] === 1 ? 0 : Math.PI);
  const c = g.ctrl.find(o => o.fixed === p.id);
  if (c) { if (!g.auto) setControl(g, c, p); c.fixed = undefined; }
  say(g, p.num + '번 선수 복귀', '@' + p.team + ' 다시 ' + active(g, p.team).length + '명', R.BACK_PAUSE);
  g.events.push('stop');
  g.pause = R.BACK_PAUSE;
  g.after = () => g.events.push('resume');
}

function ramFoul(g, off, victim, why) {
  if (noFouls(g) || g.duel || g.state !== 'play' || off.ramCool > 0) return;
  off.ramCool = 4; off.fouls++; count(g, 'ram');
  let text = why;
  if (off.fouls % 3 === 0) {
    off.yellow++; count(g, 'yellow');
    text += ' · ' + off.num + '번 경고';
    note(g, off.yellow >= 2 ? 'off' : 'yellow', off, off.team);
    if (off.yellow >= 2) { sendOff(g, off); text = `${why} · ${off.num}번 ${R.OUT_TIME}초 퇴장`; }
  }
  const spot = { x: clamp(victim.x, 0.3, R.L - 0.3), y: clamp(victim.y, 0.3, R.W - 0.3) };
  if (inArea(g, off.team, spot))
    setPiece(g, 'penalty', victim.team, { x: ownGoalX(g, off.team) + g.dir[off.team] * R.PEN, y: CY }, text);
  else setPiece(g, 'direct', victim.team, spot, text);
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

// ---- 1대1 승부차기: 페널티킥과 동점 승부차기가 함께 쓴다. 키커와 골키퍼만 움직이고 한 번 차면 끝난다 ----
function startDuel(g) {
  const rs = g.restart, t = rs.team, k = g.players[rs.taker];
  setKeeper(g);
  const m = g.players[rs.keeper], gx = ownGoalX(g, 1 - t), right = gx > 0;
  if (!m) return;
  m.a = -Math.PI / 2;   // 골라인을 따라 좌우로 움직일 수 있게 옆으로 선다
  active(g).filter(p => p !== k && p !== m).forEach((p, i) => place(p, R.L / 2 + (right ? -2 : 2), 2.5 + i * 2, right ? 0 : Math.PI));
  const d = g.duel = { team: t, taker: k.id, keeper: m.id, t: 0, back: [] };
  // 사람이 있는 팀은 사람이 차고 막는다. 둘이 한 팀이면 승부차기에서 번갈아 맡는다
  for (const p of [k, m]) {
    const cs = g.ctrl.filter(c => c.team === p.team);
    if (!cs.length || cs.some(c => c.me === p.id)) continue;
    const c = cs[g.shootout ? Math.floor(g.shootout.kicks[t].length) % cs.length : 0];
    d.back.push([c, c.me]); setControl(g, c, p);
  }
  // 컴퓨터 키커는 비스듬히 서서 어느 쪽으로 찰지 숨긴다
  d.turn = right ? 0 : Math.PI; d.sign = right ? 1 : -1;
  const from = (Math.random() - 0.5) * 0.5, y = (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 1.8);
  if (!k.user) place(k, rs.spot.x - Math.cos(from) * 1.05 * d.sign, rs.spot.y - Math.sin(from) * 1.05, d.turn + from * d.sign);
  d.face = d.turn + clamp(Math.atan2(y, R.PEN) / R.DUEL_AIM, from - 0.5, from + 0.5) * d.sign; d.at = 1.1 + Math.random() * 0.9;
}
// 1대1의 전진킥은 향한 쪽보다 조금 더 벌어져 나가, 제자리에서 돌기만 해도 골대 구석을 노릴 수 있다
const duelAngle = (g, p) => g.duel.turn + clamp(angDiff(p.a, g.duel.turn) * R.DUEL_AIM, -1.2, 1.2);
function stepDuel(g, dt, cmds) {
  const d = g.duel, rs = g.restart, b = g.ball, k = g.players[d.taker], m = g.players[d.keeper];
  const gx = ownGoalX(g, 1 - d.team), out = gx > 0 ? -1 : 1, none = { turn: 0, throttle: 0 };
  const c = cmds[k.id] || none, open = g.state === 'setpiece' ? rs.wait >= R.READY : !!g.taker && g.taker.apart <= 0.35;
  if (c.kick && open) startKick(g, k, c.kick, c.side);
  stepPlayer(g, k, c, dt); stepGauge(g, k, dt);
  stepPlayer(g, m, { turn: 0, throttle: (cmds[m.id] || none).throttle }, dt);
  collidePlayers(g);
  const half = R.GOAL_W / 2 - CHAIR.hl;
  m.x = gx + out * LINE_X;
  if (Math.abs(m.y - CY) > half) { m.y = clamp(m.y, CY - half, CY + half); m.v = 0; }
  if (g.state === 'setpiece') {
    if (rs.wait < R.READY && rs.wait + dt >= R.READY) g.events.push('resume');
    rs.wait += dt;
    const left = R.READY + R.DUEL_LIMIT - rs.wait;
    if (left <= 3) rs.left = left;
    if (left <= 0 && !k.kick) return endDuel(g, false, '시간 초과!');
    if (rs.wait >= R.READY) collideBall(g);
    else if (dist(k, b) < 0.85) { k.x -= Math.cos(k.a) * k.v * dt; k.y -= Math.sin(k.a) * k.v * dt; k.v = 0; }
    return;
  }
  collideBall(g);
  d.t += dt;
  stepBall(g, dt);
  if (g.taker && dist(k, b) > 1.05) g.taker.apart += dt;
  const saved = g.lastTouch === m, r = R.BALL_R;
  if ((b.x - gx) * out < -r) return endDuel(g, Math.abs(b.y - CY) < R.GOAL_W / 2, saved ? '막았습니다!' : '빗나갔습니다!');
  const away = (b.x - gx) * out > 1.2 && b.vx * out > 0, stopped = d.t > 0.5 && Math.hypot(b.vx, b.vy) < 0.2 && !(g.taker && g.taker.apart <= 0.35);
  if (b.y < -r || b.y > R.W + r || saved && away || stopped || d.t > 4) endDuel(g, false, saved ? '막았습니다!' : '실축!');
}
function endDuel(g, ok, why) {
  const d = g.duel, t = d.team, k = g.players[d.taker];
  g.duel = null;
  if (!g.auto && !g.shootout) for (const [c, id] of d.back) if (!g.players[id].off) setControl(g, c, g.players[id]);
  if (g.shootout) {
    g.shootout.kicks[t].push(ok);
    if (ok) { g.pens[t]++; say(g, '골!', '@' + t, 1.8); g.events.push('stop', 'goal:' + t + ':pk'); }
    else { say(g, why, '@' + t + ' ' + k.num + '번', 1.8); g.events.push('stop'); }
    g.pause = 2;
    g.after = () => { if (shootoutDone(g)) { g.state = 'over'; g.banner = null; g.events.push('end'); } else nextPenalty(g); };
    return;
  }
  if (ok) { g.lastTouch = k; g.saved = null; return goal(g, t); }
  say(g, why, '@' + t + ' ' + k.num + '번 페널티킥', 1.8);
  g.events.push('stop'); g.pause = 1.8;
  const gx = ownGoalX(g, 1 - t);
  g.after = () => setPiece(g, 'goalkick', 1 - t, { x: gx === 0 ? 2.5 : R.L - 2.5, y: CY });
}

// 동점으로 끝나면 5명씩 번갈아 찬다. 그래도 같으면 한 명씩 더 차서 가른다
function startShootout(g) {
  g.shootout = { kicks: [[], []] }; g.pens = [0, 0];
  for (const p of g.players) p.off = false;   // 퇴장 중이던 선수도 참가한다
  coverGoal(g);
  say(g, '승부차기', '동점! 1대1로 번갈아 ' + R.PENS + '번씩 찹니다', 3);
  g.events.push('stop'); g.pause = 3; g.after = () => nextPenalty(g);
}
function shootoutDone(g) {
  const n = g.shootout.kicks.map(k => k.length), [a, b] = g.pens, max = Math.max(R.PENS, ...n);
  return a > b + max - n[1] || b > a + max - n[0];
}
function nextPenalty(g) {
  const n = g.shootout.kicks.map(k => k.length), t = n[0] > n[1] ? 1 : 0;
  g.dir = t ? [-1, 1] : [1, -1];   // 언제나 오른쪽 골대에 찬다
  const order = active(g, t).sort((a, b) => (a.role === 'GK') - (b.role === 'GK') || b.fwd - a.fwd || a.id - b.id);
  g.shootout.kicker = order[n[t] % order.length].id;
  setPiece(g, 'penalty', t, { x: R.L - R.PEN, y: CY });
  say(g, `승부차기 ${n[t] + 1}번째`, '@' + t + ' ' + g.players[g.shootout.kicker].num + '번', 1.6);
}

// 코너킥에서 공이 나갈(나가는) 길. 차기 전에는 키커가 향한 쪽, 찬 뒤에는 다른 선수가 닿을 때까지 공의 길
function cornerPath(g) {
  const b = g.ball, rs = g.restart;
  let ball = b;
  if (g.state === 'setpiece' && rs && rs.type === 'corner' && rs.taker !== null) {
    const p = g.players[rs.taker], turn = angDiff(Math.atan2(b.y - p.y, b.x - p.x), p.a), ly = dist(p, b) * Math.sin(turn);
    const a = p.a + clamp(ly, -0.4, 0.4) * 0.35, v = kickSpeed(p, 'fwd');
    if (Math.abs(turn) > 1.2) return null;   // 공을 등지고 있으면 방향이 없다
    ball = { x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v };
  } else if (g.duel && g.state === 'setpiece' && g.players[g.duel.taker].user && !g.ctrl.some(c => c.team === 1)) {
    const p = g.players[g.duel.taker], a = duelAngle(g, p);   // 사람이 차는 1대1에서도 슛 방향을 보여 준다 (둘이 겨루면 숨긴다)
    if (Math.cos(a - g.duel.turn) < 0.3) return null;
    ball = { x: b.x, y: b.y, vx: Math.cos(a) * 9, vy: Math.sin(a) * 9 };
  } else if (!(g.state === 'play' && g.corner)) return null;
  const path = predictBall(ball), end = path[path.length - 1], d = dist(b, end);
  if (d < 1) return null;
  const k = Math.min(1, 8 / d);
  return [{ x: b.x, y: b.y }, { x: b.x + (end.x - b.x) * k, y: b.y + (end.y - b.y) * k }];
}

function goal(g, team) {
  g.score[team]++; count(g, 'goal');
  // 마지막에 닿은 선수가 골을 먹은 팀이면 자책골. 상대 슛을 막다가 들어간 공은 슛한 선수의 골이다
  const last = g.lastTouch, s = g.saved;
  const by = last && last.team !== team && s && s.team === last.team && g.time - s.time < 2 ? s.by : last;
  const own = !!by && by.team !== team;
  if (by) note(g, own ? 'own' : 'goal', by, team);
  say(g, own ? '자책골!' : '골!', '@' + team + ' 득점', 2.2);
  g.events.push('stop', 'goal:' + team + (own ? ':own:' + by.num : ''));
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
  // 2-on-1: 두 명이 함께 머물면 반칙. 둘째 선수가 플레이에 가담한 정도에 따라 시간이 쌓이는 빠르기가 다르다
  // 공 2m 안이면 그대로, 3m 원 가장자리면 절반쯤, 물러나는 중이면 조금만
  for (let t = 0; t < 2 && !noFouls(g); t++) {
    const mates = twoOnOne(g, t), leaving = p => (p.vx * (p.x - b.x) + p.vy * (p.y - b.y)) / (dist(p, b) || 1) > 0.6;
    if (mates.length) {
      const part = mates.map(p => leaving(p) ? 0.2 : chairDist(p, b) > 2 ? 0.45 : 1).sort((a, c) => c - a);
      g.two[t] += dt * part[1];
    }
    else g.two[t] = Math.max(0, g.two[t] - dt);
    if (g.two[t] >= R.TWO_GRACE) return ballFoul(g, t, 'two', '2-on-1 반칙');
  }
  // 3-in-the-goal-area
  for (let t = 0; t < 2 && !noFouls(g); t++) {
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
  if (g.ask) return;   // 프리킥 수비를 고르는 중
  if (g.banner && (g.banner.t -= dt) <= 0) g.banner = null;
  if (g.state === 'halftime' || g.state === 'over') return;
  if (g.pause > 0) {
    if ((g.pause -= dt) <= 0) { const f = g.after; g.after = null; f && f(); }
    return;
  }
  if (g.state === 'play' && !g.duel) {
    g.time += dt;
    if (g.guard && (g.guard.left -= dt) <= 0) g.guard = null;
    const back = g.players.find(p => p.off && g.time >= p.back);
    if (back) return comeBack(g, back);
  }
  if (g.duel) return stepDuel(g, dt, cmds);
  coverGoal(g);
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
      g.taker.t += dt;
      if (dist(p, g.ball) > 1.05) g.taker.apart += dt;
    }
    checkOut(g);
    if (g.state === 'play' && g.pause <= 0) referee(g, dt);
    if (g.pause <= 0 && !g.golden && g.time >= g.halfLen * g.half) {
      if (g.half === 1) { g.state = 'halftime'; g.banner = null; g.events.push('half'); }
      // 월드컵 조별리그만 무승부로 남긴다
      else if (g.cfg.shootout && (!g.cfg.cup || g.cfg.ko) && g.score[0] === g.score[1]) startShootout(g);
      else if (g.cfg.ko && g.score[0] === g.score[1]) { g.golden = true; say(g, '연장전', '먼저 넣는 팀이 승리', 3); g.events.push('stop', 'resume'); }
      else { g.state = 'over'; g.banner = null; g.events.push('end'); }
    }
  }
}

function secondHalf(g) {
  g.half = 2; g.dir = [-1, 1]; g.lastTouch = null;
  kickoff(g, 1, 'start');
}
