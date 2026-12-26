'use strict';
// 팀 선택(오각형 능력치)과 월드컵: 조별리그 → 8강 토너먼트
const CUP_KEY = 'power-football-onehand-cup';
const ROUNDS = ['8강', '4강', '결승'];
const GROUPS = 'ABCD';
const DAYS = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]];   // 조별 3경기 대진
// 8강 대진: 조 1위와 옆 조 2위. 같은 조 두 팀은 결승에서만 다시 만난다  [조, 순위]
const QF = [[0, 0], [1, 1], [2, 0], [3, 1], [1, 0], [0, 1], [3, 0], [2, 1]];
const AXES = [['atk', '공격'], ['def', '수비'], ['ctl', '조종·스피드'], ['org', '조직력'], ['ovr', '종합']];
let cup = null, pick = { step: 'my', id: cfg.team };
try {
  const c = JSON.parse(localStorage.getItem(CUP_KEY));
  if (c && c.v === 2 && nation(c.team) && c.groups.length === 4 && c.groups.flat().every(nation) && Array.isArray(c.days) && Array.isArray(c.history)) cup = c;
} catch (e) { /* 저장 불가 환경이거나 예전 형식 */ }
const saveCup = () => { try { localStorage.setItem(CUP_KEY, JSON.stringify(cup)); } catch (e) {} };

// 오각형 그래프. 축은 50~100
function radar(ids) {
  const at = (i, v) => { const t = (i * 72 - 90) * Math.PI / 180, r = (v - 50) / 50 * 100; return [r * Math.cos(t), r * Math.sin(t)]; };
  const poly = f => AXES.map((_, i) => at(i, f(i)).map(n => n.toFixed(1)).join(',')).join(' ');
  const [main, other] = ids.map(nation);
  return `<svg viewBox="-205 -140 410 250" role="img" aria-label="${ids.map(id => nation(id).name + ' 능력치').join(', ')}">
    ${[60, 70, 80, 90, 100].map(v => `<polygon class="ring" points="${poly(() => v)}"/>`).join('')}
    ${AXES.map((_, i) => `<line class="ring" x1="0" y1="0" x2="${at(i, 100)[0]}" y2="${at(i, 100)[1]}"/>`).join('')}
    ${other ? `<polygon class="other" points="${poly(i => other[AXES[i][0]])}"/>` : ''}
    <polygon class="main" points="${poly(i => main[AXES[i][0]])}"/>
    ${AXES.map(([k, label], i) => { const [x, y] = at(i, 111); return `<text x="${x}" y="${y}" text-anchor="${Math.abs(x) < 9 ? 'middle' : x > 0 ? 'start' : 'end'}">${label} <tspan>${Math.round(main[k])}</tspan>${other ? `<tspan class="vs"> / ${Math.round(other[k])}</tspan>` : ''}</text>`; }).join('')}
  </svg>`;
}

function openPick(step) {
  pick = { step, id: step === 'opp' ? cfg.opp : cfg.team };
  notice(''); renderPick(); show('pick');
}
function renderPick() {
  const opp = pick.step === 'opp', n = nation(pick.id);
  const vs = pick.step !== 'cup' && pickDuo === 'versus';
  $('pickTitle').textContent = { my: vs ? '1P 팀을 고르세요' : '내 팀을 고르세요', opp: vs ? '2P 팀을 고르세요' : '상대 팀을 고르세요', cup: '월드컵에 나갈 나라를 고르세요' }[pick.step];
  const box = $('nations');
  box.innerHTML = '';
  for (const t of NATIONS) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.id = t.id;
    b.innerHTML = `<i style="background:${t.c};border-color:${t.a}"></i>${t.name}<small>${Math.round(t.ovr)}</small>`;
    b.setAttribute('aria-pressed', t.id === pick.id);
    b.onclick = () => { pick.id = t.id; renderPick(); };
    box.appendChild(b);
  }
  $('radar').innerHTML = radar(opp ? [pick.id, cfg.team] : [pick.id]);
  $('teamName').textContent = n.name;
  $('teamDesc').textContent = n.desc;
  $('vsNote').textContent = !opp ? '' : pick.id === cfg.team
    ? `같은 나라 대결: ${vs ? '1P' : '내'} 팀은 홈 색, ${vs ? '2P' : '상대'} 팀은 원정 색을 입습니다.`
    : `파란 선·숫자: ${n.name} / 빨간 선·숫자: ${nation(cfg.team).name}(${vs ? '1P' : '내'} 팀)`;
  // 난이도는 컴퓨터 팀과 겨룰 때만 고른다: 1인용과 2인용 한 팀. 팀 대결에는 컴퓨터 팀이 없다
  $('pickLevelRow').hidden = vs || hosting || pick.step === 'my';
  $('pickOk').textContent = { my: '이 팀으로', opp: hosting ? '방 만들기' : '경기 시작', cup: '월드컵 참가' }[pick.step];
}
function confirmPick() {
  if (pick.step === 'my') { cfg.team = pick.id; save(); openPick('opp'); }
  else if (pick.step === 'opp') { cfg.opp = pick.id; save(); match = { team: cfg.team, opp: cfg.opp, cup: false, ko: false, duo: hosting ? false : pickDuo }; if (hosting) { cfg.play = 'host'; connect(); } else start(); }
  else {
    cfg.team = pick.id; save(); renderSetup();
    cup = newCup(pick.id); cup.duo = !!pickDuo; saveCup(); openCupScreen();
  }
}

const shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
// 조 추첨: 순위 4팀씩 묶은 통에서 조마다 한 팀씩. 조 안의 순서는 마지막 동률 추첨에도 쓴다
function newCup(team) {
  const groups = [[], [], [], []];
  for (let pot = 0; pot < 4; pot++) shuffle(NATIONS.slice(pot * 4, pot * 4 + 4).map(n => n.id)).forEach((id, g) => groups[g].push(id));
  groups.forEach(shuffle);
  return { v: 2, team, groups, days: [], alive: null, history: [], out: null };
}
const pairs = list => Array.from({ length: list.length / 2 }, (_, i) => [list[i * 2], list[i * 2 + 1]]);
const inGroups = () => !cup.alive;
const cupDone = () => !!cup.alive && cup.alive.length === 1;
const myGroup = () => cup.groups.findIndex(g => g.includes(cup.team));
const roundName = () => inGroups() ? `조별리그 ${cup.days.length + 1}차전` : ROUNDS[cup.history.length];
const dayPairs = day => cup.groups.flatMap((g, i) => DAYS[day].map(([x, y]) => ({ g: i, a: g[x], b: g[y] })));

// 승 3점, 무 1점. 순위는 승점, 골득실, 다득점, 추첨 순
function table(gi) {
  const rows = cup.groups[gi].map((id, seed) => ({ id, seed, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
  for (const m of cup.days.flat()) {
    if (m.g !== gi) continue;
    for (const [id, f, a] of [[m.a, m.sa, m.sb], [m.b, m.sb, m.sa]]) {
      const r = rows.find(x => x.id === id);
      r.p++; r.gf += f; r.ga += a;
      if (f > a) { r.w++; r.pts += 3; } else if (f === a) { r.d++; r.pts++; } else r.l++;
    }
  }
  return rows.sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.seed - b.seed);
}

// 컴퓨터끼리의 경기: 종합 점수가 높을수록 이길 확률이 높다. 조별리그에는 무승부도 있다
function simulate(a, b, draws) {
  if (draws && Math.random() < 0.2) { const n = Math.floor(Math.random() * 3); return { a, b, sa: n, sb: n }; }
  const aWins = Math.random() < 1 / (1 + 10 ** ((nation(b).ovr - nation(a).ovr) / 12));
  const lose = Math.floor(Math.random() * 3), win = lose + 1 + Math.floor(Math.random() * 2);
  return { a, b, sa: aWins ? win : lose, sb: aWins ? lose : win };
}
// mine: 내가 치른 경기의 [내 점수, 상대 점수]. 없으면 모두 컴퓨터끼리
// pens: 승부차기까지 갔으면 [내 점수, 상대 점수]
function result(a, b, mine, draws, pens) {
  if (mine && (a === cup.team || b === cup.team)) {
    const order = s => a === cup.team ? s : [s[1], s[0]], [sa, sb] = order(mine);
    return { a, b, sa, sb, ...(pens && { pens: order(pens) }) };
  }
  return simulate(a, b, draws);
}
function playStep(mine, pens) {
  if (inGroups()) {
    cup.days.push(dayPairs(cup.days.length).map(m => ({ g: m.g, ...result(m.a, m.b, mine, true) })));
    if (cup.days.length === DAYS.length) {
      const t = [0, 1, 2, 3].map(table);
      cup.alive = QF.map(([g, rank]) => t[g][rank].id);
    }
  } else {
    const games = pairs(cup.alive).map(([a, b]) => result(a, b, mine, false, pens));
    cup.history.push(games);
    cup.alive = games.map(m => (m.pens ? m.pens[0] > m.pens[1] : m.sa > m.sb) ? m.a : m.b);
  }
}
// 내 경기가 끝나면 한 차전(라운드)을 기록한다. 탈락하면 남은 경기는 컴퓨터끼리 치른다
function cupRecord(g) {
  if (!g.cfg.cup || g.recorded || !cup || cupDone() || cup.out !== null) return;
  g.recorded = true;
  const name = inGroups() ? '조별리그' : roundName();
  playStep(g.score, g.pens);
  if (!inGroups() && !cup.alive.includes(cup.team)) {
    cup.out = name;
    while (!cupDone()) playStep();
  }
  saveCup();
}

// 시작 → 월드컵 또는 친선경기. 와이파이 대전으로 정했으면 바로 접속한다
function openMode() {
  notice('');
  if (window.LAN && (cfg.play === 'host' || cfg.play === 'guest')) return connect();
  hosting = false;
  $('lanBtns').hidden = !window.LAN;
  show('mode');
}
// 1인용·2인용 선택은 친선경기와 월드컵이 함께 쓴다. 2인용은 1P가 터치, 2P가 별도 키보드나 게임패드
// playersFor: 'friendly' | 'cup'(새 월드컵) | 'cupMatch'(2인용 월드컵 경기 직전, 패드가 없을 때)
// pickDuo: false(1인용) | 'versus'(1P 팀과 2P 팀의 대결, 친선경기만) | 'coop'(둘이 한 팀)
let playersFor = 'friendly', pickDuo = false;
function openPlayers(kind, duo) {
  if (!TWO_PLAYERS) duo = false;
  playersFor = kind; pickDuo = duo; notice('');
  if (!TWO_PLAYERS) return playersNext();   // 인원을 묻지 않고 바로 팀 고르기
  const cupKind = kind !== 'friendly', connect = kind === 'cupMatch';
  $('playersTitle').textContent = connect ? '2P가 쓸 장치를 준비하세요' : '몇 명이 할까요?';
  $('playerBtns').hidden = connect;
  $('playersVs').hidden = cupKind;
  $('soloText').textContent = cupKind ? '혼자서 월드컵 도전' : '혼자서 컴퓨터 팀과';
  $('coopText').textContent = cupKind ? '둘이 한 팀으로 월드컵 도전' : '둘이 한 팀으로 컴퓨터 팀과 대결';
  $('playersVs').setAttribute('aria-pressed', duo === 'versus');
  $('playersCoop').setAttribute('aria-pressed', duo === 'coop');
  $('duoBox').hidden = !duo;
  renderDuo();
  $('duoOk').textContent = connect ? '경기 시작' : '팀 고르기';
  show('players');
}
// 2P가 쓸 장치: 별도 키보드 또는 게임패드
function renderDuo() {
  $('p2').replaceChildren(...[['keyboard', '별도 키보드'], ['pad', '게임패드']].map(([v, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', cfg.p2 === v);
    b.onclick = () => { cfg.p2 = v; save(); renderDuo(); $('p2').querySelector('[aria-pressed="true"]').focus(); };
    return b;
  }));
  $('duoHow').textContent = `1P는 터치, 2P는 ${padP2() ? '게임패드' : '별도 키보드'}로 ${pickDuo === 'versus' ? '각자 고른 팀을 조종해 겨룹니다.' : '같은 팀 선수를 한 명씩 조종합니다.'}`;
  padState();
}
function playersNext() {
  if (playersFor === 'cupMatch') cupPlay(); else openPick(playersFor === 'cup' ? 'cup' : 'my');
}
function openCup() { notice(''); if (cup) openCupScreen(); else openPlayers('cup', false); }
function openCupScreen() { renderCup(); show('cup'); }
const teamCell = id => `<span class="${id === cup.team ? 'me' : ''}">${nation(id).name}</span>`;
const matchRow = m => `<li>${teamCell(m.a)}<b>${m.sa === undefined ? 'vs' : m.sa + ' : ' + m.sb}${m.pens ? `<small> (승부차기 ${m.pens.join(' : ')})</small>` : ''}</b>${teamCell(m.b)}</li>`;
function renderCup() {
  const done = cupDone(), won = done && cup.alive[0] === cup.team;
  $('cupTitle').textContent = won ? `🏆 ${nation(cup.team).name} 우승!` : done ? `${cup.out} 탈락 · 우승: ${nation(cup.alive[0]).name}` : `월드컵 ${roundName()}`;
  const mine = myGroup();
  const groupHtml = gi => `<div class="group${gi === mine ? ' mine' : ''}"><h3>${GROUPS[gi]}조</h3>
    <table><tr><th>팀</th><th>경기</th><th>승</th><th>무</th><th>패</th><th>득실</th><th>승점</th></tr>${table(gi).map((r, i) =>
    `<tr class="${r.id === cup.team ? 'me' : ''}${i < 2 && r.p ? ' up' : ''}"><td>${nation(r.id).name}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td>${r.pts}</td></tr>`).join('')}</table></div>`;
  const groups = `<div class="groups">${[...new Set([mine, 0, 1, 2, 3])].map(groupHtml).join('')}</div>`;
  const list = (name, games) => `<h3>${name}</h3><ul>${games.map(matchRow).join('')}</ul>`;
  // 내 조의 경기 (지난 결과와 남은 대진)
  const myGames = DAYS.map((_, d) => (cup.days[d] || dayPairs(d)).filter(m => m.g === mine));
  if (inGroups()) {
    $('bracket').innerHTML = list('이번 내 조 경기', myGames[cup.days.length]) + groups +
      cup.days.map((_, d) => list(`내 조 ${d + 1}차전 결과`, myGames[d])).reverse().join('');
  } else {
    const rounds = cup.history.map((games, i) => [ROUNDS[i], games]);
    if (!done) rounds.push([ROUNDS[cup.history.length], pairs(cup.alive).map(([a, b]) => ({ a, b }))]);
    $('bracket').innerHTML = rounds.reverse().map(([n, g]) => list(n, g)).join('') + '<h3 class="past">조별리그 결과</h3>' + groups;
  }
  $('cupPlay').hidden = done; $('cupPlayers').hidden = done || !TWO_PLAYERS;
  $('cupSolo').setAttribute('aria-pressed', !cup.duo); $('cupDuo').setAttribute('aria-pressed', !!cup.duo);
}
function cupPlay() {
  if (!cup || cupDone()) return;
  if (TWO_PLAYERS && cup.duo && padP2() && Pad.slots[1] === null) return openPlayers('cupMatch', 'coop');
  const games = inGroups() ? dayPairs(cup.days.length).map(m => [m.a, m.b]) : pairs(cup.alive);
  const [a, b] = games.find(p => p.includes(cup.team));
  match = { team: cup.team, opp: a === cup.team ? b : a, cup: true, ko: !inGroups(), duo: TWO_PLAYERS && cup.duo ? 'coop' : false };
  start();
}

$('start').onclick = openMode;
$('openCup').onclick = openCup;
$('openFriendly').onclick = () => openPlayers('friendly', false);
$('modeBack').onclick = toMenu;
$('players1').onclick = () => { pickDuo = false; playersNext(); };
$('playersVs').onclick = () => openPlayers(playersFor, 'versus');
$('playersCoop').onclick = () => openPlayers(playersFor, 'coop');
$('duoOk').onclick = playersNext;
$('playersBack').onclick = () => { if (playersFor === 'cupMatch') openCupScreen(); else openMode(); };
for (const [id, duo] of [['cupSolo', false], ['cupDuo', true]]) $(id).onclick = () => { cup.duo = duo; saveCup(); renderCup(); };
$('lanHost').onclick = () => { hosting = true; pickDuo = false; openPick('my'); };
$('lanJoin').onclick = () => { cfg.play = 'guest'; connect(); };
$('pickOk').onclick = confirmPick;
$('pickBack').onclick = () => { if (pick.step === 'opp') openPick('my'); else if (hosting || !TWO_PLAYERS) openMode(); else openPlayers(playersFor, pickDuo); };
$('cupPlay').onclick = cupPlay;
// 브라우저 확인창은 claude.ai에서 막힐 수 있어 게임 화면 안에서 묻는다
$('cupNew').onclick = () => { if (cup && !cupDone() && cup.days.length) $('cupAsk').showModal(); else restartCup(); };
$('cupAskNo').onclick = () => $('cupAsk').close();
$('cupAskYes').onclick = () => { $('cupAsk').close(); restartCup(); };
function restartCup() {
  cup = null; try { localStorage.removeItem(CUP_KEY); } catch (e) {} openPlayers('cup', false);
}
$('cupHome').onclick = toMenu;
$('cupNext').onclick = () => { toMenu(); openCupScreen(); };
