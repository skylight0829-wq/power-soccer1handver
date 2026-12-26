'use strict';
// 프리킥·코너킥 수비 고르기: 우리 진영에서 상대 프리킥이나 코너킥이면 경기를 멈추고(game.ask) 벽 모양을 고른다.
// 고르는 시간 제한은 없다. 가리키거나 포커스가 가면 경기장에 미리 세워 본다
const WallPick = {
  ask: null, at: 0,
  kinds: [],
  who() { return isVersus() ? game.ask.team + 1 + 'P ' : ''; },
  sync() {   // 화면을 그릴 때마다
    const a = game && role !== 'guest' && !paused && mode === 'play' ? game.ask : null, el = $('wallPick');
    if (a && role === 'host' && a.team === 1) return chooseWall(game, 'line', true);   // 다른 기기의 친구 팀은 기본 모양
    if (!a) { if (!el.hidden) el.hidden = true; if (!game || !game.ask) this.ask = null; return; }
    if (this.ask !== a.home) { this.ask = a.home; this.at = performance.now(); this.kinds = Object.keys(wallSet(game)); this.seen = false; this.build(); this.look(this.kinds[0]); }
    if (el.hidden) { el.hidden = false; this.focus(); }
  },
  build() {
    game.banner = null;   // 휴대폰에서 창과 겹친다. 어떤 프리킥인지는 창 제목에 적는다
    $('wallTitle').textContent = `${this.who()}${NAMES[game.restart.type]} 수비를 고르세요`;
    // 벽은 공에서 먼 우리 골대 쪽에 서므로, 고르는 창은 반대쪽에 띄운다
    $('wallPick').classList.toggle('left', ownGoalX(game, game.ask.team) > R.L / 2);
    $('wallBtns').innerHTML = '';
    this.kinds.forEach((k, i) => {
      const why = k === 'line' ? null : wallPlan(game, k), no = typeof why === 'string', b = document.createElement('button');
      b.type = 'button'; b.dataset.kind = k; b.disabled = no;
      b.innerHTML = `<b><i>${i + 1}</i>${wallSet(game)[k].name}</b><small>${no ? why : wallSet(game)[k].desc}</small>`;
      b.onclick = () => this.pick(k); b.onpointerenter = b.onfocus = () => this.look(k);
      $('wallBtns').append(b);
    });
  },
  buttons() { return [...$('wallBtns').children].filter(b => !b.disabled); },
  focus() { const b = this.buttons().find(b => b.dataset.kind === game.ask.kind); if (b) b.focus({ preventScroll: true }); },
  look(k) {
    if (!game || !game.ask) return;
    if (game.ask.kind !== k || !this.seen) { chooseWall(game, k); this.seen = true; }
    for (const b of $('wallBtns').children) b.setAttribute('aria-pressed', b.dataset.kind === game.ask.kind);
  },
  move(d) { const l = this.buttons(), i = l.findIndex(b => b.dataset.kind === game.ask.kind); l[(i + d + l.length) % l.length].focus({ preventScroll: true }); },
  // 뛰던 중에 누르고 있던 키로 바로 골라지지 않게 잠깐 기다린다
  ready() { return performance.now() - this.at > 500; },
  pick(k) {
    if (!game || !game.ask || !this.ready() || !this.buttons().some(b => b.dataset.kind === k)) return;
    chooseWall(game, k, true); this.seen = false; keys = {}; kickQueue = null;
    if (typeof Touch !== 'undefined' && Touch.reset) { Touch.reset(); Touch.shot = null; }   // PC판의 Touch는 브라우저 것이다
    $('wallPick').hidden = true; if (document.activeElement) document.activeElement.blur();
  },
  key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.code === 'Tab') return;
    e.preventDefault();
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (n) { if (!e.repeat && this.kinds[n[1] - 1]) this.pick(this.kinds[n[1] - 1]); return; }
    const hit = findKey(e.code), id = hit && hit.id;
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { if (!e.repeat) this.pick(game.ask.kind); }
    else if (/^Arrow(Up|Left)$/.test(e.code) || id === 'up' || id === 'left') this.move(-1);
    else if (/^Arrow(Down|Right)$/.test(e.code) || id === 'down' || id === 'right') this.move(1);
  },
};
