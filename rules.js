'use strict';
// 한손 버전은 2인용을 보류한다. true로 바꾸면 1인용·2인용 선택이 다시 나온다
const TWO_PLAYERS = false;
// 경기 규칙 수치. FIPFA Laws of the Game 원문과 대조할 때는 이 파일만 고치면 됩니다.
const R = {
  PENS: 5, DUEL_LIMIT: 8, DUEL_SHOT: 1.4, DUEL_AIM: 1.3, DUEL_READ: 0.4,   // 승부차기에서 팀마다 차는 횟수, 1대1에서 차야 하는 시간(초), 1대1 슛의 빠르기와 벌어지는 정도(배), 컴퓨터 골키퍼의 예측
  OUT_TIME: 30, BACK_PAUSE: 2.5,   // 경고 2번이면 빠지는 시간, 돌아올 때 경기를 멈추는 시간(초). 게임에만 있는 규칙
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
  TWO_GRACE: 0.6,            // 2-on-1: 두 명이 공 2m 안에 이만큼 함께 머물면 반칙 (초, 게임 설정). 3m 원 가장자리에서는 약 1.3초. 동료가 건드린 공을 이어서 건드리면 곧바로 반칙
  TOUCH_ONE: 0.3,            // 세트피스 키커의 첫 터치로 보는 시간 (초). 그 뒤에 다시 닿으면 투터치
  AREA_GRACE: 0.8,           // 3-in-the-area 유예 (초, 게임 설정)
};

// kicker: 킥오프를 차는 포지션. kick / wait: 우리 킥오프 / 상대 킥오프 때 서는 자리 [앞뒤(우리 골라인 0, 하프라인 0.5), 좌우(왼쪽 0, 오른쪽 1)]
// play: 경기 중 이 전술에서만 달라지는 자리 (ROLES 값을 덮어쓴다)
const TACTICS = {
  balanced: { name: '밸런스 (다이아몬드)', desc: '양쪽 윙과 공격수, 골키퍼가 다이아몬드 모양', roles: ['GK', 'DF', 'LW', 'FW'], kicker: 'FW',
    kick: { LW: [0.36, 0.2], DF: [0.36, 0.8] }, wait: { LW: [0.2, 0.2], DF: [0.2, 0.8], FW: [0.29, 0.5] },
    play: { DF: { off: -0.16, v: 0.8, min: 0.2, max: 0.6 }, LW: { off: -0.02, v: 0.2 }, FW: { v: 0.5 } } },
  wide:     { name: '양쪽 윙 1-2', desc: '수비수 앞에서 양쪽 윙을 넓게 써서 패스', roles: ['GK', 'DF', 'LW', 'RW'], kicker: 'DF',
    kick: { LW: [0.44, 0.14], RW: [0.44, 0.86] }, wait: { DF: [0.17, 0.5], LW: [0.29, 0.17], RW: [0.29, 0.83] } },
  defense:  { name: '수비형 2-1', desc: '두 명이 뒤를 지키고 역습', roles: ['GK', 'LD', 'RD', 'FW'], kicker: 'FW',
    kick: { LD: [0.25, 0.28], RD: [0.25, 0.72] }, wait: { LD: [0.2, 0.28], RD: [0.2, 0.72], FW: [0.29, 0.5] } },
  attack:   { name: '공격형 1-2', desc: '두 명의 공격수로 압박', roles: ['GK', 'CM', 'LF', 'RF'], kicker: 'LF',
    kick: { CM: [0.28, 0.42], RF: [0.45, 0.72] }, wait: { CM: [0.18, 0.5], LF: [0.29, 0.32], RF: [0.29, 0.68] } },
};
// off: 공 기준 앞뒤 위치(코트 길이 비율), v: 좌우 위치, min/max: 활동 범위
const ROLES = {
  GK: { name: '골키퍼' },
  GKUP: { off: -0.12, v: 0.5, min: 0.2, max: 0.72 },   // 컴퓨터 골키퍼가 공격에 가담할 때의 위치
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
// 난이도는 상대 컴퓨터의 판단 속도(think, 초)와 수비 강도(def)를 바꾼다. 그 밖의 실력 차이는 팀 능력치가 정한다
// 수비 강도는 0(느슨함)~1(강함). press 공 가진 선수에게 달려드는 속도,
// tackle 가까이서 공을 쳐내는 적극성, cover 공과 골대 사이를 막는 정도, mark 다른 공격수를 따라붙는 정도,
// keeper 골키퍼가 앞으로 나와 막는 정도, react 상황이 바뀐 뒤 수비 위치를 다시 잡는 시간(초)
const LEVELS = {
  easy:   { name: '쉬움', think: 0.45, def: { press: 0.6, tackle: 0, cover: 0.3, mark: 0.1, keeper: 0, react: 0.7 } },
  normal: { name: '보통', think: 0.22, def: { press: 0.78, tackle: 0.2, cover: 0.6, mark: 0.4, keeper: 0.3, react: 0.35 } },
  hard:   { name: '어려움', think: 0.08, def: { press: 1, tackle: 1, cover: 1, mark: 1, keeper: 1, react: 0.12 } },
};
