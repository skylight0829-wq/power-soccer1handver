'use strict';
// 휠체어와 선수 n명을 부위·재질별로 한 번에 그린다 (인스턴싱). 경기 화면과 의상표가 함께 쓴다
async function makePlayers(scene, n) {
  const T = THREE, parts = [], mats = new Map(), bins = new Map();
  const bin = Uint8Array.from(atob(MODELS.player), c => c.charCodeAt(0));
  const root = (await new T.GLTFLoader().parseAsync(bin.buffer, '')).scene;
  root.updateMatrixWorld(true);
  // 재질 이름 → 의상(kits.js)의 색
  const DYE = { Team: 'chair', TeamShirt: 'shirt', TeamPlate: 'shirt', TeamSock: 'socks', TeamShorts: 'shorts', TeamTrim: 'trim', Number: 'number' };

  for (const node of root.getObjectByName('Player').children) {
    const kind = /^(Wheel|Caster)/.test(node.name) ? 'roll' : node.name === 'Head' ? 'head' : 'body';
    node.traverse(o => {
      if (!o.isMesh) return;
      const key = (kind === 'roll' ? node.name : kind) + '|' + o.material.name, g = o.geometry.clone();
      if (kind === 'body') g.applyMatrix4(node.matrix);
      if (!bins.has(key)) bins.set(key, { kind, at: node.position.clone(), mat: o.material, geos: [] });
      bins.get(key).geos.push(g);
    });
  }

  // 배번 1~4: 흰 숫자 그림에 의상의 배번 색을 입힌다
  const digit = d => {
    const c = document.createElement('canvas'), k = c.getContext('2d'); c.width = 128; c.height = 160;
    k.font = '900 200px "Arial Black", Arial, sans-serif'; k.textAlign = 'left'; k.textBaseline = 'alphabetic'; k.fillStyle = '#fff'; k.strokeStyle = '#fff'; k.lineJoin = 'round';
    const m = k.measureText(d), w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const sy = 148 / h, sx = Math.min(sy, 118 / w);
    k.setTransform(sx, 0, 0, sy, (128 - w * sx) / 2 + m.actualBoundingBoxLeft * sx, 6 + m.actualBoundingBoxAscent * sy); k.lineWidth = 6; k.fillText(d, 0, 0); k.strokeText(d, 0, 0);
    const t = new T.CanvasTexture(c); t.flipY = false; t.anisotropy = 8; return t;
  };
  const digits = [1, 2, 3, 4].map(d => digit(String(d)));

  // 상의 세로줄: 몸의 좌우 위치로 색을 번갈아 칠한다
  const stripe = new T.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  function striped(mat) {
    mat.onBeforeCompile = s => {
      s.vertexShader = 'attribute vec3 stripe; varying vec3 vStripe; varying float vSide;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vStripe = stripe; vSide = position.z;');
      s.fragmentShader = 'varying vec3 vStripe; varying float vSide;\n' + s.fragmentShader.replace('#include <color_fragment>',
        'diffuseColor.rgb *= mix(vColor.rgb, vStripe, smoothstep(-0.12, 0.12, cos(vSide * 72.0)));');
    };
    return mat;
  }
  const material = m => {
    if (!mats.has(m.name)) {
      const o = new T.MeshStandardMaterial({ color: DYE[m.name] ? '#ffffff' : m.color, roughness: m.roughness, metalness: 0 });
      mats.set(m.name, m.name === 'TeamShirt' ? striped(o) : o);
    }
    return mats.get(m.name);
  };
  for (const { kind, at, mat, geos } of bins.values()) {
    const geo = geos.length > 1 ? T.mergeGeometries(geos) : geos[0], num = mat.name === 'Number';
    if (mat.name === 'TeamShirt') geo.setAttribute('stripe', stripe);
    for (const d of num ? [1, 2, 3, 4] : [0]) {
      const m = d ? new T.MeshStandardMaterial({ map: digits[d - 1], alphaTest: 0.45, roughness: 0.6, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) : material(mat);
      const o = new T.InstancedMesh(geo, m, n);
      o.castShadow = !d; o.receiveShadow = kind === 'body'; o.frustumCulled = false; o.instanceMatrix.setUsage(T.DynamicDrawUsage);
      scene.add(o); parts.push({ o, kind, at, d, r: at.y, dye: DYE[mat.name] });
    }
  }
  // 바닥에 닿는 부분의 옅은 그늘
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const k = c.getContext('2d'), g = k.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(20,10,4,.75)'); g.addColorStop(0.55, 'rgba(20,10,4,.45)'); g.addColorStop(1, 'rgba(20,10,4,0)');
  k.fillStyle = g; k.fillRect(0, 0, 64, 64);
  const blobs = new T.InstancedMesh(new T.PlaneGeometry(1.5, 1.05).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }), n);
  blobs.position.y = 0.006; blobs.frustumCulled = false; scene.add(blobs);

  const A = new T.Matrix4(), B = new T.Matrix4(), C = new T.Matrix4(), ZERO = new T.Matrix4().makeScale(0, 0, 0), tint = new T.Color(), nums = [];
  return {
    // i번째 선수에게 의상(kit)과 배번을 입힌다
    dress(i, kit, num) {
      nums[i] = num;
      for (const { o, dye } of parts) if (dye) { o.setColorAt(i, tint.set(kit[dye])); o.instanceColor.needsUpdate = true; }
      tint.set(kit.stripe).toArray(stripe.array, i * 3); stripe.needsUpdate = true;
    },
    // s: { x, y, a 방향, go 굴러간 거리, turn 돈 각도, head 고개 }. null이면 숨긴다
    place(i, s) {
      if (s) A.makeRotationY(-s.a).setPosition(s.x, 0, s.y);
      for (const { o, kind, at, r, d } of parts) {
        if (!s || d && d !== nums[i]) { o.setMatrixAt(i, ZERO); continue; }
        if (kind === 'body') { o.setMatrixAt(i, A); continue; }
        if (kind === 'head') B.makeRotationY(-s.head); else B.makeRotationZ(-(s.go - s.turn * at.z) / r);
        o.setMatrixAt(i, C.multiplyMatrices(A, B.setPosition(at)));
      }
      blobs.setMatrixAt(i, s ? A : ZERO);
    },
    commit() { for (const { o } of parts) o.instanceMatrix.needsUpdate = true; blobs.instanceMatrix.needsUpdate = true; },
  };
}
