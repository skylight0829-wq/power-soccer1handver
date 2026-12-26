'use strict';
// 게임패드 (Xbox 배치 기준, 브라우저 standard mapping)
const Pad = {
  on: false,   // 튜토리얼, 1인용·2인용 화면, 2인용 경기에서만 켠다 (ui.js update)
  slots: [null, null],   // 배정된 패드 번호. 1P는 키보드라서 먼저 버튼을 누른 패드가 늘 2P(1)
  axis: [null, null],    // 왼쪽 스틱·십자키 { x, y }
  prev: {},
  blocked: false,
  BUTTONS: { 0: 'fwd', 1: 'spinR', 2: 'spinL', 5: 'swap', 9: 'pause' },
  NAMES: { up: '왼스틱↑', down: '왼스틱↓', left: '왼스틱←', right: '왼스틱→', fwd: 'A', spinL: 'X', spinR: 'B', swap: 'RB', pause: 'Start',
    fwdDown: '오른스틱↓', fwdUp: '오른스틱↑', spinDown: '오른스틱←', spinUp: '오른스틱→' },
  list() {
    if (!this.on) return [];
    try { return navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; }
    catch (e) { this.blocked = true; return []; }
  },
  // 새로 눌린 동작을 onPress(k, action, 버튼번호)로 알리고 이동 방향을 axis에 담는다
  poll(onPress) {
    this.axis = [null, null];
    for (const g of this.list()) {
      const down = i => !!(g.buttons[i] && g.buttons[i].pressed);
      const dead = v => Math.abs(v || 0) < 0.25 ? 0 : v;
      const rx = g.axes[2] || 0, ry = g.axes[3] || 0;
      const stick = Math.max(Math.abs(rx), Math.abs(ry)) < 0.6 ? null :
        Math.abs(rx) > Math.abs(ry) ? (rx > 0 ? 'spinUp' : 'spinDown') : (ry > 0 ? 'fwdDown' : 'fwdUp');
      const now = { b: g.buttons.map(b => b.pressed), stick };
      const was = this.prev[g.index] || { b: [], stick: null };
      this.prev[g.index] = now;
      let k = this.slots.indexOf(g.index);
      if (k < 0) {
        if (!now.b.some(Boolean)) continue;
        k = 1;
        if (this.slots[k] !== null) continue;
        this.slots[k] = g.index;
      }
      const x = (down(15) ? 1 : 0) - (down(14) ? 1 : 0) || dead(g.axes[0]);
      const y = (down(13) ? 1 : 0) - (down(12) ? 1 : 0) || dead(g.axes[1]);
      this.axis[k] = x || y ? { x, y } : null;
      now.b.forEach((on, i) => { if (on && !was.b[i]) onPress(k, this.BUTTONS[i] || null, i); });
      if (stick && stick !== was.stick) onPress(k, stick, 'rs');
    }
  },
  // 빠진 패드의 자리를 비우고, 몇 P였는지 알려 준다 (배정 전이면 -1)
  drop(index) {
    const k = this.slots.indexOf(index);
    if (k >= 0) { this.slots[k] = null; this.axis[k] = null; }
    delete this.prev[index];
    return k;
  },
};
