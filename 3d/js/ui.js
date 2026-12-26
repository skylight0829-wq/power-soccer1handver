'use strict';
const $ = id => document.getElementById(id);
const KEY = 'power-football-3d-settings';
const ACTIONS = [
  ['up', '위로 이동', 'ArrowUp'], ['down', '아래로 이동', 'ArrowDown'], ['left', '왼쪽 이동', 'ArrowLeft'], ['right', '오른쪽 이동', 'ArrowRight'],
  ['spinL', '왼쪽 회전킥', 'KeyA'], ['spinR', '오른쪽 회전킥', 'KeyS'], ['fwd', '전진킥', 'KeyD'],
  ['swap', '선수 전환', 'Space'],
  ['pause', '일시정지', 'KeyP'],
];
const defaultKeys = () => Object.fromEntries(ACTIONS.map(([id, , code]) => [id, code]));
// 2인용의 2P: 별도 키보드(keys2) 또는 게임패드(pad.js). 브라우저는 두 키보드를 구분하지 못하므로 1P와 키가 겹치면 안 된다
const defaultKeys2 = () => ({ up: 'KeyO', down: 'KeyL', left: 'KeyK', right: 'Semicolon', spinL: 'KeyV', spinR: 'KeyB', fwd: 'KeyN', swap: 'KeyM' });
const ACTIONS2 = ACTIONS.filter(([id]) => id !== 'pause');   // 일시정지는 1P 키와 Esc를 함께 쓴다
const keySets = () => [cfg.keys, cfg.keys2];
const padP2 = () => cfg.p2 === 'pad';
// 누른 키가 누구의 어떤 동작인지
function findKey(code) {
  const sets = keySets();
  for (let k = 0; k < sets.length; k++) {
    const id = Object.keys(sets[k]).find(id => sets[k][id] === code);
    if (id) return { k, id };
  }
  return null;
}
const CODE_NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', Enter: 'Enter',
  ShiftLeft: '왼Shift', ShiftRight: '오른Shift', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\' };
const codeName = c => CODE_NAMES[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, '숫자패드 ');
const keyName = (id, k = 0) => codeName(keySets()[k][id]);
// 브라우저 단축키와 겹치는 키는 지정할 수 없다
const BLOCKED = /^(Tab|Control|Alt|Meta|OS|ContextMenu|F\d)/;
let binding = null;
const defaults = () => ({ minutes: 3, play: 'solo', friendMode: 'versus', switch: 'auto', team: 'kr', opp: 'jp', keys: defaultKeys(), keys2: defaultKeys2(), p2: 'keyboard', tactic2: 'balanced', level: 'normal', fouls: true, double: 'all', wall: 'ask', corner: 'ask', shootout: true, crowd: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full', control: 'screen', zone: true, sound: true, music: 0.3, intro: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'short' : 'full', tactic: 'balanced', me: 3, hand: 'right', camera: 'side', tags: false, replay: true,
  squad: TACTICS.balanced.roles.map(role => ({ role })) });
let cfg = defaults();
try {
  const saved = JSON.parse(localStorage.getItem(KEY));
  if (saved && TACTICS[saved.tactic] && LEVELS[saved.level] && saved.squad && saved.squad.length === 4 &&
      saved.squad.every(s => ROLES[s.role])) {
    // 지금 없는 동작(예전 킥 강도 키)은 버린다
    const keys = Object.fromEntries(Object.entries({ ...defaultKeys(), ...saved.keys }).filter(([id]) => id in defaultKeys()));
    // Space를 이미 다른 동작에 쓰던 설정이면 선수 전환은 남는 키로
    if (!(saved.keys && saved.keys.swap) && Object.values(saved.keys || {}).includes('Space'))
      keys.swap = ['KeyF', 'KeyG', 'KeyV', 'KeyB'].find(k => !Object.values(saved.keys).includes(k)) || 'KeyZ';
    cfg = { ...cfg, ...saved, keys: new Set(Object.values(keys)).size === ACTIONS.length ? keys : defaultKeys() };
  }
} catch (e) { /* 저장 불가 환경 */ }
// 와이파이 대전(host·guest)은 server.js로 열었을 때만 쓸 수 있다
if (!(window.LAN && ['host', 'guest'].includes(cfg.play))) cfg.play = 'solo';
if (window.LAN && window.LAN.guest) cfg.play = 'guest';   // 주소를 입력해 들어온 친구는 참가하기로 시작
cfg.friendMode = 'versus';
if (cfg.switch !== 'fixed') cfg.switch = 'auto';
if (![0, 1, 2, 3].includes(cfg.me)) cfg.me = 3;
// 한손 버전은 혼자, 화면 방향 조작으로 고정
Object.assign(cfg, { play: 'solo', control: 'screen' });
if (cfg.hand !== 'left') cfg.hand = 'right';
if (!['side', 'follow', 'sky'].includes(cfg.camera)) cfg.camera = 'side';
if (!TACTICS[cfg.tactic2]) cfg.tactic2 = 'balanced';
if (cfg.p2 !== 'pad') cfg.p2 = 'keyboard';
fixKeys2();
function fixKeys2() {   // 빠진 키는 기본값으로, 1P나 다른 2P 키와 겹치면 남는 키로
  const used = new Set(Object.values(cfg.keys)), base = defaultKeys2(), saved = cfg.keys2 || {};
  const free = [...Object.values(base), ...[...'YUIHJGTRQWEFZXC'].map(c => 'Key' + c), 'Comma', 'Period', 'Slash', 'Quote'];
  cfg.keys2 = {};
  for (const id of Object.keys(base)) {
    const code = [saved[id], base[id], ...free].find(c => typeof c === 'string' && !used.has(c));
    cfg.keys2[id] = code; used.add(code);
  }
}
if (!nation(cfg.team)) cfg.team = 'kr';
if (!nation(cfg.opp)) cfg.opp = 'jp';
let match = { team: cfg.team, opp: cfg.opp, cup: false, ko: false, duo: false };   // 지금 치르는 경기. duo: 2인용 'versus'(팀 대결) | 'coop'(한 팀)
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} };

let game = null, paused = false, keys = {}, kickQueue = null, last = 0, acc = 0;
// 2인 접속: role 'host'(방장: 경기 계산) | 'guest'(참가자: 입력 전송, 화면 표시)
let hosting = false;   // 방을 만들 팀을 고르는 중
let role = 'solo', friend = null, friendInput = null, mode = 'title', back = 'title', sendClock = 0, outbox = [], beeped = 0;
const view = () => role === 'guest' && game ? { k: 1, team: game.ctrl[1].team } : { k: 0, team: 0, duo: !!game && role === 'solo' && game.ctrl.length === 2 };
const isVersus = () => !!view().duo && game.ctrl[1].team === 1;   // 1P 팀과 2P 팀의 대결
const myCtrl = () => game.ctrl[view().k];
const emptyInput = () => ({ held: {}, kick: null, control: 'screen' });
const cv = $('cv'), ctx = cv.getContext('2d');

function seg(id, items, key) {
  const box = $(id);
  box.innerHTML = '';
  for (const [val, label] of items) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', cfg[key] === val);
    b.onclick = () => { cfg[key] = val; save(); renderSetup(); };
    box.appendChild(b);
  }
}

function applySquad(team, tactic, squad) {
  game.tactic[team] = tactic;
  squad.forEach((s, i) => Object.assign(game.players[team * R.TEAM + i], { role: s.role, ...playerStats(game.teams[team], s.role), plan: null }));
}
const mySquad = () => ({ tactic: cfg.tactic, squad: cfg.squad, me: cfg.me, control: cfg.control });

function syncLive() {
  if (!game) return;
  if (role === 'guest') { if (game.ctrl[1].team === 1) Net.send({ t: 'squad', ...mySquad() }); return; }
  game.auto = cfg.switch === 'auto'; game.cfg.wall = cfg.wall; game.cfg.corner = cfg.corner;
  applySquad(0, cfg.tactic, cfg.squad);
  if (isVersus() && game.tactic[1] !== cfg.tactic2) applySquad(1, cfg.tactic2, squad2());
}

const squad2 = () => TACTICS[cfg.tactic2].roles.map(role => ({ role }));

function renderKeys() {
  const box = $('keys');
  box.innerHTML = '';
  keySets().forEach((set, k) => {
    const h = document.createElement('h3');
    h.textContent = k ? '2P (2인용에서 별도 키보드)' : '1P';
    box.appendChild(h);
    for (const [id, label] of k ? ACTIONS2 : ACTIONS) {
      const row = document.createElement('div'), slot = k + ':' + id;
      row.className = 'keyrow';
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = binding === slot ? '키를 누르세요…' : keyName(id, k);
      b.setAttribute('aria-pressed', binding === slot);
      b.setAttribute('aria-label', (k ? '2P ' : '') + label + ' 키 변경');
      b.onclick = () => { binding = binding === slot ? null : slot; renderKeys(); };
      row.append(label, b);
      box.appendChild(row);
    }
  });
  // 화면의 키 안내를 현재 설정에 맞춘다
  for (const el of document.querySelectorAll('[data-key]')) el.textContent = keyName(el.dataset.key);
}

function bindKey(code) {
  if (code !== 'Escape') {
    if (BLOCKED.test(code)) return;
    const [k, id] = binding.split(':'), sets = keySets(), other = findKey(code);
    // 이미 쓰는 키면 서로 맞바꾼다 (상대 것이어도)
    if (other) sets[other.k][other.id] = sets[k][id];
    sets[k][id] = code; save();
  }
  binding = null; renderKeys();
}

// 내 선수 고르기. 경기 중에는 퇴장한 선수나 2P가 맡은 선수로, 또 승부차기 중에는 바꿀 수 없다
const canPick = i => !game || role === 'guest' || game.ctrl[0].me === i ||
  !(game.duel || game.shootout || game.players[i].off || game.ctrl.some(c => c.me === i));
function pickMe(i) {
  if (!canPick(i)) return;
  cfg.me = i; save();
  if (game && role !== 'guest' && game.ctrl[0].me !== i) { game.ctrl[0].fixed = undefined; setControl(game, game.ctrl[0], game.players[i]); }
  renderSetup();
}
// 1명 고정 플레이를 고르면 바로 아래에서 어느 선수로 뛸지 정한다
function renderMe(mine) {
  const fixed = cfg.switch === 'fixed', box = $('mePick');
  $('switchHint').textContent = fixed ? '고른 선수 1명으로 계속 뜁니다. 페널티킥·승부차기와 30초 퇴장 때만 잠시 다른 선수를 맡습니다.'
    : '공을 받기 좋은 선수로 자동으로 바뀌고, 직접 바꿀 수도 있습니다.';
  $('meRow').hidden = !fixed || $('switchRow').hidden;
  box.innerHTML = '';
  cfg.squad.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = `${i + 1}번 ${ROLES[s.role].name}`; b.disabled = !canPick(i);
    b.setAttribute('aria-pressed', i === mine);
    b.onclick = () => pickMe(i);
    box.appendChild(b);
  });
}

function renderSetup() {
  seg('minutes', [3, 4, 5].map(m => [m, `${m}분 (총 ${m * 2}분)`]), 'minutes');
  // 1인용·2인용은 친선경기에서 고른다. 여기서는 와이파이 대전만
  seg('play', [['solo', '이 컴퓨터'], ['host', '와이파이: 방 만들기'], ['guest', '와이파이: 참가하기']], 'play');
  $('playRow').hidden = !window.LAN;
  for (const el of document.querySelectorAll('.two')) el.hidden = !TWO_PLAYERS;
  $('levelRow').hidden = cfg.play !== 'solo';
  // 게임 방식은 옵션 화면에서만 보여 준다
  const halves = () => `전·후반 ${cfg.minutes}분 (총 ${cfg.minutes * 2}분)`;
  $('summary').textContent = (cfg.play === 'solo' ? [cfg.hand === 'left' ? '왼손' : '오른손', halves(), '난이도 ' + LEVELS[cfg.level].name, TACTICS[cfg.tactic].name, ...(cfg.fouls ? [] : ['반칙 없음'])] : cfg.play === 'guest' ? [] : [halves()]).join(' · ');
  seg('switch', [['auto', '선수 전환 플레이'], ['fixed', '1명 고정 플레이']], 'switch');
  seg('shootout', [[true, '승부차기'], [false, '사용 안 함']], 'shootout');
  seg('fouls', [[true, '적용'], [false, '없음']], 'fouls');
  seg('wall', [['ask', '매번 고르기'], ...Object.entries(WALLS).map(([k, v]) => [k, v.name])], 'wall');
  seg('cornerWall', [['ask', '매번 고르기'], ...Object.entries(CORNERS).map(([k, v]) => [k, v.name])], 'corner');
  seg('double', [['all', '경기 중에도'], ['set', '세트피스만']], 'double');
  for (const id of ['level', 'pickLevel']) seg(id, Object.entries(LEVELS).map(([k, v]) => [k, v.name]), 'level');
  seg('control', [['screen', '화면 방향 (초보)'], ['joystick', '휠체어 조이스틱 (숙련자)']], 'control');
  seg('zone', [[true, '표시'], [false, '숨김']], 'zone');
  seg('crowd', [['full', '신나게'], ['calm', '잔잔하게'], ['off', '없음']], 'crowd');
  seg('sound', [[true, '켬'], [false, '끔']], 'sound');
  seg('music', [[0, '끔'], [0.15, '작게'], [0.3, '보통'], [0.55, '크게']], 'music');
  seg('introOpt', [['full', '10초'], ['short', '2초 (움직임 없음)'], ['off', '끔']], 'intro');
  Music.refresh();
  seg('tactic2', Object.entries(TACTICS).map(([k, v]) => [k, v.name]), 'tactic2');
  seg('replay', [[true, '켬'], [false, '끔']], 'replay');
  seg('tags', [[false, '의상 배번'], [true, '배번 + 이름표']], 'tags');
  seg('camera', [['side', '사이드뷰 (경기장 전체)'], ['follow', '사이드뷰 (공 따라가기)'], ['sky', '하늘뷰']], 'camera');
  seg('hand', [['right', '오른손'], ['left', '왼손']], 'hand');
  $('stage').classList.toggle('lefty', cfg.hand === 'left');
  seg('tactic', Object.entries(TACTICS).map(([k, v]) => [k, v.name]), 'tactic');
  // 전술이 바뀌면 골키퍼는 유지하고 나머지 포지션을 다시 배정
  const roles = TACTICS[cfg.tactic].roles;
  const left = roles.slice();
  const keep = cfg.squad.map(s => { const i = left.indexOf(s.role); if (i < 0) return false; left.splice(i, 1); return true; });
  cfg.squad.forEach((s, i) => { if (!keep[i]) s.role = left.shift(); });
  $('tacticDesc').textContent = TACTICS[cfg.tactic].desc;
  const box = $('squad');
  box.innerHTML = '';
  cfg.squad.forEach((s, i) => {
    const row = document.createElement('div');
    const mine = game && role !== 'guest' ? game.ctrl[0].me : cfg.me;
    const st = playerStats(game ? game.teams[0] : cfg.team, s.role);
    row.className = 'row' + (i === mine ? ' me' : '');
    row.innerHTML = `<b>${i + 1}번</b>
      <label class="pick"><input type="radio" name="me" ${i === mine ? 'checked' : ''} ${canPick(i) ? '' : 'disabled'}> ${game ? '지금 조종' : '내가 시작'}</label>
      <select aria-label="${i + 1}번 포지션">${roles.map(r => `<option value="${r}" ${r === s.role ? 'selected' : ''}>${ROLES[r].name}</option>`).join('')}</select>
      <span class="gauge">전진킥 <b>${st.fwd}</b></span><span class="gauge">회전킥 <b>${st.spin}</b></span>`;
    row.querySelector('[type=radio]').onchange = () => {
      pickMe(i);
    };
    row.querySelector('select').onchange = e => {
      const other = cfg.squad.find(o => o !== s && o.role === e.target.value);
      if (other) other.role = s.role;
      s.role = e.target.value; save(); renderSetup();
    };
    box.appendChild(row);
  });
  const mine = game && role !== 'guest' ? game.ctrl[0].me : cfg.me;
  const pos = ROLES[cfg.squad[mine].role].name, ro = (pos.charCodeAt(pos.length - 1) - 0xAC00) % 28 ? '으로' : '로';   // 받침이 있으면 '으로'
  $('squadNow').textContent = `${TACTICS[cfg.tactic].name} · ${mine + 1}번 ${pos}${game ? ' 조종 중' : ro + ' 시작'}`;
  renderMe(mine);
  renderKeys();
  syncLive();
}

// ---- 튜토리얼: 키보드 그림 ----
// [e.code, 키에 적힌 글자, 너비(기본 1)]  code가 없으면 빈칸
const BOARD = [
  [['Escape', 'Esc'], [null, '', .5], ...[...'1234567890'].map(n => ['Digit' + n, n]), ['Minus', '-'], ['Equal', '='], ['Backspace', '⌫', 1.5]],
  [['Tab', 'Tab', 1.5], ...[...'QWERTYUIOP'].map(c => ['Key' + c, c]), ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]],
  [['CapsLock', 'Caps', 1.8], ...[...'ASDFGHJKL'].map(c => ['Key' + c, c]), ['Semicolon', ';'], ['Quote', "'"], ['Enter', 'Enter', 2.2]],
  [['ShiftLeft', 'Shift', 2.3], ...[...'ZXCVBNM'].map(c => ['Key' + c, c]), ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'Shift', 2.7]],
  [['ControlLeft', 'Ctrl', 1.5], ['AltLeft', 'Alt', 1.5], ['Space', 'Space', 6], ['AltRight', '한/영', 1.5], [null, '', 1], ['ArrowUp', '↑'], [null, '', 1]],
  [[null, '', 11.5], ['ArrowLeft', '←'], ['ArrowDown', '↓'], ['ArrowRight', '→']],
];
const SHORT = { up: '위', down: '아래', left: '왼쪽', right: '오른쪽', spinL: '왼회전', spinR: '오른회전', fwd: '전진킥',
  swap: '선수전환', pause: '정지' };
const group = id => ['up', 'down', 'left', 'right'].includes(id) ? 'move' : id in KICKS ? 'kick' : 'etc';
function actionOf(code) {
  const hit = findKey(code) || (code === 'Escape' ? { k: 0, id: 'pause' } : null);
  return hit && { ...hit, label: (hit.k ? '2P ' : '') + ACTIONS.find(([id]) => id === hit.id)[1] };
}

function renderTutorial() {
  const board = $('kbd');
  board.innerHTML = '';
  for (const keysInRow of BOARD) {
    const row = document.createElement('div');
    row.className = 'kbrow';
    for (const [code, cap, w = 1] of keysInRow) {
      const el = document.createElement(code ? 'button' : 'span');
      el.style.flex = `${w} 1 0`;
      if (code) {
        const a = actionOf(code);
        el.type = 'button'; el.dataset.code = code; el.tabIndex = a ? 0 : -1;
        el.className = 'cap' + (a ? ' g-' + (a.k ? 'p2' : group(a.id)) : '');
        const b = document.createElement('b'), s = document.createElement('small');
        b.textContent = cap; s.textContent = a ? (a.k ? '2P\n' : '') + SHORT[a.id] : '';
        el.append(b, s);
        el.setAttribute('aria-label', cap + (a ? ': ' + a.label : ': 사용 안 함'));
        el.onclick = () => { tellKey(code); flashKey(code, true); setTimeout(() => flashKey(code, false), 180); };
      }
      row.appendChild(el);
    }
    board.appendChild(row);
  }
  $('tutList').replaceChildren(...keySets().flatMap((_, k) => (k ? ACTIONS2 : ACTIONS).map(([id, label]) => {
    const li = document.createElement('li'), key = document.createElement('kbd');
    li.className = 'g-' + (k ? 'p2' : group(id)); key.textContent = keyName(id, k);
    li.append(key, ' ' + (k ? '2P ' : '') + label);
    return li;
  })));
  $('tutMove').textContent = cfg.control === 'joystick'
    ? '지금 조작 방식은 ‘휠체어 조이스틱’입니다. 위·아래는 전진·후진, 왼쪽·오른쪽은 제자리 회전입니다.'
    : '지금 조작 방식은 ‘화면 방향’입니다. 누른 방향으로 휠체어가 향해 달립니다.';
  $('tutNow').textContent = '키를 눌러 보세요';
}
function tellKey(code) {
  const a = actionOf(code);
  $('tutNow').textContent = `${codeName(code)} → ${a ? a.label : '할당된 동작이 없습니다'}`;
}
function flashKey(code, on) { document.querySelector(`#kbd [data-code="${code}"]`)?.classList.toggle('down', on); }

const SUB = ['keys', 'info', 'options', 'tutorial', 'squad'];
let squadFrom = 'menu';   // 선수 설정은 옵션의 다음 페이지라서 연 옵션 화면으로 돌아간다
const goBack = () => show(mode === 'squad' ? squadFrom : back);
function show(m) {
  // m: title | players(1인용·2인용) | menu(옵션) | options(경기 중 옵션) | squad(선수 설정) | keys | info | lobby | play | pause | half | over
  // 딸린 화면(SUB)은 연 화면(back)으로 돌아간다
  if (SUB.includes(m) && !SUB.includes(mode)) back = mode;
  mode = m; binding = null; renderKeys();
  const guest = role === 'guest', editable = !(guest && game && game.ctrl[1].team === 0);
  const inGame = !!game && (paused || m === 'pause');
  $('title').hidden = m !== 'title'; $('credits').hidden = m !== 'credits';
  $('setup').hidden = !(m === 'menu' || m === 'options');
  $('pauseCard').hidden = m !== 'pause';
  if (m === 'pause') scoreText();
  $('keysCard').hidden = m !== 'keys';
  $('infoCard').hidden = m !== 'info';
  $('tutorialCard').hidden = m !== 'tutorial';
  $('matchOpts').hidden = $('openKeys').hidden = $('quit').hidden = m === 'options';
  $('optionsBack').hidden = m !== 'options';
  $('squadCard').hidden = m !== 'squad';
  $('openSquad').hidden = !editable;
  $('switchRow').hidden = guest && m === 'options';
  $('meRow').hidden = cfg.switch !== 'fixed' || $('switchRow').hidden;
  $('setupTitle').textContent = editable ? '옵션' : '옵션 · 전술은 방장이 정합니다';
  $('lobby').hidden = m !== 'lobby';
  $('pick').hidden = m !== 'pick';
  $('modeCard').hidden = m !== 'mode';
  $('playersCard').hidden = m !== 'players';
  $('cup').hidden = m !== 'cup';
  $('half').hidden = m !== 'half';
  $('over').hidden = m !== 'over';
  $('second').hidden = guest;
  $('restart').hidden = guest; $('restartAsk').hidden = true; $('pauseBtns').hidden = false;
  $('again').hidden = guest || match.cup;
  $('cupNext').hidden = !match.cup;
  $('waitHalf').hidden = $('waitOver').hidden = !guest;
  $('stage').hidden = m !== 'play';
  Music.set(m === 'play' || m === 'half' || m === 'over' ? 'main' : inGame ? null : 'intro');
  if (m === 'play') { document.activeElement.blur(); resize(); }
  scrollTo(0, 0);
}

function reset() { Touch.reset(); Touch.shot = null; goalUntil = 0; Crowd.clear(); paused = false; keys = {}; kickQueue = null; acc = 0; outbox = []; beeped = 0; }
function start() {
  save();
  const c = JSON.parse(JSON.stringify(cfg));
  Object.assign(c, match);
  const duo = match.duo && role === 'solo';
  if (duo) c.friend = { mode: match.duo, me: 3, tactic: cfg.tactic2, squad: squad2() };   // 한 팀일 때 1P와 같은 선수면 엔진이 다른 선수를 준다
  else if (friend) c.friend = { ...friend, mode: cfg.friendMode };
  game = createGame(c);
  friendInput = duo ? { ...emptyInput(), control: cfg.control } : friend ? { ...emptyInput(), control: friend.control } : null;
  reset(); Music.set('main', true); show('play'); hud();
}
function pause() {
  if (!game || paused || game.state === 'halftime' || game.state === 'over') return;
  if (role === 'guest') return Net.send({ t: 'pause', on: true });
  setPaused(true);
}
function resume() {
  notice('');
  if (role === 'guest') return Net.send({ t: 'pause', on: false });
  setPaused(false);
}
function setPaused(on) {
  paused = on; keys = {}; kickQueue = null; Touch.reset(); Touch.shot = null;
  const w = on ? 'stop' : 'resume';
  if (document.hasFocus()) { playEvents([w]); if (role === 'host' && friend) outbox.push(w); }
  if (on) renderSetup();
  show(on ? 'pause' : 'play');
}
function toMenu() {
  Net.close();
  cfg.play = 'solo'; hosting = false; game = null; role = 'solo'; friend = friendInput = null; reset(); renderSetup(); show('title');
}

function connect() {
  save();
  role = cfg.play; friend = null;
  $('lobbyTitle').textContent = role === 'host' ? '친구를 기다리는 중' : '접속하는 중';
  $('lobbyText').textContent = role === 'host' ? '친구의 휴대폰(같은 Wi-Fi)에서 아래 주소를 열고 시작 → 참가하기를 누르세요.' : '방장이 경기를 시작하면 바로 참여합니다.';
  $('lobbyUrl').textContent = role === 'host' ? (window.LAN.urls.join('  또는  ') || location.host) : '';
  show('lobby');
  Net.open(role, onMessage, () => {
    if (role !== 'solo') { toMenu(); notice('서버 연결이 끊겼습니다.'); }
  });
}
function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }

// 받은 선수 설정이 올바른지 확인
const validSquad = m => TACTICS[m.tactic] && Array.isArray(m.squad) && m.squad.length === R.TEAM &&
  m.squad.every(s => s && TACTICS[m.tactic].roles.includes(s.role)) && new Set(m.squad.map(s => s.role)).size === R.TEAM;
const cleanSquad = m => m.squad.map(s => ({ role: s.role }));

function onMessage(m) {
  if (m.t === 'full') { toMenu(); return notice(role === 'host' ? '이미 방장이 있습니다.' : '방에 자리가 없습니다.'); }
  if (role === 'host') {
    if (m.t === 'join' && validSquad(m) && !friend) {
      friend = { me: clamp(m.me | 0, 0, 3), tactic: m.tactic, squad: cleanSquad(m), control: m.control === 'joystick' ? 'joystick' : 'screen' };
      notice(''); start();
    } else if (m.t === 'peer' && !m.on && friend) {
      // 친구가 나가면 컴퓨터가 이어받는다
      friend = friendInput = null;
      if (game) { game.ctrl.length = 1; markUsers(game); if (paused) setPaused(false); }
      notice('친구의 접속이 끊겼습니다. 컴퓨터가 대신 뜁니다.');
    } else if (!game || !friendInput) return;
    else if (m.t === 'input') {
      const held = {};
      for (const [id] of ACTIONS) held[id] = !!(m.held && m.held[id]);
      friendInput.held = held;
      const ax = m.axis;
      friendInput.axis = ax && Number.isFinite(ax.x) && Number.isFinite(ax.y) ? { x: clamp(ax.x, -1, 1), y: clamp(ax.y, -1, 1) } : null;
      friendInput.control = m.control === 'joystick' ? 'joystick' : 'screen';
      if (KICKS[m.kick]) {
        const p = game.players[game.ctrl[1].me], v = m.gauge;
        if (p.gauge !== null && v && Number.isFinite(v.gauge) && Number.isFinite(v.gaugeP))
          Object.assign(p, { gauge: clamp(v.gauge, 0, 1), gaugeP: clamp(v.gaugeP, 0, 1) });
        friendInput.kick = KICKS[m.kick];
      }
      if (m.swap && !paused) swapControl(game, game.ctrl[1]);
    } else if (m.t === 'pause') {
      if (m.on) pause(); else if (paused) setPaused(false);
    } else if (m.t === 'squad' && friend && game.ctrl[1].team === 1 && validSquad(m)) {
      applySquad(1, m.tactic, cleanSquad(m));
    }
  } else if (role === 'guest') {
    if (m.t === 'hello' || (m.t === 'peer' && m.on)) Net.send({ t: 'join', ...mySquad() });
    else if (m.t === 'peer' && !m.on) { toMenu(); notice('방장의 접속이 끊겼습니다.'); }
    else if (m.t === 'state') receive(m);
  }
}

// ---- 방장이 보내는 화면 정보 ----
const PF = ['id', 'team', 'num', 'role', 'x', 'y', 'a', 'off', 'user', 'owner', 'flash', 'yellow', 'back', 'fwd', 'spin', 'gauge', 'gaugeP', 'shot', 'v'];
function snapshot() {
  const g = game;
  return { t: 'state', paused, events: outbox.splice(0), g: {
    teams: g.teams, colors: g.colors, state: g.state, time: g.time, half: g.half, halfLen: g.halfLen, score: g.score, dir: g.dir, two: g.two,
    ball: g.ball, restart: g.restart, banner: g.banner, ctrl: g.ctrl, log: g.log, golden: g.golden, fouls: !noFouls(g), choosing: !!g.ask, limits: g.players.map(p => barred(g, p)),
    duel: g.duel && { team: g.duel.team, turn: g.duel.turn, taker: g.duel.taker, keeper: g.duel.keeper }, shootout: g.shootout, pens: g.pens, corner: g.corner,
    players: g.players.map(p => ({ ...Object.fromEntries(PF.map(k => [k, p[k]])), kick: p.kick && { type: p.kick.type } })),
  } };
}
function receive(m) {
  notice('');
  game = m.g;
  if (paused !== m.paused) { paused = m.paused; keys = {}; if (paused) { renderSetup(); show('pause'); } else show('play'); }
  if (!paused) {
    if (game.state === 'halftime') { if (mode !== 'half') { scoreText(); show('half'); } }
    else if (game.state === 'over') { if (mode !== 'over') { scoreText(); show('over'); } }
    else if (mode !== 'play') show('play');
  }
  playEvents(m.events);
  draw(ctx, cv, game, cfg.zone && game.fouls !== false, inputName, view());
  hud();
}

const heldActions = (k = 0) => Object.fromEntries(ACTIONS.map(([id]) => [id, !!keys[keySets()[k][id]]]));

// input: { held: { up, ... }, kick, control }
function userCommand(p, input) {
  const held = id => input.held[id];
  const up = held('up'), down = held('down'), left = held('left'), right = held('right');
  let cmd = { turn: 0, throttle: 0 };
  const ax = input.axis;
  if (game.duel && game.duel.keeper === p.id) {   // 1대1 골키퍼는 골라인을 따라 위아래로만 움직인다
    input.kick = null;
    return { turn: 0, throttle: clamp(ax ? ax.y * 1.4 : (down ? 1 : 0) - (up ? 1 : 0), -1, 1) * Math.sign(Math.sin(p.a)) };
  }
  if (input.control === 'joystick') {
    cmd.turn = ax ? ax.x : (right ? 1 : 0) - (left ? 1 : 0);
    cmd.throttle = ax ? -ax.y : (up ? 1 : 0) - (down ? 1 : 0);
  } else {
    const x = ax ? ax.x : (right ? 1 : 0) - (left ? 1 : 0), y = ax ? ax.y : (down ? 1 : 0) - (up ? 1 : 0);
    if (x || y) {
      const diff = angDiff(Math.atan2(y, x), p.a);
      cmd.turn = clamp(diff * 4, -1, 1);
      cmd.throttle = Math.abs(diff) > 1.5 ? 0 : Math.cos(diff) * Math.min(1, Math.hypot(x, y));
    }
  }
  if (input.kick) { Object.assign(cmd, input.kick); input.kick = null; }
  return cmd;
}

function beep(f, d) {
  if (!cfg.sound) return;
  try {
    SFX.unlock(); const audio = SFX.ac;
    const o = audio.createOscillator(), a = audio.createGain();
    o.frequency.value = f; o.type = 'square';
    a.gain.setValueAtTime(0.05, audio.currentTime);
    a.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + d);
    o.connect(a).connect(audio.destination); o.start(); o.stop(audio.currentTime + d);
  } catch (e) {}
}

const teamWord = t => nation(game.teams[t]).name + (game.teams[0] === game.teams[1] ? (t ? ' 원정' : ' 홈') : '') + (isVersus() ? ` (${t + 1}P)` : '');
function hud() {
  const me = game.players[myCtrl().me], t = view().team;
  $('who').textContent = me ? `조종: ${me.num}번 ${ROLES[me.role].name}` : '';
  const remain = Math.max(0, Math.ceil(game.halfLen * game.half - game.time));
  const duo = view().duo;
  $('n0').textContent = teamWord(0); $('n1').textContent = teamWord(1);
  $('n0').style.borderColor = game.colors[0]; $('n1').style.borderColor = game.colors[1];
  $('s0').textContent = game.score[0]; $('s1').textContent = game.score[1];
  $('clock').textContent = game.shootout ? '승부차기 ' + game.pens.join(':') : game.golden ? '연장전' : `${game.half === 1 ? '전반' : '후반'} ${Math.floor(remain / 60)}:${String(remain % 60).padStart(2, '0')}`;
  $('attack').textContent = isVersus() ? (game.dir[0] === 1 ? '1P 공격 → · ← 2P 공격' : '2P 공격 → · ← 1P 공격') : game.dir[t] === 1 ? teamWord(t) + ' 공격 방향 →' : '← ' + teamWord(t) + ' 공격 방향';
  for (const el of document.querySelectorAll('.solo-hud')) el.hidden = duo;
  if (duo) $('who').textContent = game.ctrl.map((c, k) => {
    const p = game.players[c.me];
    return `${k + 1}P: ${p.num}번 ${ROLES[p.role].name} (전진 ${p.fwd} · 회전 ${p.spin})`;
  }).join('　|　');
  if (me) {
    $('mFwd').value = me.fwd; $('mSpin').value = me.spin;
    $('vFwd').textContent = me.fwd; $('vSpin').textContent = me.spin;
  }
  // 퇴장한 선수마다 남은 시간을 원형 타이머로 (화면 위 가운데)
  const out = game.players.filter(p => p.off), shown = out.map(p => p.id).join();
  $('outTag').hidden = !out.length; $('banner').classList.toggle('low', !!out.length);
  if ($('outTag').dataset.ids !== shown) {
    $('outTag').dataset.ids = shown;
    $('outTag').innerHTML = out.map(p => `<div class="outTimer"><svg viewBox="0 0 64 64" aria-hidden="true"><circle class="base" cx="32" cy="32" r="27"/><circle class="run" cx="32" cy="32" r="27" pathLength="100"/><text x="32" y="33"></text></svg><b>${teamWord(p.team)} ${p.num}번 퇴장</b></div>`).join('') + '<small>※ 게임에만 있는 규칙</small>';
  }
  out.forEach((p, i) => {
    const el = $('outTag').children[i], left = clamp(p.back - game.time, 0, R.OUT_TIME);
    el.querySelector('.run').style.strokeDashoffset = 100 - left / R.OUT_TIME * 100;
    el.querySelector('text').textContent = Math.ceil(left);
  });
  // 반칙이 될 수 있을 때 미리 알린다
  const limit = game.limits ? game.limits[myCtrl().me] : me && barred(game, me), close = me && !me.off && dist(me, game.ball) < 2.6;
  const tip = game.state !== 'play' || duo ? '' : game.two[t] > 0.05 ? '2-on-1 주의! 한 명은 공에서 떨어지세요' : !close ? '' : limit === 'touch' ? '투터치 주의! 다른 선수가 닿을 때까지 공에 닿지 마세요' : limit === 'kick' ? '투터치 주의! 다시 차면 반칙, 밀고 가기는 됩니다' : '';
  $('ruleTip').hidden = !tip; if ($('ruleTip').textContent !== tip) $('ruleTip').textContent = tip;
  // 1대1 승부차기: 지금까지의 결과와 할 일
  const dl = game.duel, so = game.shootout;
  $('duelTip').hidden = !dl && !so;
  if (dl || so) {
    const k = game.ctrl.findIndex((c, i) => dl && c.me === dl.keeper && (duo || i === view().k));
    const marks = n => [...so.kicks[n].map(ok => `<i class="${ok ? 'in' : 'no'}">${ok ? '○' : '✕'}</i>`), ...Array(Math.max(0, R.PENS - so.kicks[n].length)).fill('<i>·</i>')].join('');
    const html = (so ? `<span>${teamWord(0)} ${marks(0)}</span><b>${game.pens.join(' : ')}</b><span>${marks(1)} ${teamWord(1)}</span>` : '<b>1대1 승부</b>') +
      (k >= 0 ? `<em>${duo ? k + 1 + 'P ' : ''}골키퍼: ${'위아래로 끌어서 막으세요'}</em>` : '');
    if ($('duelTip').dataset.html !== html) $('duelTip').innerHTML = $('duelTip').dataset.html = html;
  }
  const bn = game.banner;
  $('banner').hidden = !bn || /골!$/.test(bn.title);   // 골은 큰 글자로 따로 보여 준다
  if (bn) { $('bTitle').textContent = bn.title; $('bSub').textContent = bn.sub.replace(/@([01])/, (_, n) => teamWord(+n)); }
  // 내 킥의 남은 시간은 소리로도 알린다
  const rs = game.state === 'setpiece' && game.restart;
  const mine = rs && (duo ? game.players[rs.taker]?.user : rs.taker === (me && me.id));
  const n = mine && rs.left !== undefined && !paused ? Math.ceil(rs.left) : 0;
  if (n > 0 && n !== beeped) beep(n === 1 ? 1200 : 900, 0.08);
  beeped = n;
}

function scoreText() {
  const t = view().team, pk = game.pens;
  let us = game.score[t], them = game.score[1 - t];
  $('pauseScore').textContent = $('halfScore').textContent = $('finalScore').textContent = `${teamWord(t)} ${us} : ${them} ${teamWord(1 - t)}${pk && game.shootout.kicks[0].length ? ` (승부차기 ${pk[t]} : ${pk[1 - t]})` : game.golden ? ' (연장)' : ''}`;
  if (pk) [us, them] = [pk[t], pk[1 - t]];
  $('result').textContent = us === them ? '무승부' : isVersus() ? (us > them ? '1P 승리!' : '2P 승리!') : us > them ? '승리!' : '패배';
  for (const el of document.querySelectorAll('.matchLog')) renderLog(el, t);
}
// 몇 분에 누가 골을 넣고 경고를 받았는지. 점수와 같은 순서로 왼쪽·오른쪽에 나눠 보여 준다 (자책골은 득점한 팀 쪽)
const LOG_WORD = { goal: '골', own: '자책골', yellow: '경고', off: '경고 2회, 30초 퇴장' };
function renderLog(el, t) {
  const log = game.log || [];
  el.innerHTML = log.length ? [t, 1 - t].map(side => `<ul aria-label="${teamWord(side)} 기록">${log.filter(r => r.side === side).map(r =>
    `<li><i class="${r.type}"></i>${r.part} ${r.min}분 <b>${r.type === 'own' ? nation(game.teams[r.team]).name + ' ' : ''}${r.num}번</b> ${LOG_WORD[r.type]}</li>`).join('')}</ul>`).join('')
    : '<p class="muted">아직 골과 경고가 없습니다.</p>';
}
let goalUntil = 0;
function playEvents(events) {
  for (const e of events) {
    const [name, a, mine, perfect] = e.split(':');
    if (name === 'kick') {
      // 공이 빠를수록 대포에 가깝다. 다른 선수의 킥은 작게
      SFX.cannon(perfect === '1' ? 1 : clamp((a - 4) / 8, 0, 0.85), mine === '1' ? 1 : 0.45);
    } else if (name === 'goal') { showGoal(+a, mine === 'own' && perfect); beep(880, 0.6); Crowd.cheer(+a, isVersus() || +a === view().team); }
    else SFX.play(name, SFX.WHISTLE_VOL);
  }
}
// own: 자책골을 넣은 선수의 번호
function showGoal(team, own) {
  const el = $('goalFx'), ours = isVersus() || team === view().team;
  goalUntil = performance.now() + 2200;
  $('goalWord').textContent = own ? '자책골!' : '골!';
  $('goalSub').textContent = (own ? `${teamWord(1 - team)} ${own}번 · ` : '') + teamWord(team) + ' 득점';
  el.className = (ours ? 'ours' : 'theirs') + (own ? ' own' : '');
  el.hidden = true; void el.offsetWidth; el.hidden = false;   // 연달아 넣어도 처음부터 다시 재생
}
let driveAt = 0;
function driveSound(now) {
  const dt = Math.min(0.1, (now - driveAt) / 1000); driveAt = now;
  if (!$('goalFx').hidden && now > goalUntil) $('goalFx').hidden = true;
  const p = game && game.players[myCtrl().me];
  const live = !!p && !p.off && !paused && mode === 'play' && now > goalUntil;
  SFX.drive(p, live ? p.id + game.state : null, live, dt);
}

function resize() {
  const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
}

function tick(dt) {
  if (game.ask) { kickQueue = null; return; }
  autoSwitch(game, dt);
  const cmds = aiCommands(game, dt);
  if (view().duo) Object.assign(friendInput, { control: cfg.control, ...(padP2() ? { held: {}, axis: Pad.axis[1] } : { held: heldActions(1), axis: null }) });
  const now = performance.now();
  Touch.update(now);
  if (Touch.shot) {
    const p = game.players[game.ctrl[0].me], { kick, tap } = Touch.shot;
    if (tap.gauge && p.gauge !== null) Object.assign(p, tap.gauge);
    kickQueue = kick === 'spin' ? { kick, side: tap.side || autoSide(game, p) } : { kick };
    Touch.shot = null;
  }
  const inputs = [{ held: heldActions(), kick: kickQueue, control: cfg.control, axis: Touch.axis(now) }, friendInput || emptyInput()];
  game.ctrl.forEach((c, k) => {
    const p = game.players[c.me];
    if (p && !p.off) cmds[p.id] = userCommand(p, inputs[k]);
  });
  kickQueue = null;
  step(game, dt, cmds);
  const events = game.events.splice(0);
  Replay.record(game, dt, events);
  playEvents(events);
  if (role === 'host' && friend) outbox.push(...events);
  if (game.state === 'halftime' && mode !== 'half') { scoreText(); show('half'); }
  if (game.state === 'over' && mode !== 'over') { cupRecord(game); scoreText(); show('over'); }
}

// ---- 게임패드 ----
const inputName = (id, k = 0) => k && padP2() ? Pad.NAMES[id] : keyName(id, k);
function padPress(k, action, button) {
  if (mode === 'tutorial') return tellPad(k, action, button);
  if (!game) return;
  if (action === 'pause') {
    if (SUB.includes(mode)) goBack(); else paused ? resume() : pause();
    return;
  }
  if (!action || paused || mode !== 'play' || !game.ctrl[k]) return;
  if (game.ask) { if (action === 'swap') WallPick.move(1); else if (action === 'fwd') WallPick.pick(game.ask.kind); return; }
  if (action === 'swap') swapControl(game, game.ctrl[k]);
  if (KICKS[action]) k ? friendInput.kick = KICKS[action] : kickQueue = KICKS[action];
}
// 2P 패드 연결 상태: 튜토리얼과 1인용·2인용 화면에 보여 준다
function padState() {
  const ready = Pad.slots[1] !== null;
  const text = Pad.blocked ? '이 화면에서는 브라우저가 게임패드 사용을 막고 있습니다.' :
    ready ? '게임패드가 연결되었습니다.' : '게임패드를 연결하고 아무 버튼이나 눌러 주세요.';
  const n = id => keyName(id, 1);
  $('padState').textContent = text;
  $('keys2Text').textContent = `키보드: ${n('up')} ${n('down')} ${n('left')} ${n('right')} 이동 · ${n('spinL')} 왼쪽 회전킥 · ${n('spinR')} 오른쪽 회전킥 · ${n('fwd')} 전진킥 · ${n('swap')} 선수 전환`;
  $('duoState').textContent = padP2() ? text : `2P 키: ${n('up')} ${n('down')} ${n('left')} ${n('right')} 이동 · ${n('spinL')} 왼쪽 회전킥 · ${n('spinR')} 오른쪽 회전킥 · ${n('fwd')} 전진킥 · ${n('swap')} 선수 전환`;
  $('duoOk').disabled = padP2() && !ready;
}
function tellPad(k, action, button) {
  const label = action && ACTIONS.find(([id]) => id === action)[1];
  const name = action ? Pad.NAMES[action] : button >= 12 ? '십자키' : '버튼';
  $('tutNow').textContent = `${k + 1}P 패드 ${name} → ${label || (button >= 12 ? '이동' : '할당된 동작이 없습니다')}`;
  const el = document.querySelector(`#padArt [data-b="${button}"]`);
  if (el) { el.classList.add('down'); setTimeout(() => el.classList.remove('down'), 250); }
}
addEventListener('gamepaddisconnected', e => {
  const k = Pad.drop(e.gamepad.index);
  if (k < 0) return;
  if (view().duo && padP2() && mode === 'play') { pause(); notice(`${k + 1}P 패드 연결이 끊겼습니다. 다시 연결하고 아무 버튼이나 누른 뒤 경기를 재개하세요.`); }
});

// 경기 계산은 창이 뒤에 있어도 멈추지 않도록 Worker 타이머로 돌린다
function update() {
  const now = performance.now(), el = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  Pad.on = TWO_PLAYERS && (mode === 'tutorial' || padP2() && (mode === 'players' || view().duo === true));   // 혼자 할 때는 패드를 쓰지 않는다
  Pad.poll(padPress);
  if (mode === 'players') padState();
  if (mode === 'tutorial') {
    padState();
    document.querySelector('#padArt [data-b="ls"]').classList.toggle('down', Pad.axis.some(Boolean));
  }
  if (role === 'guest' && game) return guestInput(now);
  if (!game || role === 'guest') return;
  if (Replay.active) { if (!paused) Replay.advance(el); acc = 0; }
  else if (!paused) for (acc += el; acc >= 1 / 120 && !Replay.active; acc -= 1 / 120) tick(1 / 120);
  if (role === 'host' && friend && (sendClock += el) >= 1 / 30) { sendClock = 0; Net.send(snapshot()); }
}
function frame() {
  WallPick.sync();
  if (game && role !== 'guest') { const re = Replay.active; draw(ctx, cv, re ? Replay.frame(game) : game, cfg.zone && cfg.fouls && !re, inputName, view()); hud(); }
  driveSound(performance.now());
  requestAnimationFrame(frame);
}
try {
  const timer = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16)'], { type: 'text/javascript' })));
  timer.onmessage = update;
} catch (e) { setInterval(update, 16); }

const KICKS = { spinL: { kick: 'spin', side: -1 }, spinR: { kick: 'spin', side: 1 }, fwd: { kick: 'fwd' } };
// e.code를 쓰므로 한글 입력 상태에서도 동작
addEventListener('keydown', e => {
  if (binding) { e.preventDefault(); if (!e.repeat) bindKey(e.code); return; }
  if (mode === 'tutorial') {
    if (e.ctrlKey || e.metaKey || e.code === 'Tab') return;
    tellKey(e.code); flashKey(e.code, true);
    if (e.code === 'Escape') { if (!e.repeat) show(back); }
    else if (actionOf(e.code)) e.preventDefault();
    return;
  }
  if (mode === 'squad' && !game && e.code === 'Escape') { e.preventDefault(); if (!e.repeat) goBack(); return; }
  if (game && game.ask && !paused && mode === 'play' && e.code !== 'Escape' && (findKey(e.code) || {}).id !== 'pause') return WallPick.key(e);
  if (!game || e.ctrlKey || e.metaKey || e.altKey) return;
  let hit = findKey(e.code);
  if (hit && hit.k && (!view().duo || padP2())) hit = null;   // 2P 키는 키보드로 하는 2인용에서만
  const action = hit && hit.id;
  if (e.code === 'Escape' || action === 'pause') {
    e.preventDefault();
    if (SUB.includes(mode)) { if (!e.repeat) goBack(); return; }
    if (!e.repeat) paused ? resume() : pause();
    return;
  }
  if (paused || $('stage').hidden || !action) return;
  e.preventDefault();
  keys[e.code] = true;
  if (e.repeat) return;
  if (role === 'guest') return sendInput(KICKS[action] ? action : null, action === 'swap');
  const k = hit.k;
  if (action === 'swap') swapControl(game, game.ctrl[k]);
  if (KICKS[action]) k ? friendInput.kick = KICKS[action] : kickQueue = KICKS[action];
});
function sendInput(kick, swap, gauge) { Net.send({ t: 'input', held: heldActions(), control: cfg.control, axis: Touch.axis(performance.now()), kick, swap, gauge }); }
function guestInput(now) {
  Touch.update(now);
  let kick = null, gauge = null;
  if (Touch.shot) {
    const { kick: type, tap } = Touch.shot, p = game.players[myCtrl().me];
    kick = type === 'fwd' ? 'fwd' : (tap.side || autoSide(game, p)) === 1 ? 'spinR' : 'spinL';
    gauge = tap.gauge; Touch.shot = null;
  }
  if (!paused && (kick || (sendClock += now - guestSent > 0 ? (now - guestSent) / 1000 : 0) >= 1 / 30)) { sendClock = 0; sendInput(kick, false, gauge); }
  guestSent = now;
}
let guestSent = 0;
addEventListener('keyup', e => { flashKey(e.code, false); keys[e.code] = false; if (role === 'guest' && game) sendInput(); });
addEventListener('blur', () => {
  keys = {};
  if (role === 'solo') pause(); else if (role === 'guest' && game) sendInput();
});
addEventListener('resize', resize);
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => SFX.unlock(), true);

$('gate').onclick = () => {
  $('gate').hidden = true;
  const enter = () => { Music.set('intro', true); $('start').focus({ preventScroll: true }); };
  if (cfg.intro !== 'off') Intro.play(enter); else enter();
};
$('openSettings').onclick = () => { notice(''); renderSetup(); show('menu'); };
$('pauseOptions').onclick = () => { renderSetup(); show('options'); };
$('openKeys').onclick = $('pauseKeys').onclick = () => show('keys');
$('openInfo').onclick = $('pauseInfo').onclick = () => { notice(''); show('info'); };
$('openTutorial').onclick = () => { notice(''); show('tutorial'); };
$('keysBack').onclick = $('tutorialBack').onclick = $('infoBack').onclick = $('optionsBack').onclick = () => show(back);
$('openSquad').onclick = () => { squadFrom = mode; renderSetup(); show('squad'); $('squadBack').focus({ preventScroll: true }); };
$('squadBack').onclick = () => { goBack(); $('openSquad').focus(); };
$('cancel').onclick = toMenu;
$('resume').onclick = resume;
$('pauseBtn').onclick = pause;
$('quit').onclick = $('pauseQuit').onclick = $('menuBtn').onclick = () => { notice(''); toMenu(); };
$('second').onclick = () => { Touch.reset(); secondHalf(game); keys = {}; kickQueue = null; show('play'); };
$('again').onclick = start;
// 일시정지 화면의 재시작: 같은 대진을 처음부터. 잘못 눌러 경기를 잃지 않게 한 번 묻는다
const askRestart = on => { $('restartAsk').hidden = !on; $('pauseBtns').hidden = on; if (on) $('restartNo').focus(); };
$('restart').onclick = () => askRestart(true);
$('restartNo').onclick = () => { askRestart(false); $('restart').focus(); };
$('restartYes').onclick = () => { askRestart(false); notice(''); start(); };
$('resetKeys').onclick = () => { cfg.keys = defaultKeys(); cfg.keys2 = defaultKeys2(); binding = null; save(); renderKeys(); };

renderSetup();
show('title');
requestAnimationFrame(frame);
