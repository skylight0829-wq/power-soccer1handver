'use strict';
// 배경음악: 메뉴에서는 intro, 경기에서는 main. 효과음이 묻히지 않게 작게 깐다
const Music = {
  FILES: { intro: 'intro.mp3', main: 'main.mp3' },
  tracks: {}, now: null,
  track(name) {
    if (!this.tracks[name]) {
      const a = this.tracks[name] = new Audio(this.FILES[name]);
      a.loop = true; a.preload = 'auto';
    }
    return this.tracks[name];
  },
  // name: 'intro' | 'main' | null(잠시 멈춤). restart면 처음부터
  set(name, restart) {
    this.now = name;
    for (const [k, a] of Object.entries(this.tracks)) if (k !== name) a.pause();
    if (!name || !this.FILES[name]) return;
    const a = this.track(name);
    if (restart) a.currentTime = 0;
    a.volume = cfg.music;
    if (!cfg.music || document.hidden) return a.pause();
    const p = a.play(); if (p) p.catch(() => {});   // 화면을 누르기 전에는 막힌다
  },
  refresh() { this.set(this.now); },
};
document.addEventListener('visibilitychange', () => Music.refresh());
