'use strict';
// 국가별 능력치 (첨부한 엑셀 그대로) : 공격력, 수비력, 조종/스피드, 조직력. c 홈 색, a 원정 색
const NATIONS = [
  ['fr', '프랑스', 96, 94, 95, 95, '#1f3f9e', '#f2f2f2', '월드컵 3연패 최강팀. 완벽한 스핀킥과 압도적인 팀워크'],
  ['en', '잉글랜드', 93, 91, 92, 92, '#f2f2f2', '#d8322b', '프랑스와 연장전 접전. 정교한 패스와 빠른 공수 전환'],
  ['us', '미국', 89, 90, 91, 89, '#c8102e', '#1b2a5c', '초대·2회 우승국, 5회 연속 포디움. 강한 압박과 대인 방어'],
  ['ar', '아르헨티나', 85, 87, 86, 85, '#6cc4ee', '#22252c', '2026년 개최국. 탄탄한 수비벽 전술과 끈질긴 경기력'],
  ['it', '이탈리아', 82, 84, 81, 83, '#1f6fd8', '#f2f2f2', '유럽의 강호. 안정적인 수비 조직력과 세트피스 집중력'],
  ['dk', '덴마크', 80, 82, 80, 81, '#d01c3a', '#f2f2f2', '2026 월드컵 미국과 무승부를 기록할 정도로 까다로운 수비'],
  ['au', '호주', 81, 79, 82, 80, '#f5b800', '#0b6b43', '아시아·오세아니아 최강. 빠른 템포의 공격과 풍부한 경험'],
  ['jp', '일본', 78, 79, 80, 82, '#17337a', '#f2f2f2', '아시아 전통의 강호. 아기자기한 삼각 패스와 높은 전술 이해도'],
  ['be', '벨기에', 75, 76, 74, 75, '#b5121b', '#f5d000', '과거 월드컵 4강(2007·2011) 출신의 베테랑 팀'],
  ['uy', '우루과이', 73, 75, 73, 73, '#58aee0', '#f2f2f2', '남미 신흥 강호. 월드컵에서 미국과 비길 정도의 저력'],
  ['br', '브라질', 74, 71, 75, 72, '#f7d117', '#1e4fbf', '남미 특유의 개인기와 드리블 중심의 공격형 팀'],
  ['de', '독일', 72, 74, 70, 72, '#f2f2f2', '#22252c', '조직적인 압박과 탄탄한 기본기의 유럽 팀'],
  ['es', '스페인', 70, 69, 71, 70, '#c60b1e', '#1b2a5c', '패스 위주의 점유율 축구를 지향하는 신흥 전력'],
  ['pt', '포르투갈', 69, 68, 70, 69, '#8e1130', '#0f7a55', '빠른 역습과 측면 전환이 강점인 유럽 신흥 팀'],
  ['ca', '캐나다', 67, 69, 68, 68, '#e4202e', '#f2f2f2', '북미권 다크호스. 끈질긴 수비와 배터리 지구력 강점'],
  ['kr', '대한민국', 66, 65, 68, 69, '#e8344e', '#f2f2f2', '2025년 첫 국가대표 결성. 빠른 성장세와 투지 넘치는 조직력'],
].map(([id, name, atk, def, ctl, org, c, a, desc]) =>
  ({ id, name, atk, def, ctl, org, ovr: (atk + def + ctl + org) / 4, c, a, desc }));
const nation = id => NATIONS.find(n => n.id === id);

// 포지션 기준표(엑셀 둘째 장) : 기동성, 회전력, 킥 파워, 볼 컨트롤, 수비/압박
const POSITIONS = { GK: [60, 85, 70, 75, 90], DF: [70, 82, 75, 78, 88], WG: [92, 88, 80, 86, 60], ST: [80, 85, 94, 88, 50] };
const POS_MEAN = [0, 1, 2, 3, 4].map(i => Object.values(POSITIONS).reduce((s, p) => s + p[i], 0) / 4);
const posOf = role => role === 'GK' ? 'GK' : ['LW', 'RW'].includes(role) ? 'WG' : ['FW', 'LF', 'RF'].includes(role) ? 'ST' : 'DF';

// 선수 한 명의 게임 수치. 나라 사이의 차이는 실제 점수 차보다 작게 반영한다
function playerStats(team, role) {
  const n = nation(team), r = POSITIONS[posOf(role)].map((v, i) => v / POS_MEAN[i]);
  const cap = v => Math.round(Math.max(30, Math.min(100, v))), kick = 1 + (r[2] - 1) * 0.6;
  return {
    fwd: cap((60 + (n.atk - 80) * 0.5) * kick), spin: cap((75 + (n.atk - 80) * 0.5) * kick),
    acc: (1 + (n.ctl - 80) * 0.01) * (1 + (r[0] - 1) * 0.4),     // 가속
    turn: (1 + (n.ctl - 80) * 0.007) * (1 + (r[1] - 1) * 0.6),    // 회전
    err: Math.max(0.02, Math.min(0.3, (100 - n.org * r[3]) * 0.007)),   // 킥 방향 흔들림(라디안)
    def: n.def * (1 + (r[4] - 1) * 0.4),
    // 컴퓨터 선수에게만: 차기 전 머뭇거리는 시간(초)과 헛차는 확률
    hes: Math.max(0, 96 - n.ctl) * 0.007, miss: Math.max(0, 96 - n.org) * 0.0045,
  };
}

// 유니폼 색이 비슷하면 상대는 원정 색. 같은 나라끼리면 내 팀은 홈 색, 상대는 원정 색이 된다
function teamColors(mine, theirs) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const far = (x, y) => Math.hypot(...rgb(x).map((v, i) => v - rgb(y)[i])) > 150;
  const c = nation(mine).c, t = nation(theirs);
  return [c, [t.c, t.a, '#22252c', '#f2f2f2'].find(x => far(c, x))];
}

// 골키퍼 상의 색: 두 팀 상의와도, 서로와도 가장 잘 구분되는 색을 고른다 (눈에 보이는 색 차이로 비교)
const KEEPER_COLORS = ['#12b04c', '#8b3ff0', '#ff4fb0', '#10c6cf', '#ff7a1a'];
const labOf = h => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const f = v => v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const colorGap = (a, b) => { const p = labOf(a), q = labOf(b); return Math.hypot(...p.map((v, i) => v - q[i])); };
const keeperMemo = {};
function keeperColors(colors) {
  const key = colors.join();
  if (keeperMemo[key]) return keeperMemo[key];
  let best = null, top = -1;
  for (const a of KEEPER_COLORS) for (const b of KEEPER_COLORS) {
    if (a === b) continue;
    const gap = Math.min(colorGap(a, b), ...colors.flatMap(c => [colorGap(a, c), colorGap(b, c)]));
    if (gap > top) { top = gap; best = [a, b]; }
  }
  return keeperMemo[key] = best;
}
