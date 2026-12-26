'use strict';
// 제작배경: 영화 엔딩크레딧처럼 아래에서 위로 흐르는 글. 휠·손가락으로 직접 넘겨도 되고, 멈췄다 이어 볼 수 있다
const Credits = {
  SPEED: 0.085,   // 1초에 흐르는 양(화면 높이 기준)
  raf: 0, pos: 0, last: 0, run: false,
  // [모양, 글] h 제목 · y 연도 · p 본문 · big 강조 · gap 빈칸
  ROLL: [
    ['logo'],
    ['small', '전동휠체어축구를 처음 만나는 분들께'],
    ['gap'],
    ['h', '전동축구를 아시나요?'],
    ['p', '걷지 못해도, 팔을 마음껏 움직이지 못해도\n축구를 할 수 있습니다.'],
    ['p', '전동휠체어축구는 중증장애인이\n전동휠체어를 몰고 하는 축구입니다.'],
    ['p', '네 명이 한 팀이 되어 농구장만 한 실내 코트에서\n지름 33cm의 큰 공으로 승부를 겨룹니다.'],
    ['p', '발 대신 휠체어 앞의 풋가드로 공을 차고\n조이스틱으로 달리고, 돌고, 슛합니다.'],
    ['gap'],
    ['h', '전동축구가 걸어온 길'],
    ['y', '1970년대 · 프랑스'], ['p', '몸이 불편한 학생들도 축구를 할 수 있도록\n교사들이 전동휠체어로 하는 축구를 만들었습니다.'],
    ['y', '캐나다, 그리고 일본'], ['p', '캐나다에서도 비슷한 경기인 ‘파워싸커’가 따로 태어났고\n일본으로 전해졌습니다.'],
    ['y', '2005년 · 프랑스 르셰네'], ['p', '일곱 나라의 대표가 모였습니다.\n나라마다 달랐던 규칙을 하나로 모으기 위해서였습니다.'],
    ['y', '2006년 · FIPFA'], ['p', '국제전동휠체어축구연맹이 만들어지고\n세계가 함께 쓰는 경기 규칙이 자리 잡았습니다.'],
    ['y', '2007년 · 도쿄'], ['p', '첫 월드컵이 열렸습니다.\n승부차기 끝에 미국이 첫 우승을 차지했습니다.'],
    ['y', '2011년 · 파리'], ['p', '미국 우승'],
    ['y', '2017년 · 미국 플로리다'], ['p', '프랑스 우승'],
    ['y', '2023년 · 시드니'], ['p', '열 나라가 겨뤄 프랑스가 다시 정상에 올랐습니다.'],
    ['gap'],
    ['h', '우리나라에서는'],
    ['y', '2006년 · 부산'], ['p', '전동휠체어축구팀 ‘피닉스’가 만들어졌습니다.\n일본에서 기증받은 휠체어로 연습하며\n그해 일본 팀과 경기를 치렀습니다.'],
    ['y', '2014년 · 서울'], ['p', '대한전동휠체어축구협회가 출범하고\n그해 9월 전국대회가 열렸습니다.'],
    ['y', '그리고 지금'], ['p', '전국의 선수들이 오늘도 코트를 달리고 있습니다.'],
    ['gap'],
    ['h', '이 게임을 만든 이유'],
    ['p', '중증장애인이 하는 스포츠, 전동축구를\n더 많은 사람에게 알리고 싶었습니다.'],
    ['p', '그리고 지금 선수로 뛰고 있는 분들에게도\n도움이 되고자 이 게임을 만들었습니다.'],
    ['p', '게임으로 먼저 만나고\n언젠가 경기장에서 함께 응원해 주세요.'],
    ['gap'],
    ['small', '제작'], ['big', '빵식이'],
    ['gap'],
    ['small', '함께한 사람들'], ['big', '코트를 달리는 모든 전동축구 선수'],
    ['gap'],
    ['end', '감사합니다'],
  ],
  build() {
    const roll = $('creditsRoll');
    if (roll.firstChild) return;
    for (const [kind, text] of this.ROLL) {
      const el = document.createElement(kind === 'h' ? 'h2' : kind === 'y' ? 'h3' : kind === 'logo' ? 'img' : 'p');
      el.className = 'cr-' + kind;
      if (kind === 'logo') { el.src = document.querySelector('#title h1 img').src; el.alt = 'powersoccer'; }
      else if (text) el.textContent = text;
      roll.append(el);
    }
  },
  open() {
    this.build(); show('credits');
    this.pos = $('creditsView').scrollTop = 0; this.play(true);
    $('creditsPause').focus({ preventScroll: true });
    cancelAnimationFrame(this.raf); this.last = performance.now();
    const step = now => {
      if (mode !== 'credits') return;
      const v = $('creditsView'), dt = Math.min(0.1, Math.max(0, now - this.last) / 1000), max = v.scrollHeight - v.clientHeight;
      this.last = now;
      if (Math.abs(v.scrollTop - this.pos) > 2) this.pos = v.scrollTop;   // 직접 넘긴 자리에서 이어 간다
      if (this.run) {
        this.pos = Math.min(max, this.pos + v.clientHeight * this.SPEED * dt); v.scrollTop = this.pos;
        if (this.pos >= max - 1) this.play(false);
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  },
  play(on) {
    this.run = on;
    const v = $('creditsView'), end = !on && v.scrollTop >= v.scrollHeight - v.clientHeight - 2;
    $('creditsPause').textContent = on ? '멈춤' : end ? '처음부터' : '계속';
  },
  toggle() {
    const v = $('creditsView');
    if (!this.run && v.scrollTop >= v.scrollHeight - v.clientHeight - 2) this.pos = v.scrollTop = 0;
    this.play(!this.run);
  },
  close() { show('title'); $('openCredits').focus({ preventScroll: true }); },
};
$('openCredits').onclick = () => { notice(''); Credits.open(); };
$('creditsPause').onclick = () => Credits.toggle();
$('creditsClose').onclick = () => Credits.close();
addEventListener('keydown', e => { if (mode === 'credits' && e.code === 'Escape' && !e.repeat) { e.preventDefault(); Credits.close(); } });
