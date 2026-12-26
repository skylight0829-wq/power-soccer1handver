'use strict';
// 골 리플레이. 경기 중 위치를 계속 적어 두었다가 골이 들어가면 다시 보여 준다. 경기 규칙(game.js)은 건드리지 않는다
const Replay = (() => {
  const FPS = 60, KEEP = 6;              // 초당 기록 수, 간직하는 시간(초)
  const HOLD = 1.1;                      // '골!'을 먼저 보여 주는 시간
  const SLOW = 0.4, SLOW_FROM = 0.6;     // 골 0.6초 전부터 0.4배속
  const AFTER = 0.45;                    // 골라인을 넘은 뒤 더 보여 주는 시간
  const PRE = [1.4, 3.1];                // 골 전 최소·최대. 전부 합쳐 5초를 넘지 않는다
  const GRACE = 300;                     // 막 시작했을 때 킥하려고 누른 키로 넘어가지 않게 (ms)
  let log = [], clock = 0, nextAt = 0, kickAt = 0, goalAt = null, src = null;
  let active = false, at = 0, from = 0, to = 0, startedAt = 0;

  const snap = (g, t) => ({ t, bx: g.ball.x, by: g.ball.y, p: g.players.map(p => ({ x: p.x, y: p.y, a: p.a, off: p.off, kick: p.kick && p.kick.type })) });
  function clear(g) { log = []; clock = nextAt = kickAt = 0; goalAt = null; src = g; if (active) stop(); }

  // 경기 계산 한 번마다 부른다
  function record(g, dt, events) {
    if (src !== g) clear(g);
    if (goalAt !== null) {   // '골!'이 끝나면 리플레이 시작
      if (g.pause <= 0) { log = []; goalAt = null; } else if ((clock += dt) >= goalAt + HOLD) begin(g);
      return;
    }
    const scored = events.some(e => e.startsWith('goal:') && !e.endsWith(':pk'));
    if (g.pause > 0 && !scored) return;
    clock += dt;
    if (events.some(e => e.startsWith('kick:'))) kickAt = clock;
    if (clock >= nextAt || scored) { log.push(snap(g, clock)); nextAt = clock + 1 / FPS; while (log[0].t < clock - KEEP) log.shift(); }
    if (!scored || !cfg.replay || role !== 'solo') return;
    goalAt = clock; from = Math.max(log[0].t, goalAt - clamp(goalAt - kickAt + 0.8, ...PRE)); to = goalAt + AFTER;
    // 골라인을 넘은 뒤: 공과 선수가 달리던 대로 조금 더 간다
    const f = snap(g, clock), b = g.ball, n = Math.round(AFTER * FPS);
    for (let i = 1; i <= n; i++) {
      const s = i / FPS, go = s - s * s;
      log.push({ t: goalAt + s, bx: f.bx + b.vx * go, by: f.by + b.vy * go, p: f.p.map((q, k) => ({ ...q, x: q.x + Math.cos(q.a) * g.players[k].v * go * 0.6, y: q.y + Math.sin(q.a) * g.players[k].v * go * 0.6 })) });
    }
  }
  function begin(g) {
    active = true; at = from; startedAt = performance.now();
    goalUntil = 0; $('goalFx').hidden = true; g.banner = null;
    $('replayTag').hidden = false; $('stage').classList.add('replay');
  }
  function stop() {
    active = false; goalAt = null; log = [];
    $('replayTag').hidden = true; $('stage').classList.remove('replay');
    // 리플레이 중에 누른 킥이 다음 경기로 넘어가지 않게 한다
    kickQueue = null; Touch.tap = Touch.shot = null;
    if (src) src.pause = Math.min(src.pause, 0.001);   // 바로 킥오프(연장전 결승골이면 경기 종료)
  }
  // 넘겨도 되면 넘긴다
  function skip() { if (performance.now() - startedAt >= GRACE) stop(); }
  function advance(dt) { at += dt * (at >= goalAt - SLOW_FROM ? SLOW : 1); if (at >= to) stop(); }

  // 지금 보여 줄 장면을 경기 상태처럼 만들어 화면에 넘긴다
  function frame(g) {
    let i = log.findIndex(f => f.t > at); if (i < 0) i = log.length - 1; i = Math.max(1, i);
    const a = log[i - 1], b = log[i], k = clamp((at - a.t) / (b.t - a.t || 1), 0, 1), mix = (x, y) => x + (y - x) * k;
    const ball = { x: mix(a.bx, b.bx), y: mix(a.by, b.by), vx: 0, vy: 0 };
    return { ...g, replay: true, state: 'replay', restart: null, banner: null, two: [0, 0], area: [0, 0], ball,
      goalX: log[log.length - 1].bx < R.L / 2 ? 0 : R.L,
      players: g.players.map((p, n) => { const q = a.p[n], r = b.p[n]; return { ...p, x: mix(q.x, r.x), y: mix(q.y, r.y), a: q.a + angDiff(r.a, q.a) * k, off: q.off, kick: q.kick && { type: q.kick }, user: false, yellow: 0, gauge: null, shot: null, flash: 0 }; }) };
  }

  // 아무 키나 화면을 누르면 넘어간다. 골 순간부터 누르고 있던 키(repeat)로는 넘어가지 않는다
  const watching = () => active && !paused && mode === 'play';
  addEventListener('keydown', e => {
    if (!watching() || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) skip();
  }, true);
  addEventListener('pointerdown', e => {
    if (!watching() || e.target.closest && e.target.closest('button')) return;   // 일시정지 버튼은 그대로 쓴다
    e.preventDefault(); e.stopImmediatePropagation(); skip();
  }, true);

  return { record, advance, frame, skip, get active() { return active && src === game; } };
})();
