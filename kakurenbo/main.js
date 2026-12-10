import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { startHeadTracking } from '../ehon/headtrack.js?v=11';

// ---------------------------------------------------------------
// のぞいて みつけて（試作）
// 画面はガラスの窓。そのおくに、実際の大きさ（cm）の小さな へやがある。
// へやは窓より大きいので、頭を動かすと、ふちの外や かげが見えてくる。
// ---------------------------------------------------------------

const UA = navigator.userAgent;
const IS_TABLET = /iPad/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (/Android/.test(UA) && !/Mobile/.test(UA));
let CM_PER_PX = IS_TABLET ? 0.0192 : 0.0160;
const EYE = new THREE.Vector3(0, 0, 33);   // ふだんの目の位置（画面の中心から cm）
const V3 = THREE.Vector3;
const DEG = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const canvas = $('view');

const state = {
  mode: null, strength: 1.3, flipX: false, flipY: false,
  rel: new V3(), relTarget: new V3(),
  raw: null, center: null, lastSeen: 0, tracker: null,
};

// ---------------- 3D の準備 ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2b2340');
const camera = new THREE.PerspectiveCamera();
const hemi = new THREE.HemisphereLight('#fffaf0', '#a58f7a', 1.25);
const lamp = new THREE.SpotLight('#fff1dc', 2.2, 0, 55 * DEG, .8, 0);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
lamp.shadow.bias = -0.0004; lamp.shadow.normalBias = 0.02;
lamp.shadow.camera.near = 1; lamp.shadow.camera.far = 80;
scene.add(hemi, lamp, lamp.target);

// ---------------- 大きさ ----------------
// s = 横向きのスマホ（約 13.5 × 6.2 cm）を 1 としたときの大きさ。へやの中は s 単位で考える
let D = {};
function computeDims() {
  const W = innerWidth * CM_PER_PX, H = innerHeight * CM_PER_PX;
  const s = Math.min(W / 13.5, H / 6.24);
  const fy = -H / 2 - .3 * s;          // ゆか（画面の下のふちより少し下）
  D = {
    W, H, s, fy,
    hw: W / 2 / s, hh: H / 2 / s,       // 画面の半分（s 単位）
    back: -15,                          // おくのかべ（s 単位、画面から）
    side: W / 2 / s + 4.5,              // 横のかべ
    ceil: 11,                           // 天井（ゆかから、s 単位）
    R: .7 * s,                          // まめっこの半径（cm）
  };
}
// s 単位 → cm（y はゆかから）
const P = (x, y, z) => new V3(x * D.s, D.fy + y * D.s, z * D.s);

// ---------------- 模様（キャンバスでかく） ----------------
function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  return t;
}
const rnd = (() => { let a = 7; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
const PAT = {
  stripes: (base, line) => (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.fillStyle = line; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 12, h);
    g.fillStyle = 'rgba(255,255,255,.5)';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(22 + (i % 2) * 32 + Math.floor(i / 2) * 64 % w, 30 + i * 40, 3, 0, 7); g.fill(); }
  },
  tiles: (base, line) => (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 3;
    for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  },
  wood: (base) => (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      g.fillStyle = `rgba(90,55,25,${.08 + rnd() * .1})`; g.fillRect(0, y, w, 32);
      g.fillStyle = 'rgba(70,40,20,.35)'; g.fillRect(0, y, w, 2);
      const off = rnd() * w; g.fillRect(off, y, 2, 32);
      for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(80,50,25,.12)'; g.fillRect(rnd() * w, y + 4 + rnd() * 24, 30 + rnd() * 60, 1.5); }
    }
  },
  grass: (g, w, h) => {
    g.fillStyle = '#7cc46a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.strokeStyle = rnd() < .5 ? 'rgba(60,140,60,.5)' : 'rgba(170,220,120,.5)'; g.lineWidth = 1.5;
      const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 4 - 2, y - 6 - rnd() * 6); g.stroke();
    }
  },
  sky: (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#8fd0ff'); gr.addColorStop(.75, '#d8f0ff'); gr.addColorStop(1, '#e8f7ff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.9)';
    for (const [cx, cy, r] of [[.2, .25, 30], [.62, .18, 38], [.85, .35, 26]]) {
      for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(cx * w + (k - 2) * r * .7, cy * h + Math.abs(k - 2) * 6, r * (1 - Math.abs(k - 2) * .18), 0, 7); g.fill(); }
    }
    g.fillStyle = '#9fd38a'; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * .78 - Math.sin(x / w * 7) * h * .05 - Math.sin(x / w * 3 + 1) * h * .04);
    g.lineTo(w, h); g.fill();
  },
  plain: (base) => (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * .03})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  },
};

// ---------------- へやをつくる部品 ----------------
let room = null;      // いまの へや（Group）
let occluders = [];   // かくす もの（タップや「見えているか」の判定につかう）
let mames = [];       // まめっこ

const mats = new Map();
const mat = (color, o = {}) => {
  const key = color + JSON.stringify(o);
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: .7, ...o }));
  return mats.get(key);
};
function add(mesh, occ = true) {
  mesh.castShadow = true; mesh.receiveShadow = true;
  room.add(mesh);
  if (occ) occluders.push(mesh);
  return mesh;
}
// 箱（s 単位：x0..x1, y0..y1（ゆかから）, z0..z1）
function box(x0, x1, y0, y1, z0, z1, m, r = .15, occ = true) {
  const s = D.s, w = (x1 - x0) * s, h = (y1 - y0) * s, d = (z1 - z0) * s;
  const geo = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r * s, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, typeof m === 'string' ? mat(m) : m);
  mesh.position.copy(P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  return add(mesh, occ);
}
function ball(x, y, z, r, m, sy = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r * D.s, 32, 20), typeof m === 'string' ? mat(m) : m);
  mesh.position.copy(P(x, y, z)); mesh.scale.y = sy;
  return add(mesh);
}
function cyl(x, y0, y1, z, r0, r1, m, seg = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1 * D.s, r0 * D.s, (y1 - y0) * D.s, seg), typeof m === 'string' ? mat(m) : m);
  mesh.position.copy(P(x, (y0 + y1) / 2, z));
  return add(mesh);
}
// へやの かべ・ゆか・天井
function shell({ wall, floor, ceil = PAT.plain('#fbf6ef'), back = wall, backRep }) {
  const { s, back: bz, side, ceil: cy } = D;
  const W = side * 2 * s, Dp = -bz * s + 2, Hh = cy * s;
  const plane = (w, h, tex, pos, rot, rep) => {
    const t = canvasTex(256, 256, tex, rep);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .9 }));
    m.position.copy(pos); m.rotation.set(...rot); m.receiveShadow = true; room.add(m); return m;
  };
  const zc = (bz * s + 2) / 2;
  plane(W, Dp, floor, new V3(0, D.fy, zc), [-Math.PI / 2, 0, 0], [W / 8, Dp / 8]);
  plane(W, Dp, ceil, new V3(0, D.fy + Hh, zc), [Math.PI / 2, 0, 0], [W / 10, Dp / 10]);
  plane(W, Hh, back, new V3(0, D.fy + Hh / 2, bz * s), [0, 0, 0], backRep || [W / 8, Hh / 8]);
  plane(Dp, Hh, wall, new V3(-side * s, D.fy + Hh / 2, zc), [0, Math.PI / 2, 0], [Dp / 8, Hh / 8]);
  plane(Dp, Hh, wall, new V3(side * s, D.fy + Hh / 2, zc), [0, -Math.PI / 2, 0], [Dp / 8, Hh / 8]);
  // はばき（かべの下のふち）
  box(-side, side, 0, .35, bz, bz + .12, '#ffffff', 0);
  box(-side, -side + .12, 0, .35, bz, 1, '#ffffff', 0);
  box(side - .12, side, 0, .35, bz, 1, '#ffffff', 0);
}

// ---------------- まめっこ ----------------
const MAME_COLORS = ['#ff9ec4', '#8fe0c0', '#ffd66b', '#8cc8ff', '#c7a6ff', '#ffb07a'];
function makeMame(color, top, x, y, z, turn = 0) {
  const r = D.R;
  const g = new THREE.Group();
  const bodyG = new THREE.Group(); g.add(bodyG);
  const body = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 26), new THREE.MeshStandardMaterial({ color, roughness: .5 }));
  body.scale.set(1, .9, .95); body.position.y = r * .9; body.castShadow = true; body.receiveShadow = true;
  bodyG.add(body);
  const dark = mat('#3a2a3a', { roughness: .25 }), white = mat('#ffffff', { roughness: .2 }), pink = mat('#ff7fa6', { roughness: .8, transparent: true, opacity: .55 });
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(r * .13, 16, 12), dark);
    e.position.set(sx * r * .33, r * 1.02, r * .82); e.scale.z = .6;
    const hl = new THREE.Mesh(new THREE.SphereGeometry(r * .045, 8, 6), white);
    hl.position.set(r * .04, r * .05, r * .08); e.add(hl);
    bodyG.add(e); eyes.push(e);
    const c = new THREE.Mesh(new THREE.SphereGeometry(r * .13, 12, 8), pink);
    c.position.set(sx * r * .58, r * .82, r * .72); c.scale.set(1, .6, .3); bodyG.add(c);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(r * .25, 12, 8), body.material);
    foot.position.set(sx * r * .4, r * .1, r * .35); foot.scale.set(1, .5, 1.2); foot.castShadow = true; g.add(foot);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(r * .09, r * .025, 6, 12, Math.PI), dark);
  mouth.position.set(0, r * .86, r * .86); mouth.rotation.z = Math.PI; bodyG.add(mouth);
  // あたまの かざり
  const deco = new THREE.Group(); deco.position.y = r * 1.72; bodyG.add(deco);
  const leaf = mat('#5fbf6a', { roughness: .6 });
  if (top === 'leaf') {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(r * .04, r * .05, r * .3, 6), leaf); st.position.y = r * .1; deco.add(st);
    const l = new THREE.Mesh(new THREE.SphereGeometry(r * .28, 12, 8), leaf); l.scale.set(1, .35, .6); l.position.set(r * .22, r * .26, 0); l.rotation.z = .5; deco.add(l);
  } else if (top === 'ears') {
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.ConeGeometry(r * .26, r * .5, 14), body.material);
      e.position.set(sx * r * .5, -r * .12, 0); e.rotation.z = -sx * .45; deco.add(e);
    }
  } else if (top === 'antenna') {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(r * .03, r * .03, r * .55, 6), dark); st.position.y = r * .2; deco.add(st);
    const b = new THREE.Mesh(new THREE.SphereGeometry(r * .13, 12, 8), mat('#ffe066', { emissive: '#ffcc33', emissiveIntensity: .5 })); b.position.y = r * .5; deco.add(b);
  } else if (top === 'bow') {
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r * .2, 12, 8), mat('#ff5c8a')); b.scale.set(1.2, .7, .5); b.position.set(sx * r * .2, -r * .05, r * .2); deco.add(b);
    }
  } else if (top === 'sprout') {
    for (const sx of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(r * .22, 12, 8), leaf); l.scale.set(1, .3, .55); l.position.set(sx * r * .2, r * .15, 0); l.rotation.z = sx * -.6; deco.add(l);
    }
  }
  for (const o of [...bodyG.children, ...deco.children]) if (o.isMesh) o.castShadow = true;
  g.position.copy(P(x, y, z));
  g.rotation.y = turn;
  room.add(g);
  const m = { g, bodyG, body, eyes, deco, color, found: false, foundT: 0, vis: 0, seed: rnd() * 10, hint: null, peek: 0 };
  body.userData.mame = m;
  mames.push(m);
  return m;
}

// ---------------- かくれ場所の型 ----------------
// どれも「ふつうに見ると かくれていて、ある向きに頭を動かすと見える」ように置く
// 配置のきまり：左右からのぞく線は、手前では x = ±3 あたりを通るので、まんなか手前には ひくい物だけ
const H = {
  // 手前まんなかの ひくい もの のうしろ → うえから のぞく
  up(xc, make, color, top) {
    make(xc - 1.8, xc + 1.8, -2.4, -.9);
    return Object.assign(makeMame(color, top, xc, 0, -12), { hint: 'up' });
  },
  // おくの たかい たな の上 → したから のぞく
  down(xc, make, color, top) {
    const y = make(xc);
    return Object.assign(makeMame(color, top, xc, y, D.back + 1.1), { hint: 'down' });
  },
  // 右はしの手前の もの のうしろ → 頭を左へ
  right(make, color, top) {
    make(D.hw - 2.4, D.side, -3.3, -.8);
    return Object.assign(makeMame(color, top, D.hw + .3, 0, -13, -.4), { hint: 'left' });
  },
  // 左はしの手前の もの のうしろ → 頭を右へ
  left(make, color, top) {
    make(-D.side, -D.hw + 2.4, -3.3, -.8);
    return Object.assign(makeMame(color, top, -D.hw - .3, 0, -13, .4), { hint: 'right' });
  },
  // 右よりの まるい もの のうしろ → よこから のぞく
  middle(xc, make, color, top, oz = -5, mz = -14) {
    make(xc, oz);
    const k = (EYE.z / D.s - mz) / (EYE.z / D.s - oz);
    return Object.assign(makeMame(color, top, xc * k, 0, mz), { hint: 'side' });
  },
};

// ---------------- へや ----------------
const ROOMS = [
  {
    name: 'こどもべや',
    build() {
      shell({ wall: PAT.stripes('#ffe3ec', '#ffd2e0'), floor: PAT.wood('#d9a066') });
      // かざり：まどの え
      box(-2.2, 2.2, 4.0, 7.0, D.back, D.back + .2, '#ffffff', .1, false);
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(4 * D.s, 2.6 * D.s), new THREE.MeshStandardMaterial({ map: canvasTex(256, 160, PAT.sky), roughness: 1 }));
      pic.position.copy(P(0, 5.5, D.back + .22)); room.add(pic);
      // ラグ
      const rug = new THREE.Mesh(new THREE.CircleGeometry(3.6 * D.s, 40), mat('#a8d8ff', { roughness: 1 }));
      rug.rotation.x = -Math.PI / 2; rug.position.copy(P(1.5, .02, -9)); rug.scale.y = .6; rug.receiveShadow = true; room.add(rug);
      H.up(-.4, (x0, x1, z0, z1) => {           // おもちゃばこ
        box(x0, x1, 0, 1.8, z0, z1, '#ffb347');
        box(x0 - .1, x1 + .1, 1.75, 1.95, z0 - .1, z1 + .1, '#ff8c42');
        ball(x0 + .6, 2.3, (z0 + z1) / 2, .35, '#7ec8ff');
      }, MAME_COLORS[0], 'ears');
      H.down(2.0, (xc) => {                          // たかい たな
        box(xc - 2.4, xc + 2.4, 7.8, 8.05, D.back, D.back + 2.0, '#c98b5a');
        box(xc - 2.0, xc - 1.7, 6.6, 7.8, D.back, D.back + .5, '#b07a4f', 0);
        box(xc + 1.7, xc + 2.0, 6.6, 7.8, D.back, D.back + .5, '#b07a4f', 0);
        box(xc + 1.0, xc + 1.6, 8.05, 9.6, D.back + .3, D.back + 1.6, '#7aa7e0', .08);
        return 8.05;
      }, MAME_COLORS[2], 'antenna');
      H.right((x0, x1, z0, z1) => {                  // たんす
        box(x0, x1, 0, 5.2, z0, z1, '#f2e6d0');
        for (let i = 0; i < 2; i++) box(x0 + .15, x0 + 2.2, .6 + i * 2.2, 2.4 + i * 2.2, z1 - .05, z1 + .1, '#e8d6b8', .1, false);
        cyl(x0 + 1.2, 5.2, 6.4, (z0 + z1) / 2, .5, .35, '#ffd1dc');
      }, MAME_COLORS[3], 'sprout');
      H.left((x0, x1, z0, z1) => {                   // カーテン
        box(x0, x1, 0, D.ceil, (z0 + z1) / 2 - .3, (z0 + z1) / 2 + .3, '#9ad0a0', .3);
      }, MAME_COLORS[4], 'bow');
      H.middle(2.3, (xc, z) => {                     // ボール
        const b = ball(xc, .95, z, .95, '#ff6b6b');
        const st = new THREE.Mesh(new THREE.TorusGeometry(.95 * D.s, .08 * D.s, 8, 40), mat('#ffffff'));
        st.position.copy(b.position); st.rotation.y = Math.PI / 2; room.add(st);
      }, MAME_COLORS[1], 'leaf');
    },
  },
  {
    name: 'だいどころ',
    build() {
      shell({ wall: PAT.tiles('#fff4c9', '#f0dfa0'), floor: PAT.tiles('#d9e6f2', '#b9c9d9') });
      // ながし台（おく）
      box(-6, 6, 0, 3.6, D.back, D.back + 2.6, '#ffffff');
      box(-6.1, 6.1, 3.6, 3.85, D.back, D.back + 2.8, '#8fb3c9');
      cyl(-3.5, 3.85, 4.5, D.back + 1.3, .9, .9, '#c0c6cc');
      cyl(3.2, 3.85, 4.7, D.back + 1.3, .8, .7, '#ff8f70');
      H.up(.2, (x0, x1, z0, z1) => {             // 手前の カウンター
        box(x0, x1, 0, 1.8, z0, z1, '#ffe08a');
        box(x0 - .15, x1 + .15, 1.75, 1.95, z0 - .15, z1 + .15, '#f4a259');
      }, MAME_COLORS[5], 'leaf');
      H.down(-2.2, (xc) => {                         // つり だな
        box(xc - 2.6, xc + 2.6, 7.8, 8.05, D.back, D.back + 2.1, '#ffffff');
        box(xc - 2.6, xc + 2.6, 9.4, 11, D.back, D.back + 2.1, '#ffffff');
        box(xc - 2.6, xc - 2.3, 8.05, 9.4, D.back, D.back + 2.1, '#ffffff', .05, false);
        cyl(xc - 1.6, 8.05, 8.9, D.back + 1, .35, .35, '#ffd166');
        return 8.05;
      }, MAME_COLORS[0], 'bow');
      H.right((x0, x1, z0, z1) => {                  // れいぞうこ
        box(x0, x1, 0, 10, z0, z1, '#e9f4fb', .35);
        box(x0 + .3, x0 + .55, 5.5, 8, z1, z1 + .25, '#9fb7c6', .1, false);
        box(x0 + .3, x0 + .55, 2.5, 4.0, z1, z1 + .25, '#9fb7c6', .1, false);
        box(x0 + .1, x1, 4.6, 4.7, z1 - .02, z1 + .03, '#c7d6df', 0, false);
      }, MAME_COLORS[1], 'ears');
      H.left((x0, x1, z0, z1) => {                   // しょっきだな
        box(x0, x1, 0, 9.6, z0, z1, '#c98b5a');
        for (let i = 0; i < 3; i++) box(x0, x1 + .05, 2.6 + i * 2.6, 2.8 + i * 2.6, z0, z1 + .15, '#b07a4f', .05, false);
      }, MAME_COLORS[3], 'antenna');
      H.middle(2.3, (xc, z) => {                    // おなべ
        cyl(xc, 0, 1.3, z, .62, .62, '#5aa9e6', 40);
        cyl(xc, 1.3, 1.42, z, .68, .68, '#4a8fc4', 40);
        ball(xc, 1.55, z, .14, '#2f5f87');
      }, MAME_COLORS[2], 'sprout', -3.5, -11.5);
    },
  },
  {
    name: 'おにわ',
    build() {
      shell({ wall: PAT.stripes('#cfeefc', '#bfe5f7'), floor: PAT.grass, ceil: PAT.plain('#bfe6ff'), back: PAT.sky, backRep: [1, 1] });
      // おくの 花だん
      for (let i = 0; i < 9; i++) {
        const x = -8 + i * 2;
        cyl(x, 0, 1.2, D.back + 1, .08, .08, '#4caf50', 6);
        ball(x, 1.35, D.back + 1, .35, ['#ff7aa2', '#ffd166', '#c792ea'][i % 3]);
      }
      H.up(-.3, (x0, x1, z0, z1) => {            // 木の さく
        for (let x = x0; x < x1 - .1; x += .62) box(x, x + .58, 0, 1.95, (z0 + z1) / 2 - .15, (z0 + z1) / 2 + .15, '#f5deb3', .12);
        box(x0, x1, 1.2, 1.5, (z0 + z1) / 2 + .15, (z0 + z1) / 2 + .35, '#e8c99b', .05);
        box(x0, x1, .4, .7, (z0 + z1) / 2 + .15, (z0 + z1) / 2 + .35, '#e8c99b', .05);
      }, MAME_COLORS[4], 'leaf');
      H.down(1.8, (xc) => {                          // 木の えだ
        cyl(xc + 4.5, 0, 11, D.back + 1.5, .7, .55, '#9c6b3f', 12);
        box(xc - 2.4, xc + 4.6, 7.8, 8.05, D.back + .2, D.back + 2.2, '#9c6b3f', .12);
        ball(xc + 3.5, 10.2, D.back + 1.6, 2.6, '#5fbf6a', .8);
        ball(xc - .5, 10.6, D.back + 1.4, 2.2, '#6fcf7a', .7);
        return 8.05;
      }, MAME_COLORS[5], 'antenna');
      H.right((x0, x1, z0, z1) => {                  // 小屋
        box(x0, x1, 0, 8, z0, z1, '#ff9e80', .2);
        box(x0 - .3, x1, 8, 8.6, z0 - .4, z1 + .4, '#8d6e63', .1);
        box(x0 + .5, x0 + 2.0, 0, 4.2, z1, z1 + .12, '#795548', .08, false);
      }, MAME_COLORS[2], 'ears');
      H.left((x0, x1, z0, z1) => {                   // しげみ
        for (let k = 0; k < 4; k++) ball(x1 - .8 - k * 1.3, 2.9 + (k % 2) * .5, (z0 + z1) / 2, .95, k % 2 ? '#5fbf6a' : '#4fae5c');
        box(x0, x1 - .1, 0, 3.0, z0 + .2, z1 - .2, '#4fae5c', .6);
      }, MAME_COLORS[0], 'sprout');
      H.middle(2.3, (xc, z) => {                     // 石
        ball(xc, .85, z, 1.0, '#b0b7bf', .85);
        ball(xc + .8, .4, z + .5, .45, '#9aa3ac', .8);
      }, MAME_COLORS[3], 'bow');
    },
  },
];

let roomIndex = 0, roomStart = 0, lastFound = 0, cleared = false;
function buildRoom(i) {
  if (room) { scene.remove(room); room.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  mats.forEach((m) => m.dispose()); mats.clear();
  room = new THREE.Group(); occluders = []; mames = [];
  computeDims();
  ROOMS[i].build();
  scene.add(room);
  // あかり：へやの手前の天井ちかくから
  lamp.position.copy(P(-3, D.ceil - .3, 2));
  lamp.target.position.copy(P(.5, 0, -9));
  $('roomName').textContent = `${i + 1}. ${ROOMS[i].name}`;
  $('dots').innerHTML = mames.map(() => '<span class="dot"></span>').join('');
  roomStart = performance.now(); lastFound = roomStart; cleared = false;
  hideHint();
}

// ---------------- 窓のカメラ ----------------
function updateCamera() {
  const { W, H: Hh } = D;
  const ex = EYE.x + state.rel.x, ey = EYE.y + state.rel.y, ez = Math.min(Math.max(EYE.z + state.rel.z, 12), 90);
  const near = .5, far = 400, k = near / ez;
  camera.position.set(ex, ey, ez);
  camera.rotation.set(0, 0, 0);
  camera.updateMatrixWorld();
  camera.projectionMatrix.makePerspective((-W / 2 - ex) * k, (W / 2 - ex) * k, (Hh / 2 - ey) * k, (-Hh / 2 - ey) * k, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// ---------------- 見えているか ----------------
// 目から まめっこの体の いくつかの点へ線をのばし、じゃまな ものに当たらず、窓の中に入っている点の割合
const ray = new THREE.Raycaster();
const tmp = new V3(), dir = new V3(), ndc = new V3();
const SAMPLES = [[0, 0], [.75, 0], [-.75, 0], [0, .75], [0, -.6], [.5, .5], [-.5, .5], [.5, -.45], [-.5, -.45]];
function visibility(m) {
  const c = m.body.getWorldPosition(new V3());
  const eye = camera.position;
  const toEye = eye.clone().sub(c).normalize();
  const right = new V3(0, 1, 0).cross(toEye).normalize(), up = toEye.clone().cross(right).normalize();
  let ok = 0;
  for (const [a, b] of SAMPLES) {
    tmp.copy(c).addScaledVector(right, a * D.R).addScaledVector(up, b * D.R * .9).addScaledVector(toEye, D.R * .5);
    ndc.copy(tmp).project(camera);
    if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) continue;
    dir.copy(tmp).sub(eye); const dist = dir.length(); dir.normalize();
    ray.set(eye, dir); ray.far = dist - D.R * .05;
    if (ray.intersectObjects(occluders, false).length === 0) ok++;
  }
  return ok / SAMPLES.length;
}

// ---------------- タップで みつける ----------------
function tryFind(clientX, clientY) {
  if (!room || cleared) return;
  const v = new THREE.Vector2(clientX / innerWidth * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(v, camera); ray.far = Infinity;
  const bodies = mames.filter((m) => !m.found).map((m) => m.body);
  const hit = ray.intersectObjects([...occluders, ...bodies], false)[0];
  let m = hit && hit.object.userData.mame;
  // ちょっと はずれても、近くに見えている まめっこが いれば それにする
  if (!m) {
    let best = null, bd = .09;
    for (const mm of mames) {
      if (mm.found || mm.vis < .45) continue;
      const p = mm.body.getWorldPosition(new V3()).project(camera);
      const d = Math.hypot(p.x - v.x, (p.y - v.y) * innerHeight / innerWidth);
      if (d < bd) { bd = d; best = mm; }
    }
    m = best;
  }
  if (!m) return;
  if (m.vis < .45) { m.peek = 1; showHint('おしい！ もうすこし のぞいてみて'); return; }
  found(m);
}
function found(m) {
  m.found = true; m.foundT = performance.now(); lastFound = m.foundT;
  burst(m.body.getWorldPosition(new V3()), m.color);
  const dots = $('dots').children, idx = mames.indexOf(m);
  dots[idx].classList.add('got'); dots[idx].style.background = m.color;
  const left = mames.filter((x) => !x.found).length;
  showHint(left ? `みつけた！ あと ${left}ひき` : 'ぜんぶ みつけた！');
  if (!left) {
    cleared = true;
    const sec = Math.round((performance.now() - roomStart) / 1000);
    setTimeout(() => {
      const last = roomIndex === ROOMS.length - 1;
      $('clearTitle').textContent = last ? 'ぜんぶの へや クリア！' : 'ぜんぶ みつけた！';
      $('clearText').textContent = `${ROOMS[roomIndex].name}：${sec >= 60 ? `${Math.floor(sec / 60)}ふん ` : ""}${sec % 60}びょう で みつけたよ`;
      $('nextRoom').textContent = last ? 'さいしょの へやから' : 'つぎの へや';
      $('clear').classList.add('show');
    }, 1600);
  }
}

// きらきら
const sparks = [];
function burst(pos, color) {
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(D.R * (.12 + rnd() * .1)), new THREE.MeshBasicMaterial({ color: i % 3 ? '#fff3a0' : color, transparent: true }));
    m.position.copy(pos);
    const a = rnd() * Math.PI * 2, b = rnd() * .9 + .3;
    m.userData.v = new V3(Math.cos(a) * b, .9 + rnd() * .8, Math.sin(a) * b * .6).multiplyScalar(D.R * 4);
    m.userData.t = 0;
    scene.add(m); sparks.push(m);
  }
}

// ---------------- ヒント ----------------
const HINT = {
  up: ['うえから のぞいて みて', '⬆', 'top'],
  down: ['したから のぞいて みて', '⬇', 'bottom'],
  left: ['あたまを ひだりに うごかして みて', '⬅', 'left'],
  right: ['あたまを みぎに うごかして みて', '➡', 'right'],
  side: ['よこや うえから のぞいて みて', '⬅ ⬆ ➡', 'bottom'],
};
let hintTimer = 0, arrowShown = false;
function showHint(text, ms = 3500) {
  const el = $('hint'); el.textContent = text; el.style.opacity = 1;
  clearTimeout(hintTimer); hintTimer = setTimeout(() => { el.style.opacity = 0; }, ms);
}
function hideHint() { $('hint').style.opacity = 0; $('arrow').style.opacity = 0; arrowShown = false; }
function updateHelp(now) {
  if (cleared || !state.mode) return;
  if (now - lastFound > 22000 && !arrowShown) {
    const m = mames.find((x) => !x.found);
    if (!m) return;
    const [text, arrow, where] = HINT[m.hint];
    showHint(`ヒント：${text}`, 6000);
    const a = $('arrow'); a.textContent = arrow;
    a.style.left = where === 'left' ? '14px' : where === 'right' ? '' : '50%';
    a.style.right = where === 'right' ? '14px' : '';
    a.style.top = where === 'top' ? '50px' : where === 'bottom' ? '' : '45%';
    a.style.bottom = where === 'bottom' ? '46px' : '';
    a.style.transform = (where === 'top' || where === 'bottom') ? 'translateX(-50%)' : '';
    a.style.opacity = 1; arrowShown = true;
    setTimeout(() => { a.style.opacity = 0; }, 6000);
    lastFound = now - 8000;   // つぎの ヒントは 14 秒後
    setTimeout(() => { arrowShown = false; }, 6500);
  }
}

// ---------------- 動き ----------------
const clock = new THREE.Clock();
let frame = 0;
function animate() {
  const dt = Math.min(clock.getDelta(), .1), t = clock.elapsedTime, now = performance.now();
  const fresh = now - state.lastSeen;
  if (state.mode === 'camera' && fresh > 1200) state.relTarget.set(0, 0, 0);
  if (state.mode === 'camera' && fresh < 300) state.rel.copy(predictedEye());
  else state.rel.lerp(state.relTarget, 1 - Math.exp(-dt * 12));
  updateCamera();
  frame++;
  for (const m of mames) {
    if (!m.found && frame % 3 === mames.indexOf(m) % 3) m.vis = visibility(m);
    const ph = t * 2.2 + m.seed;
    if (m.found) {
      const s = (now - m.foundT) / 1000;
      const j = s < .8 ? Math.sin(s / .8 * Math.PI) : 0;
      m.bodyG.position.y = j * D.R * 2.2;
      m.g.rotation.y += s < .8 ? dt * 9 : 0;
      if (s >= .8) m.g.rotation.y += (0 - m.g.rotation.y) * Math.min(1, dt * 6);
      m.bodyG.scale.set(1, 1 + Math.sin(ph * 2) * .05, 1);
    } else {
      m.bodyG.scale.set(1 + Math.sin(ph) * .025, 1 - Math.sin(ph) * .035, 1);
      m.deco.rotation.z = Math.sin(ph * 1.7) * .2;
      // のぞかれると、目が まんまるに
      const surprise = m.vis > .4 ? 1 : 0;
      m.peek = Math.max(0, m.peek - dt * 1.5);
      const blink = (Math.sin(t * 1.3 + m.seed * 3) > .985) ? .15 : 1;
      for (const e of m.eyes) { const k = 1 + surprise * .35 + m.peek * .3; e.scale.set(k, k * blink, .6); }
      m.bodyG.position.y = m.peek * Math.abs(Math.sin(t * 20)) * D.R * .3;
    }
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i]; p.userData.t += dt;
    p.userData.v.y -= D.R * 9 * dt;
    p.position.addScaledVector(p.userData.v, dt); p.rotation.x += dt * 6; p.rotation.y += dt * 5;
    p.material.opacity = Math.max(0, 1 - p.userData.t / 1.1);
    if (p.userData.t > 1.1) { scene.remove(p); p.geometry.dispose(); p.material.dispose(); sparks.splice(i, 1); }
  }
  updateHelp(now);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

// ---------------- タップ・指 ----------------
let down = null;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (ev) => {
  if (!down || !state.mode) { down = null; return; }
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
  down = null;
  if (moved < 14) tryFind(ev.clientX, ev.clientY);
  if (state.mode === 'drag' && ev.pointerType !== 'mouse') state.relTarget.set(0, 0, 0);
});
function setupDrag() {
  state.mode = 'drag';
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' && ev.buttons === 0) return;
    const nx = ev.clientX / innerWidth - .5, ny = ev.clientY / innerHeight - .5;
    state.relTarget.set(-nx * 22 * state.strength, ny * 14 * state.strength, 0);
  });
  showHint('指でなぞると のぞく向きが かわるよ。見えたら タップ！', 5000);
}

// ---------------- 顔の追跡（えほんと同じしくみ） ----------------
function oneEuro(minCutoff, beta) {
  let x = null, dx = 0, tPrev = 0;
  const alpha = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
  return (v, t) => {
    if (x === null) { x = v; tPrev = t; return v; }
    const dt = Math.max((t - tPrev) / 1000, 1e-3); tPrev = t;
    dx += alpha(1, dt) * ((v - x) / dt - dx);
    x += alpha(minCutoff + beta * Math.abs(dx), dt) * (v - x);
    return x;
  };
}
let eyeFilter;
const resetFilter = () => { eyeFilter = { x: oneEuro(1.5, .25), y: oneEuro(1.5, .25), z: oneEuro(.6, .05) }; };
resetFilter();
// 距離あわせの倍率は えほんと共通（同じ端末なら1回でよい）
let camScale = +(localStorage.getItem('ehon.camScale') || 1) || 1;
const track = { x: 0, y: 0, z: EYE.z, vx: 0, vy: 0, t: 0 };
const rawZs = [];
function onEyeSample(eye) {
  if (!eye) return;
  let { x, y, z } = eye;
  rawZs.push(z); if (rawZs.length > 15) rawZs.shift();
  x *= camScale; y *= camScale; z *= camScale;
  if (state.flipX) x = -x;
  if (state.flipY) y = -y;
  const t = eye.t || performance.now();
  x = eyeFilter.x(x, t); y = eyeFilter.y(y, t); z = eyeFilter.z(z, t);
  if (track.t && t > track.t && t - track.t < 200) {
    const dts = (t - track.t) / 1000, cap = (v) => Math.max(-80, Math.min(80, v));
    track.vx += .5 * (cap((x - track.x) / dts) - track.vx);
    track.vy += .5 * (cap((y - track.y) / dts) - track.vy);
  } else { track.vx = track.vy = 0; }
  Object.assign(track, { x, y, z, t });
  state.raw = { x, y, z };
  if (!state.center) state.center = { x, y, z };
  state.lastSeen = performance.now();
}
function predictedEye() {
  const lead = Math.max(0, Math.min(120, performance.now() + 20 - track.t)) / 1000;
  const s = state.strength, c = state.center || track;
  return new V3((track.x + track.vx * lead - c.x) * s, (track.y + track.vy * lead - c.y) * s, (track.z - EYE.z));
}
function calibrate() {
  if (rawZs.length < 5 || performance.now() - state.lastSeen > 500) { showHint('顔が見えていません。画面の正面から見てね'); return false; }
  const zs = [...rawZs].sort((a, b) => a - b), mid = zs[zs.length >> 1];
  camScale = Math.min(2.5, Math.max(.4, 30 / mid));
  localStorage.setItem('ehon.camScale', String(camScale));
  resetFilter(); track.t = 0; state.center = null;
  showHint(`あわせました（倍率 ${camScale.toFixed(2)}）。この位置が「正面」です`);
  return true;
}
async function setupCamera() {
  try {
    state.tracker = await startHeadTracking({ video: $('preview'), onStatus: showStatus, onEye: onEyeSample });
  } catch (err) {
    console.warn(err);
    showStatus('', '');
    showHint('カメラが使えなかったので、指でなぞるモードにしました');
    setupDrag();
    return;
  }
  state.mode = 'camera';
  $('recenter').style.display = 'block';
  $('calibOpen').style.display = 'block';
  if (!localStorage.getItem('ehon.camScale')) setTimeout(() => $('calib').classList.add('show'), 1500);
  else showHint('頭を うごかして のぞいてみよう。見えたら タップ！', 5000);
}
function showStatus(kind, text) {
  const el = $('status'); el.style.display = text ? 'block' : 'none'; el.className = kind; $('statusText').textContent = text;
}

// ---------------- 全画面 ----------------
const isIPhone = /iPhone|iPod/.test(UA);
const canFullscreen = !isIPhone && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
async function enterFullscreen() {
  const el = document.documentElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    await screen.orientation?.lock?.('landscape').catch(() => {});
  } catch (e) { /* できない端末もある */ }
}
$('full').addEventListener('click', () => {
  if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else if (canFullscreen) enterFullscreen();
  else showHint(isIPhone ? '共有ボタン →「ホーム画面に追加」で、バーなしで あそべます' : '全画面にできませんでした', 5000);
});

// ---------------- はじめる ----------------
function begin(kind) {
  if (canFullscreen) enterFullscreen();
  $('intro').classList.remove('show');
  $('hud').style.display = 'flex';
  $('gear').style.display = 'block';
  $('full').style.display = 'block';
  roomStart = lastFound = performance.now();
  if (kind === 'camera') setupCamera(); else setupDrag();
}
$('startCam').addEventListener('click', () => begin('camera'));
$('startDrag').addEventListener('click', () => begin('drag'));
$('nextRoom').addEventListener('click', () => { $('clear').classList.remove('show'); roomIndex = (roomIndex + 1) % ROOMS.length; buildRoom(roomIndex); });
$('againRoom').addEventListener('click', () => { $('clear').classList.remove('show'); buildRoom(roomIndex); });
$('skipRoom').addEventListener('click', () => { $('panel').classList.remove('open'); roomIndex = (roomIndex + 1) % ROOMS.length; buildRoom(roomIndex); });
$('gear').addEventListener('click', () => { $('panel').classList.toggle('open'); updateDebug(); });
$('recenter').addEventListener('click', () => { if (state.raw) { state.center = { ...state.raw }; showHint('いまの位置を「正面」にしました'); } });
$('strength').addEventListener('input', (e) => { state.strength = +e.target.value; });
$('showPreview').addEventListener('change', (e) => $('preview').classList.toggle('show', e.target.checked));
$('flipX').addEventListener('change', (e) => { state.flipX = e.target.checked; state.center = null; resetFilter(); track.t = 0; });
$('flipY').addEventListener('change', (e) => { state.flipY = e.target.checked; state.center = null; resetFilter(); track.t = 0; });
$('calibOpen').addEventListener('click', () => { $('panel').classList.remove('open'); $('calib').classList.add('show'); });
$('calibGo').addEventListener('click', () => { if (calibrate()) $('calib').classList.remove('show'); });
$('calibNo').addEventListener('click', () => { $('calib').classList.remove('show'); showHint('頭を うごかして のぞいてみよう。見えたら タップ！', 5000); });
const syncWidth = () => { const w = (innerWidth * CM_PER_PX).toFixed(1); $('screenW').value = w; $('screenWVal').textContent = w; };
$('screenW').addEventListener('input', (e) => { CM_PER_PX = +e.target.value / innerWidth; $('screenWVal').textContent = (+e.target.value).toFixed(1); });
$('screenW').addEventListener('change', () => buildRoom(roomIndex));
function updateDebug() {
  const r = state.rel;
  $('debug').textContent =
    `mode: ${state.mode}  追跡: ${state.tracker ? state.tracker.fps : 0} fps\n` +
    `目のずれ: x ${r.x.toFixed(1)} / y ${r.y.toFixed(1)} / z ${r.z.toFixed(1)} cm\n` +
    `画面: ${D.W.toFixed(1)} × ${D.H.toFixed(1)} cm  距離あわせ: ${camScale.toFixed(2)}`;
}
setInterval(() => { if ($('panel').classList.contains('open')) updateDebug(); }, 500);

function checkOrientation() { $('rotate').classList.toggle('show', innerHeight > innerWidth && !state.rotateOk); }
$('rotateOk').addEventListener('click', () => { state.rotateOk = true; checkOrientation(); });
function onResize() {
  renderer.setSize(innerWidth, innerHeight, false);
  const keep = mames.map((m) => m.found);
  buildRoom(roomIndex);
  keep.forEach((f, i) => { if (f && mames[i]) { mames[i].found = true; mames[i].foundT = 0; $('dots').children[i].classList.add('got'); $('dots').children[i].style.background = mames[i].color; } });
  syncWidth(); checkOrientation();
}
let resizeTimer = 0;
addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(onResize, 150); });

renderer.setSize(innerWidth, innerHeight, false);
buildRoom(0);
syncWidth(); checkOrientation();
animate();

// 試験用
window.__kk = {
  state, get mames() { return mames; },
  room: (i) => { roomIndex = i; buildRoom(i); },
  setRel: (x, y, z = 0) => { state.relTarget.set(x, y, z); state.rel.set(x, y, z); updateCamera(); },
  vis: () => mames.map((m) => +visibility(m).toFixed(2)),
  find: (i) => found(mames[i]),
  screenPos: (i) => { const p = mames[i].body.getWorldPosition(new V3()).project(camera); return [(p.x + 1) / 2 * innerWidth, (1 - p.y) / 2 * innerHeight]; },
};
