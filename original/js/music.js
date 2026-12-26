'use strict';
// 배경음악: 메뉴에서는 intro, 경기에서는 main의 곡을 차례로 틀고 끝나면 처음 곡부터 다시. 효과음이 묻히지 않게 작게 깐다
const Music = {
  FILES: { intro: ['audio/intro.mp3'], main: ['audio/main1.mp3', 'audio/main2.mp3', 'audio/intro.mp3'] },
  tracks: {}, now: null,
  track(name) {
    if (!this.tracks[name]) {
      const list = this.FILES[name], a = this.tracks[name] = new Audio(list[0]);
      a.preload = 'auto'; a.loop = list.length === 1; a.at = a.bad = 0;
      a.addEventListener('playing', () => { a.bad = 0; });
      a.addEventListener('ended', () => this.next(name));
      a.addEventListener('error', () => { if (++a.bad < list.length) this.next(name); });   // 없는 곡은 건너뛴다
    }
    return this.tracks[name];
  },
  next(name) { this.pick(name, this.tracks[name].at + 1); if (this.now === name) this.set(name); },
  pick(name, i) {
    const a = this.tracks[name], list = this.FILES[name];
    a.at = i % list.length; a.src = list[a.at];
  },
  // name: 'intro' | 'main' | null(잠시 멈춤). restart면 처음부터
  set(name, restart) {
    this.now = name;
    for (const [k, a] of Object.entries(this.tracks)) if (k !== name) a.pause();
    if (!name || !this.FILES[name]) return;
    const a = this.track(name);
    if (restart) { if (a.at) this.pick(name, 0); else a.currentTime = 0; }
    a.volume = cfg.music;
    if (!cfg.music || document.hidden) return a.pause();
    const p = a.play(); if (p) p.catch(() => {});   // 화면을 누르기 전에는 막힌다
  },
  refresh() { this.set(this.now); },
};
document.addEventListener('visibilitychange', () => Music.refresh());
