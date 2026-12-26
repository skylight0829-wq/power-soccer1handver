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
// 골키퍼 올라운더: 우리 팀이 공을 가지면 우리 진영에서부터 골키퍼가 나와 공격에 가담하고(on),
// 가장 뒤의 수비수(back)가 하프라인 아래에서 골키퍼 역할을 대신한다. 공을 뺏기면 골키퍼는 바로 돌아가고,
// 돌아올 때까지(away) back이 공과 골대 사이를 막아 시간을 번다
const HALF_U = 0.47;   // 대신 뒤를 맡은 수비수가 올라갈 수 있는 끝 (하프라인 바로 아래)
function keeperRush(g, t, dt) {
  const all = g.rush || (g.rush = [{}, {}]), s = all[t], list = active(g, t), gk = list.find(p => p.role === 'GK');
  const rs = g.state === 'setpiece' ? g.restart : null, ours = !!rs && rs.team === t && ['kickin', 'direct', 'indirect', 'corner'].includes(rs.type) && rs.taker !== (gk && gk.id);
  if (g.state !== 'play' && !ours || !gk || list.length < R.TEAM) return Object.assign(s, { on: false, away: false, sure: 0, back: null });
  // 공을 가졌다고 보는 기준: 마지막으로 건드린 것도, 공에 더 가까운 것도 우리 팀. 잠깐 흔들리는 것은 넘어간다
  const near = q => Math.min(99, ...active(g, q).map(p => dist(p, g.ball)));
  const have = ours || !!g.lastTouch && g.lastTouch.team === t && near(t) < near(1 - t) + (s.on ? 1.2 : 0.2);   // 나온 뒤에는 상대가 붙어도 뺏기기 전까지 공격으로 본다
  s.sure = clamp((s.sure || 0) + (have ? dt : -dt), 0, 0.5);
  if (!ours && (!g.lastTouch || g.lastTouch.team !== t) || s.sure <= 0) s.on = false;
  else if (s.sure >= 0.15) s.on = true;
  s.away = Math.hypot(gk.x - ownGoalX(g, t), gk.y - CY) > 3.5;
  if (!s.on && !s.away) s.back = null;
  else {
    const cur = g.players[s.back], pool = list.filter(p => p !== gk && !p.user);
    // 뒤를 맡은 선수보다 확실히 뒤에 있는 동료가 생기면 그 선수가 이어받는다
    const last = pool.sort((a, c) => toU(g, t, a) - toU(g, t, c))[0];
    if (!cur || !pool.includes(cur) || toU(g, t, last) < toU(g, t, cur) - 0.12) s.back = last ? last.id : null;
  }
  return s;
}
// 뒤를 맡은 수비수가 자리를 잡은 뒤에 골키퍼가 나간다
const backReady = (g, t) => { const s = rushOf(g, t), p = g.players[s.back]; return !!s.on && !!p && toU(g, t, p) < 0.56; };
// 급히 돌아오다 상대의 옆이나 뒤를 들이받지 않게, 가는 길에 상대가 있으면 늦춘다
function careful(g, p, cmd) {
  const go = p.a + (cmd.throttle < 0 ? Math.PI : 0);
  if (active(g, 1 - p.team).some(q => dist(p, q) < 2.3 && Math.abs(angDiff(Math.atan2(q.y - p.y, q.x - p.x), go)) < 0.8)) cmd.throttle = clamp(cmd.throttle, -0.6, 0.6);
  return cmd;
}
const rushOf = (g, t) => g.rush ? g.rush[t] : {};

// 대신 뒤를 맡은 수비수
function coverBack(g, p, chaser) {
  const b = g.ball, t = p.team, gx = ownGoalX(g, t), goalD = Math.hypot(gx - b.x, CY - b.y) || 1;
  if (rushOf(g, t).on) {   // 공격 중: 공 뒤를 따라 하프라인까지만 올라간다
    const u = clamp(toU(g, t, b) - 0.3, 0.05, HALF_U), x = gx + g.dir[t] * u * R.L;
    return { x, y: clamp(CY + (b.y - CY) * clamp(u * R.L / goalD, 0.15, 0.75), 0.8, R.W - 0.8), speed: 0.9 };
  }
  // 역습: 동료가 공에 붙어 있으면 3m 밖에서 길목을 막고, 아무도 없으면 바로 앞을 막아서 늦춘다
  const helped = chaser && chaser !== p && dist(chaser, b) < 3, gap = Math.min(helped ? 4.8 : 2, Math.max(goalD - 0.9, 0.3));
  const bx = b.x + b.vx * 0.3, by = b.y + b.vy * 0.3, d = Math.hypot(gx - bx, CY - by) || 1;
  const at = { x: bx + (gx - bx) / d * gap, y: by + (CY - by) / d * gap, speed: 1 }, over = toU(g, t, at) - HALF_U;
  if (over > 0) {   // 하프라인을 넘지 않고 공과 골대를 잇는 선 위에서 기다린다
    const k = clamp(HALF_U / Math.max(toU(g, t, { x: bx, y: by }), HALF_U), 0, 1);
    at.x = gx + (bx - gx) * k; at.y = CY + (by - CY) * k;
  }
  return at;
}

// 직접 공을 잡으러 나가기: 상대 진영 깊숙이는 가지 않고, 동료보다 확실히 가깝고, 상대가 멀 때
function keeperCanGo(g, p) {
  const b = g.ball, d = dist(p, b);
  if (!keeperSafe(g, p.team) || toU(g, p.team, b) > (rushOf(g, p.team).on ? 0.7 : 0.55) || toU(g, p.team, p) > toU(g, p.team, b)) return false;
  return active(g).every(q => q === p || dist(q, b) > d + (q.team === p.team ? 0.3 : 1.5));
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
  const b = g.ball, list = active(g, t).filter(p => barred(g, p) !== 'touch');   // 방금 세트피스를 찬 선수는 다시 닿을 수 없다
  const user = list.filter(p => p.user).sort((a, c) => dist(a, b) - dist(c, b))[0];
  if (user && dist(user, b) < 4) return user;
  const gkOk = inArea(g, t, b);
  const guarding = p => g.guard && g.guard.spots[p.id] && !gkOk && dist(p, b) > 2;
  let pool = list.filter(p => !p.user && !guarding(p) && (p.role !== 'GK' || gkOk || keeperCanGo(g, p)));
  // 뒤를 맡은 수비수는 자기가 훨씬 가까울 때만 공에 나간다
  const back = rushOf(g, t).back, rest = pool.filter(p => p.id !== back);
  if (rest.length < pool.length && rest.length && (rushOf(g, t).on && toU(g, t, b) > HALF_U || Math.min(...rest.map(p => dist(p, b))) < dist(g.players[back], b) + 2)) pool = rest;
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
  const mate = active(g, t).filter(m => m !== p && (m.role !== 'GK' || rushOf(g, t).on) && dist(m, b) > 3.2 &&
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
  const ready = p.hold >= p.hes && !barred(g, p);   // 방금 찬 공은 다시 차지 않고 밀고 간다
  const b = g.ball, lv = LEVELS[g.cfg.level];
  p.think -= dt;
  if (!p.plan || p.think <= 0) {
    // 수비력이 높으면 상대가 공을 가졌을 때 더 빨리 반응한다
    const losing = g.lastTouch && g.lastTouch.team !== p.team;
    p.think = (computerTeam(g, p.team) ? lv.think : 0.15) * (losing ? 1 - (p.def - 80) * 0.012 : 1);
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

// 상대가 공을 가지면 전술 대형보다 포지션 본래 자리(수비수는 가운데)로 돌아온다
const shaped = (g, t) => g.state !== 'play' || !g.lastTouch || g.lastTouch.team === t;
function supportSpot(g, p) {
  const b = g.ball, t = p.team, r = p.role === 'GK' ? ROLES.GKUP : { ...ROLES[p.role], ...(shaped(g, t) && (TACTICS[g.tactic[t]].play || {})[p.role]) };
  const bu = toU(g, t, b), bv = g.dir[t] === 1 ? b.y / R.W : 1 - b.y / R.W;
  const s = toWorld(g, t, clamp(bu + r.off, r.min, r.max), r.v * 0.75 + bv * 0.25);
  // 공에서 3m 밖 (2-on-1 예방)
  let dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy);
  const keep = g.state === 'setpiece' && g.restart.team !== t ? R.FK_DIST + 1 : 4.9;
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

// ---- 상대 컴퓨터 팀의 수비 (강도는 rules.js의 LEVELS) ----
// 난이도는 컴퓨터 팀에만 적용한다. 둘이 겨루는 2인용에서는 두 팀의 동료가 똑같이 움직인다
const computerTeam = (g, t) => t === 1 && !g.ctrl.some(c => c.team === 1);
const defending = (g, t) => computerTeam(g, t) && g.state === 'play' && !!g.lastTouch && g.lastTouch.team !== t && LEVELS[g.cfg.level].def;

// 공에 붙는 선수 말고 나머지의 역할: 한 명은 공과 골대 사이를 막고(cover), 남은 선수는 공격수를 맡는다(mark)
function defensePlan(g, t, chaser, D, dt) {
  const plan = g.defense || (g.defense = { left: 0 });
  plan.left -= dt;
  if (plan.left > 0 && plan.chaser === (chaser && chaser.id)) return plan;
  const b = g.ball, gx = ownGoalX(g, t), goalD = q => Math.hypot(q.x - gx, q.y - CY);
  const free = active(g, t).filter(p => p !== chaser && p.role !== 'GK' && !p.user);
  const mid = { x: b.x + (gx - b.x) * 0.4, y: b.y + (CY - b.y) * 0.4 };
  const cover = free.slice().sort((a, c) => dist(a, mid) - dist(c, mid) - (plan.cover === a.id ? 0.8 : 0) + (plan.cover === c.id ? 0.8 : 0))[0];
  // 공 가진 선수를 뺀 공격수를 골대에 가까운 순서로 맡는다
  const foes = active(g, 1 - t).filter(q => q.role !== 'GK').sort((a, c) => dist(a, b) - dist(c, b)).slice(1).sort((a, c) => goalD(a) - goalD(c));
  const mark = {}, rest = free.filter(p => p !== cover);
  for (const q of foes) {
    const p = rest.sort((a, c) => dist(a, q) - dist(c, q))[0];
    if (!p) break;
    mark[p.id] = q.id; rest.splice(rest.indexOf(p), 1);
  }
  return Object.assign(plan, { left: D.react, chaser: chaser && chaser.id, cover: cover && cover.id, mark });
}

// 공 가진 상대에게 붙는다: 골대 쪽 길목으로 먼저 들어간 뒤 정면에서 공을 빼앗는다
function pressBall(g, p, dt, D) {
  const b = g.ball, t = p.team, gx = ownGoalX(g, t), d = dist(p, b);
  const lead = Math.min(1.6, d / R.VMAX) * 0.2, x = clamp(b.x + b.vx * lead, 0, R.L), y = clamp(b.y + b.vy * lead, 0, R.W);
  const gd = Math.hypot(gx - x, CY - y) || 1, ux = (gx - x) / gd, uy = (CY - y) / gd;
  const ahead = (p.x - b.x) * ux + (p.y - b.y) * uy;   // 공보다 골대 쪽에 있으면 양수
  if (d < 1.5) {
    // 우리 골대 쪽이 아니면 공을 쳐낸다
    const toBall = Math.atan2(b.y - p.y, b.x - p.x), safe = Math.cos(p.a) * ux + Math.sin(p.a) * uy < 0.35;
    if (Math.abs(angDiff(toBall, p.a)) < 0.4 && safe && d < 1.3 && !barred(g, p)) {
      p.nerve = (p.nerve || 0) + dt;
      if (p.nerve > 0.7 * (1 - D.tackle)) { p.nerve = 0; return { ...steer(p, b.x, b.y, 1), kick: 'fwd' }; }
    }
    if (ahead > -0.2) return steer(p, b.x + b.vx * 0.15, b.y + b.vy * 0.15, D.press);
  } else p.nerve = 0;
  const stand = ahead > 0.5 ? Math.min(0.9, d * 0.3) : 1.5;   // 이미 길목이면 바로 좁혀 들어간다
  return steer(p, x + ux * stand, y + uy * stand, D.press, d < 1.6);
}

// 2-on-1 예방: 공이 곧 올 자리까지 보고, 빨리 벗어날 수 있는 쪽으로 비킨다. 충분히 멀면 null
const SPACE = 4.4;   // 휠체어 끝이 3m 원에 걸리지 않는 거리 + 여유 (m)
function giveSpace(g, p) {
  const b = g.ball, soon = { x: clamp(b.x + b.vx * 0.5, 0, R.L), y: clamp(b.y + b.vy * 0.5, 0, R.W) };
  if (dist(p, b) >= SPACE && dist(p, soon) >= SPACE) return null;
  let best = null, top = -Infinity;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, x = clamp(p.x + Math.cos(a) * 2.5, -0.5, R.L + 0.5), y = clamp(p.y + Math.sin(a) * 2.5, -0.5, R.W + 0.5), q = { x, y };
    const off = Math.abs(angDiff(a, p.a)), turn = Math.min(off, (Math.PI - off) * 1.25 + 0.2);   // 뒤로 물러나는 것은 조금 느리다
    const block = active(g).some(o => o !== p && dist(o, p) < 2.6 && Math.abs(angDiff(Math.atan2(o.y - p.y, o.x - p.x), a)) < 0.5) ? 2 : 0;
    const third = p.role !== 'GK' && inArea(g, p.team, q) ? 2 : 0;
    const v = Math.min(dist(q, b), 5) + Math.min(dist(q, soon), 5) - turn * 1.3 - block - third;
    if (v > top) { top = v; best = q; }
  }
  return steer(p, best.x, best.y, 1, true);
}

// 역할에 따른 수비 위치. 2-on-1 반칙이 되지 않게 공에서 떨어져 선다
function defendSpot(g, p, plan, D, s) {
  const b = g.ball, t = p.team, gx = ownGoalX(g, t);
  let x, y, k;
  if (plan.cover === p.id) {
    const d = Math.hypot(gx - b.x, CY - b.y) || 1, r = Math.min(5, Math.max(d - 0.9, 0));
    x = b.x + (gx - b.x) / d * r; y = b.y + (CY - b.y) / d * r; k = D.cover;
  } else {
    const q = g.players[plan.mark[p.id]];
    if (!q) return s;
    const d = Math.hypot(gx - q.x, CY - q.y) || 1;
    x = q.x + (gx - q.x) / d * 1.3 + (b.x - q.x) * 0.08; y = q.y + (CY - q.y) / d * 1.3 + (b.y - q.y) * 0.08; k = D.mark;
  }
  x = s.x + (x - s.x) * k; y = s.y + (y - s.y) * k;
  const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy) || 1;
  if (d < 4.9) { x = b.x + dx / d * 4.9; y = b.y + dy / d * 4.9; }
  return { x: clamp(x, 0.5, R.L - 0.5), y: clamp(y, 0.6, R.W - 0.6) };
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
    if (rs.type === 'kickoff') return face(p, Math.atan2(b.y - p.y, b.x - p.x));   // 찰 때까지 대형을 지킨다
  } else if (barred(g, p) === 'touch' && dist(p, b) < 3) {   // 투터치 방지: 공에서 물러난다
    const l = dist(p, b) || 1;
    return steer(p, clamp(p.x + (p.x - b.x) / l * 2, -0.5, R.L + 0.5), clamp(p.y + (p.y - b.y) / l * 2, -0.5, R.W + 0.5), 1, true);
  }
  // 골라인 수비 위치 지키기
  const post = g.guard && g.guard.spots[p.id];
  if (post && !(chaser === p && g.state === 'play')) {
    if (Math.hypot(post.x - p.x, post.y - p.y) < 0.3) return face(p, post.a !== undefined ? post.a : Math.atan2(b.y - p.y, b.x - p.x));
    return steer(p, post.x, post.y, speed, true);
  }
  // 팀이 공격 중이면 뒤에서 받쳐 주는 선수로 올라간다
  const rush = rushOf(g, t), joining = p.role === 'GK' && chaser !== p && backReady(g, t);
  const onLine = g.state === 'setpiece' && g.restart.keeper === p.id;   // 페널티킥을 막는 선수
  if (onLine || p.role === 'GK' && !joining && !(chaser === p && g.state === 'play')) {
    const gx = ownGoalX(g, t);
    const D = defending(g, t), near = D ? D.keeper * clamp(1 - (Math.abs(b.x - gx) - 4) / 8, 0, 1) : 0;   // 공이 다가오면 앞으로 나와 각도를 줄인다
    const tx = gx + g.dir[t] * (onLine ? LINE_X : 1.1 + near * 0.7);
    const read = clamp(0.8 + (p.def - 85) * 0.008 + (D ? D.keeper * 0.06 : 0), 0.55, 0.94);   // 수비력: 공을 따라가는 정확도
    const ty = clamp(CY + (b.y - CY) * read + (onLine ? 0 : b.vy * (read - 0.5)), CY - 2.6, CY + 2.6);
    if (Math.hypot(tx - p.x, ty - p.y) < 0.25) return face(p, Math.atan2(b.y - p.y, b.x - p.x));
    return rush.away ? careful(g, p, steer(p, tx, ty, speed, true)) : steer(p, tx, ty, speed, true);
  }
  const D = p.user ? null : defending(g, t);
  if (chaser === p && g.state === 'play') return D ? pressBall(g, p, dt, D) : attackBall(g, p, dt, speed);
  if (rush.back === p.id) {   // 골키퍼가 나간 동안 대신 뒤를 맡는다
    const away = chaser && chaser !== p && dist(chaser, b) < 3 && dist(p, b) < SPACE - 0.4 ? giveSpace(g, p) : null, c = coverBack(g, p, chaser);
    if (away) return away;
    if (dist(p, c) < 0.3) return face(p, Math.atan2(b.y - p.y, b.x - p.x));
    return careful(g, p, steer(p, clamp(c.x, 0.5, R.L - 0.5), c.y, c.speed, true));
  }
  let s = supportSpot(g, p);
  // 상대가 공을 가지면 수비수는 공과 우리 골 사이를 막는다
  if (D) s = defendSpot(g, p, defensePlan(g, t, chaser, D, dt), D, s);
  else if (g.state === 'play' && g.lastTouch && g.lastTouch.team !== t && posOf(p.role) === 'DF') {
    const k = clamp((p.def - 55) / 80, 0, 0.55), gx = ownGoalX(g, t);
    s.x += (b.x + (gx - b.x) * 0.45 - s.x) * k; s.y += (b.y + (CY - b.y) * 0.45 - s.y) * k;
  }
  const d = dist(p, b);
  // 동료가 공을 다투는 중이면 2-on-1이 되기 전에 물러난다
  if (g.state === 'play' && chaser && chaser !== p) {
    const away = giveSpace(g, p);
    if (away) return away;
  }
  if (dist(p, s) < 0.35) return face(p, Math.atan2(b.y - p.y, b.x - p.x));
  const cmd = steer(p, s.x, s.y, D ? Math.max(0.85, D.press) : 0.85, dist(p, s) < 2);
  // 상대 옆을 지날 때는 감속
  if (active(g, 1 - t).some(q => dist(p, q) < 1.7)) cmd.throttle = clamp(cmd.throttle, -0.5, 0.65);
  return cmd;
}

// 1대1 승부차기의 컴퓨터 키커와 골키퍼
function duelCommands(g, dt) {
  const d = g.duel, rs = g.restart, b = g.ball, k = g.players[d.taker], m = g.players[d.keeper], cmds = {};
  if (!k.user) {
    const diff = angDiff(d.face, k.a);
    cmds[k.id] = g.state !== 'setpiece' || rs.wait < d.at ? { turn: 0, throttle: 0 }
      : { turn: clamp(diff * 5, -1, 1), throttle: 0, kick: Math.abs(diff) < 0.05 ? 'fwd' : undefined };
  }
  if (!m.user) {
    // 차기 전에는 키커가 향한 쪽으로 조금 옮기고, 찬 뒤에는 잠깐 뒤에 공이 올 자리로 간다. 난이도가 높을수록 빠르고 정확하다
    const think = computerTeam(g, m.team) ? LEVELS[g.cfg.level].think : 0.22, gx = m.x;
    let y = CY;
    if (g.state === 'setpiece') y += clamp(Math.tan(clamp(angDiff(k.a, d.turn) * d.sign, -0.7, 0.7) * R.DUEL_AIM) * R.PEN, -2, 2) * clamp(R.DUEL_READ - think, 0, 0.5);
    else if (d.t < 0.1 + think * 0.8 && g.lastTouch !== m) y = m.y;
    else if (Math.abs(b.vx) > 0.2) y = clamp(b.y + b.vy * Math.max(0, (gx - b.x) / b.vx), CY - 3, CY + 3);
    cmds[m.id] = { turn: 0, throttle: clamp((y - m.y) * 3, -1, 1) * Math.sign(Math.sin(m.a)) };
  }
  return cmds;
}

function aiCommands(g, dt) {
  if (g.duel) return duelCommands(g, dt);
  const cmds = {};
  for (const t of [0, 1]) keeperRush(g, t, dt);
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

// 선수 전환 키: 공을 받기 좋은 순서로 다음 선수. 잇따라 누르면 차례로 넘어간다. 1명 고정 플레이에서는 바꾸지 않는다
function swapControl(g, c) {
  if (!g.auto || c.me < 0 || g.duel || g.state === 'halftime' || g.state === 'over') return;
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
  if (barred(g, p) === 'touch') return 9;   // 세트피스를 찬 선수는 다시 닿으면 반칙
  let cost = meet ? meet.t + travel(meet) * 0.2 : end.t + travel(end);
  if (p.role === 'GK' && !inArea(g, t, at)) cost += rushOf(g, t).on ? 0.3 : 1.2;
  if (toU(g, t, p) > toU(g, t, at) + 0.03) cost += 0.35;   // 공보다 앞서 있으면 불리
  return cost;
}

function autoSwitch(g, dt) {
  for (const p of g.players) p.flash = Math.max(0, p.flash - dt);
  for (const c of g.ctrl) c.lock = Math.max(0, (c.lock || 0) - dt);
  if (!g.auto || g.duel || g.pause > 0) return;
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
      const holding = barred(g, cur) !== 'touch' && dist(cur, g.ball) < 1.7 && (rolling < 1.5 || curCost < 0.4);
      if (!cur.off && ((cur.kick && !cur.kick.done) || holding || c.cool > 0 || c.lock > 0)) continue;
      const best = nearest(list, p => controlCost(g, p, path));
      if (best && (cur.off || controlCost(g, best, path) < curCost - (kicked ? 0.1 : 0.35))) setControl(g, c, best);
    }
  }
}
