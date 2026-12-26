'use strict';
// 한 손가락 조작: 드래그 = 이동, 탭 1번 = 전진슛, 빠른 탭 2번 = 회전슛
const TAP_MS = 250, DOUBLE_MS = 260, DRAG_PX = 14, COAST_MS = 400, STICK_PX = 55;
const Touch = {
  id: null, x0: 0, y0: 0, t0: 0, drag: false, dir: null, last: null, coast: 0, tap: null, second: false, shot: null,
  reset() { Object.assign(this, { id: null, drag: false, dir: null, last: null, coast: 0, tap: null, second: false }); },
  // 경기 계산 때마다: 기다리던 한 번 탭을 전진슛으로 내보낸다
  update(now) {
    if (this.tap && !this.second && now - this.tap.up >= DOUBLE_MS) { this.shot = { kick: 'fwd', tap: this.tap }; this.tap = null; }
  },
  axis(now) { return this.drag ? this.dir : now < this.coast ? this.last : null; },
};
// 회전슛 방향: 공이 상대 골문 쪽으로 더 가깝게 나가는 회전
function autoSide(g, p) {   // ai.js의 spinSide와 이름이 겹치면 컴퓨터 선수의 판단이 망가진다
  const b = g.ball, bearing = Math.atan2(b.y - p.y, b.x - p.x);
  return angDiff(Math.atan2(CY - b.y, oppGoalX(g, p.team) - b.x), bearing) >= 0 ? 1 : -1;
}
// 화면을 가로로 5등분: 1번(맨 왼쪽) 구역은 오른쪽 회전, 5번(맨 오른쪽)은 왼쪽 회전, 2~4번은 자동(0)
function zoneSide(x) {
  const r = $('stage').getBoundingClientRect(), zone = Math.floor((x - r.left) / r.width * 5);
  return zone <= 0 ? 1 : zone >= 4 ? -1 : 0;
}
// 탭한 순간의 게이지 높이를 함께 기억한다
function gaugeNow() {
  const p = game && game.players[myCtrl().me];
  return p && p.gauge !== null ? { gauge: p.gauge, gaugeP: p.gaugeP } : null;
}
{
  const area = $('stage');
  // 마우스 오른쪽 버튼(맥은 Control+클릭도) = 선수 전환. 기다리던 탭은 버려 새 선수가 엉뚱하게 차지 않게 한다
  const swap = () => { if (!game || paused || Replay.active) return; Touch.tap = null; swapControl(game, myCtrl()); };
  const isRight = e => e.pointerType === 'mouse' && (e.button === 2 || e.button === 0 && e.ctrlKey);
  area.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && (e.button !== 0 || e.ctrlKey)) { if (isRight(e) && !e.target.closest('button')) { e.preventDefault(); swap(); } return; }
    if (Touch.id !== null || e.target.closest('button') || !game || paused) return;
    e.preventDefault();
    const now = performance.now();
    try { area.setPointerCapture(e.pointerId); } catch (err) {}
    Object.assign(Touch, { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: now, drag: false, dir: null });
    Touch.second = !!Touch.tap && now - Touch.tap.up < DOUBLE_MS;
    Touch.gauge = gaugeNow();
    if (now < Touch.coast) Touch.coast = now + COAST_MS;   // 탭하는 동안에도 계속 달린다
  });
  area.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse' && e.button === 2 && e.buttons & 2) swap();   // 왼쪽 버튼으로 끄는 중에는 이 이벤트로 온다
    if (e.pointerId !== Touch.id) return;
    let dx = e.clientX - Touch.x0, dy = e.clientY - Touch.y0, d = Math.hypot(dx, dy);
    if (!Touch.drag && d < DRAG_PX) return;
    Touch.drag = true; Touch.second = false;
    if (d > STICK_PX) {   // 기준점이 손가락을 따라와 방향을 바로 바꿀 수 있다
      Touch.x0 += dx * (1 - STICK_PX / d); Touch.y0 += dy * (1 - STICK_PX / d);
      dx *= STICK_PX / d; dy *= STICK_PX / d; d = STICK_PX;
    }
    if (d < 6) return;
    const power = Math.min(1, 0.5 + d / STICK_PX * 0.6);
    Touch.dir = Touch.last = { x: dx / d * power, y: dy / d * power };
  });
  const end = e => {
    if (e.pointerId !== Touch.id) return;
    const now = performance.now(), tapped = e.type === 'pointerup' && !Touch.drag && now - Touch.t0 <= TAP_MS;
    if (Touch.drag) Touch.coast = now + COAST_MS;
    else if (tapped) {
      if (Touch.second && Touch.tap) { Touch.shot = { kick: 'spin', tap: Touch.tap }; Touch.tap = null; }
      else Touch.tap = { up: now, gauge: Touch.gauge, side: zoneSide(Touch.x0) };
    }
    Object.assign(Touch, { id: null, drag: false, dir: null, second: false });
  };
  area.addEventListener('pointerup', end);
  area.addEventListener('pointercancel', end);
  area.addEventListener('contextmenu', e => e.preventDefault());
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
// 세로로 돌리면 경기를 멈춘다
matchMedia('(orientation: portrait)').addEventListener('change', e => { if (e.matches) pause(); });
for (const t of ['touchend', 'click']) addEventListener(t, () => SFX.unlock(), true);

// ---- 튜토리얼: 휴대폰 그림을 눌러 보면 무슨 동작인지 알려 준다 ----
{
  const phone = $('phone');
  let from = null, lastTap = null, timer = 0;
  const say = text => { $('tutNow').textContent = text; };
  phone.addEventListener('pointerdown', e => {
    const z = e.target.closest('[data-z]') || document.elementsFromPoint(e.clientX, e.clientY).find(el => el.dataset && el.dataset.z);
    if (!z) return;
    from = { x: e.clientX, y: e.clientY, z: +z.dataset.z };
    try { phone.setPointerCapture(e.pointerId); } catch (err) {}
  });
  phone.addEventListener('pointerup', e => {
    if (!from) return;
    const now = performance.now(), { z } = from, moved = Math.hypot(e.clientX - from.x, e.clientY - from.y) >= DRAG_PX;
    from = null; clearTimeout(timer);
    if (moved) { lastTap = null; return say('드래그 → 끈 방향으로 이동'); }
    if (lastTap && now - lastTap.t < DOUBLE_MS + TAP_MS) {
      const at = lastTap.z; lastTap = null;
      return say(`${at}번 구역 · 탭 2번 → ${at === 1 ? '오른쪽(↻) 회전슛' : at === 5 ? '왼쪽(↺) 회전슛' : '골문 쪽으로 자동 회전슛'}`);
    }
    lastTap = { t: now, z };
    timer = setTimeout(() => say('탭 1번 → 전진슛'), DOUBLE_MS);
  });
}
