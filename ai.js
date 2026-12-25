'use strict';
// 컴퓨터 선수
function steer(p, x, y, speed, reverseOk) {
  const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
  if (d < 0.2) return { turn: 0, throttle: 0 };
  let diff = angDiff(Math.atan2(dy, dx), p.a), back = 1;
  if (reverseOk && Math.abs(diff) > 2.0) { diff = angDiff(diff + Math.PI, 0); back = -1; }
  const turn = clamp(diff * 3, -1, 1);
  const throttle = Math.abs(diff) > 1.3 ? 0 : speed * back * Math.cos(diff) * Math.min(1, d / 0.8 + 0.25);
  return { turn, throttle };
}

function face(p, a) { return { turn: clamp(angDiff(a, p.a) * 3, -1, 1), throttle: 0 }; }

// 컴퓨터 골키퍼의 공격 가담: 우리 팀이 공을 갖고 있고, 상대보다 우리 편이 공에 가까울 때
function keeperSafe(g, t) {
  if (g.state !== 'play' || !g.lastTouch || g.lastTouch.team !== t) return false;
  const near = list => Math.min(99, ...list.map(p => dist(p, g.ball)));
  return near(active(g, t)) + 0.5 < near(active(g, 1 - t));
}
// 직접 공을 잡으러 나가기: 상대 진영 깊숙이는 가지 않고, 동료보다 확실히 가깝고, 상대가 멀 때
function keeperCanGo(g, p) {
  const b = g.ball, d = dist(p, b);
  if (!keeperSafe(g, p.team) || toU(g, p.team, b) > 0.55 || toU(g, p.team, p) > toU(g, p.team, b)) return false;
  return active(g).every(q => q === p || dist(q, b) > d + (q.team === p.team ? 0.8 : 1.5));
}

// 지금 회전하면 원하는 방향으로 공이 가는 회전 방향 (없으면 0)
function spinSide(g, p, want, tol) {
  const b = g.ball;
  if (dist(p, b) > 1.3 || active(g, 1 - p.team).some(q => dist(p, q) < 1.7)) return 0;
  const bearing = Math.atan2(b.y - p.y, b.x - p.x);
  return [-1, 1].find(s => Math.abs(angDiff(bearing + s * Math.PI / 2, want)) < tol) || 0;
}

// 팀에서 공에 달려들 한 명
function chaserOf(g, t) {
  const b = g.ball, list = active(g, t);
  const user = list.filter(p => p.user).sort((a, c) => dist(a, b) - dist(c, b))[0];
  if (user && dist(user, b) < 3.7) return user;
  const gkOk = inArea(g, t, b);
  const guarding = p => g.guard && g.guard.spots[p.id] && !gkOk && dist(p, b) > 2;
  const pool = list.filter(p => !p.user && !guarding(p) && (p.role !== 'GK' || gkOk || keeperCanGo(g, p)));
  const cost = p => dist(p, b) + (toU(g, t, p) > toU(g, t, b) ? 1.5 : 0) - (g.chaser && g.chaser[t] === p.id ? 0.8 : 0);
  return pool.sort((a, c) => cost(a) - cost(c))[0];
}

function chooseAim(g, p) {
  const b = g.ball, t = p.team, gx = oppGoalX(g, t);
  const foes = active(g, 1 - t);
  const keeper = foes.find(q => q.role === 'GK');
  const goalY = keeper && keeper.y > CY ? CY - 2 : CY + 2;
  const goalD = Math.hypot(gx - b.x, CY - b.y);
  if (goalD < 10) return { x: gx + g.dir[t], y: goalY, shoot: true };
  const laneFree = m => !foes.some(f => {
    const vx = m.x - b.x, vy = m.y - b.y, l = vx * vx + vy * vy || 1;
    const k = clamp(((f.x - b.x) * vx + (f.y - b.y) * vy) / l, 0, 1);
    return Math.hypot(b.x + vx * k - f.x, b.y + vy * k - f.y) < 0.9;
  });
  const mate = active(g, t).filter(m => m !== p && m.role !== 'GK' && dist(m, b) > 3.2 &&
      toU(g, t, m) > toU(g, t, b) + 0.05 && laneFree(m))
    .sort((a, c) => toU(g, t, c) - toU(g, t, a))[0];
  if (mate) return { x: mate.x, y: mate.y, pass: true, d: dist(mate, b) };
  return { x: gx, y: CY + (b.y - CY) * 0.4 };
}

// 패스는 받을 동료까지의 거리에 맞는 세기로 찬다 (슛은 있는 힘껏)
const passCap = aim => aim.pass ? 2.5 + 1.8 * Math.sqrt(aim.d) : 0;
function attackBall(g, p, dt, speed) {
  // 조종이 서툰 팀은 공을 잡고도 잠깐 머뭇거린다
  p.hold = dist(p, g.ball) < 1.4 ? (p.hold || 0) + dt : 0;
  const ready = p.hold >= p.hes;
  const b = g.ball, lv = LEVELS[g.cfg.level];
  p.think -= dt;
  if (!p.plan || p.think <= 0) {
    // 수비력이 높으면 상대가 공을 가졌을 때 더 빨리 반응한다
    const losing = g.lastTouch && g.lastTouch.team !== p.team;
    p.think = (p.team === 1 ? lv.think : 0.15) * (losing ? 1 - (p.def - 80) * 0.012 : 1);
    p.plan = chooseAim(g, p);
    p.plan.err = (Math.random() - 0.5) * p.err * 1.5;
  }
  const aim = p.plan;
  const d = Math.atan2(aim.y - b.y, aim.x - b.x) + aim.err;
  const ux = Math.cos(d), uy = Math.sin(d);
  const bx = b.x + b.vx * 0.25, by = b.y + b.vy * 0.25;
  const rel = angDiff(Math.atan2(b.y - p.y, b.x - p.x), d);
  const range = dist(p, b);
  if (ready && (aim.shoot || aim.pass)) {
    const side = spinSide(g, p, d, 0.35);
    if (side) return { turn: 0, throttle: 0, kick: 'spin', side, cap: passCap(aim) };
  }
  if (Math.abs(rel) < 0.45 && Math.abs(angDiff(p.a, d)) < 0.35) {
    const cmd = steer(p, bx + ux * 0.6, by + uy * 0.6, speed);
    if (ready && range < 1.25 && (aim.shoot || aim.pass)) { cmd.kick = 'fwd'; cmd.cap = passCap(aim); }
    return cmd;
  }
  // 공 뒤로 돌아 들어간다
  let tx = bx - ux * 1.15, ty = by - uy * 1.15;
  if (Math.abs(rel) > 1.6 && range < 2.2) {
    const side = angDiff(Math.atan2(p.y - b.y, p.x - b.x), d) > 0 ? 1 : -1;
    tx = bx - uy * side * 1.3 - ux * 0.4; ty = by + ux * side * 1.3 - uy * 0.4;
  }
  // 자리에 도착하면 차는 방향으로 돌아선다
  if (Math.hypot(tx - p.x, ty - p.y) < 0.35) return face(p, d);
  return steer(p, tx, ty, speed, range < 1.6);
}

function supportSpot(g, p) {
  const b = g.ball, t = p.team, r = ROLES[p.role === 'GK' ? 'GKUP' : p.role];
  const bu = toU(g, t, b), bv = g.dir[t] === 1 ? b.y / R.W : 1 - b.y / R.W;
  const s = toWorld(g, t, clamp(bu + r.off, r.min, r.max), r.v * 0.75 + bv * 0.25);
  // 공에서 3m 밖 (2-on-1 예방)
  let dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy);
  const keep = g.state === 'setpiece' && g.restart.team !== t ? R.FK_DIST + 1 : 4.2;
  if (d < keep) {
    if (d < 0.1) { dx = -g.dir[t]; dy = 0; d = 1; }
    s.x = b.x + dx / d * keep; s.y = b.y + dy / d * keep;
    if (s.y < 0.6 || s.y > R.W - 0.6) { s.y = clamp(s.y, 0.6, R.W - 0.6); s.x = b.x - g.dir[t] * keep; }
  }
  s.x = clamp(s.x, 0.6, R.L - 0.6); s.y = clamp(s.y, 0.6, R.W - 0.6);
  // 골키퍼 외에는 자기 골 에어리어 밖에 선다
  const gx = ownGoalX(g, t);
  if (inArea(g, t, s)) s.x = gx + g.dir[t] * (R.AREA_D + 0.7);
  return s;
}

function aiCommand(g, p, dt, chaser) {
  const b = g.ball, t = p.team;
  const speed = 1;
  if (g.state === 'setpiece') {
    const rs = g.restart;
    if (p.id === rs.taker) {
      if (rs.wait < 1.3) return { turn: 0, throttle: 0 };
      p.think = 0; p.plan = null;
      const aim = chooseAim(g, p);
      if (rs.type === 'penalty') aim.y = CY + (p.id % 2 ? 2 : -2);
      const want = Math.atan2(aim.y - b.y, aim.x - b.x);
      let a = angDiff(want, Math.atan2(b.y - p.y, b.x - p.x));
      // 조금만 틀 수 있으면 바로 찬다
      if (Math.abs(a) > 0.9 && rs.wait < 2.2) return attackBall(g, p, dt, 0.5);
      // 제한 시간이 다 되어 가면 그 자리에서 찬다
      if (rs.wait > R.READY + R.KICK_LIMIT - 0.5 && dist(p, b) < 1.6) {
        p.a = Math.atan2(b.y - p.y, b.x - p.x);
        return { turn: 0, throttle: 0.5, kick: 'fwd' };
      }
      const cmd = steer(p, b.x, b.y, 0.8);
      if (dist(p, b) < 1.3) cmd.kick = 'fwd';
      return cmd;
    }
  } else if (g.taker && g.taker.id === p.id) {   // 2회 터치 방지
    return steer(p, p.x - g.dir[t] * 2, p.y, 0.6, true);
  }
  // 골라인 수비 위치 지키기
  const post = g.guard && g.guard.spots[p.id];
  if (post && !(chaser === p && g.state === 'play')) {
    if (Math.hypot(post.x - p.x, post.y - p.y) < 0.3) return face(p, Math.atan2(b.y - p.y, b.x - p.x));
    return steer(p, post.x, post.y, speed, true);
  }
  // 팀이 공격 중이면 뒤에서 받쳐 주는 선수로 올라간다
  const joining = p.role === 'GK' && chaser !== p && keeperSafe(g, t) && toU(g, t, b) > 0.45;
  const onLine = g.state === 'setpiece' && g.restart.keeper === p.id;   // 페널티킥을 막는 선수
  if (onLine || p.role === 'GK' && !joining && !(chaser === p && g.state === 'play')) {
    const gx = ownGoalX(g, t);
    const tx = gx + g.dir[t] * (onLine ? LINE_X : 1.1);
    const read = clamp(0.8 + (p.def - 85) * 0.008, 0.55, 0.92);   // 수비력: 공을 따라가는 정확도
    const ty = clamp(CY + (b.y - CY) * read + (onLine ? 0 : b.vy * (read - 0.5)), CY - 2.6, CY + 2.6);
    if (Math.hypot(tx - p.x, ty - p.y) < 0.25) return face(p, Math.atan2(b.y - p.y, b.x - p.x));
    return steer(p, tx, ty, speed, true);
  }
  if (chaser === p && g.state === 'play') return attackBall(g, p, dt, speed);
  const s = supportSpot(g, p);
  // 상대가 공을 가지면 수비수는 공과 우리 골 사이를 막는다
  if (g.state === 'play' && g.lastTouch && g.lastTouch.team !== t && posOf(p.role) === 'DF') {
    const k = clamp((p.def - 55) / 80, 0, 0.55), gx = ownGoalX(g, t);
    s.x += (b.x + (gx - b.x) * 0.45 - s.x) * k; s.y += (b.y + (CY - b.y) * 0.45 - s.y) * k;
  }
  const d = dist(p, b);
  // 동료가 공을 다투는 중이면 즉시 물러난다
  if (g.state === 'play' && d < 3.7 && chaser && chaser !== p) {
    const ax = p.x + (p.x - b.x) / (d || 1) * 2, ay = p.y + (p.y - b.y) / (d || 1) * 2;
    return steer(p, clamp(ax, -0.5, R.L + 0.5), clamp(ay, -0.5, R.W + 0.5), 1, true);
  }
  if (dist(p, s) < 0.35) return face(p, Math.atan2(b.y - p.y, b.x - p.x));
  const cmd = steer(p, s.x, s.y, 0.85, dist(p, s) < 2);
  // 상대 옆을 지날 때는 감속
  if (active(g, 1 - t).some(q => dist(p, q) < 1.7)) cmd.throttle = clamp(cmd.throttle, -0.5, 0.65);
  return cmd;
}

function aiCommands(g, dt) {
  const cmds = {};
  const ch = [chaserOf(g, 0), chaserOf(g, 1)];
  g.chaser = ch.map(p => p && p.id);
  for (const p of active(g)) {
    if (p.user) continue;
    const cmd = aiCommand(g, p, dt, ch[p.team]);
    // 골 에어리어에 이미 2명이면 세 번째로 들어가지 않는다
    const reach = Math.abs(p.v) > 0.3 ? p.v * 0.7 : cmd.throttle * 1.6;   // 관성 포함
    const next = { x: p.x + Math.cos(p.a) * reach, y: p.y + Math.sin(p.a) * reach };
    if (!inArea(g, p.team, p) && inArea(g, p.team, next) &&
        active(g, p.team).filter(q => q !== p && inArea(g, p.team, q)).length >= 2)
      cmd.throttle = Math.abs(p.v) > 0.3 ? -Math.sign(p.v) * 0.6 : 0;
    cmds[p.id] = cmd;
  }
  return cmds;
}

// 조종 선수 자동 전환 (사람마다)
function setControl(g, c, p) {
  if (p.id === c.me) return;
  for (const id of [c.me, p.id]) g.players[id].plan = null;
  c.me = p.id; c.cool = 0.25; p.flash = 0.6;
  markUsers(g);
}

// 선수 전환 키: 공을 받기 좋은 순서로 다음 선수. 잇따라 누르면 차례로 넘어간다
function swapControl(g, c) {
  if (c.me < 0 || g.state === 'halftime' || g.state === 'over') return;
  const list = active(g, c.team).filter(p => p.id !== c.me && !g.ctrl.some(o => o !== c && o.me === p.id));
  if (!list.length) return;
  if (!(c.lock > 0)) c.seen = [];
  c.seen.push(c.me);
  let pool = list.filter(p => !c.seen.includes(p.id));
  if (!pool.length) { c.seen = [c.me]; pool = list; }
  const path = predictBall(g.ball);
  setControl(g, c, pool.sort((a, b) => controlCost(g, a, path) - controlCost(g, b, path))[0]);
  c.lock = 1.5;   // 직접 고른 선수는 잠시 자동으로 바꾸지 않는다
}

// 공이 굴러갈 길에서 가장 먼저 공을 받을 수 있는 시간(초). 작을수록 좋다
function controlCost(g, p, path) {
  const t = p.team, end = path[path.length - 1];
  const travel = q => Math.max(0, dist(p, q) - 0.8) / R.VMAX +
    (dist(p, q) > 0.8 ? Math.abs(angDiff(Math.atan2(q.y - p.y, q.x - p.x), p.a)) / 3.6 * 0.5 : 0);
  const meet = path.find(q => travel(q) <= q.t);
  const at = meet || end;
  let cost = meet ? meet.t + travel(meet) * 0.2 : end.t + travel(end);
  if (p.role === 'GK' && !inArea(g, t, at)) cost += 1.2;
  if (toU(g, t, p) > toU(g, t, at) + 0.03) cost += 0.35;   // 공보다 앞서 있으면 불리
  return cost;
}

function autoSwitch(g, dt) {
  for (const p of g.players) p.flash = Math.max(0, p.flash - dt);
  for (const c of g.ctrl) c.lock = Math.max(0, (c.lock || 0) - dt);
  if (!g.auto || g.pause > 0) return;
  const nearest = (pool, f) => pool.slice().sort((a, c) => f(a) - f(c))[0];
  const rs = g.state === 'setpiece' ? g.restart : null;
  const fresh = rs && g.switchedFor !== rs;
  if (rs) g.switchedFor = rs;
  // 누가 새로 찼으면 공의 방향이 바뀌었으므로 곧바로 다시 고른다
  const kicked = g.switchedKick !== g.kicks;
  g.switchedKick = g.kicks;
  const path = g.state === 'play' ? predictBall(g.ball) : null;
  const rolling = Math.hypot(g.ball.vx, g.ball.vy);
  for (const c of g.ctrl) {
    if (c.me < 0) continue;
    const list = active(g, c.team).filter(p => !g.ctrl.some(o => o !== c && o.me === p.id));
    if (rs) {
      // 세트피스마다 한 번: 우리 킥이면 키커, 상대 페널티킥이면 골키퍼, 다른 상대 킥이면 공에 가까운 선수
      if (!fresh) continue;
      const taker = rs.team === c.team && rs.taker !== null ? g.players[rs.taker] : null;
      if (taker && g.ctrl.some(o => o !== c && o.me === taker.id)) continue;
      const p = taker || list.find(q => q.id === rs.keeper) || nearest(list.filter(q => q.role !== 'GK'), q => dist(q, rs.spot));
      if (p) setControl(g, c, p);
    } else if (g.state === 'play') {
      c.cool = kicked ? 0 : c.cool - dt;
      const cur = g.players[c.me];
      const curCost = cur.off ? Infinity : controlCost(g, cur, path);
      // 차기 직전이거나, 공을 잡고 있거나 곧 받을 수 있으면 바꾸지 않는다
      const holding = dist(cur, g.ball) < 1.7 && (rolling < 1.5 || curCost < 0.4);
      if (!cur.off && ((cur.kick && !cur.kick.done) || holding || c.cool > 0 || c.lock > 0)) continue;
      const best = nearest(list, p => controlCost(g, p, path));
      if (best && (cur.off || controlCost(g, best, path) < curCost - (kicked ? 0.1 : 0.35))) setControl(g, c, best);
    }
  }
}
