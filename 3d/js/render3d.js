'use strict';
// 3D 경기 화면. 게임 좌표 (x, y)는 3D의 (x, 0, z)이고 위쪽은 +Y다. 단위는 모두 m.
// render.js의 draw를 바꿔 끼운다. WebGL을 쓸 수 없는 기기에서는 원래의 2D 화면이 그대로 나온다
const draw2D = draw;
const Render3D = (() => {
  const T = THREE, M = 1.4, BALL_VIEW_R = 0.21, SIDE_PITCH = 40 * Math.PI / 180;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  let gl = null, scene, camera, sun, failed = false, ready = false;
  let quality = 0, slow = 0, frames = 0, lastT = 0, sizeKey = '', camKey = '', fit = null;
  const follow = { x: R.L / 2, z: CY, on: false };
  const motion = [];
  let fans = null;
  let players, ball, ballRing, zoneRing, farRing, userRings, path, areas;

  // ---------- 준비 ----------
  function init(cv) {
    const el = document.createElement('canvas'); el.id = 'gl';
    try { gl = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { failed = true; return; }
    cv.parentNode.insertBefore(el, cv); $('stage').classList.add('gl');
    gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
    scene = new T.Scene(); scene.background = new T.Color('#16233c');
    camera = new T.PerspectiveCamera(24, 1.7, 1, 200);
    scene.add(new T.HemisphereLight('#ffffff', '#b98d5c', 1.7));
    sun = new T.DirectionalLight('#fff4e2', 2.1);
    sun.position.set(R.L / 2 - 5, 22, CY + 9); sun.target.position.set(R.L / 2, 0, CY);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 12, bottom: -12, near: 5, far: 45 });
    scene.add(sun, sun.target);
    buildArena(); buildMarks(); buildBall();
    makePlayers(scene, R.TEAM * 2).then(o => { players = o; ready = true; }, e => { console.error(e); failed = true; });
  }

  const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
  const flat = geo => geo.rotateX(-Math.PI / 2);
  const paint = (color, opacity = 1) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide });

  function buildArena() {
    // 바닥: 2D판이 그리던 마룻바닥과 라인을 그대로 입힌다
    const s = Math.min(gl.capabilities.maxTextureSize, 2816) / (R.L + M * 2);
    const c = canvasOf(Math.round((R.L + M * 2) * s), Math.round((R.W + M * 2) * s)), k = c.getContext('2d');
    k.setTransform(s, 0, 0, s, M * s, M * s); paintCourt(k, M);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const floor = mesh(flat(new T.PlaneGeometry(R.L + M * 2, R.W + M * 2)), new T.MeshLambertMaterial({ map: tex }), R.L / 2, 0, CY);
    const out = mesh(flat(new T.PlaneGeometry(90, 60)), new T.MeshLambertMaterial({ color: '#2c4a68' }), R.L / 2, -0.02, CY);
    floor.receiveShadow = out.receiveShadow = true;

    // 골포스트: 쿠션을 감싼 기둥
    const post = new T.CylinderGeometry(0.14, 0.14, 1.5, 20), cap = new T.SphereGeometry(0.14, 20, 8, 0, 7, 0, Math.PI / 2);
    const orange = new T.MeshLambertMaterial({ color: '#ff7d14' }), base = new T.MeshLambertMaterial({ color: '#5b2a08' });
    for (const x of [0, R.L]) for (const side of [-1, 1]) {
      const z = CY + side * R.GOAL_W / 2;
      mesh(post, orange, x, 0.75, z).castShadow = true; mesh(cap, orange, x, 1.5, z);
      mesh(new T.CylinderGeometry(0.2, 0.22, 0.05, 20), base, x, 0.025, z);
    }

    // 건너편 광고판과 관중석 (카메라 쪽은 비워 둔다)
    const bw = 44, bc = canvasOf(2048, 40), b = bc.getContext('2d');
    b.fillStyle = '#123a86'; b.fillRect(0, 0, 2048, 40); b.font = 'bold 28px system-ui, sans-serif'; b.textBaseline = 'middle'; b.textAlign = 'center';
    for (let i = 0; i < 6; i++) { b.fillStyle = i % 2 ? '#ffffff' : '#d9f21c'; b.fillText(i % 2 ? '전동휠체어축구' : 'powersoccer', (i + 0.5) * 2048 / 6, 21); }
    const bt = new T.CanvasTexture(bc); bt.colorSpace = T.SRGBColorSpace; bt.anisotropy = 4;
    mesh(new T.PlaneGeometry(bw, 0.66), new T.MeshLambertMaterial({ map: bt }), R.L / 2, 0.36, -3.3);
    const stand = new T.MeshLambertMaterial({ color: '#33415c' }), seat = new T.BoxGeometry(0.46, 0.4, 0.42);
    const ROWS = 7, COLS = 90, seats = new T.InstancedMesh(seat, new T.MeshLambertMaterial(), ROWS * COLS), m = new T.Matrix4(), rnd = seeded(5), col = new T.Color();
    for (let r = 0; r < ROWS; r++) {
      const h = 0.5 + r * 0.45, z = -4.6 - r * 0.85;
      mesh(new T.BoxGeometry(60, h, 0.85), stand, R.L / 2, h / 2, z);
      for (let i = 0; i < COLS; i++) {
        m.makeTranslation(R.L / 2 + (i - (COLS - 1) / 2) * 0.62 + (Math.floor(i / 15) - 2.5) * 0.5, h + 0.2, z - 0.1);
        seats.setMatrixAt(r * COLS + i, m); seats.setColorAt(r * COLS + i, col.set(['#2f6fc4', '#2a63b2', '#3a7bd0'][Math.floor(rnd() * 3)]));
      }
    }
    seats.frustumCulled = false; scene.add(seats);
    buildCrowd(ROWS, COLS);
    mesh(new T.PlaneGeometry(90, 14), new T.MeshLambertMaterial({ color: '#223350' }), R.L / 2, 6, -11.2);
  }

  // 관중: 몸·머리·머리카락·다리·팔을 부위별로 한꺼번에 그린다
  function buildCrowd(ROWS, COLS) {
    const rnd = seeded(41), list = [];
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < COLS; i++) {
      const x = R.L / 2 + (i - (COLS - 1) / 2) * 0.62 + (Math.floor(i / 15) - 2.5) * 0.5;
      if (rnd() < 0.8) list.push({ ...Crowd.fan(rnd, x < R.L / 2 ? 0 : 1), x: x + (rnd() - 0.5) * 0.08, h: 0.5 + r * 0.45, z: -4.75 - r * 0.85, size: 0.92 + rnd() * 0.16, order: rnd() });
    }
    list.sort((a, b) => a.order - b.order);   // 느린 기기에서 수를 줄여도 고르게 남는다
    const part = (geo, n = 1) => { const o = new T.InstancedMesh(geo, new T.MeshLambertMaterial(), list.length * n); o.frustumCulled = false; scene.add(o); return o; };
    fans = { list, key: '', still: false,
      body: part(new T.CapsuleGeometry(0.17, 0.24, 3, 8).scale(1.12, 1, 0.8)), head: part(new T.SphereGeometry(0.125, 8, 6)),
      hair: part(new T.SphereGeometry(0.135, 8, 4, 0, 7, 0, 1.7).rotateX(-0.45)), legs: part(new T.BoxGeometry(1, 1, 1)),
      arms: part(new T.CapsuleGeometry(0.048, 0.4, 2, 5).translate(0, -0.22, 0), 2),
      flash: part(new T.OctahedronGeometry(0.16)) };
    fans.flash.material = new T.MeshBasicMaterial({ color: '#ffffff' }); fans.flash.count = 26;
  }
  const crowdM = new T.Matrix4(), crowdE = new T.Euler(), crowdQ = new T.Quaternion(), crowdP = V(0, 0, 0), crowdS = V(1, 1, 1);
  function placeCrowd(now) {
    const F = fans, show = cfg.crowd !== 'off', on = Crowd.active(now), key = COLORS.join() + quality;
    for (const k of ['body', 'head', 'hair', 'legs', 'arms']) F[k].visible = show;
    F.flash.visible = show && on && cfg.crowd === 'full';
    if (!show || F.still && !on && key === F.key) return;
    const n = quality >= 2 ? F.list.length >> 1 : F.list.length, c = new T.Color(), fresh = key !== F.key;
    const put = (o, i, x, y, z, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) => o.setMatrixAt(i, crowdM.compose(crowdP.set(x, y, z), crowdQ.setFromEuler(crowdE.set(rx, 0, rz)), crowdS.set(sx, sy, sz)));
    for (let i = 0; i < n; i++) {
      const f = F.list[i], p = Crowd.pose(f, now), u = p.up, k = f.size, y = f.h + 0.4 * (1 - u) + 0.78 * u * k + p.hop * 0.22, z = f.z + 0.3 * u, lean = p.sway * 0.05;
      put(F.body, i, f.x + lean, y + 0.29 * k, z, 0, 0, k);
      put(F.head, i, f.x + lean * 2, y + 0.72 * k, z + 0.02, 0, 0, k); put(F.hair, i, f.x + lean * 2, y + 0.735 * k, z + 0.01, 0, 0, k);
      const tall = 0.17 + u * 0.63; put(F.legs, i, f.x, f.h + 0.47 * (1 - u) + (tall / 2 + p.hop * 0.22) * u, f.z + 0.24 * (1 - u) + 0.3 * u, 0, 0, 0.3, tall, 0.48 - u * 0.28);
      for (const s of [0, 1]) { const d = s ? 1 : -1; put(F.arms, i * 2 + s, f.x + d * 0.21 * k + lean, y + 0.46 * k, z + 0.03, -0.75 * (1 - u) - 2.95 * u, d * (0.12 + 0.28 * u) + p.sway * 0.28, k); }
      if (fresh) {
        F.body.setColorAt(i, c.set(Crowd.shirtOf(f))); F.head.setColorAt(i, c.set(f.skin)); F.hair.setColorAt(i, c.set(f.hair)); F.legs.setColorAt(i, c.set(f.wave < 0.5 ? '#26314a' : '#4a4038'));
        for (const s of [0, 1]) F.arms.setColorAt(i * 2 + s, c.set(f.skin));
      }
    }
    if (F.flash.visible) for (let i = 0; i < 26; i++) {   // 관중석의 카메라 플래시
      const t = now / 1000 * 1.1 + i * 0.377, f = F.list[(Math.floor(t) * 37 + i * 61) % n], v = t % 1 < 0.13 ? Math.sin(t % 1 / 0.13 * Math.PI) : 0;
      put(F.flash, i, f.x, f.h + 1.55, f.z + 0.4, 0, 0, Math.max(0.001, v));
    }
    for (const k of ['body', 'head', 'hair', 'legs', 'arms', 'flash']) { const o = F[k]; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; if (k !== 'flash') o.count = k === 'arms' ? n * 2 : n; }
    F.key = key; F.still = !on;
  }

  // 점선 원: 반지름은 고정이라 한 번만 만든다
  function dashedRing(r, w = 0.09) {
    const n = Math.round(r * Math.PI * 2 / 0.55), g = [];
    for (let i = 0; i < n; i++) g.push(new T.RingGeometry(r - w / 2, r + w / 2, 4, 1, i / n * Math.PI * 2, 0.55 / n * Math.PI * 2));
    return flat(T.mergeGeometries(g));
  }
  function buildMarks() {
    const mark = (geo, mat, y, order) => { const o = mesh(geo, mat, 0, y, 0); o.renderOrder = order; o.visible = false; return o; };
    zoneRing = mark(dashedRing(R.ZONE), paint('#ffffff', 0.5), 0.012, 1);
    farRing = mark(dashedRing(R.FK_DIST), paint('#ffffff', 0.8), 0.012, 1);
    areas = [0, 1].map(() => mark(flat(new T.PlaneGeometry(R.AREA_D, R.AREA_W)), paint('#ff2a1f', 0.3), 0.008, 1));
    userRings = [['#ffe600'], ['#3cff8f']].map(([c]) => {
      const g = new T.Group(), a = new T.Mesh(flat(new T.CircleGeometry(0.86, 40)), paint(c, 0.24)), b = new T.Mesh(flat(new T.RingGeometry(0.84, 0.95, 48)), paint(c));
      a.renderOrder = 2; b.renderOrder = 3; g.add(a, b); g.position.y = 0.014; scene.add(g); return g;
    });
    // 공이 굴러갈 길: 점선 띠
    path = {};
    for (const [k, color, y, o] of [['dark', '#1a1206', 0.016, 4], ['line', BALL_COLOR, 0.018, 5]]) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(160 * 18), 3).setUsage(T.DynamicDrawUsage));
      path[k] = mark(g, paint(color, k === 'dark' ? 0.5 : 1), y, o); path[k].frustumCulled = false;
    }
  }
  function fillPath(k, pts, w) {
    const a = path[k].geometry.attributes.position, v = a.array; let n = 0;
    const quad = (p, q, h1, h2) => {
      const dx = q.x - p.x, dz = q.y - p.y, d = Math.hypot(dx, dz) || 1, nx = -dz / d, nz = dx / d;
      if (n + 18 > v.length) return;
      for (const [o, s, h] of [[p, 1, h1], [p, -1, h1], [q, 1, h2], [q, 1, h2], [p, -1, h1], [q, -1, h2]]) { v[n++] = o.x + nx * s * h; v[n++] = 0; v[n++] = o.y + nz * s * h; }
    };
    let on = true, left = 0.28;   // 0.28m 긋고 0.27m 띄운다
    for (let i = 1; i < pts.length; i++) {
      let p = pts[i - 1]; const q = pts[i];
      for (let d = dist(p, q); d > 1e-4;) {
        const s = Math.min(d, left), r = { x: p.x + (q.x - p.x) * s / d, y: p.y + (q.y - p.y) * s / d };
        if (on) quad(p, r, w, w);
        d -= s; left -= s; p = r;
        if (left < 1e-4) { on = !on; left = on ? 0.28 : 0.27; }
      }
    }
    const e = pts[pts.length - 1], f = pts[pts.length - 2], l = dist(e, f) || 1, ux = (e.x - f.x) / l, uy = (e.y - f.y) / l;
    quad({ x: e.x - ux * 0.1, y: e.y - uy * 0.1 }, { x: e.x + ux * 0.5, y: e.y + uy * 0.5 }, 0.2 + w, k === 'dark' ? 0.05 : 0);
    path[k].geometry.setDrawRange(0, n / 3); a.needsUpdate = true;
  }

  function buildBall() {
    const W = 512, H = 256, c = canvasOf(W, H), k = c.getContext('2d'), im = k.createImageData(W, H), d = im.data;
    const t = (1 + Math.sqrt(5)) / 2, n = Math.hypot(1, t), dirs = [];
    for (const a of [-1, 1]) for (const b of [-t, t]) dirs.push([0, a / n, b / n], [a / n, b / n, 0], [b / n, 0, a / n]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = (y + 0.5) / H * Math.PI, u = (x + 0.5) / W * Math.PI * 2, p = [-Math.cos(u) * Math.sin(v), Math.cos(v), Math.sin(u) * Math.sin(v)];
      const e = clamp((Math.max(...dirs.map(q => q[0] * p[0] + q[1] * p[1] + q[2] * p[2])) - 0.945) / 0.012, 0, 1);
      d.set([217 + (31 - 217) * e, 242 + (42 - 242) * e, 28 + (48 - 28) * e, 255], (y * W + x) * 4);
    }
    k.putImageData(im, 0, 0);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    ball = mesh(new T.SphereGeometry(BALL_VIEW_R, 32, 20), new T.MeshStandardMaterial({ map: tex, roughness: 0.35 }), 0, BALL_VIEW_R, 0); ball.castShadow = true;
    ballRing = mesh(flat(new T.RingGeometry(0.3, 0.37, 40)), paint('#ffffff', 0.8), 0, 0.02, 0); ballRing.renderOrder = 6;
  }

  // ---------- 매 프레임 ----------
  const q = new T.Quaternion(), axis = new T.Vector3();
  let colorKey = '', ballPos = null;
  function placePlayers(g, dt) {
    const key = g.teams.join() + g.colors.join() + g.players.map(p => p.role === 'GK' ? 1 : 0).join('');
    if (colorKey !== key) {
      colorKey = key;
      const kits = [0, 1].map(t => kitOf(g.teams[t], g.colors[t]));
      const keepers = keeperColors(g.colors).map((c, t) => keeperKit(g.teams[t], g.colors[t], c));
      g.players.forEach((p, i) => players.dress(i, (p.role === 'GK' ? keepers : kits)[p.team], p.num));
    }
    g.players.forEach((p, i) => {
      const s = motion[i] || (motion[i] = { x: p.x, y: p.y, a: p.a, go: 0, turn: 0, head: 0 });
      const dx = p.x - s.x, dy = p.y - s.y, da = angDiff(p.a, s.a);
      if (Math.hypot(dx, dy) < 1) { s.go += dx * Math.cos(p.a) + dy * Math.sin(p.a); s.turn += da; }   // 순간 이동은 바퀴를 굴리지 않는다
      Object.assign(s, { x: p.x, y: p.y, a: p.a });
      // 고개는 공을 따라 좌우 60도까지
      const want = clamp(angDiff(Math.atan2(g.ball.y - p.y, g.ball.x - p.x), p.a), -1.05, 1.05);
      s.head += (want - s.head) * (1 - Math.exp(-dt * 7));
      players.place(i, p.off ? null : s);
    });
    players.commit();
  }
  function placeBall(b, now) {
    if (ballPos) {
      const dx = b.x - ballPos.x, dy = b.y - ballPos.y, d = Math.hypot(dx, dy);
      if (d > 1e-5 && d < 2) ball.quaternion.premultiply(q.setFromAxisAngle(axis.set(dy / d, 0, -dx / d), d / BALL_VIEW_R));
    }
    ballPos = { x: b.x, y: b.y };
    ball.position.set(b.x, BALL_VIEW_R, b.y); ballRing.position.set(b.x, 0.02, b.y);
    const pulse = (Math.sin(now / 180) + 1) / 2;
    ballRing.scale.setScalar(1 + pulse * 0.3); ballRing.material.opacity = 0.9 - pulse * 0.5;
  }
  function placeMarks(g, showZone, view) {
    const b = g.ball, set = g.state === 'setpiece' && g.restart.type !== 'dropped';
    farRing.visible = set; zoneRing.visible = !set && showZone;
    farRing.position.set(b.x, 0.012, b.y); zoneRing.position.set(b.x, 0.012, b.y);
    const hot = Math.max(g.two[0], g.two[1]) / R.TWO_GRACE;
    zoneRing.material.color.set(hot > 0.05 ? '#ff2a1f' : '#ffffff'); zoneRing.material.opacity = hot > 0.05 ? 0.5 + hot * 0.5 : 0.45;
    areas.forEach((o, t) => {   // 골 에어리어에 같은 팀 3명이 들어가면 붉게
      o.visible = showZone && !!g.area && g.area[t] > 0;
      if (o.visible) o.position.set(Math.abs(ownGoalX(g, t) - R.AREA_D / 2), 0.008, CY);
    });
    userRings.forEach((o, k) => {
      const p = g.players.find(p => p.user && !p.off && (p.owner === view.k ? 0 : 1) === k);
      o.visible = !!p; if (p) { o.position.set(p.x, 0.014, p.y); o.scale.setScalar(1 + p.flash); }
    });
    let pts = null;
    if (g.state === 'play' && !g.corner && Math.hypot(b.vx, b.vy) >= 1) { pts = predictBall(b); if (pts.length < 2 || dist(b, pts[pts.length - 1]) < 0.8) pts = null; }
    path.dark.visible = path.line.visible = !!pts;
    if (pts) { pts = [{ x: b.x, y: b.y }, ...pts]; fillPath('dark', pts, 0.085); fillPath('line', pts, 0.045); }
  }

  // ---------- 카메라 ----------
  function aim(x, z, d, pitch) {
    camera.position.set(x, Math.sin(pitch) * d, z + Math.cos(pitch) * d);
    camera.up.set(0, pitch > 1.5 ? 0 : 1, pitch > 1.5 ? -1 : 0);
    camera.lookAt(x, 0, z); camera.updateMatrixWorld();
  }
  // 경기장 네 귀퉁이가 모두 들어오는 가장 가까운 거리를 찾는다
  function fitCourt(sky, aspect) {
    camera.fov = 24; camera.aspect = aspect; camera.updateProjectionMatrix();
    const pitch = sky ? Math.PI / 2 : SIDE_PITCH, e = sky ? M : 0.7;
    const pts = [[-e, 0, -e], [R.L + e, 0, -e], [-e, 0, R.W + e], [R.L + e, 0, R.W + e]];
    if (!sky) pts.push([0, 2.1, 0], [R.L, 2.1, 0]);   // 먼 쪽 선수의 이름표 자리
    let d = 50, z = CY;
    for (let i = 0; i < 40; i++) {
      aim(R.L / 2, z, d, pitch);
      const n = pts.map(p => V(...p).project(camera)), ys = n.map(p => p.y), top = Math.max(...ys), low = Math.min(...ys);
      z -= (top + low) / 2 * d * Math.tan(camera.fov * Math.PI / 360) / Math.sin(pitch);
      d *= 0.4 + 0.6 * Math.max(...n.map(p => Math.abs(p.x)), (top - low) / 2) / 0.985;
    }
    return { d, z, pitch };
  }
  function moveCamera(g, mode, aspect, dt) {
    const sky = mode === 'sky', key = (sky ? 'sky' : 'side') + aspect.toFixed(3);
    if (key !== camKey) { fit = fitCourt(sky, aspect); camKey = key; }
    if (g.replay) {   // 옆줄 가까이에서 낮게 공을 따라가며 골대를 함께 잡는다
      const x = clamp(g.ball.x * 0.72 + g.goalX * 0.28, 3.5, R.L - 3.5), z = clamp(g.ball.y, CY - 3, CY + 3), k = follow.replay ? 1 - Math.exp(-dt * 5) : 1;
      follow.replay = true; follow.on = false; follow.x += (x - follow.x) * k; follow.z += (z - follow.z) * k;
      return aim(follow.x, follow.z, 26 * Math.max(1, 1.5 / aspect), 24 * Math.PI / 180);
    }
    follow.replay = false;
    if (mode !== 'follow') { follow.on = false; return aim(R.L / 2, fit.z, fit.d, fit.pitch); }
    const x = clamp(g.ball.x, R.L * 0.25, R.L * 0.75), z = clamp(g.ball.y, CY - 3.2, CY + 3.2) - 0.4, k = follow.on ? 1 - Math.exp(-dt * 2.6) : 1;
    follow.on = true; follow.x += (x - follow.x) * k; follow.z += (z - follow.z) * k;
    aim(follow.x, follow.z, fit.d * 0.6, fit.pitch);
  }

  // 느린 기기에서는 해상도와 그림자를 차례로 낮춘다
  function watchSpeed(ms) {
    if (Render3D.lock || ms > 400 || quality >= 2) return;
    frames++; slow += ms;
    if (frames < 90) return;
    if (slow / frames > 27) { quality++; sizeKey = ''; if (quality === 2) { sun.castShadow = false; } }
    frames = slow = 0;
  }

  // ---------- 화면 위에 겹치는 글자와 게이지 ----------
  const pv = new T.Vector3();
  function overlay(ctx, cv, g, keyName, view, mode) {
    const s = Math.min(cv.width / (R.L + M * 2), cv.height / (R.W + M * 2)), sky = mode === 'sky', b = g.ball;
    const at = (x, y, h = 0) => { pv.set(x, h, y).project(camera); return [(pv.x + 1) / 2 * cv.width, (1 - pv.y) / 2 * cv.height]; };
    const origin = ([x, y], dy = 0) => ctx.setTransform(s, 0, 0, s, x, y + dy * s);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    if (g.replay) return;
    const strokeWorld = (pts, color, w) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.strokeStyle = color; ctx.lineWidth = w * s; ctx.beginPath();
      pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...at(...p))); ctx.stroke();
    };
    ctx.lineCap = ctx.lineJoin = 'round';
    const corner = cornerPath(g), flat3 = q => q.map(o => [...o, 0.03]);
    if (corner) drawCorner(corner, (q, c, w) => strokeWorld(flat3(q), c, w), (q, c) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); flat3(q).forEach((o, i) => ctx[i ? 'lineTo' : 'moveTo'](...at(...o))); ctx.closePath(); ctx.fillStyle = c; ctx.fill();
    });
    const list = g.players.filter(p => !p.off), mine = p => p.user && (view.duo || p.owner === view.k);
    for (const p of list) if (p.kick && p.kick.type === 'spin')   // 회전 궤적
      for (const a of [0, Math.PI]) strokeWorld(Array.from({ length: 9 }, (_, i) => { const t = p.a + a - 0.9 + i * 0.15; return [p.x + Math.cos(t) * 0.85, p.y + Math.sin(t) * 0.85, 0.25]; }), 'rgba(255,255,255,.7)', 0.1);
    for (const p of [...list].sort((a, c) => a.user - c.user || a.y - c.y)) {
      const self = p.user && p.owner === view.k;
      if (!cfg.tags) {   // 이름표 없이: 조종하는 선수만 머리 위에 화살표, 경고받은 선수는 노란 카드
        if (!p.user && !p.yellow) continue;
        origin(at(p.x, p.y, sky ? 0 : 1.3), sky ? -0.72 : -0.12);
        if (p.user) {
          ctx.beginPath(); ctx.moveTo(-0.34, -0.5); ctx.lineTo(0.34, -0.5); ctx.lineTo(0, 0); ctx.closePath();
          ctx.lineWidth = 0.16; ctx.strokeStyle = 'rgba(20,12,4,.85)'; ctx.stroke(); ctx.fillStyle = self ? '#ffe600' : '#3cff8f'; ctx.fill();
        }
        if (p.yellow) { ctx.fillStyle = '#ffd400'; ctx.fillRect(0.5, -0.5, 0.3, 0.44); }
        continue;
      }
      if (sky) { origin(at(p.x, p.y)); drawTag(ctx, p, view, self, b.x); }
      else { origin(at(p.x, p.y, 1.3), 0.72); drawTag(ctx, { ...p, y: CY }, view, self, b.x); }
    }
    for (const p of list) if (mine(p)) { origin(at(p.x, p.y, sky ? 0 : 0.1)); drawGauge(ctx, sky ? p : { ...p, y: CY }, b); }
    // 회전킥 거리 안이면 공이 나갈 방향을 안내
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const me of list.filter(mine)) if (!me.kick && dist(me, b) <= 1.35) {
      const bearing = Math.atan2(b.y - me.y, b.x - me.x), p2 = view.duo && me.owner === 1, auto = p2 ? 0 : autoSide(g, me);
      for (const [side, label] of p2 ? [[1, keyName('spinR', 1)], [-1, keyName('spinL', 1)]] : [[1, '1'], [-1, '5']]) {
        const a = bearing + side * Math.PI / 2, on = (r, t = a) => [b.x + Math.cos(t) * r, b.y + Math.sin(t) * r, 0.1];
        for (const [color, w] of [['rgba(20,12,4,.8)', 0.22], [side === auto ? '#ffe600' : '#fff', 0.1]]) {
          strokeWorld([on(0.4), on(1.5)], color, w); strokeWorld([on(1.12, a + 0.24), on(1.5), on(1.12, a - 0.24)], color, w);
          origin(at(...on(2))); ctx.font = 'bold 0.6px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = w; ctx.strokeStyle = ctx.fillStyle = color; ctx[w > 0.2 ? 'strokeText' : 'fillText'](label, 0, 0);
        }
      }
    }
    const rs = g.state === 'setpiece' ? g.restart : null;
    if (!rs || rs.taker === null) return;
    const kicker = g.players[rs.taker], myKick = mine(kicker), who = view.duo ? kicker.owner : 0;
    const text = (str, x, y, size, color) => {
      ctx.font = `bold ${size}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(0.12, size * 0.13); ctx.strokeStyle = 'rgba(20,12,4,.85)'; ctx.strokeText(str, x, y); ctx.fillStyle = color; ctx.fillText(str, x, y);
    };
    const spot = at(b.x, b.y); spot[0] = clamp(spot[0], 5.2 * s, cv.width - 5.2 * s);
    const dy = sky ? (spot[1] < 4 * s ? 2.2 : -2.4) : 2.5;   // 사이드뷰에서는 이름표를 가리지 않게 아래에
    if (myKick) { origin(spot); text(!who ? `${view.duo ? '1P: ' : ''}탭: 전진슛 · 두 번 탭: 회전슛` : `2P: ${keyName('fwd', who)} · ${keyName('spinL', who)} · ${keyName('spinR', who)}`, 0, dy, 0.6, '#ffe600'); }
    if (rs.left === undefined) return;
    const n = Math.max(1, Math.ceil(rs.left)), color = rs.left <= 1 ? '#ff3b30' : myKick ? '#ffe600' : '#fff';
    if (!myKick) { origin(at(b.x, b.y)); return text(n, 0, dy + Math.sign(dy) * 1.1, 1.3, color); }
    ctx.setTransform(s, 0, 0, s, cv.width / 2, cv.height / 2);
    text(n, 0, 0, 2.6, color); text(view.duo ? who + 1 + 'P 킥!' : '내 킥!', 0, -1.9, 0.7, color);
  }

  return {
    lock: false,
    get info() { return { quality, ready, failed, calls: gl && gl.info.render.calls, triangles: gl && gl.info.render.triangles }; },
    draw(ctx, cv, g, showZone, keyName, view) {
      if (!gl && !failed) init(cv);
      if (failed) { $('stage').classList.remove('gl'); return draw2D(ctx, cv, g, showZone, keyName, view); }
      const w = cv.clientWidth, h = cv.clientHeight, now = performance.now(), ms = now - lastT, dt = Math.min(0.1, ms / 1000);
      lastT = now;
      if (!ready || !w || !h) return;
      watchSpeed(ms);
      const key = [w, h, quality, devicePixelRatio].join();
      if (key !== sizeKey) { sizeKey = key; gl.setPixelRatio(Math.min(devicePixelRatio || 1, quality ? 1 : 2)); gl.setSize(w, h, false); }
      if (g.colors) COLORS = g.colors;
      placeCrowd(now); placePlayers(g, dt); placeBall(g.ball, now); placeMarks(g, showZone, view);
      moveCamera(g, cfg.camera, w / h, dt);
      gl.render(scene, camera);
      overlay(ctx, cv, g, keyName, view, cfg.camera);
    },
  };
})();
draw = Render3D.draw;
