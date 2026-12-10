import * as THREE from 'three';
import { ART, SCENES, drawSky } from './story.js?v=4';
import { startHeadTracking } from './headtrack.js?v=4';

// 画面1ピクセル（CSS）が実際に何センチくらいか。スマホ・タブレットのおおよその値。
const CM_PER_PX = 0.0165;
const DEFAULT_Z = 40;        // 顔が見つからないときの、目と画面の距離（cm）
const CLOSE_SEC = .45, OPEN_SEC = .75;
const VIEW_UP = 1.1;         // ふだんの目の高さ（画面の高さに対する割合・画面の中心から上へ）

const $ = (id) => document.getElementById(id);
const canvas = $('view');
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeInOut = (k) => k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
const easeOutBack = (k) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };

const state = {
  mode: null,
  strength: 1.6,
  flipX: false, flipY: false,
  head: new THREE.Vector3(0, 0, DEFAULT_Z),
  target: new THREE.Vector3(0, 0, DEFAULT_Z),
  raw: null, center: null, lastSeen: 0,
  tracker: null,
};

// ---------------- 3D の準備 ----------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#3a2b25');
const camera = new THREE.PerspectiveCamera();

const hemi = new THREE.HemisphereLight('#ffffff', '#d9c7a0', 1.7);
const sun = new THREE.DirectionalLight('#ffffff', 2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(hemi, sun, sun.target);

let dims = { W: 14, H: 6.4, D: 8 };
let book = null;             // ページ（空・床）
let page = null;             // いまの場面の部品
let pageIndex = 0;
let phase = 'idle', phaseStart = 0, nextIndex = 0;

// 紙のざらざら
const paperNoise = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 200 + Math.random() * 55;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
})();
function paperTexture() {
  const t = new THREE.CanvasTexture(paperNoise);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------- 切り抜き ----------------
const PAD = 6; // 白いふちのための余白（絵の高さ100に対して）
function cutoutCanvases(art, targetPx) {
  const uw = 100 * art.aspect + PAD * 2, uh = 100 + PAD * 2;
  let scale = targetPx / uh;
  if (uw * scale > 1024) scale = 1024 / uw;
  const cw = Math.ceil(uw * scale), ch = Math.ceil(uh * scale);
  const make = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };

  const src = make(), sg = src.getContext('2d');
  sg.scale(scale, scale); sg.translate(PAD, PAD); art.draw(sg);

  // 白いふち（型ぬきした紙の感じ）
  const rim = make(), rg = rim.getContext('2d');
  const b = 3.6 * scale;
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; rg.drawImage(src, Math.cos(a) * b, Math.sin(a) * b); }
  rg.globalCompositeOperation = 'source-in'; rg.fillStyle = '#fffdf6'; rg.fillRect(0, 0, cw, ch);

  const out = make(), og = out.getContext('2d');
  og.drawImage(rim, 0, 0); og.drawImage(src, 0, 0);
  og.globalCompositeOperation = 'multiply'; og.globalAlpha = .35;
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

function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

function makeItem(it, i) {
  const { W, H, D } = dims;
  const art = ART[it.art](it.opts || {});
  const hCm = it.w ? (it.w * W) / art.aspect : it.h * H;
  const pxPerCm = (window.devicePixelRatio || 1) * (1 / CM_PER_PX);
  const { out, glow, uw, uh } = cutoutCanvases(art, Math.min(1024, hCm * pxPerCm * 1.2));
  const meshH = hCm * uh / 100, meshW = meshH * uw / uh, padCm = hCm * PAD / 100;

  const map = tex(out);
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: .5, side: THREE.DoubleSide, roughness: .95 });
  if (art.glow) { mat.emissive.set('#ffffff'); mat.emissiveMap = map; mat.emissiveIntensity = .55; }
  if (glow) { mat.emissive.set('#ffffff'); mat.emissiveMap = tex(glow); mat.emissiveIntensity = .9; }

  const geo = new THREE.PlaneGeometry(meshW, meshH);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = it.kind !== 'flat'; mesh.receiveShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .5 });

  const group = new THREE.Group();
  const zw = -D * Math.min(it.z, .985);
  const floorY = -H / 2;
  if (it.kind === 'stand') {
    geo.translate(0, meshH / 2 - padCm, 0);           // 下のふちを床に
    group.position.set(it.x * W / 2, floorY + (it.lift || 0) * H + .004 * (i + 1), zw);
  } else if (it.kind === 'flat') {
    mesh.rotation.x = -Math.PI / 2;
    group.position.set(it.x * W / 2, floorY + .01 + .002 * i, zw);
  } else {
    // y は「ふだんの目の位置から見たときの、画面の上での高さ」。奥にあるものほど、そう見える位置へずらす
    const ey = H * VIEW_UP, ys = (it.y || 0) * H / 2;
    group.position.set(it.x * W / 2, ey + (ys - ey) * (DEFAULT_Z - zw) / DEFAULT_Z, zw);
  }
  group.add(mesh);
  group.userData = { it, mesh, base: group.position.clone(), e: 0, hop: 0, ph: (i * 1.37) % 6, delay: (1 - it.z) * .35 };
  mesh.userData.owner = group;
  return group;
}

function makeFireflies(n) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,200,1)'); gr.addColorStop(.25, 'rgba(230,255,140,.8)'); gr.addColorStop(1, 'rgba(200,255,120,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const map = tex(c);
  const list = [];
  const { W, H, D } = dims;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.userData = { x: (Math.random() - .5) * W * .9, y: -H / 2 + H * (.15 + Math.random() * .55), z: -D * (.15 + Math.random() * .75), ph: Math.random() * 6 };
    s.scale.setScalar(H * .06);
    list.push(s);
  }
  return list;
}

// ---------------- 本（空のページと床のページ） ----------------
function buildBook() {
  if (book) { scene.remove(book.group); disposeTree(book.group); }
  const W = window.innerWidth * CM_PER_PX, H = window.innerHeight * CM_PER_PX;
  const D = Math.min(H * 1.35, W * .8);
  dims = { W, H, D };

  const group = new THREE.Group();
  const bw = W * 1.25, bh = H * 1.3;
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024; skyCanvas.height = Math.round(1024 * bh / bw);
  const skyTex = tex(skyCanvas);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: skyTex, roughness: 1 }));
  back.position.set(0, -H / 2 + bh / 2, -D); back.receiveShadow = true;
  group.add(back);

  const ft = paperTexture(); ft.repeat.set(bw / 2, D / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(bw, D), new THREE.MeshStandardMaterial({ map: ft, color: '#f3dfb6', roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -H / 2, -D / 2); floor.receiveShadow = true;
  group.add(floor);

  // ページの折り目のかげ
  const cc = document.createElement('canvas'); cc.width = 4; cc.height = 64;
  const cg = cc.getContext('2d'); const gr = cg.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(40,20,10,.35)'); gr.addColorStop(1, 'rgba(40,20,10,0)');
  cg.fillStyle = gr; cg.fillRect(0, 0, 4, 64);
  const crease = new THREE.Mesh(new THREE.PlaneGeometry(bw, D * .12), new THREE.MeshBasicMaterial({ map: tex(cc), transparent: true, depthWrite: false }));
  crease.rotation.x = -Math.PI / 2; crease.position.set(0, -H / 2 + .003, -D + D * .06);
  group.add(crease);

  // 床のページの手前のふち（紙のあつみ）
  const edge = new THREE.Mesh(new THREE.BoxGeometry(bw, H * .03, H * .03), new THREE.MeshStandardMaterial({ color: '#fff8ea', roughness: 1 }));
  edge.position.set(0, -H / 2 - H * .015, -H * .015);
  group.add(edge);

  scene.add(group);
  book = { group, back, floor, skyCanvas, skyTex };

  const ext = Math.max(W, H, D) * 1.3;
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: .1, far: ext * 5 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.position.set(W * .15, H * 2.2, D * .5);
  sun.target.position.set(0, -H / 2, -D / 2);
}

function paintPage(sc) {
  const c = book.skyCanvas, g = c.getContext('2d');
  drawSky(g, c.width, c.height, sc.sky);
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = .25;
  g.fillStyle = g.createPattern(paperNoise, 'repeat'); g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  book.skyTex.needsUpdate = true;
  book.floor.material.color.set(sc.floor);
  const L = sc.light;
  hemi.intensity = L.hemi; hemi.color.set(L.hemiColor); hemi.groundColor.set(L.ground);
  sun.intensity = L.sun; sun.color.set(L.sunColor);
}

function disposeTree(o) {
  o.traverse((n) => {
    n.geometry?.dispose?.();
    const m = n.material;
    if (m) { m.map?.dispose?.(); m.emissiveMap?.dispose?.(); m.dispose?.(); }
    n.customDepthMaterial?.dispose?.();
  });
}

function setupPage(i) {
  if (page) { scene.remove(page.group); disposeTree(page.group); }
  const sc = SCENES[i];
  pageIndex = i;
  paintPage(sc);
  const group = new THREE.Group();
  const items = sc.items.map((it, k) => { const g = makeItem(it, k); group.add(g); return g; });
  const flies = sc.fireflies ? makeFireflies(sc.fireflies) : [];
  flies.forEach((f) => group.add(f));
  scene.add(group);
  page = { group, items, flies };
  updateText(sc);
}

function goTo(i) {
  if (phase !== 'idle' || i < 0 || i >= SCENES.length) return;
  nextIndex = i; phase = 'closing'; phaseStart = clock.elapsedTime;
  $('textbox').classList.add('fade');
}

// ---------------- 窓のカメラ ----------------
function updateCamera() {
  const { W, H } = dims;
  const e = state.head;
  const z = Math.max(e.z, 5);
  const near = .5, far = 1000, k = near / z;
  // 本は少し上からのぞきこむ（床のページがよく見えるように）
  const ey = e.y + H * VIEW_UP;
  camera.position.set(e.x, ey, z);
  camera.rotation.set(0, 0, 0);
  camera.updateMatrixWorld();
  camera.projectionMatrix.makePerspective((-W / 2 - e.x) * k, (W / 2 - e.x) * k, (H / 2 - ey) * k, (-H / 2 - ey) * k, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// ---------------- 動き ----------------
const clock = new THREE.Clock();
function animate() {
  const dt = Math.min(clock.getDelta(), .1);
  const t = clock.elapsedTime;

  if (state.mode === 'camera' && performance.now() - state.lastSeen > 1200) state.target.set(0, 0, DEFAULT_Z);
  state.head.lerp(state.target, 1 - Math.exp(-dt * 18));
  updateCamera();

  // ページの開け閉め
  let pageE = 1;
  if (phase === 'closing') {
    const k = clamp01((t - phaseStart) / CLOSE_SEC);
    for (const g of page.items) g.userData.e = Math.min(g.userData.e, 1 - easeInOut(k));
    pageE = 1 - k;
    book.back.material.color.setScalar(1 - .45 * k);
    if (k >= 1) { setupPage(nextIndex); phase = 'opening'; phaseStart = t; $('textbox').classList.remove('fade'); }
  } else if (phase === 'opening') {
    const el = t - phaseStart;
    let done = true;
    for (const g of page.items) {
      const k = clamp01((el - g.userData.delay) / OPEN_SEC);
      if (k < 1) done = false;
      g.userData.e = k <= 0 ? 0 : easeOutBack(k);
    }
    pageE = clamp01(el / OPEN_SEC);
    book.back.material.color.setScalar(.55 + .45 * clamp01(el / .4));
    if (done) phase = 'idle';
  }

  const { W, H } = dims;
  for (const g of page.items) {
    const u = g.userData, it = u.it, m = u.mesh, e = u.e;
    let y = 0;
    if (u.hop > 0) { u.hop = Math.max(0, u.hop - dt * 1.8); y += Math.sin((1 - u.hop) * Math.PI) * H * .12; }
    g.position.copy(u.base);
    g.rotation.set(0, 0, 0);
    g.scale.setScalar(1);
    switch (it.anim) {
      case 'sway': g.rotation.z = Math.sin(t * 1.1 + u.ph) * .025; break;
      case 'bob': y += Math.sin(t * 2 + u.ph) * H * .015; break;
      case 'walk': y += Math.abs(Math.sin(t * 5)) * H * .02; g.position.x += Math.sin(t * .5) * W * .05; break;
      case 'twinkle': g.scale.setScalar(1 + Math.sin(t * 3) * .08); g.rotation.z = Math.sin(t) * .12; break;
      case 'fall': {
        const k = (t * .22 + u.ph) % 1;
        g.position.x += (k - .5) * W * 1.1; g.position.y -= k * H * .45; g.rotation.z = -.22;
        g.scale.setScalar(k < .75 ? 1 : 1 - (k - .75) * 4);
        break;
      }
      case 'rise': {
        const k = (t * .1) % 1;
        g.position.y += k * H * .45; g.scale.setScalar(1 - k * .55); g.rotation.z = Math.sin(t * 2) * .1;
        break;
      }
    }
    m.position.y = y;
    if (it.kind === 'stand') {
      g.rotation.x = -(1 - e) * Math.PI / 2;
    } else {
      g.scale.multiplyScalar(Math.max(e, .0001));
    }
  }
  for (const f of page.flies) {
    const u = f.userData;
    f.position.set(u.x + Math.sin(t * .6 + u.ph) * W * .06, u.y + Math.sin(t * .9 + u.ph * 2) * H * .06, u.z + Math.cos(t * .5 + u.ph) * dims.D * .05);
    f.material.opacity = pageE * (.55 + .45 * Math.sin(t * 3 + u.ph * 3));
  }

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

// ---------------- 文章 ----------------
function updateText(sc) {
  $('text').textContent = sc.text;
  $('sub').textContent = sc.sub || '';
  $('textbox').classList.toggle('cover', pageIndex === 0);
  $('prev').disabled = pageIndex === 0;
  $('next').textContent = pageIndex === SCENES.length - 1 ? '↺' : '▶';
  $('next').setAttribute('aria-label', pageIndex === SCENES.length - 1 ? 'さいしょから' : 'つぎのページ');
  const dots = $('dots'); dots.innerHTML = '';
  SCENES.forEach((_, i) => { const d = document.createElement('span'); if (i === pageIndex) d.className = 'on'; dots.appendChild(d); });
}
$('next').addEventListener('click', () => goTo(pageIndex === SCENES.length - 1 ? 0 : pageIndex + 1));
$('prev').addEventListener('click', () => goTo(pageIndex - 1));
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') $('next').click();
  if (e.key === 'ArrowLeft') goTo(pageIndex - 1);
});

// ---------------- タップでぴょん・スワイプでめくる ----------------
const raycaster = new THREE.Raycaster();
let down = null;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (ev) => {
  if (!down) return;
  const dx = ev.clientX - down.x, dy = ev.clientY - down.y, dtm = performance.now() - down.t;
  const d0 = down; down = null;
  if (state.mode === 'camera' && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dtm < 600) {
    if (dx < 0) $('next').click(); else goTo(pageIndex - 1);
    return;
  }
  if (Math.hypot(dx, dy) > 10) return;
  const ndc = new THREE.Vector2(d0.x / innerWidth * 2 - 1, -(d0.y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const targets = page.items.filter((g) => g.userData.it.tap).map((g) => g.userData.mesh);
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
    state.target.set(-nx * dims.W * 1.6 * s, ny * dims.H * 2.2 * s, DEFAULT_Z);
  });
  canvas.addEventListener('pointerup', (ev) => { if (ev.pointerType !== 'mouse') state.target.set(0, 0, DEFAULT_Z); });
  showStatus('', '');
  showHint('画面を指でなぞると、のぞく角度が変わります');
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
        state.raw = { x, y };
        if (!state.center) state.center = { x, y };
        const s = state.strength;
        state.target.set((x - state.center.x) * s, (y - state.center.y) * s, Math.min(Math.max(z, 15), 90));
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
  showHint('顔を画面の正面に。頭をゆっくり動かしてみてね');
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
  clearTimeout(hintTimer); hintTimer = setTimeout(() => { el.style.opacity = 0; }, 4500);
}
function updateDebug() {
  const h = state.head;
  $('debug').textContent =
    `mode: ${state.mode}  追跡: ${state.tracker ? state.tracker.fps : 0} fps\n` +
    `目の位置: x ${h.x.toFixed(1)} / y ${h.y.toFixed(1)} / z ${h.z.toFixed(1)} cm\n` +
    `ページ: ${dims.W.toFixed(1)} × ${dims.H.toFixed(1)} × 奥行き ${dims.D.toFixed(1)} cm`;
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
let fullRequested = false;   // 一度でも全画面をたのんだか（その後に外れたら、もどすボタンを出す）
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
// 全画面がはずれたとき（カメラの許可の画面などで）に出す、大きなボタン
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

// アプリの中のブラウザなら、Chrome で開きなおすボタンを出す
if (isInApp) {
  const url = location.href.replace(/^https?:\/\//, '');
  $('openChrome').href = isAndroid ? `intent://${url}#Intent;scheme=https;package=com.android.chrome;end` : location.href;
  $('inAppNote').style.display = 'block';
  $('openChrome2').href = $('openChrome').href;
}
$('inAppOk').addEventListener('click', () => $('inApp').classList.remove('show'));

function begin(kind) {
  if (canFullscreen && !isStandalone && !isInApp) enterFullscreen();   // ボタンを押したときだけ全画面にできる
  if (!isStandalone) $('full').style.display = 'block';
  if (!canFullscreen && !isStandalone && !isInApp) setTimeout(() => showHint('ホーム画面に追加すると、バーなしの全画面で読めます（⛶ で説明）'), 5000);
  $('intro').style.display = 'none';
  $('gear').style.display = 'block';
  $('book-ui').style.display = 'flex';
  if (kind === 'camera') setupCamera().then(() => setTimeout(showFullPromptIfLost, 500)); else setupDrag();
}
function showFullPromptIfLost() { if (fullRequested) showFullPrompt(); }
$('startCam').addEventListener('click', () => begin('camera'));
$('startDrag').addEventListener('click', () => begin('drag'));
$('gear').addEventListener('click', () => { $('panel').classList.toggle('open'); updateDebug(); });
$('recenter').addEventListener('click', () => {
  if (state.raw) { state.center = { ...state.raw }; showHint('いまの位置を正面にしました'); }
});
$('strength').addEventListener('input', (e) => { state.strength = +e.target.value; });
$('showPreview').addEventListener('change', (e) => $('preview').classList.toggle('show', e.target.checked));
$('flipX').addEventListener('change', (e) => { state.flipX = e.target.checked; state.center = null; });
$('flipY').addEventListener('change', (e) => { state.flipY = e.target.checked; state.center = null; });

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  buildBook();
  setupPage(pageIndex);
  for (const g of page.items) g.userData.e = 1;
  phase = 'idle';
  checkOrientation();
}
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); });

renderer.setSize(window.innerWidth, window.innerHeight, false);
buildBook();
setupPage(0);
phase = 'opening'; phaseStart = 0;
checkOrientation();
requestAnimationFrame(animate);

// 試験用
window.__ehon = { state, goTo, setHead: (x, y, z) => { state.target.set(x, y, z); state.head.set(x, y, z); }, get phase() { return phase; } };
