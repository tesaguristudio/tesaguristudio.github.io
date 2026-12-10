import * as THREE from 'three';
import { ART, SCENES, drawCover, drawPage, drawDesk, TEXT_AREA } from './story.js?v=11';
import { startHeadTracking } from './headtrack.js?v=11';

// 画面1ピクセル（CSS）が実際に何センチくらいか。スマホ・タブレットのおおよその値（設定で直せる）
const IS_TABLET = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
  (/Android/.test(navigator.userAgent) && !/Mobile/.test(navigator.userAgent));
let CM_PER_PX = IS_TABLET ? 0.0192 : 0.0160;
// すべて実際の長さ（cm）で考える。画面がガラスの窓で、そのすぐ奥に机と本がある。
// 目の位置は画面の中心から測る（x 右、y 上、z 手前）。顔が見えないときは、画面の正面 33cm から見ているとする
const EYE = new THREE.Vector3(0, 0, 33);
// スマホを持つ傾き（画面がどれだけ上を向いているか）。センサーが使えないときは 45°
const DEFAULT_TILT = 45 * Math.PI / 180;
const OPEN_SEC = 1.8, FLIP_SEC = 1.5, CLOSE_SEC = 1.8;
let SPEED = 1;   // 試験用（大きくすると、ゆっくりになる）

// V 折りの角度。のりしろの線は、のど（とじ目）から DELTA の角度で外へ。
// 板の折り目とのりしろの線の角度が GAMMA。GAMMA が 90° より小さいほど、ひらいたとき後ろへたおれる
const DEG = Math.PI / 180;
const DELTA = 80 * DEG, GAMMA = 86 * DEG;

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeInOut = (k) => k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
const V3 = THREE.Vector3;

const state = {
  mode: null, strength: 1, flipX: false, flipY: false,
  rel: new V3(),      // ふだんの位置からのずれ（なめらかにしたもの）
  relTarget: new V3(),
  raw: null, center: null, lastSeen: 0, tracker: null,
};

// ---------------- 3D の準備 ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1f150e');
// 机の世界。実際の重力にあわせて傾ける（スマホを傾けても、机は水平のまま）
const world = new THREE.Group();
scene.add(world);
const camera = new THREE.PerspectiveCamera();

// 部屋のあかり（やわらかい）と、机のライト（影をつくる）
const hemi = new THREE.HemisphereLight('#fff2df', '#4a3424', 1.1);
const lamp = new THREE.SpotLight('#ffe9cc', 3.2, 0, 32 * DEG, .75, 0);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
lamp.shadow.bias = -0.0003;
lamp.shadow.normalBias = 0.03;
lamp.shadow.camera.near = 5; lamp.shadow.camera.far = 120;
scene.add(hemi); world.add(lamp, lamp.target);

// 紙のざらざら
const paperNoise = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 205 + Math.random() * 50;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
})();
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function paper(g, w, h, alpha = .22) {
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = alpha;
  g.fillStyle = g.createPattern(paperNoise, 'repeat'); g.fillRect(0, 0, w, h); g.restore();
}

// ---------------- 大きさ ----------------
// 本の中の座標（cm）：x = 右、y = 奥（とじ目にそって）、z = ページから上。ページは z = 0。
// 机の上では、この本をねかせておく。
let D = {};
function computeDims() {
  const W = window.innerWidth * CM_PER_PX, H = window.innerHeight * CM_PER_PX;
  // 本の中心は、画面のガラスから DEPTH cm 奥。そこで窓いっぱいに少しゆとりがある大きさにする
  const DEPTH = 6;
  const seen = Math.min(W, H * 2.1) * (EYE.z + DEPTH) / EYE.z;
  const BW = seen * .6, BH = BW * .68;
  const k = BW / 16.5;
  D = {
    W, H, BW, BH, PW: BW / 2,
    T: .9 * k,              // ページのたば（片がわ）のあつみ
    BOARD: .22 * k,         // 表紙の板のあつみ
    OVER: .3 * k,           // 表紙の板が、ページより外に出ている分
    DEPTH, pivotY: -H * .1,
  };
}

// ---------------- ページの絵（テクスチャ） ----------------
const texCache = new Map();
function pageSize() { return { w: 1024, h: Math.round(1024 * D.BH / D.PW) }; }
function rowY(r) {
  const y0 = -D.BH / 2 + D.BH * TEXT_AREA + D.BH * .05, y1 = D.BH / 2 - D.BH * .08;
  return y0 + r * (y1 - y0);
}
function pageTex(i, side) {
  const key = `${i}${side}`;
  if (texCache.has(key)) return texCache.get(key);
  const { w, h } = pageSize();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const sc = SCENES[i];
  drawPage(g, w, h, sc, side, i * 2 + (side === 'L' ? 1 : 2));
  // ページに印刷された絵（池など）
  for (const pr of sc.prints || []) {
    const art = ART[pr.art](pr.opts || {});
    const wCm = pr.w * D.BW, hCm = wCm / art.aspect;
    const bx = pr.x * D.BW / 2, by = rowY(pr.r);
    const px = w / D.PW;
    const cx = (side === 'L' ? bx + D.PW : bx) * px, cy = (D.BH / 2 - by) * px;
    g.save(); g.translate(cx - wCm * px / 2, cy - hCm * px / 2); g.scale(hCm * px / 100, hCm * px / 100); art.draw(g); g.restore();
  }
  paper(g, w, h);
  const t = tex(c); texCache.set(key, t);
  return t;
}
function coverTex() {
  if (texCache.has('cover')) return texCache.get('cover');
  const { w, h } = pageSize();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); drawCover(g, w, h); paper(g, w, h, .18);
  const t = tex(c); texCache.set('cover', t); return t;
}
function clearTextures() { for (const t of texCache.values()) t.dispose(); texCache.clear(); }

// ---------------- 飛び出す板（V 折り） ----------------
// ページのひらき具合から、板の折り目の向きをもとめる。
//   lam: 左のページが、平らな状態からどれだけ持ち上がっているか（0〜π）
//   rho: 右のページが、どれだけ持ち上がっているか（0〜π）
// のりしろの線 lL, lR と折り目 c のなす角が、どちらも GAMMA になる向きをさがす（紙はのびないので）。
const sD = Math.sin(DELTA), cD = Math.cos(DELTA), cotG = 1 / Math.tan(GAMMA);
function foldFrame(lam, rho, gamma = GAMMA) {
  const lL = new V3(-sD * Math.cos(lam), cD, sD * Math.sin(lam));
  const lR = new V3(sD * Math.cos(rho), cD, sD * Math.sin(rho));
  const nL = new V3(Math.sin(lam), 0, Math.cos(lam)), nR = new V3(-Math.sin(rho), 0, Math.cos(rho));
  let up = nL.clone().add(nR);
  if (up.lengthSq() < 1e-6) up = nL.clone();
  up.normalize();
  const cosPhi = Math.max(-1, Math.min(1, lL.dot(lR)));
  const sum = lL.clone().add(lR);
  const a = Math.cos(gamma) / Math.max(1e-6, 1 + cosPhi);
  const nh = new V3().crossVectors(lL, lR);
  if (nh.lengthSq() < 1e-8) nh.crossVectors(lR, up);
  nh.normalize();
  if (nh.dot(up) < 0) nh.negate();
  const b = Math.sqrt(Math.max(0, 1 - a * a * sum.lengthSq()));
  const c = sum.multiplyScalar(a).addScaledVector(nh, b).normalize();
  const wR = lR.clone().addScaledVector(c, -lR.dot(c)).normalize();
  const wL = lL.clone().addScaledVector(c, -lL.dot(c)).normalize();
  return { c, wL, wR };
}

const PADCM = .12;   // 白いふちの分
function layerCanvas(ly, Wl, Hl) {
  const pxc = Math.min(70, 2000 / (Wl + PADCM * 2));
  const cw = Math.ceil((Wl + PADCM * 2) * pxc), ch = Math.ceil((Hl + PADCM * 2) * pxc);
  const make = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const src = make(), g = src.getContext('2d');
  const ox = PADCM * pxc, base = ch - PADCM * pxc;     // 板の左はし・下はし（のりしろの線）
  const stripH = ly.strip ? Hl * .12 : 0;
  const drawArt = (art, cx, bottom, hpx) => {
    g.save(); g.translate(cx - hpx * art.aspect / 2, bottom - hpx); g.scale(hpx / 100, hpx / 100); art.draw(g); g.restore();
  };
  if (ly.sky) drawArt(ART.backdrop({ ...ly.sky, aspect: Wl / Hl }), ox + Wl * pxc / 2, base, Hl * pxc);
  for (const p of ly.pieces) {
    const art = ART[p.art](p.opts || {});
    const cx = ox + (p.x * Wl / 2 + Wl / 2) * pxc;
    const bottom = base - (stripH * .55 + p.y * Hl) * pxc;
    drawArt(art, cx, bottom, p.h * (Hl - stripH * .55) * pxc);
  }
  if (ly.strip) {
    // 下のふちの草むら（絵どうしをつなぐ紙の帯）
    g.fillStyle = ly.strip; g.strokeStyle = '#5b4634'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(ox, base);
    const n = Math.round(Wl * 1.6), sw = Wl * pxc / n;
    g.lineTo(ox, base - stripH * pxc * .6);
    for (let i = 0; i < n; i++) g.quadraticCurveTo(ox + sw * (i + .5), base - stripH * pxc * (1.2 + (i % 2) * .3), ox + sw * (i + 1), base - stripH * pxc * .6);
    g.lineTo(ox + Wl * pxc, base); g.closePath(); g.fill(); g.stroke();
  }
  // 白いふち・紙のざらざら
  const rim = make(), rg = rim.getContext('2d');
  const b = PADCM * pxc * .8;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; rg.drawImage(src, Math.cos(a) * b, Math.sin(a) * b); }
  rg.globalCompositeOperation = 'source-in'; rg.fillStyle = '#fffdf6'; rg.fillRect(0, 0, cw, ch);
  const out = make(), og = out.getContext('2d');
  og.drawImage(rim, 0, 0); og.drawImage(src, 0, 0);
  og.globalCompositeOperation = 'multiply'; og.globalAlpha = .3;
  og.fillStyle = og.createPattern(paperNoise, 'repeat'); og.fillRect(0, 0, cw, ch);
  og.globalCompositeOperation = 'destination-in'; og.globalAlpha = 1; og.drawImage(rim, 0, 0);
  // 光る窓
  let glow = null;
  const glowPieces = ly.pieces.filter((p) => ART[p.art](p.opts || {}).glowDraw);
  if (glowPieces.length) {
    glow = make(); const gg = glow.getContext('2d'); gg.fillStyle = '#000'; gg.fillRect(0, 0, cw, ch);
    for (const p of glowPieces) {
      const art = ART[p.art](p.opts || {}); const hpx = p.h * (Hl - stripH * .55) * pxc;
      const cx = ox + (p.x * Wl / 2 + Wl / 2) * pxc, bottom = base - (stripH * .55 + p.y * Hl) * pxc;
      gg.save(); gg.translate(cx - hpx * art.aspect / 2, bottom - hpx); gg.scale(hpx / 100, hpx / 100); art.glowDraw(gg); gg.restore();
    }
  }
  return { out, glow };
}

function makeLayer(ly, k) {
  const Wl = ly.w * D.BW, Hl = ly.h * D.BH;
  const { out, glow } = layerCanvas(ly, Wl, Hl);
  const map = tex(out);
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: .5, side: THREE.DoubleSide, roughness: .9 });
  if (glow) { mat.emissive.set('#ffffff'); mat.emissiveMap = tex(glow); mat.emissiveIntensity = .9; }
  if (ly.sky && /night|forest|end/.test(ly.sky.sky)) { mat.emissive.set('#ffffff'); mat.emissiveMap = map; mat.emissiveIntensity = .12; }
  // 格子（X: 折り目からの横のきょり、Y: のりしろの線からの高さ）
  const NX = 12, NY = 6, halfW = Wl / 2 + PADCM, topY = Hl + PADCM;
  const XY = [], uv = [], idx = [];
  for (let j = 0; j <= NY; j++) for (let i = -NX; i <= NX; i++) {
    const X = i / NX * halfW, Y = j / NY * topY;
    XY.push(X, Y);
    uv.push((X + halfW) / (halfW * 2), (Y + PADCM) / (Hl + PADCM * 2));
  }
  const row = NX * 2 + 1;
  for (let j = 0; j < NY; j++) for (let i = 0; i < row - 1; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(XY.length / 2 * 3), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .5 });
  mesh.frustumCulled = false;
  const G = new V3(0, rowY(ly.r), .02 + k * .015);
  return { mesh, XY, G, lastKey: '' };
}

function poseLayer(L, f) {
  const pos = L.mesh.geometry.attributes.position;
  const p = new V3();
  for (let n = 0; n < pos.count; n++) {
    const X = L.XY[n * 2], Y = L.XY[n * 2 + 1], ax = Math.abs(X);
    p.copy(L.G).addScaledVector(f.c, Y + ax * cotG).addScaledVector(X >= 0 ? f.wR : f.wL, ax);
    pos.setXYZ(n, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  L.mesh.geometry.computeVertexNormals();
  L.mesh.geometry.computeBoundingSphere();
}

// 見開き1つ分の飛び出す板
function buildSpread(i) {
  const g = new THREE.Group();
  const layers = SCENES[i].layers.map((ly, k) => { const L = makeLayer(ly, SCENES[i].layers.length - k); g.add(L.mesh); return L; });
  book.bookG.add(g);
  const sp = { g, layers, i, lam: -1, rho: -1, wob: 0 };
  poseSpread(sp, 0, 0);
  return sp;
}
function poseSpread(sp, lam, rho, wob = 0) {
  if (!sp || (Math.abs(sp.lam - lam) < 1e-5 && Math.abs(sp.rho - rho) < 1e-5 && Math.abs(sp.wob - wob) < 1e-5)) return;
  sp.lam = lam; sp.rho = rho; sp.wob = wob;
  const f = foldFrame(lam, rho, GAMMA + wob);
  for (const L of sp.layers) poseLayer(L, f);
  sp.g.visible = !(lam > Math.PI - .02 || rho > Math.PI - .02);   // とじきったら見えない
}
function dropSpread(sp) { if (!sp) return; book.bookG.remove(sp.g); disposeTree(sp.g); }

function disposeTree(o) {
  const shared = new Set(texCache.values());
  o.traverse((n) => {
    n.geometry?.dispose?.();
    const m = n.material;
    if (m) { if (m.map && !shared.has(m.map)) m.map.dispose(); m.emissiveMap?.dispose?.(); m.dispose?.(); }
    n.customDepthMaterial?.dispose?.();
  });
}

// ---------------- 本と机 ----------------
let book = null;
let spread = null;          // いまの見開き
let other = null;           // めくっているあいだの、もう一方の見開き
let pageIndex = -1;         // -1 = とじている
let anim = null;
let wobbleStart = -1;

function pageEdgeTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#f6ecd6'; g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 3) { g.fillStyle = `rgba(120,95,60,${.08 + Math.random() * .1})`; g.fillRect(0, y, 64, 1); }
  return tex(c);
}

function buildBook() {
  if (book) { world.remove(book.root); disposeTree(book.root); scene.remove(book.box); disposeTree(book.box); }
  clearTextures();
  computeDims();
  const { W, H, BW, BH, PW, T, BOARD, OVER } = D;
  const root = new THREE.Group();

  // 机（画面の奥に、水平に広がる）
  const dc = document.createElement('canvas'); dc.width = 1024; dc.height = 1024; drawDesk(dc.getContext('2d'), 1024, 1024);
  const dt = tex(dc); dt.wrapS = dt.wrapT = THREE.RepeatWrapping; dt.repeat.set(60 / 44, 60 / 44);
  // 画面のふちにそった箱の中だけに見えるように、はみ出したところは切りとる
  const inBox = [
    new THREE.Plane(new V3(-1, 0, 0), W / 2), new THREE.Plane(new V3(1, 0, 0), W / 2),
    new THREE.Plane(new V3(0, -1, 0), H / 2), new THREE.Plane(new V3(0, 1, 0), H / 2),
    new THREE.Plane(new V3(0, 0, -1), 0),
  ];
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: dt, roughness: .75, clippingPlanes: inBox }));
  desk.rotation.x = -Math.PI / 2;
  desk.position.set(0, -T - BOARD, 0);
  desk.receiveShadow = true;
  root.add(desk);

  // 本（本の中の座標で作って、机の上にねかせる）
  const place = new THREE.Group();
  place.rotation.x = -Math.PI / 2;
  place.position.set(0, 0, 0);
  root.add(place);
  const bookG = new THREE.Group(); place.add(bookG);

  const boardMat = new THREE.MeshStandardMaterial({ color: '#c9585c', roughness: .6 });
  const edgeTex = pageEdgeTexture();
  const edgeMat = new THREE.MeshStandardMaterial({ map: edgeTex, roughness: 1 });
  const side = (sx) => {
    const g = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(PW + OVER, BH + OVER * 2, BOARD), boardMat);
    board.position.set(sx * (PW + OVER) / 2, 0, -T - BOARD / 2); board.castShadow = true; board.receiveShadow = true;
    const block = new THREE.Mesh(new THREE.BoxGeometry(PW - .05, BH - .05, T), edgeMat);
    block.position.set(sx * PW / 2, 0, -T / 2); block.castShadow = true; block.receiveShadow = true;
    const pg = new THREE.Mesh(new THREE.PlaneGeometry(PW, BH), new THREE.MeshStandardMaterial({ roughness: .95 }));
    pg.position.set(sx * PW / 2, 0, .002); pg.receiveShadow = true;
    g.add(board, block, pg);
    return { g, page: pg };
  };
  const L = side(-1), R = side(1);
  bookG.add(L.g, R.g);
  // 背（とじ目の下の布）
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(T * .9, T * .9, BH + OVER * 2, 16, 1, false, Math.PI / 2, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#a8454a', roughness: .7 }));
  spine.rotation.z = 0; spine.position.set(0, 0, -T - BOARD); spine.scale.set(1, 1, .4);
  bookG.add(spine);

  // めくれる紙（表紙にもなる）。飛び出す絵本のページはあつ紙なので、ほとんどたわまない
  const leaf = new THREE.Group(); leaf.position.z = .006;
  const mkLeaf = (back) => {
    const geo = new THREE.PlaneGeometry(PW, BH, 12, 1); geo.translate(PW / 2, 0, 0);
    if (back) {
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      geo.translate(0, 0, -.004);
    }
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: .95 }));
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const front = mkLeaf(false), back = mkLeaf(true);
  leaf.add(front, back);
  // 表紙のときの板のあつみ
  const coverBoard = new THREE.Mesh(new THREE.BoxGeometry(PW + OVER, BH + OVER * 2, BOARD), boardMat);
  coverBoard.position.set((PW + OVER) / 2, 0, BOARD / 2 + .004); coverBoard.castShadow = true;
  leaf.add(coverBoard);
  bookG.add(leaf);

  world.add(root);

  // スマホの中の箱：画面のふちから、まっすぐ奥へのびる4枚のかべ。机がその底になる。
  // かべは画面に固定されているので、頭を動かすと「ふちの奥に空間がある」ことがよくわかる
  const box = new THREE.Group();
  const wc = document.createElement('canvas'); wc.width = wc.height = 512; drawDesk(wc.getContext('2d'), 512, 512);
  const wt = tex(wc); wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
  const DEEP = 30;
  const wall = (w, h, pos, rot, tint, glow = .55) => {
    const t = wt.clone(); t.needsUpdate = true; t.repeat.set(w / 22, h / 22);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, color: tint, roughness: .8, emissive: '#5a4330', emissiveMap: t, emissiveIntensity: glow }));
    m.position.copy(pos); m.rotation.set(...rot); m.receiveShadow = true;
    box.add(m);
  };
  wall(DEEP, H, new V3(-W / 2, 0, -DEEP / 2), [0, Math.PI / 2, 0], '#cdb59b');   // 左
  wall(DEEP, H, new V3(W / 2, 0, -DEEP / 2), [0, -Math.PI / 2, 0], '#cdb59b');   // 右
  wall(W, DEEP, new V3(0, H / 2, -DEEP / 2), [Math.PI / 2, 0, 0], '#c9b096', 2.2);    // 上（ランプが裏がわなので、そのぶん明るく）
  wall(W, DEEP, new V3(0, -H / 2, -DEEP / 2), [-Math.PI / 2, 0, 0], '#d8c3a8');  // 下
  scene.add(box);
  book = { root, box, place, bookG, L, R, leaf, front, back, coverBoard };

  // 机のライト：左うしろの上から
  lamp.position.set(-BW * .35, BW * 1.7, BW * .5);   // 見ている人の肩ごしの、少し左上から
  lamp.target.position.set(0, 0, 0);
  lamp.angle = 30 * DEG;
}

function setPage(mesh, t) { mesh.material.map = t; mesh.material.needsUpdate = true; }
function setLeaf(theta, asCover) {
  book.leaf.rotation.y = -theta;
  book.coverBoard.visible = !!asCover;
  if (asCover) {
    // 表紙は板なので、表の絵は板の上の面にのせる
    book.front.position.z = D.BOARD + .008;
  } else book.front.position.z = 0;
}
// 左がわ（左のページ・板）を、背から外へ広げる（0〜1）
function setLeftOpen(k) {
  const g = book.L.g;
  g.visible = k > .001;
  g.scale.x = Math.max(k, .001);
}

// ---------------- 開く・めくる・とじる ----------------
function showClosed() {
  dropSpread(spread); dropSpread(other); spread = other = null;
  pageIndex = -1;
  book.bookG.position.x = -D.PW / 2;
  setLeftOpen(0);
  setPage(book.R.page, pageTex(0, 'R'));
  setPage(book.front, coverTex());
  setPage(book.back, pageTex(0, 'L'));
  book.leaf.visible = true; setLeaf(0, true);
  updateNav();
}
function showOpen(i) {
  dropSpread(spread); dropSpread(other); other = null;
  spread = buildSpread(i);
  finishOpen(i);
}

function start(type) {
  if (anim) return;
  const t0 = clock.elapsedTime;
  if (type === 'open') {
    spread = buildSpread(0);
    anim = { type, t0, dur: OPEN_SEC * SPEED };
  } else if (type === 'close') {
    setPage(book.front, coverTex());
    setPage(book.back, pageTex(pageIndex, 'L'));
    book.leaf.visible = true; setLeaf(Math.PI, true);
    anim = { type, t0, dur: CLOSE_SEC * SPEED };
  } else if (type === 'next') {
    const i = pageIndex, j = i + 1;
    setPage(book.front, pageTex(i, 'R'));
    setPage(book.back, pageTex(j, 'L'));
    setPage(book.R.page, pageTex(j, 'R'));
    book.leaf.visible = true; setLeaf(0, false);
    other = buildSpread(j); poseSpread(other, Math.PI, 0);
    anim = { type, t0, dur: FLIP_SEC * SPEED, to: j };
  } else if (type === 'prev') {
    const i = pageIndex, j = i - 1;
    setPage(book.back, pageTex(i, 'L'));
    setPage(book.front, pageTex(j, 'R'));
    setPage(book.L.page, pageTex(j, 'L'));
    book.leaf.visible = true; setLeaf(Math.PI, false);
    other = buildSpread(j); poseSpread(other, 0, Math.PI);
    anim = { type, t0, dur: FLIP_SEC * SPEED, to: j };
  }
  $('hint').style.opacity = 0;
}

// めくる紙の角度 theta（0 = 右に寝ている、π = 左に寝ている）にあわせて、見開きをたたむ・ひらく。
// 本物の飛び出す絵本と同じで、板はページについているので、ページの角度だけで形がきまる。
function stepAnim(t) {
  if (!anim) return;
  const p = clamp01((t - anim.t0) / anim.dur), q = easeInOut(p);
  if (anim.type === 'open') {
    const th = q * Math.PI;
    setLeaf(th, true);
    book.bookG.position.x = -D.PW / 2 * (1 - q);
    setLeftOpen(clamp01((q - .5) * 2));
    poseSpread(spread, Math.PI - th, 0);        // 表紙のうらが左のページ
  } else if (anim.type === 'close') {
    const th = (1 - q) * Math.PI;
    setLeaf(th, true);
    book.bookG.position.x = -D.PW / 2 * q;
    setLeftOpen(clamp01((.5 - q) * 2));
    poseSpread(spread, Math.PI - th, 0);
  } else if (anim.type === 'next') {
    const th = q * Math.PI;
    setLeaf(th, false);
    poseSpread(spread, 0, th);                  // いまの見開き：右のページがめくれてとじていく
    poseSpread(other, Math.PI - th, 0);         // つぎの見開き：めくれたページが左になってひらいていく
  } else if (anim.type === 'prev') {
    const th = (1 - q) * Math.PI;
    setLeaf(th, false);
    poseSpread(spread, Math.PI - th, 0);
    poseSpread(other, 0, th);
  }
  if (p >= 1) {
    const a = anim; anim = null;
    if (a.type === 'close') showClosed();
    else if (a.type === 'open') finishOpen(0);
    else { dropSpread(spread); spread = other; other = null; finishOpen(a.to); }
  }
}
function finishOpen(i) {
  pageIndex = i;
  book.bookG.position.x = 0;
  setLeftOpen(1);
  setPage(book.L.page, pageTex(i, 'L'));
  setPage(book.R.page, pageTex(i, 'R'));
  book.leaf.visible = false;
  poseSpread(spread, 0, 0);
  wobbleStart = clock.elapsedTime;
  updateNav();
  // つぎのページの絵を先に用意しておく
  setTimeout(() => { if (SCENES[i + 1]) { pageTex(i + 1, 'L'); pageTex(i + 1, 'R'); } }, 50);
}

function goNext() {
  if (anim) return;
  if (pageIndex < 0) start('open');
  else if (pageIndex >= SCENES.length - 1) start('close');
  else start('next');
}
function goPrev() {
  if (anim || pageIndex < 0) return;
  if (pageIndex === 0) start('close'); else start('prev');
}
function updateNav() {
  $('prev').disabled = pageIndex < 0;
  const last = pageIndex >= SCENES.length - 1;
  $('next').textContent = pageIndex < 0 ? 'ひらく' : last ? 'とじる' : '▶';
  $('next').classList.toggle('wide', pageIndex < 0 || last);
}
$('next').addEventListener('click', goNext);
$('prev').addEventListener('click', goPrev);
window.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') goNext(); if (e.key === 'ArrowLeft') goPrev(); });

// ---------------- 窓のカメラ ----------------
function updateCamera() {
  const { W, H } = D;
  const ex = EYE.x + state.rel.x, ey = EYE.y + state.rel.y, ez = Math.min(Math.max(EYE.z + state.rel.z, 12), 90);
  const near = .5, far = 400, k = near / ez;
  camera.position.set(ex, ey, ez);
  camera.rotation.set(0, 0, 0);
  camera.updateMatrixWorld();
  camera.projectionMatrix.makePerspective((-W / 2 - ex) * k, (W / 2 - ex) * k, (H / 2 - ey) * k, (-H / 2 - ey) * k, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// ---------------- 傾きセンサー ----------------
// 画面から見た「上（重力の反対）」の向き。これにあわせて机を傾けると、机が本物のように水平に見える
const tilt = { up: new V3(0, Math.cos(DEFAULT_TILT), Math.sin(DEFAULT_TILT)), target: new V3(0, Math.cos(DEFAULT_TILT), Math.sin(DEFAULT_TILT)), last: 0, on: false };
function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = e.beta * DEG, g = e.gamma * DEG;
  // 端末の座標での「上」
  const dx = -Math.cos(b) * Math.sin(g), dy = Math.sin(b), dz = Math.cos(b) * Math.cos(g);
  // 画面の向き（横向きの左右）にあわせて、画面の座標になおす
  const a = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0);
  let u;
  if (a === 90) u = new V3(-dy, dx, dz);
  else if (a === 270 || a === -90) u = new V3(dy, -dx, dz);
  else if (a === 180) u = new V3(-dx, -dy, dz);
  else u = new V3(dx, dy, dz);
  // 読んでいるとき、画面の上がわは上を向いているはず。逆になったら、横向きの左右のとり方がちがう機種なので直す
  if (u.y < -.2) { u.x = -u.x; u.y = -u.y; }
  // 見やすい範囲におさめる（立てすぎ・寝かせすぎ・ひねりすぎのときは、そこで止める）
  let t = Math.atan2(u.z, u.y), roll = Math.atan2(u.x, Math.hypot(u.y, u.z));
  t = Math.min(Math.max(t, 22 * DEG), 75 * DEG);
  roll = Math.min(Math.max(roll, -25 * DEG), 25 * DEG);
  tilt.target.set(Math.sin(roll), Math.cos(roll) * Math.cos(t), Math.cos(roll) * Math.sin(t));
  tilt.last = performance.now();
}
async function startTiltSensor() {
  window.addEventListener('deviceorientation', onOrientation);
  try {
    // iPhone は許可がいる（許可されないと、センサーの値が来ないだけ）
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') await DeviceOrientationEvent.requestPermission();
  } catch (e) { console.warn('傾きセンサーが使えません', e); }
}
const Y_AXIS = new V3(0, 1, 0);
function updateWorld(dt) {
  if (!tilt.on || performance.now() - tilt.last > 1500) tilt.target.set(0, Math.cos(DEFAULT_TILT), Math.sin(DEFAULT_TILT));
  tilt.up.lerp(tilt.target, 1 - Math.exp(-dt * 6)).normalize();
  // 本の中心（画面の少し奥）を中心にして、机の世界を傾ける
  world.quaternion.setFromUnitVectors(Y_AXIS, tilt.up);
  world.position.set(0, D.pivotY, -D.DEPTH);
}

// ---------------- 動き ----------------
const clock = new THREE.Clock();
function animate() {
  const dt = Math.min(clock.getDelta(), .1);
  const t = clock.elapsedTime;
  const fresh = performance.now() - state.lastSeen;
  if (state.mode === 'camera' && fresh > 1200) state.relTarget.set(0, 0, 0);
  // カメラのときは、フィルターでならしたうえで先読みした位置をそのまま使う（遅れるとずれて見える）
  if (state.mode === 'camera' && fresh < 300) state.rel.copy(predictedEye());
  else state.rel.lerp(state.relTarget, 1 - Math.exp(-dt * 12));
  updateWorld(dt);
  updateCamera();
  stepAnim(t);
  // ひらききったところで、紙のしなりで少しゆれてから止まる
  if (!anim && spread && wobbleStart >= 0) {
    const s = t - wobbleStart;
    if (s > 1.2) { poseSpread(spread, 0, 0, 0); wobbleStart = -1; }
    else poseSpread(spread, 0, 0, Math.sin(s * 15) * Math.exp(-s * 4.5) * 5 * DEG);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

// ---------------- タップ・スワイプ ----------------
let down = null;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (ev) => {
  if (!down) return;
  const dx = ev.clientX - down.x, dy = ev.clientY - down.y, dtm = performance.now() - down.t;
  down = null;
  if (state.mode === 'camera' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dtm < 600) {
    if (dx < 0) goNext(); else goPrev();
    return;
  }
  if (Math.hypot(dx, dy) > 10 || !state.mode) return;
  if (pageIndex < 0) goNext();       // とじているときは、さわると開く
});

// ---------------- 指でなぞるモード ----------------
function setupDrag() {
  state.mode = 'drag';
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' && ev.buttons === 0) return;
    const nx = ev.clientX / innerWidth - .5, ny = ev.clientY / innerHeight - .5;
    const s = state.strength;
    state.relTarget.set(-nx * 24 * s, ny * 14 * s, 0);
  });
  canvas.addEventListener('pointerup', (ev) => { if (ev.pointerType !== 'mouse') state.relTarget.set(0, 0, 0); });
  showStatus('', '');
  showHint('本をタップすると ひらきます。指でなぞると、のぞく角度が変わります');
}

// ---------------- 手ぶれ・ゆれをおさえるフィルター（One Euro Filter） ----------------
// ゆっくり動くときは強くならし、速く動くときは遅れないようにする
function oneEuro(minCutoff, beta) {
  let x = null, dx = 0, tPrev = 0;
  const alpha = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
  return (v, t) => {
    if (x === null) { x = v; tPrev = t; return v; }
    const dt = Math.max((t - tPrev) / 1000, 1e-3); tPrev = t;
    const d = (v - x) / dt;
    dx += alpha(1, dt) * (d - dx);
    x += alpha(minCutoff + beta * Math.abs(dx), dt) * (v - x);
    return x;
  };
}
let eyeFilter;
const resetFilter = () => { eyeFilter = { x: oneEuro(1.5, .25), y: oneEuro(1.5, .25), z: oneEuro(.6, .05) }; };
resetFilter();
// インカメラの画角や目の幅は人・機種でちがうので、「距離あわせ」で求めた倍率をかける（端末に保存）
let camScale = +(localStorage.getItem('ehon.camScale') || 1) || 1;
// 最新の目の位置（ならしたもの）と、その速さ。描くときに、表示される時刻までの動きを先読みする
const track = { x: 0, y: 0, z: EYE.z, vx: 0, vy: 0, t: 0 };
const rawZs = [];
const DISPLAY_LAG = 20;      // 描いてから画面に出るまでのおおよその時間（ms）
const MAX_LEAD = 120;        // 先読みしすぎない（ms）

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
    const dt = (t - track.t) / 1000, cap = (v) => Math.max(-80, Math.min(80, v));
    track.vx += .5 * (cap((x - track.x) / dt) - track.vx);
    track.vy += .5 * (cap((y - track.y) / dt) - track.vy);
  } else { track.vx = track.vy = 0; }
  Object.assign(track, { x, y, z, t });
  state.raw = { x, y, z };
  // 最初に見えた位置を「画面の正面」とする（カメラが画面のどこについているかは機種でちがうため）
  if (!state.center) state.center = { x, y, z };
  state.lastSeen = performance.now();
}
// 描く直前に呼ぶ：撮った時刻から、画面に出る時刻までの分だけ先へすすめた目の位置
function predictedEye() {
  const lead = Math.max(0, Math.min(MAX_LEAD, performance.now() + DISPLAY_LAG - track.t)) / 1000;
  const s = state.strength, c = state.center || track;
  return new V3((track.x + track.vx * lead - c.x) * s, (track.y + track.vy * lead - c.y) * s, (track.z - EYE.z) * s);
}

// ---------------- 距離あわせ ----------------
// 画面から目まで 30cm（A4 の紙の長い辺くらい）にして押すと、測った距離が 30cm になるように倍率を決める
function calibrate() {
  if (rawZs.length < 5 || performance.now() - state.lastSeen > 500) { showHint('顔が見えていません。画面の正面から見てね'); return false; }
  const zs = [...rawZs].sort((a, b) => a - b), mid = zs[zs.length >> 1];
  camScale = Math.min(2.5, Math.max(.4, 30 / mid));
  localStorage.setItem('ehon.camScale', String(camScale));
  resetFilter(); track.t = 0; state.center = null;
  showHint(`あわせました（倍率 ${camScale.toFixed(2)}）。この位置が「正面」です`);
  return true;
}

// ---------------- カメラで顔を追う ----------------
async function setupCamera() {
  try {
    state.tracker = await startHeadTracking({
      video: $('preview'),
      onStatus: showStatus,
      onEye: onEyeSample,
    });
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
  else showHint('頭をゆっくり動かしてみてね。片目をつむると、もっと飛び出して見えます');
}

// ---------------- 画面まわり ----------------
function showStatus(kind, text) {
  const el = $('status');
  el.style.display = text ? 'block' : 'none';
  el.className = kind;
  $('statusText').textContent = text;
}
let hintTimer = 0;
function showHint(text) {
  const el = $('hint'); el.textContent = text; el.style.opacity = 1;
  clearTimeout(hintTimer); hintTimer = setTimeout(() => { el.style.opacity = 0; }, 5000);
}
function updateDebug() {
  const r = state.rel;
  $('debug').textContent =
    `mode: ${state.mode}  追跡: ${state.tracker ? state.tracker.fps : 0} fps（${state.tracker && state.tracker.worker ? '別スレッド' : '同じスレッド'}）\n` +
    `距離あわせの倍率: ${camScale.toFixed(2)}\n` +
    `目のずれ: x ${r.x.toFixed(1)} / y ${r.y.toFixed(1)} / z ${r.z.toFixed(1)} cm\n` +
    `目の位置: 画面から ${(EYE.z + r.z).toFixed(0)} cm\n` +
    `画面: ${D.W.toFixed(1)} × ${D.H.toFixed(1)} cm  本: ${D.BW.toFixed(1)} × ${D.BH.toFixed(1)} cm\n` +
    `傾き: ${(Math.atan2(tilt.up.z, tilt.up.y) / DEG).toFixed(0)}°  センサー: ${performance.now() - tilt.last < 1500 ? 'あり' : 'なし'}`;
}
setInterval(() => { if ($('panel').classList.contains('open')) updateDebug(); }, 500);

function checkOrientation() {
  $('rotate').classList.toggle('show', window.innerHeight > window.innerWidth && !state.rotateDismissed);
}
$('rotateOk').addEventListener('click', () => { state.rotateDismissed = true; checkOrientation(); });

// ---------------- 全画面 ----------------
const UA = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(UA);
// アプリの中のブラウザ（X・LINE・Instagram など）。全画面にできないことが多い
const isInApp = /; wv\)|FBAN|FBAV|Instagram|Line\/|Twitter|KAKAOTALK/i.test(UA);
const isStandalone = window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
// iPhone の Safari は、ページを全画面にできない（ホーム画面に追加して開くと、バーなしになる）
const canFullscreen = !/iPhone|iPod/.test(UA) && !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
let fullRequested = false;
async function enterFullscreen() {
  const el = document.documentElement;
  fullRequested = true;
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
  } catch (e) {
    console.warn('全画面にできませんでした', e);
    showFullPrompt();
    return;
  }
  try { await screen.orientation?.lock?.('landscape'); } catch (e) { /* 横向き固定ができない端末もある */ }
}
function exitFullscreen() {
  fullRequested = false;
  if (document.exitFullscreen) document.exitFullscreen();
  else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
}
function showHomeTip() {
  $('tipSteps').innerHTML = isIOS
    ? '<li>Safari の <span class="share">共有 ⬆︎</span> ボタンをおす</li><li>「ホーム画面に追加」をえらぶ</li><li>ホーム画面にできた「とびだすえほん」から開く</li>'
    : '<li>Chrome の右上の <b>⋮</b>（メニュー）をおす</li><li>「ホーム画面に追加」または「アプリをインストール」をえらぶ</li><li>ホーム画面にできた「とびだすえほん」から開く</li>';
  $('homeTip').classList.add('show');
}
function showFullPrompt() {
  if (!canFullscreen || isStandalone || isFull()) return;
  $('fullPrompt').classList.add('show');
}
document.addEventListener('fullscreenchange', () => {
  if (isFull()) $('fullPrompt').classList.remove('show');
  else if (fullRequested) setTimeout(showFullPrompt, 300);
});
document.addEventListener('webkitfullscreenchange', () => { if (isFull()) $('fullPrompt').classList.remove('show'); });
$('fullPromptGo').addEventListener('click', () => { $('fullPrompt').classList.remove('show'); enterFullscreen(); });
$('fullPromptNo').addEventListener('click', () => { $('fullPrompt').classList.remove('show'); fullRequested = false; });
$('full').addEventListener('click', () => {
  if (canFullscreen && !isInApp) { if (isFull()) exitFullscreen(); else enterFullscreen(); }
  else if (isInApp) $('inApp').classList.add('show');
  else showHomeTip();
});
$('homeTipOk').addEventListener('click', () => $('homeTip').classList.remove('show'));
$('homeTipMore').addEventListener('click', () => { $('fullPrompt').classList.remove('show'); showHomeTip(); });
if (isInApp) {
  const url = location.href.replace(/^https?:\/\//, '');
  $('openChrome').href = isAndroid ? `intent://${url}#Intent;scheme=https;package=com.android.chrome;end` : location.href;
  $('openChrome2').href = $('openChrome').href;
  $('inAppNote').style.display = 'block';
}
$('inAppOk').addEventListener('click', () => $('inApp').classList.remove('show'));

function begin(kind) {
  if (canFullscreen && !isStandalone && !isInApp) enterFullscreen();   // ボタンを押したときだけ全画面にできる
  if (!isStandalone) $('full').style.display = 'block';
  if (!canFullscreen && !isStandalone && !isInApp) setTimeout(() => showHint('ホーム画面に追加すると、バーなしの全画面で読めます（⛶ で説明）'), 6000);
  $('intro').style.display = 'none';
  $('gear').style.display = 'block';
  $('nav').style.display = 'flex';
  if (kind === 'camera') setupCamera().then(() => setTimeout(() => { if (fullRequested) showFullPrompt(); }, 500));
  else setupDrag();
}
$('startCam').addEventListener('click', () => begin('camera'));
$('startDrag').addEventListener('click', () => begin('drag'));
$('gear').addEventListener('click', () => { $('panel').classList.toggle('open'); updateDebug(); });
$('recenter').addEventListener('click', () => {
  if (state.raw) { state.center = { ...state.raw }; showHint('いまの位置を「ふだんの位置」にしました'); }
});
$('strength').addEventListener('input', (e) => { state.strength = +e.target.value; });
// 画面の実際の横幅（cm）。ものさしで測って合わせると、距離感がより正確になる
const syncWidth = () => { $('screenW').value = (innerWidth * CM_PER_PX).toFixed(1); $('screenWVal').textContent = (innerWidth * CM_PER_PX).toFixed(1); };
syncWidth();
$('screenW').addEventListener('input', (e) => { CM_PER_PX = +e.target.value / innerWidth; $('screenWVal').textContent = (+e.target.value).toFixed(1); });
$('screenW').addEventListener('change', () => rebuild());
$('showPreview').addEventListener('change', (e) => $('preview').classList.toggle('show', e.target.checked));
$('flipX').addEventListener('change', (e) => { state.flipX = e.target.checked; state.center = null; resetFilter(); track.t = 0; });
$('flipY').addEventListener('change', (e) => { state.flipY = e.target.checked; state.center = null; resetFilter(); track.t = 0; });
$('calibOpen').addEventListener('click', () => { $('panel').classList.remove('open'); $('calib').classList.add('show'); });
$('calibGo').addEventListener('click', () => { if (calibrate()) $('calib').classList.remove('show'); });
$('calibNo').addEventListener('click', () => {
  $('calib').classList.remove('show');
  showHint('頭をゆっくり動かしてみてね。片目をつむると、もっと飛び出して見えます');
});

function rebuild() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const keep = anim ? (anim.type === 'close' ? -1 : anim.type === 'open' ? 0 : anim.to) : pageIndex;
  anim = null;
  if (book) { dropSpread(spread); dropSpread(other); }
  spread = other = null;
  buildBook();
  if (keep < 0) showClosed(); else showOpen(keep);
  checkOrientation();
  syncWidth();
}
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(rebuild, 150); });

rebuild();
requestAnimationFrame(animate);

// 試験用
window.__ehon = {
  tilt: () => ({ last: tilt.last, up: tilt.up.toArray(), perm: typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission }),
  state, goNext, goPrev, slow: (k) => { SPEED = k; },
  get pageIndex() { return pageIndex; }, get busy() { return !!anim; },
  setRel: (x, y, z) => { state.relTarget.set(x, y, z); state.rel.set(x, y, z); },
};
