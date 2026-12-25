'use strict';
// 한손 버전은 2인용을 보류한다. true로 바꾸면 1인용·2인용 선택이 다시 나온다
const TWO_PLAYERS = false;
// 경기 규칙 수치. FIPFA Laws of the Game 원문과 대조할 때는 이 파일만 고치면 됩니다.
const R = {
  L: 28, W: 15,              // 코트 길이·너비 (m)
  GOAL_W: 6,                 // 골포스트 간격
  AREA_W: 8, AREA_D: 5,      // 골 에어리어 너비·깊이
  PEN: 3.5,                  // 페널티 마크 거리
  BALL_R: 0.165,             // 공 반지름 (지름 33cm)
  VMAX: 10 / 3.6,            // 최고 속도 10km/h
  TEAM: 4,                   // 골키퍼 포함 4명
  FK_DIST: 5,                // 세트피스 때 상대 팀 거리
  KICK_LIMIT: 3,             // 프리킥·코너킥 제한 시간 (초)
  READY: 0.8,                // 세트피스 준비 시간 (초)
  SPIN: 0.45, SPIN_COOL: 1.1,             // 회전킥: 한 바퀴 도는 시간, 다시 찰 수 있을 때까지 (초) - 컴퓨터 선수
  USER_SPIN: 0.24, USER_SPIN_COOL: 0.3,   // 사람이 조종하는 선수: 누르는 즉시 공이 나가고, 도는 동작은 뒤따른다
  GAUGE_ON: 1.6, GAUGE_OFF: 2.1,   // 회전킥 게이지가 켜지고 꺼지는 공과의 거리 (m)
  GAUGE_SLOW: 1.3, GAUGE_FAST: 0.8,   // 게이지가 한 번 찼다 줄어드는 시간: 처음 → 오래 끌었을 때 (초)
  PERFECT: 0.88,             // 이 이상에서 차면 강타
  ZONE: 3,                   // 2-on-1 판정 반경
  TWO_GRACE: 1.2,            // 2-on-1 심판 재량 유예 (초, 게임 설정)
  AREA_GRACE: 0.8,           // 3-in-the-area 유예 (초, 게임 설정)
};

const TACTICS = {
  balanced: { name: '밸런스 1-1-1', desc: '수비·윙·공격을 고르게', roles: ['GK', 'DF', 'LW', 'FW'] },
  wide:     { name: '다이아몬드 1-2', desc: '양쪽 윙을 넓게 써서 패스', roles: ['GK', 'DF', 'LW', 'RW'] },
  defense:  { name: '수비형 2-1', desc: '두 명이 뒤를 지키고 역습', roles: ['GK', 'LD', 'RD', 'FW'] },
  attack:   { name: '공격형 1-2', desc: '두 명의 공격수로 압박', roles: ['GK', 'CM', 'LF', 'RF'] },
};
// off: 공 기준 앞뒤 위치(코트 길이 비율), v: 좌우 위치, min/max: 활동 범위
const ROLES = {
  GK: { name: '골키퍼' },
  GKUP: { off: -0.3, v: 0.5, min: 0.2, max: 0.55 },   // 컴퓨터 골키퍼가 공격에 가담할 때의 위치
  DF: { name: '수비수', off: -0.28, v: 0.5,  min: 0.2,  max: 0.55 },
  LD: { name: '왼쪽 수비', off: -0.22, v: 0.3,  min: 0.19, max: 0.5 },
  RD: { name: '오른쪽 수비', off: -0.22, v: 0.7,  min: 0.19, max: 0.5 },
  CM: { name: '중앙', off: -0.18, v: 0.5,  min: 0.25, max: 0.65 },
  LW: { name: '왼쪽 윙', off: 0.08, v: 0.18, min: 0.25, max: 0.88 },
  RW: { name: '오른쪽 윙', off: 0.08, v: 0.82, min: 0.25, max: 0.88 },
  LF: { name: '왼쪽 공격', off: 0.18, v: 0.27, min: 0.4,  max: 0.9 },
  RF: { name: '오른쪽 공격', off: 0.18, v: 0.73, min: 0.4,  max: 0.9 },
  FW: { name: '공격수', off: 0.22, v: 0.62, min: 0.45, max: 0.9 },
};
// 난이도는 상대 컴퓨터의 판단 속도(초)만 바꾼다. 실력 차이는 팀 능력치가 정한다
const LEVELS = {
  easy:   { name: '쉬움', think: 0.45 },
  normal: { name: '보통', think: 0.22 },
  hard:   { name: '어려움', think: 0.08 },
};
