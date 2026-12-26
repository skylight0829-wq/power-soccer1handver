'use strict';
// 나라별 의상. 상의 색은 teams.js의 홈(c)·원정(a) 색을 그대로 쓰고, 여기서 나머지를 정한다.
// 순서: 바지, 양말, 배번, 옷깃·소매 끝, 세로줄 색(있을 때만). 실제 유니폼을 참고한 게임용 색이다
const W = '#f2f2f2', K = '#1a1c22';
const KITS = {
  fr: [[W, '#d8322b', W, '#d8322b'],                 ['#1f3f9e', W, '#1f3f9e', '#d8322b']],
  en: [['#1b2a5c', W, '#1b2a5c', '#d8322b'],         [W, '#d8322b', W, W]],
  us: [['#1b2a5c', W, W, W],                         ['#1b2a5c', '#c8102e', W, '#c8102e']],
  ar: [[K, W, K, K, W],                              ['#22252c', '#22252c', '#6cc4ee', '#6cc4ee']],
  it: [[W, '#1f6fd8', W, W],                         ['#1f6fd8', W, '#1f6fd8', '#0b7a3b']],
  dk: [[W, '#d01c3a', W, W],                         ['#d01c3a', W, '#d01c3a', '#d01c3a']],
  au: [['#0b6b43', '#f5b800', '#0a4a30', '#0b6b43'], ['#0b6b43', '#f5b800', '#f5b800', '#f5b800']],
  jp: [[W, '#17337a', W, '#d8322b'],                 ['#17337a', W, '#17337a', '#d8322b']],
  be: [[K, K, '#f5d000', '#f5d000'],                 [K, '#f5d000', K, '#b5121b']],
  uy: [[K, K, K, W],                                 ['#58aee0', W, K, '#58aee0']],
  br: [['#1e4fbf', W, '#0a5c2f', '#0b7a3b'],         [W, '#1e4fbf', W, '#f7d117']],
  de: [[K, W, K, K],                                 ['#22252c', '#22252c', W, '#d8322b']],
  es: [['#1b2a5c', '#1b2a5c', '#f5d000', '#f5d000'], ['#1b2a5c', '#1b2a5c', '#f5d000', '#c60b1e']],
  pt: [['#0f7a55', '#8e1130', W, '#0f7a55'],         ['#8e1130', '#0f7a55', W, '#8e1130']],
  ca: [['#e4202e', W, W, W],                         [W, '#e4202e', '#c0141f', '#e4202e']],
  kr: [[K, '#e8344e', W, K],                         [K, W, K, '#e8344e']],
};
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
// 경기에서 입은 상의 색(shirt)으로 홈·원정을 가린다. 둘 다 아니면(색이 겹쳐 바꿔 입은 때) 단색 의상
// chair는 휠체어 차체 색
function kitOf(id, shirt) {
  const n = nation(id), set = KITS[id][shirt === n.c ? 0 : 1], plain = shirt !== n.c && shirt !== n.a, ink = lum(shirt) > 0.3 ? K : W;
  const [shorts, socks, number, trim, stripe] = plain ? [shirt, shirt, ink, ink] : set;
  return { chair: shirt, shirt, shorts, socks, number, trim, stripe: stripe || shirt };
}
// 골키퍼 의상: 상의와 양말을 골키퍼 색으로, 차체는 팀 색 그대로
function keeperKit(id, shirt, color) {
  const ink = lum(color) > 0.3 ? K : W;
  return { ...kitOf(id, shirt), shirt: color, stripe: color, socks: color, shorts: K, number: ink, trim: ink };
}
