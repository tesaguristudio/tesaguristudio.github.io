import * as THREE from 'three';
import { ART, SCENES, drawCover, drawPage, drawDesk, TEXT_AREA } from './story.js?v=5';
import { startHeadTracking } from './headtrack.js?v=5';

// 画面1ピクセル（CSS）が実際に何センチくらいか。スマホ・タブレットのおおよその値。
const CM_PER_PX = 0.0165;
// ふだんの目の位置（cm）。画面を机の面とみなして、本の手前・ななめ上からのぞく
const EYE = new THREE.Vector3(0, -26, 26);
const OPEN_SEC = 1.5, FLIP_SEC = 1.15, CLOSE_SEC = 1.7;
let SPEED = 1;   // 試験用（大きくすると、ゆっくりになる）

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeInOut = (k) => k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
const easeOutBack = (k) => { const c1 = 1.6, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };

const state = {
  mode: null, strength: 1.6, flipX: false, flipY: false,
  rel: new THREE.Vector3(),      // ふだんの位置からのずれ（なめらかにしたもの）
  relTarget: new THREE.Vector3(),
  raw: null, center: null, lastSeen: 0, tracker: null,
};

// ---------------- 3D の準備 ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#7a5536');
const camera = new THREE.PerspectiveCamera();

const hemi = new THREE.HemisphereLight('#ffffff', '#b08a60', 1.35);
const sun = new THREE.DirectionalLight('#fff6e8', 1.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(hemi, sun, sun.target);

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
let D = {};   // W, H: 画面（cm）。BW, BH: 開いた本。PW: 1ページの幅。T: 本のあつみ
function computeDims() {
  const W = window.innerWidth * CM_PER_PX, H = window.innerHeight * CM_PER_PX;
  const BH = H * .66, BW = Math.min(W * .9, BH * 2.2);
  // 本は少し下におく（上に、立ち上がった絵のための場所をあける）
  D = { W, H, BW, BH, PW: BW / 2, T: Math.min(.4, BH * .07), BY: -H * .14 };
}

// ---------------- ページの絵（テクスチャ） ----------------
const texCache = new Map();
function pageSize() { return { w: 1024, h: Math.round(1024 * D.BH / D.PW) }; }
function pageTex(i, side) {
  const key = `${i}${side}`;
  if (texCache.has(key)) return texCache.get(key);
  const { w, h } = pageSize();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  drawPage(g, w, h, SCENES[i], side, i * 2 + (side === 'L' ? 1 : 2));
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

// ---------------- 切り抜き ----------------
const PAD = 6;
function cutoutCanvases(art, targetPx) {
  const uw = 100 * art.aspect + PAD * 2, uh = 100 + PAD * 2;
  let scale = targetPx / uh;
  if (uw * scale > 2048) scale = 2048 / uw;
  const cw = Math.ceil(uw * scale), ch = Math.ceil(uh * scale);
  const make = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
  const src = make(), sg = src.getContext('2d');
  sg.scale(scale, scale); sg.translate(PAD, PAD); art.draw(sg);
  const rim = make(), rg = rim.getContext('2d');
  const b = 3.6 * scale;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; rg.drawImage(src, Math.cos(a) * b, Math.sin(a) * b); }
  rg.globalCompositeOperation = 'source-in'; rg.fillStyle = '#fffdf6'; rg.fillRect(0, 0, cw, ch);
  const out = make(), og = out.getContext('2d');
  og.drawImage(rim, 0, 0); og.drawImage(src, 0, 0);
  og.globalCompositeOperation = 'multiply'; og.globalAlpha = .3;
  og.fillStyle = og.createPattern(paperNoise, 'repeat'); og.fillRect(0, 0, cw, ch);
  og.globalCompositeOperation = 'destination-in'; og.globalAlpha = 1; og.drawImage(rim, 0, 0);
  let glow = null;
  if (art.glowDraw) {
    glow = make(); const gg = glow.getContext('2d');
    gg.fillStyle = '#000'; gg.fillRect(0, 0, cw, ch);
    gg.scale(scale, scale); gg.translate(PAD, PAD); art.glowDraw(gg);
  }
  return { out, glow, uw, uh };
}

function rowY(r) {
  const y0 = -D.BH / 2 + D.BH * TEXT_AREA + D.BH * .05, y1 = D.BH / 2 - D.BH * .07;
  return y0 + r * (y1 - y0);
}

function makeItem(it, i) {
  const art = ART[it.art](it.opts || {});
  const hCm = it.w ? (it.w * D.BW) / art.aspect : it.h * D.BH;
  const pxPerCm = Math.min(window.devicePixelRatio || 1, 2) / CM_PER_PX;
  const { out, glow, uw, uh } = cutoutCanvases(art, Math.min(1024, hCm * pxPerCm * 1.3));
  const meshH = hCm * uh / 100, meshW = meshH * uw / uh, padCm = hCm * PAD / 100;
  const map = tex(out);
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: .5, side: THREE.DoubleSide, roughness: .95 });
  if (art.glow) { mat.emissive.set('#ffffff'); mat.emissiveMap = map; mat.emissiveIntensity = .35; }
  if (glow) { mat.emissive.set('#ffffff'); mat.emissiveMap = tex(glow); mat.emissiveIntensity = .8; }
  const geo = new THREE.PlaneGeometry(meshW, meshH);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = it.kind !== 'flat'; mesh.receiveShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .5 });

  const group = new THREE.Group();
  const x = it.x * D.BW / 2 * .92, y = rowY(it.r);
  if (it.kind === 'stand') {
    geo.translate(0, meshH / 2 - padCm, 0);          // 下のふちをページに
    group.position.set(x, y, .012 + i * .002);
  } else if (it.kind === 'flat') {
    group.position.set(x, y, .008 + i * .001);
  } else {
    group.position.set(x, y, (it.z || .3) * D.BH);
  }
  group.add(mesh);
  group.userData = { it, mesh, base: group.position.clone(), e: 0, hop: 0, ph: (i * 1.37) % 6 };
  mesh.userData.owner = group;
  return group;
}

function makeFireflies(n) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(.25, 'rgba(230,255,140,.8)'); gr.addColorStop(1, 'rgba(200,255,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const map = tex(c);
  return Array.from({ length: n }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.userData = { x: (Math.random() - .5) * D.BW * .85, y: rowY(.2 + Math.random() * .8), z: D.BH * (.08 + Math.random() * .4), ph: Math.random() * 6 };
    s.scale.setScalar(D.BH * .05);
    return s;
  });
}

// ---------------- 本 ----------------
let book = null;
let pops = null;            // いまページに立っている切り抜き
let leavingPops = null;     // ページをめくるときに倒れていく切り抜き
let pageIndex = -1;         // -1 = とじている
let anim = null;

function disposeTree(o) {
  const shared = new Set(texCache.values());
  o.traverse((n) => {
    n.geometry?.dispose?.();
    const m = n.material;
    if (m) { if (m.map && !shared.has(m.map)) m.map.dispose(); m.emissiveMap?.dispose?.(); m.dispose?.(); }
    n.customDepthMaterial?.dispose?.();
  });
}

function leafGeometry(back) {
  const geo = new THREE.PlaneGeometry(D.PW, D.BH, 24, 1);
  geo.translate(D.PW / 2, 0, 0);
  if (back) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  geo.userData.x0 = Float32Array.from({ length: geo.attributes.position.count }, (_, i) => geo.attributes.position.getX(i));
  return geo;
}

function buildBook() {
  if (book) { scene.remove(book.root); disposeTree(book.root); }
  clearTextures();
  computeDims();
  const { W, H, BW, BH, PW, T } = D;
  const root = new THREE.Group();

  // 机
  const dc = document.createElement('canvas'); dc.width = 1024; dc.height = 1024; drawDesk(dc.getContext('2d'), 1024, 1024);
  const dt = tex(dc); dt.wrapS = dt.wrapT = THREE.RepeatWrapping; dt.repeat.set(W * 2.5 / 18, H * 2.5 / 18);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.5, H * 2.5), new THREE.MeshStandardMaterial({ map: dt, roughness: .8 }));
  desk.position.z = -T - .1; desk.receiveShadow = true;
  root.add(desk);

  const bookG = new THREE.Group(); bookG.position.y = D.BY; root.add(bookG);
  const boardMat = new THREE.MeshStandardMaterial({ color: '#cf5f63', roughness: .7 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#fbf1dc', roughness: 1 });
  const side = (sx) => {
    const g = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(PW + .12, BH + .24, .08), boardMat);
    board.position.set(sx * (PW / 2 + .06), 0, -T - .04); board.castShadow = true; board.receiveShadow = true;
    const block = new THREE.Mesh(new THREE.BoxGeometry(PW, BH, T), edgeMat);
    block.position.set(sx * PW / 2, 0, -T / 2); block.castShadow = true; block.receiveShadow = true;
    const pg = new THREE.Mesh(new THREE.PlaneGeometry(PW, BH), new THREE.MeshStandardMaterial({ roughness: 1 }));
    pg.position.set(sx * PW / 2, 0, .001); pg.receiveShadow = true;
    g.add(board, block, pg);
    return { g, page: pg };
  };
  const L = side(-1), R = side(1);
  bookG.add(L.g, R.g);

  // めくれる紙（表紙にもなる）
  const leaf = new THREE.Group(); leaf.position.z = .004;
  const front = new THREE.Mesh(leafGeometry(false), new THREE.MeshStandardMaterial({ roughness: 1 }));
  const back = new THREE.Mesh(leafGeometry(true), new THREE.MeshStandardMaterial({ roughness: 1 }));
  for (const m of [front, back]) { m.castShadow = true; m.receiveShadow = true; leaf.add(m); }
  bookG.add(leaf);

  scene.add(root);
  book = { root, bookG, L, R, leaf, front, back };

  const ext = Math.max(BW, BH) * 1.2;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: .1, far: BH * 12 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.position.set(BW * .25, D.BY - BH * .9, BH * 3);
  sun.target.position.set(0, D.BY, 0);
}

function setPage(mesh, t) { mesh.material.map = t; mesh.material.needsUpdate = true; }

// めくれる紙の角度（0 = 右に寝ている、π = 左に寝ている）。めくれるあいだは少したわむ
function setLeaf(theta) {
  book.leaf.rotation.y = -theta;
  const bend = Math.sin(theta) * D.PW * .18;
  for (const m of [book.front, book.back]) {
    const pos = m.geometry.attributes.position, x0 = m.geometry.userData.x0;
    const off = m === book.front ? .0008 : -.0008;
    for (let i = 0; i < pos.count; i++) { const u = x0[i] / D.PW; pos.setZ(i, -bend * u * u + off); }
    pos.needsUpdate = true; m.geometry.computeVertexNormals();
  }
}

// 左がわ（左のページ・板）を、背から外へむけて広げる（0〜1）
function setLeftOpen(k) {
  const g = book.L.g;
  g.visible = k > .001;
  g.scale.x = Math.max(k, .001);
}

function buildPops(i) {
  const g = new THREE.Group();
  const sc = SCENES[i];
  const items = sc.items.map((it, k) => { const m = makeItem(it, k); g.add(m); return m; });
  const flies = sc.fireflies ? makeFireflies(sc.fireflies) : [];
  flies.forEach((f) => g.add(f));
  book.bookG.add(g);
  return { g, items, flies, e: 0 };
}
function dropPops(p) { if (!p) return; book.bookG.remove(p.g); disposeTree(p.g); }

// ---------------- 開く・めくる・とじる ----------------
function showClosed() {
  dropPops(pops); dropPops(leavingPops); pops = leavingPops = null;
  pageIndex = -1;
  book.bookG.position.x = -D.PW / 2;
  setLeftOpen(0);
  setPage(book.R.page, pageTex(0, 'R'));
  setPage(book.front, coverTex());
  setPage(book.back, pageTex(0, 'L'));
  book.leaf.visible = true; setLeaf(0);
  updateNav();
}
function showOpen(i) {
  dropPops(pops); dropPops(leavingPops); leavingPops = null;
  pops = buildPops(i);
  finishOpen(i);
}

function start(type) {
  if (anim) return;
  const t0 = clock.elapsedTime;
  if (type === 'open') {
    pops = buildPops(0);
    anim = { type, t0, dur: OPEN_SEC * SPEED };
  } else if (type === 'close') {
    setPage(book.front, coverTex());
    setPage(book.back, pageTex(pageIndex, 'L'));
    book.leaf.visible = true; setLeaf(Math.PI);
    leavingPops = pops; pops = null;
    anim = { type, t0, dur: CLOSE_SEC * SPEED };
  } else if (type === 'next') {
    const i = pageIndex, j = i + 1;
    setPage(book.front, pageTex(i, 'R'));
    setPage(book.back, pageTex(j, 'L'));
    setPage(book.R.page, pageTex(j, 'R'));
    book.leaf.visible = true; setLeaf(0);
    leavingPops = pops; pops = null;
    anim = { type, t0, dur: FLIP_SEC * SPEED, to: j };
  } else if (type === 'prev') {
    const i = pageIndex, j = i - 1;
    setPage(book.back, pageTex(i, 'L'));
    setPage(book.front, pageTex(j, 'R'));
    setPage(book.L.page, pageTex(j, 'L'));
    book.leaf.visible = true; setLeaf(Math.PI);
    leavingPops = pops; pops = null;
    anim = { type, t0, dur: FLIP_SEC * SPEED, to: j };
  }
  $('hint').style.opacity = 0;
}

function stepAnim(t) {
  if (!anim) return;
  const p = clamp01((t - anim.t0) / anim.dur), q = easeInOut(p);
  const rise = (k) => (k <= 0 ? 0 : easeOutBack(clamp01(k)));
  if (anim.type === 'open') {
    setLeaf(q * Math.PI);
    book.bookG.position.x = -D.PW / 2 * (1 - q);
    setLeftOpen(clamp01((q - .5) * 2));
    pops.e = rise((p - .45) / .55);
  } else if (anim.type === 'close') {
    // さきに切り抜きを倒してから、表紙をとじる
    if (leavingPops) {
      leavingPops.e = 1 - easeInOut(clamp01(p / .28));
      if (p >= .3) { dropPops(leavingPops); leavingPops = null; }
    }
    const q2 = easeInOut(clamp01((p - .3) / .7));
    setLeaf((1 - q2) * Math.PI);
    book.bookG.position.x = -D.PW / 2 * q2;
    setLeftOpen(clamp01((.5 - q2) * 2));
  } else {
    const fwd = anim.type === 'next';
    setLeaf((fwd ? q : 1 - q) * Math.PI);
    if (leavingPops) {
      leavingPops.e = 1 - easeInOut(clamp01(p / .38));
      if (p >= .42) { dropPops(leavingPops); leavingPops = null; }
    }
    if (p >= .45 && !pops) pops = buildPops(anim.to);
    if (pops) pops.e = rise((p - .52) / .48);
  }
  if (p >= 1) {
    const a = anim; anim = null;
    if (a.type === 'close') showClosed();
    else finishOpen(a.type === 'open' ? 0 : a.to);
  }
}
function finishOpen(i) {
  pageIndex = i;
  book.bookG.position.x = 0;
  setLeftOpen(1);
  setPage(book.L.page, pageTex(i, 'L'));
  setPage(book.R.page, pageTex(i, 'R'));
  book.leaf.visible = false;
  if (pops) pops.e = 1;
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
  const ex = EYE.x + state.rel.x, ey = EYE.y + state.rel.y, ez = Math.max(EYE.z + state.rel.z, 8);
  const near = .5, far = 1000, k = near / ez;
  camera.position.set(ex, ey, ez);
  camera.rotation.set(0, 0, 0);
  camera.updateMatrixWorld();
  camera.projectionMatrix.makePerspective((-W / 2 - ex) * k, (W / 2 - ex) * k, (H / 2 - ey) * k, (-H / 2 - ey) * k, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// ---------------- 動き ----------------
const clock = new THREE.Clock();
function updatePops(p, t, dt) {
  if (!p) return;
  const { BW, BH } = D;
  for (const g of p.items) {
    const u = g.userData, it = u.it, m = u.mesh;
    let up = 0;
    if (u.hop > 0) { u.hop = Math.max(0, u.hop - dt * 1.8); up += Math.sin((1 - u.hop) * Math.PI) * BH * .1; }
    g.position.copy(u.base);
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0);
    let s = 1;
    switch (it.anim) {
      case 'sway': m.rotation.z = Math.sin(t * 1.1 + u.ph) * .03; break;
      case 'bob': up += Math.sin(t * 2 + u.ph) * BH * .012; break;
      case 'walk': up += Math.abs(Math.sin(t * 5)) * BH * .015; m.position.x = Math.sin(t * .5) * BW * .04; break;
      case 'twinkle': s = 1 + Math.sin(t * 3) * .08; m.rotation.z = Math.sin(t) * .12; break;
      case 'fall': {
        const k = (t * .22 + u.ph) % 1;
        g.position.x += (k - .5) * BW * .8; g.position.z -= k * BH * .3; m.rotation.z = -.2;
        s = k < .75 ? 1 : 1 - (k - .75) * 4;
        break;
      }
      case 'rise': {
        const k = (t * .12) % 1;
        g.position.z += k * BH * .28; s = 1 - k * .5; m.rotation.z = Math.sin(t * 2) * .1;
        break;
      }
    }
    m.position.y += up;
    const e = p.e;
    if (it.kind === 'stand') {
      g.rotation.x = Math.max(0, e) * Math.PI / 2;       // 0 = ページに寝ている、1 = 立っている
      g.scale.set(s, s * (.55 + .45 * clamp01(e)), s);
    } else if (it.kind === 'float') {
      g.rotation.x = Math.PI / 2;
      g.scale.setScalar(s * Math.max(clamp01(e), .0001));
    } else {
      g.scale.setScalar(Math.max(clamp01(e), .0001));
    }
  }
  for (const f of p.flies) {
    const u = f.userData;
    f.position.set(u.x + Math.sin(t * .6 + u.ph) * BW * .04, u.y + Math.cos(t * .5 + u.ph) * BH * .04, u.z + Math.sin(t * .9 + u.ph * 2) * BH * .05);
    f.material.opacity = clamp01(p.e) * (.55 + .45 * Math.sin(t * 3 + u.ph * 3));
  }
}

function animate() {
  const dt = Math.min(clock.getDelta(), .1);
  const t = clock.elapsedTime;
  if (state.mode === 'camera' && performance.now() - state.lastSeen > 1200) state.relTarget.set(0, 0, 0);
  state.rel.lerp(state.relTarget, 1 - Math.exp(-dt * 18));
  updateCamera();
  stepAnim(t);
  updatePops(pops, t, dt);
  updatePops(leavingPops, t, dt);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

// ---------------- タップ・スワイプ ----------------
const raycaster = new THREE.Raycaster();
let down = null;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (ev) => {
  if (!down) return;
  const dx = ev.clientX - down.x, dy = ev.clientY - down.y, dtm = performance.now() - down.t;
  const d0 = down; down = null;
  if (state.mode === 'camera' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dtm < 600) {
    if (dx < 0) goNext(); else goPrev();
    return;
  }
  if (Math.hypot(dx, dy) > 10 || !state.mode) return;
  if (pageIndex < 0) { goNext(); return; }       // とじているときは、さわると開く
  if (!pops) return;
  const ndc = new THREE.Vector2(d0.x / innerWidth * 2 - 1, -(d0.y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const targets = pops.items.filter((g) => g.userData.it.tap).map((g) => g.userData.mesh);
  const hit = raycaster.intersectObjects(targets, false)[0];
  if (hit) { const u = hit.object.userData.owner.userData; if (u.hop === 0) u.hop = 1; }
});

// ---------------- 指でなぞるモード ----------------
function setupDrag() {
  state.mode = 'drag';
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' && ev.buttons === 0) return;
    const nx = ev.clientX / innerWidth - .5, ny = ev.clientY / innerHeight - .5;
    const s = state.strength / 1.6;
    state.relTarget.set(-nx * 26 * s, ny * 16 * s, 0);
  });
  canvas.addEventListener('pointerup', (ev) => { if (ev.pointerType !== 'mouse') state.relTarget.set(0, 0, 0); });
  showStatus('', '');
  showHint('本をタップすると ひらきます。指でなぞると、のぞく角度が変わります');
}

// ---------------- カメラで顔を追う ----------------
async function setupCamera() {
  try {
    state.tracker = await startHeadTracking({
      video: $('preview'),
      onStatus: showStatus,
      onEye: (eye) => {
        if (!eye) return;
        let { x, y, z } = eye;
        if (state.flipX) x = -x;
        if (state.flipY) y = -y;
        state.raw = { x, y, z };
        if (!state.center) state.center = { x, y, z };   // 最初に見えた位置を「ふだんの位置」とする
        const s = state.strength;
        state.relTarget.set((x - state.center.x) * s, (y - state.center.y) * s, Math.max(-20, Math.min(30, (z - state.center.z) * .8)));
        state.lastSeen = performance.now();
      },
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
  showHint('本をタップすると ひらきます。頭をゆっくり動かしてみてね');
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
    `mode: ${state.mode}  追跡: ${state.tracker ? state.tracker.fps : 0} fps\n` +
    `目のずれ: x ${r.x.toFixed(1)} / y ${r.y.toFixed(1)} / z ${r.z.toFixed(1)} cm\n` +
    `本: ${D.BW.toFixed(1)} × ${D.BH.toFixed(1)} cm`;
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
$('showPreview').addEventListener('change', (e) => $('preview').classList.toggle('show', e.target.checked));
$('flipX').addEventListener('change', (e) => { state.flipX = e.target.checked; state.center = null; });
$('flipY').addEventListener('change', (e) => { state.flipY = e.target.checked; state.center = null; });

function rebuild() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  const keep = anim ? (anim.type === 'close' ? -1 : anim.type === 'open' ? 0 : anim.to) : pageIndex;
  anim = null;
  if (book) { dropPops(pops); dropPops(leavingPops); }
  pops = leavingPops = null;
  buildBook();
  if (keep < 0) showClosed(); else showOpen(keep);
  checkOrientation();
}
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(rebuild, 150); });

rebuild();
requestAnimationFrame(animate);

// 試験用
window.__ehon = {
  state, goNext, goPrev, slow: (k) => { SPEED = k; },
  get pageIndex() { return pageIndex; }, get busy() { return !!anim; },
  setRel: (x, y, z) => { state.relTarget.set(x, y, z); state.rel.set(x, y, z); },
};
