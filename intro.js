'use strict';
// 오프닝 인트로(10초): 회전킥 → 16개국 엠블럼 → 영등포FC → 로고 → 안내(종목 소개, 규칙 구분) → 메인 화면.
// 영상에서 아무 키·클릭·터치면 안내로, 안내에서 누르면 메인 화면으로 넘어간다
const Intro = {
  LEN: 10, KICK: 1.45, FLAGS: 2.2, STEP: 0.3, KOREA: 6.7, GATHER: 7.5, LOGO: 8.7, FADE: 9.4,
  ABOUT: 4, RULES: 1,   // 안내 화면을 보여 주는 시간(초): 종목 소개, 실제 규칙과 게임 규칙 구분
  STILL: 2,   // 옵션 '2초': 정지 화면. 운영체제의 '동작 줄이기'가 켜져 있으면 이것이 기본값
  // 배경에 쓰는 국기 색. 순서가 곧 등장 순서이고 대한민국이 마지막
  COLORS: {
    fr: ['#0b2d8f', '#e9edf5', '#d3202f'], en: ['#c8142b', '#e9edf5', '#c8142b'], us: ['#1b2f6b', '#e9edf5', '#b71c34'],
    ar: ['#6cb4e4', '#e9edf5', '#f2b52c'], it: ['#0a8a45', '#e9edf5', '#cc2130'], dk: ['#c8102e', '#e9edf5', '#c8102e'],
    au: ['#12256e', '#0a7a45', '#f5b800'], jp: ['#c0102f', '#e9edf5', '#c0102f'], be: ['#1c1c20', '#f0c419', '#d3202f'],
    uy: ['#3f8fd0', '#e9edf5', '#f2b52c'], br: ['#0a8f3f', '#f5d400', '#143a8c'], de: ['#1c1c20', '#c8102e', '#f0b90b'],
    es: ['#b5121f', '#f3b800', '#b5121f'], pt: ['#0a6b35', '#c8102e', '#f0c419'], ca: ['#cf1626', '#e9edf5', '#cf1626'],
    kr: ['#c9253c', '#e9edf5', '#14408f'],
  },
  img: {}, on: false, court: null, bus: null, raf: 0,

  load() {
    const get = (k, src) => { const im = new Image(); im.src = src; if (im.decode) im.decode().catch(() => {}); this.img[k] = im; };
    for (const id of Object.keys(this.COLORS)) get(id, `emblem-${id}.webp`);
    get('ydp', 'emblem-ydp.webp'); get('logo', 'logo.webp');
  },

  // ---- 재생과 건너뛰기 ----
  play(done) {
    if (this.on) return;
    this.on = true; this.guiding = false; this.done = done; this.fired = 0; this.revealed = false;
    this.still = cfg.intro === 'short';
    this.cv = $('introCv'); this.ctx = this.cv.getContext('2d');
    $('intro').style.opacity = 1; $('intro').hidden = false;
    this.primeMusic(); this.openBus();
    this.cues = this.still ? [[0, () => this.chord()]] : this.score();
    this.t0 = performance.now();
    const step = now => {
      if (!this.on) return;
      const t = Math.max(0, now - this.t0) / 1000, end = this.still ? this.STILL : this.LEN;
      if (t >= end) return this.finish();
      // 다른 탭에 있다가 돌아와 이미 지나간 소리는 내지 않는다
      while (this.fired < this.cues.length && this.cues[this.fired][0] <= t) {
        const [at, fn] = this.cues[this.fired++]; if (t - at < 0.25) fn();
      }
      this.size();
      this.draw(this.ctx, this.cv.width, this.cv.height, this.still ? 8.6 : t);
      const fade = this.still ? end - 0.3 : this.FADE;
      if (t >= fade) $('intro').style.opacity = 1 - (t - fade) / (end - fade) * 0.85;   // 어두워지며 안내로 이어진다
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  },
  reveal() { if (!this.revealed) { this.revealed = true; this.done(); } },   // 메뉴 음악 시작
  finish() {
    if (!this.on) return;
    cancelAnimationFrame(this.raf);
    $('intro').hidden = true; this.court = null;
    this.reveal();
    if (!this.guiding) return this.guide();
    this.on = false; $('guide').hidden = true;
  },
  // 안내: 종목 소개 → 실제 규칙과 게임에만 있는 규칙
  guide() {
    this.guiding = true; $('guide').hidden = false; $('guide').style.opacity = 1;
    const IN = 0.2, OUT = 0.3, slides = [[$('guideAbout'), this.ABOUT], [$('guideRules'), this.RULES + IN]];
    let i = 0, t = 0, last = performance.now();
    const step = now => {
      if (!this.on) return;
      t += Math.min(0.1, Math.max(0, now - last) / 1000); last = now;   // 다른 탭에 있는 동안은 흐르지 않는다
      if (i === 0 && t >= slides[0][1]) { t -= slides[0][1]; i = 1; }
      if (i === 1 && t >= slides[1][1] + OUT) return this.finish();
      slides.forEach(([el], k) => { el.hidden = k !== i; });
      slides[i][0].style.opacity = this.clamp(t / IN);
      if (i === 1) $('guide').style.opacity = 1 - this.clamp((t - slides[1][1]) / OUT);
      this.raf = requestAnimationFrame(step);
    };
    step(last);
  },
  skip() { this.closeBus(); this.finish(); },
  // 건너뛰려고 누른 입력이 메인 화면의 버튼까지 누르지 않게 뗄 때까지 삼킨다
  heldKey: null, muteClick: 0,
  listen() {
    const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
    addEventListener('keydown', e => {
      if (!this.on) { if (e.code === this.heldKey && e.repeat) eat(e); else this.heldKey = null; return; }
      if (e.ctrlKey || e.metaKey || /^Audio|^Volume/.test(e.key)) return;   // 새로고침 같은 브라우저 단축키와 음량 키
      eat(e);
      if (e.repeat) return;   // 시작할 때 누른 키를 계속 누르고 있는 경우
      this.heldKey = e.code; SFX.unlock(); this.skip();
    }, true);
    addEventListener('keyup', e => { if (e.code === this.heldKey) { this.heldKey = null; eat(e); } }, true);
    addEventListener('pointerdown', e => {
      if (!this.on) { this.muteClick = 0; return; }
      eat(e); this.muteClick = Infinity; this.skip();
    }, true);
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { if (this.muteClick) this.muteClick = performance.now() + 400; }, true);
    addEventListener('click', e => { if (performance.now() < this.muteClick) { this.muteClick = 0; eat(e); } }, true);
  },

  // ---- 소리: 모두 bus를 거치므로 건너뛰면 한꺼번에 꺼진다 ----
  // 사파리는 누른 순간에 재생해 둔 음악만 나중에 틀어 준다
  primeMusic() {
    if (!cfg.music) return;
    const a = Music.track('intro'), end = () => { if (Music.now !== 'intro') a.pause(); a.muted = false; };
    a.muted = true;
    const p = a.play(); if (p) p.then(end, end); else end();
  },
  openBus() {
    this.bus = null;
    if (!cfg.sound || !SFX.ac) return;
    this.bus = SFX.ac.createGain(); this.bus.gain.value = 0.9; this.bus.connect(SFX.out);
  },
  closeBus() {
    if (!this.bus) return;
    const b = this.bus, t = SFX.ac.currentTime; this.bus = null;
    b.gain.setValueAtTime(b.gain.value, t); b.gain.linearRampToValueAtTime(0, t + 0.04);
    setTimeout(() => b.disconnect(), 80);
  },
  score() {
    const cue = [[0, () => this.motor()], [0.35, () => this.tone(70, 0.5, 0.2, 'sine')], [this.KICK, () => this.boom(0.75, 0.9)]];
    // 다섯음 음계로 한 칸씩 올라간다
    const scale = [0, 3, 5, 7, 10];
    for (let i = 0; i < 15; i++) cue.push([this.FLAGS + i * this.STEP, () => {
      const f = 110 * 2 ** ((scale[i % 5] + 12 * Math.floor(i / 5)) / 12);
      this.boom(0.1, 0.55); this.tone(f, 0.26, 0.13, 'sawtooth'); this.tone(f * 1.5, 0.2, 0.06, 'square');
    }]);
    cue.push([this.KOREA, () => { this.boom(0.8, 0.9); for (const f of [220, 330, 440, 880]) this.tone(f, 0.75, 0.09, 'sawtooth'); }],
      [this.GATHER, () => this.riser(0.5)], [8, () => { this.boom(0.6, 0.8); this.tone(147, 0.6, 0.14, 'sawtooth'); }],
      [8.2, () => this.sample('start', 0.6)], [this.LOGO, () => { this.boom(0.9, 0.7); this.chord(); }]);
    return cue;
  },
  boom(level, vol) { if (this.bus) SFX.fire(SFX.ac, this.bus, level, vol); },
  tone(f, len, vol, type) {
    if (!this.bus) return;
    const ac = SFX.ac, t = ac.currentTime, o = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 9, t); lp.frequency.exponentialRampToValueAtTime(f * 2, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(lp).connect(g).connect(this.bus); o.start(t); o.stop(t + len);
  },
  chord() { for (const f of [110, 220, 277.2, 329.6, 440, 659.3]) this.tone(f, 1.5, 0.085, 'sawtooth'); },
  riser(len) {
    if (!this.bus || !SFX.noise) return;
    const ac = SFX.ac, t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = SFX.noise; f.type = 'bandpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(5000, t + len);
    g.gain.setValueAtTime(0.01, t); g.gain.exponentialRampToValueAtTime(0.4, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.05);
    s.connect(f).connect(g).connect(this.bus); s.start(t); s.stop(t + len + 0.1);
  },
  sample(name, vol) {
    if (!this.bus || !SFX.buf[name]) return;
    const s = SFX.ac.createBufferSource(), g = SFX.ac.createGain();
    s.buffer = SFX.buf[name]; g.gain.value = vol; s.connect(g).connect(this.bus); s.start();
  },
  motor(tries = 20) {   // 녹음된 휠체어 소리를 점점 크고 빠르게. 아직 풀리지 않았으면 잠깐 기다린다
    if (!this.bus) return;
    const left = this.KICK - (performance.now() - this.t0) / 1000;
    if (left < 0.3) return;
    if (!SFX.buf.move) { if (tries) setTimeout(() => this.on && this.motor(tries - 1), 40); return; }
    const ac = SFX.ac, t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = SFX.buf.move; s.playbackRate.setValueAtTime(0.7, t); s.playbackRate.linearRampToValueAtTime(1.5, t + left);
    g.gain.setValueAtTime(0.05, t); g.gain.linearRampToValueAtTime(0.8, t + left); g.gain.linearRampToValueAtTime(0, t + left + 0.1);
    s.connect(g).connect(this.bus); s.start(t, SFX.LOOP[0]); s.stop(t + left + 0.12);
  },

  // ---- 그림: t초의 화면을 그대로 그린다 ----
  size() {
    const k = Math.min(devicePixelRatio || 1, 1920 / innerWidth, 2), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; this.court = null; }
  },
  draw(c, w, h, t) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    c.fillStyle = '#050b1a'; c.fillRect(0, 0, w, h);
    if (t < this.FLAGS) this.drawKick(c, w, h, t);
    else if (t < this.GATHER) this.drawFlags(c, w, h, t);
    else this.drawFinale(c, w, h, t);
  },
  clamp: v => Math.max(0, Math.min(1, v)),
  out: v => 1 - (1 - v) ** 3,
  pop: v => 1 + 2.2 * (v - 1) ** 3 + 1.2 * (v - 1) ** 2,   // 살짝 넘쳤다가 제자리로
  // 가운데가 (x, y)이고 높이가 size인 그림
  pic(c, key, x, y, size, alpha = 1, rot = 0) {
    const im = this.img[key];
    if (!im || !im.naturalWidth || alpha <= 0 || size <= 0) return;
    const w = size * im.naturalWidth / im.naturalHeight;
    c.save(); c.globalAlpha = alpha; c.translate(x, y); if (rot) c.rotate(rot); c.drawImage(im, -w / 2, -size / 2, w, size); c.restore();
  },
  glow(c, x, y, r, color, alpha) {
    if (r <= 0 || alpha <= 0) return;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.globalAlpha = alpha; c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
  },
  ball(c, x, y, r, a) {
    const disc = (px, py, rad, color) => { c.fillStyle = color; c.beginPath(); c.arc(px, py, rad, 0, 7); c.fill(); };
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
    disc(x, y, r, '#f6f8fc');
    for (const [sx, sy, sz] of SPOTS) {
      const px = sx * Math.cos(a) + sz * Math.sin(a), pz = sz * Math.cos(a) - sx * Math.sin(a);
      if (pz < 0.05) continue;
      c.save(); c.translate(x + px * r, y + sy * r); c.rotate(Math.atan2(sy, px)); c.scale(pz, 1); disc(0, 0, r * 0.3, '#0d1c3c'); c.restore();
    }
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(5,14,40,.65)');
    disc(x, y, r, g); c.restore();
  },

  drawKick(c, w, h, t) {
    const { clamp, out } = this, K = this.KICK;
    const s = Math.max(w / 7.5, h / 4.2), cx = R.L / 2, cy = R.W / 2;   // 1m의 픽셀 수, 센터 서클 부근
    const zoom = 1 + 0.12 * out(clamp(t / K)) + 0.25 * clamp((t - K) / 0.7);
    const shake = t > K ? Math.max(0, 1 - (t - K) / 0.35) * h * 0.012 : 0;
    if (!this.court) {
      const v = this.court = canvasOf(w, h), k = v.getContext('2d');
      k.setTransform(s, 0, 0, s, w / 2 - cx * s, h / 2 - cy * s); paintCourt(k, 1.4);
    }
    c.save();
    c.translate(w / 2 + Math.sin(t * 90) * shake, h / 2 + Math.cos(t * 77) * shake); c.scale(zoom, zoom); c.translate(-w / 2, -h / 2);
    c.drawImage(this.court, 0, 0);
    // 조명이 차례로 켜진다
    const lit = [0.25, 0.55, 0.85].reduce((n, at) => n + clamp((t - at) / 0.18) / 3, 0);
    c.fillStyle = `rgba(3,8,24,${0.96 - 0.56 * lit})`; c.fillRect(0, 0, w, h);
    [[0.25, 0.2], [0.55, 0.8], [0.85, 0.5]].forEach(([at, x]) => this.glow(c, w * x, h * 0.45, h * 0.75, 'rgba(120,170,255,.5)', clamp((t - at) / 0.18) * 0.6));
    c.save(); c.translate(w / 2 - cx * s, h / 2 - cy * s); c.scale(s, s);
    // 코트 라인을 따라 빛이 달린다
    const run = out(clamp((t - 0.1) / 1));
    c.strokeStyle = '#8fd0ff'; c.lineCap = 'round'; c.shadowColor = '#3a8dff'; c.shadowBlur = h * 0.03; c.lineWidth = 0.06;
    c.beginPath(); c.moveTo(cx, cy - 4 * run); c.lineTo(cx, cy + 4 * run); c.stroke();
    c.beginPath(); c.arc(cx, cy, 1.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * run); c.stroke();
    c.shadowBlur = 0;
    // 휠체어가 다가와 한 바퀴 돌며 앞 가드로 찬다
    const inn = out(clamp((t - 0.45) / 0.65)), turn = clamp((t - 1.05) / (K - 1.05));
    const px = cx - 0.55 - (1 - inn) * 5, a = -Math.PI * 1.9 * (1 - turn * turn) * (t > 1.05 ? 1 : 0) + clamp((t - K) / 0.5) * 0.7;
    if (t > 1.05) for (let i = 1; i <= 5; i++) {
      c.strokeStyle = `rgba(150,205,255,${0.5 * Math.sin(Math.PI * clamp((t - 1.05) / 0.6)) / i})`; c.lineWidth = 0.09;
      c.beginPath(); c.arc(px, cy, 0.62 + i * 0.05, a - 1.3, a); c.stroke();
    }
    const sp = chairSprite(0, '#2f6fe0', s);
    if (sp) { c.save(); c.translate(px, cy); c.rotate(a); c.drawImage(sp.body, -SPRITE_M / 2, -SPRITE_M / 2, SPRITE_M, SPRITE_M); c.restore(); }
    c.restore();
    if (t < K) this.ball(c, w / 2 + 0.28 * s, h / 2, 0.165 * s, 0.4);
    c.restore();
    // 공이 화면 앞으로 날아온다
    if (t >= K) {
      const u = (t - K) / (this.FLAGS - K), r = 0.165 * s * zoom + Math.hypot(w, h) * 0.85 * u ** 3.2;
      const bx = w / 2 + 0.28 * s * zoom * (1 - u) + w * 0.12 * Math.sin(Math.PI * u), by = h / 2 - h * 0.1 * Math.sin(Math.PI * u);
      this.glow(c, w / 2 + 0.28 * s, h / 2, h * 0.5 * out(clamp(u * 3)), 'rgba(255,214,120,.7)', 1 - clamp(u * 2.2));
      this.lines(c, w, h, t, 0.35 * clamp(u * 3), '#bfe0ff');
      this.ball(c, bx, by, r, 0.4 + u * 9);
      c.fillStyle = `rgba(5,11,26,${clamp((u - 0.8) / 0.2)})`; c.fillRect(0, 0, w, h);
    }
  },
  lines(c, w, h, t, alpha, color) {   // 가운데서 뻗어 나가는 속도선
    const rnd = seeded(77), D = Math.hypot(w, h) / 2;
    c.save(); c.translate(w / 2, h / 2); c.strokeStyle = color; c.globalAlpha = alpha;
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, p = (rnd() + t * (0.8 + rnd())) % 1, r = D * (0.4 + p * 0.7), l = D * (0.08 + 0.2 * p);
      c.lineWidth = h * 0.002 * (1 + p * 2);
      c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a) * (r + l), Math.sin(a) * (r + l)); c.stroke();
    }
    c.restore();
  },

  // 국기 색 사선 배경. 잦은 화면 전환이 번쩍이지 않도록 어둡게 눌러서 깐다
  flagBack(c, w, h, id, from, dir) {
    const [a, b, d] = this.COLORS[id], lean = h * 0.35, x = dir > 0 ? w - (w + lean) * from : -lean + (w + lean) * (from - 1);
    c.save(); c.translate(x, 0);
    c.beginPath(); c.moveTo(lean, 0); c.lineTo(w + lean * 2, 0); c.lineTo(w + lean, h); c.lineTo(0, h); c.closePath(); c.clip();
    c.fillStyle = a; c.fillRect(-lean, 0, w + lean * 4, h);
    const band = (x0, x1, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x0 + lean, 0); c.lineTo(x1 + lean, 0); c.lineTo(x1, h); c.lineTo(x0, h); c.fill(); };
    band(w * 0.6, w * 0.7, b); band(w * 0.7, w * 1.5, d);
    c.fillStyle = 'rgba(5,11,26,.6)'; c.fillRect(-lean, 0, w + lean * 4, h);
    c.restore();
  },
  drawFlags(c, w, h, t) {
    const { clamp, out, pop } = this, ids = Object.keys(this.COLORS);
    const i = t >= this.KOREA ? 15 : Math.min(14, Math.floor((t - this.FLAGS) / this.STEP + 1e-6));
    const last = i === 15, u = t - (last ? this.KOREA : this.FLAGS + i * this.STEP), dir = i % 2 ? -1 : 1;
    const wipe = out(clamp(u / 0.13));
    if (i) this.flagBack(c, w, h, ids[i - 1], 1, -dir);
    this.flagBack(c, w, h, ids[i], wipe, dir);
    this.lines(c, w, h, t, 0.16, '#fff');
    const size = Math.min(h * (last ? 0.8 : 0.7), w * (last ? 0.98 : 0.86)), y = h * 0.45;
    const shade = c.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    shade.addColorStop(0, 'rgba(3,8,24,0)'); shade.addColorStop(1, 'rgba(3,8,24,.75)'); c.fillStyle = shade; c.fillRect(0, 0, w, h);
    if (last) this.glow(c, w / 2, y, size * 0.9, 'rgba(255,205,90,.55)', out(clamp(u / 0.2)));
    if (i && u < 0.13) { const q = u / 0.13; this.pic(c, ids[i - 1], w / 2 - dir * w * 0.6 * q * q, y, size * (1 - 0.3 * q), 1 - q, -dir * 0.2 * q); }
    const p = clamp(u / (last ? 0.2 : 0.14)), k = last ? 1.9 - 0.9 * pop(p) : 1.5 - 0.5 * pop(p);
    this.pic(c, ids[i], w / 2, y, size * (k + 0.05 * u), clamp(u / 0.05), dir * 0.1 * (1 - p));
    this.caption(c, w, h, nation(ids[i]).name, w / 2 + dir * w * 0.15 * (1 - wipe), wipe, last);
  },
  caption(c, w, h, text, x, alpha, big) {
    c.save(); c.globalAlpha = alpha; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const f = Math.min(h * (big ? 0.105 : 0.085), w * 0.13);
    c.font = `italic 900 ${f}px system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
    c.strokeStyle = '#0a1836'; c.lineWidth = f * 0.22; c.strokeText(text, x, h * 0.905);
    c.fillStyle = big ? '#ffd45e' : '#fff'; c.fillText(text, x, h * 0.905); c.restore();
  },

  // 16개 자리: 가로 화면은 좌우 2줄씩, 세로 화면은 위아래 2줄씩
  slots(w, h) {
    const wide = w > h * 1.15, out = [];
    for (let i = 0; i < 16; i++) {
      const side = i < 8 ? -1 : 1, a = i % 4, b = Math.floor(i % 8 / 4);
      out.push(wide ? [w / 2 + side * (Math.min(w * 0.42, h * 0.8) - b * Math.min(w * 0.125, h * 0.23)), h * (0.155 + a * 0.23)]
        : [w * (0.14 + a * 0.24), h / 2 + side * (h * 0.4 - b * Math.min(h * 0.15, w * 0.3))]);
    }
    return { at: out, size: wide ? Math.min(h * 0.215, w * 0.13) : Math.min(h * 0.14, w * 0.26), mid: wide ? Math.min(h * 0.74, w * 0.42) : Math.min(h * 0.36, w * 0.8) };
  },
  drawFinale(c, w, h, t) {
    const { clamp, out, pop } = this, u = t - this.GATHER, ids = Object.keys(this.COLORS), { at, size, mid } = this.slots(w, h);
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    g.addColorStop(0, '#1c55b8'); g.addColorStop(0.5, '#0c2558'); g.addColorStop(1, '#050b1a'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2); c.rotate(t * 0.12); c.fillStyle = 'rgba(255,205,90,.07)';
    for (let i = 0; i < 14; i++) { c.rotate(Math.PI / 7); c.beginPath(); c.moveTo(0, 0); c.lineTo(w + h, -(w + h) * 0.08); c.lineTo(w + h, (w + h) * 0.08); c.fill(); }
    c.restore();
    const q = t - this.LOGO, gone = out(clamp(q / 0.3));   // 로고가 나오면 엠블럼은 바깥으로 흩어진다
    ids.forEach((id, i) => {
      const p = out(clamp((u - i * 0.018) / 0.32)), [x, y] = at[i], far = 1 + gone * 0.7;
      const from = i === 15 ? 3 : 0.6;   // 대한민국은 크게 보이던 자리에서 이어진다
      this.pic(c, id, w / 2 + (x - w / 2) * p * far, h / 2 + (y - h / 2) * p * far, size * (from + (1 - from) * p), clamp(p * 3) * (1 - gone));
    });
    const m = clamp((u - 0.5) / 0.22);
    if (m > 0) {
      this.glow(c, w / 2, h / 2, mid * 0.95, 'rgba(255,205,90,.6)', m * (1 - gone * 0.4));
      this.pic(c, 'ydp', w / 2, h / 2, mid * (1.8 - 0.8 * pop(m) + 0.03 * u) * (1 + gone * 0.5), clamp(m * 3) * (1 - gone));
    }
    if (q > 0) {
      const l = clamp(q / 0.26), im = this.img.logo, lw = Math.min(w * 0.82, h * 1.5);
      this.lines(c, w, h, t, 0.25, '#bfe0ff');
      this.pic(c, 'logo', w / 2, h / 2, lw * (im.naturalHeight / im.naturalWidth || 0.27) * (2 - pop(l) + 0.04 * q), clamp(l * 3));
    }
  },
};
Intro.load();
Intro.listen();
