'use strict';
// 효과음: 호루라기·이동·급정지는 녹음, 대포와 환호는 합성
const SFX = {
  MOVE_VOL: 0.5, BRAKE_VOL: 0.7, WHISTLE_VOL: 0.8, CANNON_VOL: 0.9,
  LOOP: [0.2, 3.2],   // move.mp3는 3초마다 되풀이되므로 이 구간을 돌리면 이음새가 없다
  ac: null, out: null, buf: {}, motor: null, noise: null, wait: null,

  // 브라우저는 사용자가 누른 뒤에만 소리를 허락한다
  unlock() {
    try {
      if (!this.ac) {
        this.ac = new AudioContext();
        this.out = this.ac.createDynamicsCompressor(); this.out.connect(this.ac.destination);
        this.makeCheer().then(b => { this.ready('cheer', b); }).catch(() => {});
        for (const [name, data] of Object.entries(typeof SOUND_FILES === 'undefined' ? {} : SOUND_FILES)) {
          const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
          this.ac.decodeAudioData(bytes.buffer).then(b => {
            this.ready(name, b);
          }).catch(() => {});
        }
      }
      if (this.ac.state === 'suspended') this.ac.resume();
    } catch (e) { /* 소리를 못 내는 환경 */ }
  },
  ready(name, b) {
    this.buf[name] = b;
    // 준비되기 전에 울렸어야 할 소리는 지금 낸다
    const w = this.wait; if (w && w.name === name && performance.now() - w.at < 1000) { this.wait = null; this.play(name, w.vol); }
  },
  play(name, vol) {
    if (!cfg.sound || !this.ac) return;
    if (!this.buf[name]) { this.wait = { name, vol, at: performance.now() }; return; }
    const s = this.ac.createBufferSource(), g = this.ac.createGain();
    s.buffer = this.buf[name]; g.gain.value = vol;
    s.connect(g).connect(this.out); s.start();
  },

  // 대포: 낮게 떨어지는 울림 + 터지는 잡음 + 길게 깔리는 여운. level 0~1
  cannon(level, vol) {
    if (cfg.sound && this.ac) this.fire(this.ac, this.out, level, vol * this.CANNON_VOL);
  },
  fire(ac, dest, level, vol) {
    const t = ac.currentTime, len = 0.5 + level * 2;
    if (!this.noise || this.noise.sampleRate !== ac.sampleRate) {
      this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const master = ac.createGain(); master.gain.value = vol * (0.3 + 0.4 * level); master.connect(dest);
    const env = (peak, attack, dur) => {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.connect(master); return g;
    };
    const hiss = (type, from, to, sweep, g, dur) => {
      const s = ac.createBufferSource(), f = ac.createBiquadFilter();
      s.buffer = this.noise; f.type = type;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + sweep);
      s.connect(f).connect(g); s.start(t, Math.random() * 0.3, dur);
    };
    // 작은 스피커에서도 들리도록 저음을 찌그러뜨려 배음을 만든다
    const o = ac.createOscillator(), shape = ac.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * 3.5);
    shape.curve = curve;
    o.frequency.setValueAtTime(170 - level * 30, t); o.frequency.exponentialRampToValueAtTime(38, t + len * 0.6);
    o.connect(shape).connect(env(0.8, 0.004, len)); o.start(t); o.stop(t + len);
    hiss('lowpass', 1500 + 4500 * level, 140, 0.3 + 0.2 * level, env(0.9, 0.002, 0.4 + 0.9 * level), 1.6);
    if (level > 0.3) hiss('lowpass', 260, 70, len, env(0.9 * level, 0.05, Math.min(1.7, len)), 1.7);
  },

  // 관중의 환호: 웅성거리는 잡음 + 여럿이 "와—" 하는 목소리 + 박수와 휘파람. 처음 한 번만 만들어 둔다
  async makeCheer() {
    const len = 5, ac = new OfflineAudioContext(1, 44100 * len, 44100), rnd = Math.random;
    const noise = ac.createBuffer(1, 44100 * 2, 44100), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
    const swell = (peak, attack, hold, end) => {
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, 0); g.gain.linearRampToValueAtTime(peak, attack);
      g.gain.setValueAtTime(peak, hold); g.gain.exponentialRampToValueAtTime(0.0008, end); g.connect(ac.destination); return g;
    };
    const band = (f, q, gain, to) => { const b = ac.createBiquadFilter(), g = ac.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = gain; b.connect(g).connect(to); return b; };
    const roar = swell(1, 0.45, 3.1, len), src = ac.createBufferSource(); src.buffer = noise; src.loop = true;
    for (const [f, q, g] of [[480, 0.8, 0.5], [1050, 0.9, 0.55], [2400, 1.1, 0.2]]) src.connect(band(f, q, g, roar));
    src.start();
    const choir = swell(1, 0.3, 2.9, len - 0.1), mouth = [[760, 5, 1], [1180, 6, 0.7], [2650, 7, 0.25]].map(([f, q, g]) => band(f, q, g, choir));
    for (let i = 0; i < 46; i++) {
      const o = ac.createOscillator(), g = ac.createGain(), f = i % 3 ? 140 + rnd() * 110 : 250 + rnd() * 190, t = rnd() * 0.45, stop = 3.2 + rnd() * 1.7;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.85, t); o.frequency.linearRampToValueAtTime(f * 1.3, t + 0.35 + rnd() * 0.3); o.frequency.linearRampToValueAtTime(f * (0.85 + rnd() * 0.2), stop);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 + rnd() * 0.03, t + 0.15); g.gain.linearRampToValueAtTime(0.0001, stop);
      o.connect(g); for (const m of mouth) g.connect(m); o.start(t); o.stop(stop);
    }
    const claps = swell(1, 0.8, 3.2, len), sharp = band(1700, 0.8, 1, claps);
    for (let i = 0; i < 150; i++) {
      const s = ac.createBufferSource(), g = ac.createGain(), t = 0.3 + rnd() * 4.4; s.buffer = noise;
      g.gain.setValueAtTime(0.25 + rnd() * 0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      s.connect(g).connect(sharp); s.start(t, rnd() * 1.8, 0.06);
    }
    for (const t of [0.5, 1.5, 2.4]) {
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(1900, t); o.frequency.linearRampToValueAtTime(2700, t + 0.18); o.frequency.linearRampToValueAtTime(2100, t + 0.5);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.035, t + 0.06); g.gain.linearRampToValueAtTime(0.0001, t + 0.5); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.55);
    }
    const out = await ac.startRendering(), a = out.getChannelData(0); let top = 0;
    for (const v of a) top = Math.max(top, Math.abs(v));
    for (let i = 0; i < a.length; i++) a[i] *= 0.85 / top;
    return out;
  },

  // 내가 조종하는 휠체어: 속도에 따라 크기와 음높이가 바뀌고, 갑자기 멈추면 급정지 소리
  key: null, top: 0, brakeAt: 0,
  drive(p, key, live, dt) {
    if (!this.ac) return;
    const now = this.ac.currentTime, v = live && p ? Math.abs(p.v || 0) : 0, k = Math.min(1, v / R.VMAX);
    if (!this.motor && this.buf.move) {
      const s = this.ac.createBufferSource(), g = this.ac.createGain();
      s.buffer = this.buf.move; s.loop = true; [s.loopStart, s.loopEnd] = this.LOOP;
      g.gain.value = 0; s.connect(g).connect(this.out); s.start(0, this.LOOP[0]);
      this.motor = { s, g };
    }
    if (this.motor) {
      this.motor.g.gain.setTargetAtTime(cfg.sound && k > 0.04 ? this.MOVE_VOL * (0.25 + 0.75 * k) : 0, now, 0.06);
      this.motor.s.playbackRate.setTargetAtTime(0.75 + 0.4 * k, now, 0.08);
    }
    // 선수 전환이나 재배치, 회전킥으로 속도가 바뀐 것은 급정지가 아니다
    if (!live || key !== this.key || !p || p.kick) { this.key = p && p.kick ? null : key; this.top = 0; return; }
    this.top = Math.max(v, this.top - dt);   // 조금 전까지의 최고 속도
    if (this.top > R.VMAX * 0.7 && v < this.top - R.VMAX * 0.35 && now > this.brakeAt) {
      this.play('brake', this.BRAKE_VOL * Math.min(1, this.top / R.VMAX));
      this.brakeAt = now + 1; this.top = 0;
    }
  },
};
