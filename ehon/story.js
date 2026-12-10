// 絵本の中身：切り抜きの絵（ART）、表紙とページの絵、場面（SCENES）。
// お話を差しかえるときは、SCENES を書きかえる。
//
// 本は机の上に開いて置いてある。画面が机の面で、ページは画面のすぐ下にある。
// 場面の部品（items）の書き方
//   kind: 'stand' … ページから起き上がる切り抜き（下のふちがページにつく）
//         'float' … 宙に浮かぶもの（流れ星・ほしなど）
//         'flat'  … ページにはりついた絵（池など）
//   art:  ART の名前。opts はその絵への指定
//   x:    左右の位置（-1 = 本の左はし、1 = 右はし）
//   r:    前後の位置（0 = 文章のすぐ上の手前、1 = ページのいちばん奥）
//   h:    高さ（本の高さに対する割合）。w を書くと幅（本の幅に対する割合）で決める
//   z:    float の、ページからの高さ（本の高さに対する割合）
//   anim: 'sway' | 'bob' | 'walk' | 'fall' | 'rise' | 'twinkle'
//   tap:  true にすると、タップでぴょんと跳ねる

const OUT = '#5b4634';
const CAT_W = '#fffaf2', CAT_O = '#f4a259', CAT_K = '#4a3b33';

function ell(g, x, y, rx, ry, fill, stroke = OUT, lw = 1.8) {
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function poly(g, pts, fill, stroke = OUT, lw = 1.8) {
  g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.lineJoin = 'round'; g.stroke(); }
}
function clipped(g, clipFn, drawFn) { g.save(); g.beginPath(); clipFn(); g.clip(); drawFn(); g.restore(); }
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// 丸みのある 5 つ角の星
function starPath(g, cx, cy, r1, r2) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r2 : r1;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}
function catFace(g, cx, cy, s = 1) {
  ell(g, cx - 9 * s, cy + 3 * s, 3.4 * s, 4.4 * s, CAT_K, null);
  ell(g, cx + 9 * s, cy + 3 * s, 3.4 * s, 4.4 * s, CAT_K, null);
  ell(g, cx - 7.8 * s, cy + 1.5 * s, 1.2 * s, 1.4 * s, '#fff', null);
  ell(g, cx + 10.2 * s, cy + 1.5 * s, 1.2 * s, 1.4 * s, '#fff', null);
  poly(g, [[cx - 2 * s, cy + 8 * s], [cx + 2 * s, cy + 8 * s], [cx, cy + 10.5 * s]], '#ff9fb2', null);
  g.beginPath(); g.moveTo(cx - 4 * s, cy + 11 * s);
  g.quadraticCurveTo(cx - 2 * s, cy + 14 * s, cx, cy + 11 * s);
  g.quadraticCurveTo(cx + 2 * s, cy + 14 * s, cx + 4 * s, cy + 11 * s);
  g.strokeStyle = OUT; g.lineWidth = 1.4; g.stroke();
  ell(g, cx - 16 * s, cy + 9 * s, 4 * s, 2.6 * s, 'rgba(255,140,160,.6)', null);
  ell(g, cx + 16 * s, cy + 9 * s, 4 * s, 2.6 * s, 'rgba(255,140,160,.6)', null);
}

export const ART = {
  // こねこのミケ（正面・すわり）
  catSit: () => ({ aspect: .8, draw(g) {
    g.lineCap = 'round';
    for (const [c, w] of [[OUT, 11], [CAT_O, 7.5]]) {
      g.beginPath(); g.moveTo(58, 88); g.quadraticCurveTo(82, 84, 74, 58); g.strokeStyle = c; g.lineWidth = w; g.stroke();
    }
    ell(g, 40, 75, 24, 21, CAT_W);
    clipped(g, () => g.ellipse(40, 75, 24, 21, 0, 0, 7), () => ell(g, 26, 84, 11, 10, CAT_O, null));
    ell(g, 40, 75, 24, 21, null);
    ell(g, 31, 94, 7, 5, CAT_W); ell(g, 49, 94, 7, 5, CAT_W);
    poly(g, [[17, 32], [15, 5], [37, 19]], CAT_O); poly(g, [[63, 32], [65, 5], [43, 19]], CAT_K);
    poly(g, [[21, 26], [19, 12], [30, 20]], '#ffb6c1', null);
    ell(g, 40, 40, 26, 23, CAT_W);
    clipped(g, () => g.ellipse(40, 40, 26, 23, 0, 0, 7), () => { ell(g, 21, 29, 14, 13, CAT_O, null); ell(g, 61, 25, 10, 9, CAT_K, null); });
    ell(g, 40, 40, 26, 23, null);
    catFace(g, 40, 40);
  } }),

  // こねこのミケ（うしろ姿・空を見上げる）
  catBack: () => ({ aspect: .8, draw(g) {
    g.lineCap = 'round';
    for (const [c, w] of [[OUT, 11], [CAT_O, 7.5]]) {
      g.beginPath(); g.moveTo(22, 92); g.quadraticCurveTo(4, 90, 10, 66); g.strokeStyle = c; g.lineWidth = w; g.stroke();
    }
    ell(g, 40, 74, 25, 23, CAT_W);
    clipped(g, () => g.ellipse(40, 74, 25, 23, 0, 0, 7), () => { ell(g, 52, 70, 14, 13, CAT_O, null); ell(g, 28, 86, 9, 8, CAT_K, null); });
    ell(g, 40, 74, 25, 23, null);
    poly(g, [[18, 30], [18, 4], [37, 18]], CAT_K); poly(g, [[62, 30], [62, 4], [43, 18]], CAT_O);
    ell(g, 40, 36, 25, 22, CAT_W);
    clipped(g, () => g.ellipse(40, 36, 25, 22, 0, 0, 7), () => { ell(g, 58, 26, 13, 12, CAT_O, null); ell(g, 24, 24, 9, 8, CAT_K, null); });
    ell(g, 40, 36, 25, 22, null);
  } }),

  // こねこのミケ（横向き・あるく）
  catWalk: () => ({ aspect: 1.3, draw(g) {
    g.lineCap = 'round';
    for (const [c, w] of [[OUT, 11], [CAT_O, 7.5]]) {
      g.beginPath(); g.moveTo(34, 60); g.quadraticCurveTo(8, 56, 14, 26); g.strokeStyle = c; g.lineWidth = w; g.stroke();
    }
    for (const [x, d] of [[42, 2], [57, -2], [80, 2], [95, -2]]) {
      g.beginPath(); g.roundRect(x - 5, 68 + d, 10, 27 - d, 5); g.fillStyle = CAT_W; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
    }
    ell(g, 68, 62, 38, 20, CAT_W);
    clipped(g, () => g.ellipse(68, 62, 38, 20, 0, 0, 7), () => { ell(g, 50, 56, 15, 13, CAT_O, null); ell(g, 84, 74, 10, 8, CAT_K, null); });
    ell(g, 68, 62, 38, 20, null);
    poly(g, [[85, 30], [85, 8], [100, 21]], CAT_O); poly(g, [[117, 30], [119, 8], [104, 21]], CAT_K);
    ell(g, 101, 40, 23, 20, CAT_W);
    clipped(g, () => g.ellipse(101, 40, 23, 20, 0, 0, 7), () => ell(g, 86, 30, 12, 11, CAT_O, null));
    ell(g, 101, 40, 23, 20, null);
    catFace(g, 103, 38, .85);
  } }),

  // ほし（顔つき）。opts.face = 'smile' | 'cry'
  starChar: (o = {}) => ({ aspect: 1, glow: true, draw(g) {
    g.lineJoin = 'round';
    starPath(g, 50, 54, 42, 20);
    g.strokeStyle = OUT; g.lineWidth = 11; g.stroke();
    g.fillStyle = '#ffd84d'; g.fill(); g.strokeStyle = '#ffd84d'; g.lineWidth = 7; g.stroke();
    starPath(g, 47, 50, 26, 12); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill();
    if (o.face === 'cry') {
      for (const x of [41, 59]) { g.beginPath(); g.arc(x, 55, 4, Math.PI * 1.1, Math.PI * 1.9); g.strokeStyle = OUT; g.lineWidth = 2.2; g.stroke(); }
      g.beginPath(); g.arc(50, 70, 5, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      for (const x of [37, 63]) { g.beginPath(); g.moveTo(x, 59); g.quadraticCurveTo(x - 4, 66, x, 68); g.quadraticCurveTo(x + 4, 66, x, 59); g.fillStyle = '#7fc8ff'; g.fill(); }
    } else {
      for (const x of [41, 59]) { g.beginPath(); g.arc(x, 57, 4, Math.PI * 1.1, Math.PI * 1.9); g.strokeStyle = OUT; g.lineWidth = 2.2; g.stroke(); }
      g.beginPath(); g.arc(50, 62, 6, Math.PI * .15, Math.PI * .85); g.stroke();
    }
    ell(g, 34, 64, 4, 2.6, 'rgba(255,140,120,.55)', null); ell(g, 66, 64, 4, 2.6, 'rgba(255,140,120,.55)', null);
  } }),

  // ながれぼし
  shootingStar: () => ({ aspect: 3, glow: true, draw(g) {
    const gr = g.createLinearGradient(0, 0, 250, 0);
    gr.addColorStop(0, 'rgba(255,240,170,0)'); gr.addColorStop(1, 'rgba(255,240,170,.95)');
    g.beginPath(); g.moveTo(10, 50); g.lineTo(250, 30); g.lineTo(250, 70); g.closePath(); g.fillStyle = gr; g.fill();
    g.lineJoin = 'round';
    starPath(g, 255, 50, 34, 16); g.strokeStyle = OUT; g.lineWidth = 7; g.stroke(); g.fillStyle = '#ffe36b'; g.fill();
  } }),

  house: (o = {}) => ({ aspect: 1,
    draw(g) {
      g.beginPath(); g.rect(66, 10, 11, 26); g.fillStyle = '#b5826a'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
      g.beginPath(); g.rect(16, 46, 68, 54); g.fillStyle = o.wall || '#fff1d6'; g.fill(); g.stroke();
      poly(g, [[6, 50], [50, 10], [94, 50]], o.roof || '#e9727a');
      for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(20 + i * 6, 44 - i * 5); g.lineTo(80 - i * 6, 44 - i * 5); g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 1.5; g.stroke(); }
      g.beginPath(); g.roundRect(26, 58, 22, 20, 3); g.fillStyle = o.lit ? '#ffe07a' : '#a9d6f5'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
      g.beginPath(); g.moveTo(37, 58); g.lineTo(37, 78); g.moveTo(26, 68); g.lineTo(48, 68); g.stroke();
      g.beginPath(); g.moveTo(58, 100); g.lineTo(58, 72); g.arc(67, 72, 9, Math.PI, 0); g.lineTo(76, 100); g.fillStyle = '#b5826a'; g.fill(); g.stroke();
      ell(g, 72, 88, 1.6, 1.6, '#ffd84d', null);
    },
    glowDraw: o.lit ? (g) => { g.beginPath(); g.roundRect(26, 58, 22, 20, 3); g.fillStyle = '#ffe07a'; g.fill(); } : null,
  }),

  tree: (o = {}) => ({ aspect: .8, draw(g) {
    poly(g, [[33, 100], [36, 56], [44, 56], [47, 100]], o.trunk || '#a0714f');
    const c = [[40, 36, 28], [18, 52, 17], [62, 52, 17], [40, 58, 16]];
    g.fillStyle = OUT; c.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r + 1.8, 0, 7); g.fill(); });
    g.fillStyle = o.color || '#7cc576'; c.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    ell(g, 31, 27, 9, 7, o.light || 'rgba(255,255,255,.25)', null);
    ell(g, 16, 48, 5, 4, o.light || 'rgba(255,255,255,.25)', null);
    if (o.fruit) for (const [x, y] of [[50, 40], [28, 55], [62, 56], [42, 22]]) ell(g, x, y, 3, 3, o.fruit, OUT, 1.2);
  } }),

  pine: (o = {}) => ({ aspect: .62, draw(g) {
    g.beginPath(); g.rect(27, 84, 8, 16); g.fillStyle = o.trunk || '#8b5e45'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
    const tiers = [[[31, 2], [7, 40], [55, 40]], [[31, 22], [3, 64], [59, 64]], [[31, 44], [0, 88], [62, 88]]];
    for (const t of tiers.slice().reverse()) poly(g, t, o.color || '#3f8a6b');
    for (const t of tiers) poly(g, [t[0], [t[0][0] - 6, t[1][1] - 2], [t[0][0], t[1][1] - 6]], o.light || 'rgba(255,255,255,.18)', null);
  } }),

  hills: (o = {}) => ({ aspect: 4, draw(g) {
    g.beginPath(); g.moveTo(0, 100); g.lineTo(0, 60);
    g.quadraticCurveTo(45, 18, 95, 46); g.quadraticCurveTo(145, 8, 205, 40);
    g.quadraticCurveTo(265, 6, 315, 42); g.quadraticCurveTo(365, 22, 400, 52); g.lineTo(400, 100); g.closePath();
    g.fillStyle = o.color || '#a9c98a'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
    const r = rng(3); g.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = 0; i < 30; i++) { g.beginPath(); g.arc(r() * 400, 60 + r() * 38, 2 + r() * 2.5, 0, 7); g.fill(); }
  } }),

  hillBig: (o = {}) => ({ aspect: 2.6, draw(g) {
    g.beginPath(); g.moveTo(0, 100); g.lineTo(0, 86); g.bezierCurveTo(50, 6, 210, 6, 260, 86); g.lineTo(260, 100); g.closePath();
    g.fillStyle = o.color || '#6aa56e'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
    const r = rng(11);
    for (let i = 0; i < 26; i++) {
      const x = 30 + r() * 200, y = 40 + r() * 55;
      g.beginPath(); g.moveTo(x - 3, y + 3); g.lineTo(x, y - 4); g.lineTo(x + 3, y + 3); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1.4; g.stroke();
    }
    if (o.cat) { g.save(); g.translate(130 - 40 * .34, -5); g.scale(.34, .34); ART.catBack().draw(g); g.restore(); }
  } }),

  // いちばん奥に立つ空の板（上のふちは雲の形）。opts.sky = 空の種類、sun / moon / hills
  backdrop: (o = {}) => { const aspect = o.aspect || 4; return { aspect, draw(g) {
    const w = 100 * aspect;
    const shape = () => {
      g.beginPath(); g.moveTo(0, 100); g.lineTo(0, 26);
      const n = Math.round(aspect * 3), step = w / n;
      for (let i = 0; i < n; i++) g.quadraticCurveTo(step * (i + .5), 4 + (i % 2) * 8, step * (i + 1), 22 + (i % 3) * 3);
      g.lineTo(w, 100); g.closePath();
    };
    g.save(); shape(); g.clip();
    drawSky(g, w, 100, o.sky || 'evening');
    if (o.sun) { ell(g, w * .78, 52, 17, 17, '#ffb07a', null); ell(g, w * .78, 52, 13, 13, '#ff9a5a', OUT, 1.4); }
    if (o.moon) { ell(g, w * .2, 44, 14, 14, '#fff3b0', OUT, 1.4); ell(g, w * .2 - 4, 40, 3, 3, '#f2df8a', null); ell(g, w * .2 + 5, 48, 4, 4, '#f2df8a', null); }
    if (o.hills) {
      g.beginPath(); g.moveTo(0, 100); g.lineTo(0, 74);
      const n = Math.round(aspect * 1.5), step = w / n;
      for (let i = 0; i < n; i++) g.quadraticCurveTo(step * (i + .5), 50 + (i % 2) * 10, step * (i + 1), 72);
      g.lineTo(w, 100); g.closePath(); g.fillStyle = o.hills; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.4; g.stroke();
    }
    g.restore();
    shape(); g.strokeStyle = OUT; g.lineWidth = 2; g.stroke();
  } }; },

  grass: (o = {}) => ({ aspect: 12, draw(g) {
    const r = rng(o.seed || 5);
    const cols = o.colors || ['#7cc576', '#5fb36a', '#93d27f'];
    for (let i = 0; i < 170; i++) {
      const x = r() * 1200, hgt = 30 + r() * 45, w = 6 + r() * 6;
      poly(g, [[x - w, 100], [x + (r() - .5) * 10, 100 - hgt], [x + w, 100]], cols[i % cols.length], OUT, 1.2);
    }
    if (o.flowers !== false) {
      const fc = o.flowerColors || ['#ff9ec4', '#ffd84d', '#ffffff', '#c49bff'];
      for (let i = 0; i < 30; i++) {
        const x = 20 + r() * 1160, y = 40 + r() * 35, c = fc[i % fc.length];
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, 100); g.strokeStyle = '#4f8a4f'; g.lineWidth = 2; g.stroke();
        for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; ell(g, x + Math.cos(a) * 5, y + Math.sin(a) * 5, 4, 4, c, OUT, 1); }
        ell(g, x, y, 3, 3, '#ffb347', null);
      }
    }
    g.beginPath(); g.rect(0, 88, 1200, 12); g.fillStyle = cols[1]; g.fill();
  } }),

  cloud: () => ({ aspect: 1.8, draw(g) {
    const c = [[50, 62, 28], [88, 46, 36], [128, 62, 28], [70, 70, 24], [108, 70, 24]];
    g.fillStyle = OUT; c.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r + 1.8, 0, 7); g.fill(); });
    g.fillStyle = '#ffffff'; c.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); });
    ell(g, 80, 40, 14, 8, 'rgba(255,240,250,.9)', null);
  } }),

  moon: () => ({ aspect: 1, glow: true, draw(g) {
    ell(g, 50, 50, 44, 44, '#fff3b0');
    for (const [x, y, r] of [[34, 38, 8], [62, 60, 11], [58, 30, 5], [36, 66, 6]]) ell(g, x, y, r, r, '#f2df8a', null);
  } }),

  sun: () => ({ aspect: 1, glow: true, draw(g) {
    ell(g, 50, 50, 40, 40, '#ffb07a', null);
    ell(g, 50, 50, 32, 32, '#ff9a5a');
  } }),

  mushroom: (o = {}) => ({ aspect: .9, draw(g) {
    g.beginPath(); g.roundRect(34, 48, 22, 52, 8); g.fillStyle = '#fff4e0'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke();
    g.beginPath(); g.moveTo(4, 56); g.bezierCurveTo(4, 6, 86, 6, 86, 56); g.closePath(); g.fillStyle = o.color || '#ef6f6c'; g.fill(); g.stroke();
    for (const [x, y, r] of [[26, 34, 6], [50, 22, 7], [70, 38, 5], [44, 46, 4]]) ell(g, x, y, r, r, '#fff', null);
  } }),

  reeds: () => ({ aspect: .45, draw(g) {
    for (const [x0, x1, top] of [[10, 6, 20], [22, 26, 6], [34, 40, 24]]) {
      g.beginPath(); g.moveTo(x0, 100); g.quadraticCurveTo(x0, 60, x1, top); g.strokeStyle = OUT; g.lineWidth = 5; g.lineCap = 'round'; g.stroke();
      g.strokeStyle = '#6fae5f'; g.lineWidth = 3; g.stroke();
    }
    ell(g, 26, 14, 4.5, 11, '#9b6a4a'); ell(g, 7, 30, 4, 9, '#9b6a4a');
  } }),

  pond: () => ({ aspect: 2, draw(g) {
    ell(g, 100, 50, 96, 46, '#7fb8e8', OUT, 2.4);
    for (const [rx, ry] of [[70, 30], [40, 16]]) ell(g, 100, 52, rx, ry, null, 'rgba(255,255,255,.55)', 2);
    for (const [x, y] of [[40, 40], [150, 62], [128, 30]]) {
      g.beginPath(); g.moveTo(x, y); g.arc(x, y, 11, .4, Math.PI * 2 - .1); g.closePath(); g.fillStyle = '#6fbf73'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.4; g.stroke();
    }
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ell(g, 150 + Math.cos(a) * 4, 60 + Math.sin(a) * 4, 3.5, 3.5, '#ffb6d0', OUT, 1); }
  } }),

  sign: (o = {}) => ({ aspect: 1.6, draw(g) {
    for (const x of [30, 120]) { g.beginPath(); g.rect(x, 50, 10, 50); g.fillStyle = '#b5826a'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.8; g.stroke(); }
    g.beginPath(); g.roundRect(4, 6, 152, 66, 10); g.fillStyle = '#f1c38f'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 2.2; g.stroke();
    g.beginPath(); g.roundRect(10, 12, 140, 54, 7); g.strokeStyle = 'rgba(91,70,52,.35)'; g.lineWidth = 1.4; g.stroke();
    g.fillStyle = '#5b3a29'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = o.lines || [];
    lines.forEach((t, i) => {
      g.font = `bold ${i === 0 ? 15 : 19}px "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif`;
      g.fillText(t, 80, 28 + i * 23);
    });
  } }),
};

// 空（いちばん奥のページ）の絵
export function drawSky(g, w, h, kind) {
  const skies = {
    cover: ['#ffd9e8', '#fff0d9', '#fff7e8'],
    evening: ['#9fbfff', '#ffc6a8', '#ffe6bf'],
    night: ['#1b2152', '#33397d', '#5b4f9e'],
    forest: ['#152040', '#24345e', '#3b4f73'],
    end: ['#151b47', '#2c3278', '#584a9a'],
  };
  const c = skies[kind] || skies.cover;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, c[0]); gr.addColorStop(.6, c[1]); gr.addColorStop(1, c[2]);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const r = rng(kind.length * 7 + 1);
  const night = kind === 'night' || kind === 'forest' || kind === 'end';
  const n = kind === 'end' ? 160 : night ? 90 : 0;
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h * .75, s = 1.5 + r() * 3.5;
    g.fillStyle = `rgba(255,250,220,${.4 + r() * .6})`;
    if (s > 4) { g.lineJoin = 'round'; starPath(g, x, y, s, s * .45); g.fill(); } else { g.beginPath(); g.arc(x, y, s * .5, 0, 7); g.fill(); }
  }
  if (!night) {
    g.fillStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(r() * w, r() * h * .6, 1 + r() * 2, 0, 7); g.fill(); }
  }
}

// ---------------- 表紙 ----------------
export const TITLE = ['ミケと', 'おちてきた ほし'];
export function drawCover(g, w, h) {
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#e9817a'); gr.addColorStop(1, '#cf5f63');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  // 背の近くのみぞ
  g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(w * .035, 0, w * .012, h);
  // 絵の窓
  const u = h / 100;
  const fx = w * .12, fy = h * .3, fw = w * .8, fh = h * .5;
  g.save(); g.translate(fx, fy); g.beginPath(); g.roundRect(0, 0, fw, fh, 3 * u); g.clip(); drawSky(g, fw, fh, 'night');
  g.fillStyle = '#4d6f63'; g.fillRect(0, fh * .8, fw, fh * .2);
  const s1 = fh * .55 / 100; g.save(); g.translate(fw * .5 - 40 * s1, fh * .3); g.scale(s1, s1); ART.catBack().draw(g); g.restore();
  const s2 = fh * .26 / 100; g.save(); g.translate(fw * .64, fh * .06); g.scale(s2, s2); ART.starChar({ face: 'smile' }).draw(g); g.restore();
  g.restore();
  g.lineWidth = .8 * u; g.strokeStyle = '#fff3e0'; g.beginPath(); g.roundRect(fx, fy, fw, fh, 3 * u); g.stroke();
  // 題名
  g.fillStyle = '#fff8ec'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${7 * u}px "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif`;
  g.fillText(TITLE[0], w * .52, h * .1);
  g.font = `bold ${10 * u}px "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif`;
  g.fillText(TITLE[1], w * .52, h * .2);
  g.font = `${4.2 * u}px "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif`;
  g.fillStyle = 'rgba(255,248,236,.85)';
  g.fillText('とびだす えほん', w * .52, h * .9);
  // 金のふち
  g.strokeStyle = 'rgba(255,230,170,.7)'; g.lineWidth = .6 * u; g.strokeRect(w * .07, h * .03, w * .9, h * .94);
}

// ---------------- ページ（印刷されている絵と文章） ----------------
export const TEXT_AREA = .32;   // ページの下から、文章をのせる部分の割合
const FONT = '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif';

// 分かち書きの区切り（空白）で折り返す
function wrapJa(g, text, maxW) {
  const tokens = text.split(/(?<= )/);
  const lines = []; let cur = '';
  for (const t of tokens) {
    if (g.measureText(cur + t).width <= maxW || !cur) cur += t;
    else { lines.push(cur.trimEnd()); cur = t; }
    while (g.measureText(cur.trimEnd()).width > maxW) {
      let k = cur.length - 1; while (k > 1 && g.measureText(cur.slice(0, k)).width > maxW) k--;
      lines.push(cur.slice(0, k)); cur = cur.slice(k);
    }
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}

export function drawPage(g, w, h, sc, side, pageNo) {
  g.fillStyle = '#fbf4e3'; g.fillRect(0, 0, w, h);
  const textTop = h * (1 - TEXT_AREA);
  // 地面の絵
  const gr = g.createLinearGradient(0, 0, 0, textTop);
  gr.addColorStop(0, sc.ground[0]); gr.addColorStop(1, sc.ground[1]);
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, textTop - h * .04);
  const n = 7;
  for (let i = n; i > 0; i--) g.quadraticCurveTo(w * (i - .5) / n, textTop + h * .015, w * (i - 1) / n, textTop - h * .04);
  g.closePath(); g.fill();
  const r = rng((side === 'L' ? 3 : 7) + sc.text.length);
  for (let i = 0; i < 26; i++) {
    const x = r() * w, y = h * .05 + r() * (textTop - h * .14);
    g.fillStyle = `rgba(255,255,255,${.12 + r() * .15})`;
    g.beginPath(); g.arc(x, y, h * (.004 + r() * .006), 0, 7); g.fill();
  }
  // 文章
  const fs = h * .062, margin = w * .1;
  g.font = `${fs}px ${FONT}`; g.fillStyle = '#3b2f2a'; g.textBaseline = 'top';
  const lines = wrapJa(g, sc.text, w - margin * 2);
  const half = lines.length >= 2 ? Math.ceil(lines.length / 2) : lines.length;
  const mine = side === 'L' ? lines.slice(0, half) : lines.slice(half);
  mine.forEach((t, k) => { g.textAlign = 'left'; g.fillText(t, margin, textTop + h * .055 + k * fs * 1.6); });
  if (side === 'R' && sc.sub) {
    g.font = `bold ${fs * 1.15}px ${FONT}`; g.textAlign = 'right'; g.fillStyle = '#c55a62';
    g.fillText(sc.sub, w - margin, h - fs * 2.2);
  }
  // ページ番号
  g.font = `${fs * .6}px ${FONT}`; g.fillStyle = '#a8977f'; g.textAlign = side === 'L' ? 'left' : 'right';
  g.fillText(String(pageNo), side === 'L' ? w * .05 : w * .95, h - fs * 1.1);
  // 紙のざらざら・とじ目のかげ
  const sh = g.createLinearGradient(side === 'L' ? w : 0, 0, side === 'L' ? w * .88 : w * .12, 0);
  sh.addColorStop(0, 'rgba(70,45,25,.28)'); sh.addColorStop(1, 'rgba(70,45,25,0)');
  g.fillStyle = sh; g.fillRect(0, 0, w, h);
}

// 机の木目
export function drawDesk(g, w, h) {
  g.fillStyle = '#a8784f'; g.fillRect(0, 0, w, h);
  const r = rng(21);
  for (let i = 0; i < 160; i++) {
    const y = r() * h, a = .05 + r() * .12;
    g.strokeStyle = r() < .5 ? `rgba(80,45,20,${a})` : `rgba(255,220,170,${a * .7})`;
    g.lineWidth = 1 + r() * 3;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= w; x += w / 8) g.lineTo(x, y + Math.sin(x / w * 6 + i) * h * .006);
    g.stroke();
  }
  for (let i = 0; i < 6; i++) { // ふし
    const x = r() * w, y = r() * h;
    g.strokeStyle = 'rgba(80,45,20,.15)'; g.lineWidth = 2;
    for (let k = 1; k < 5; k++) { g.beginPath(); g.ellipse(x, y, k * 8, k * 3, 0, 0, 7); g.stroke(); }
  }
}

// ---------------- 場面 ----------------
const NIGHT_TREE = { color: '#4f8a6e', light: 'rgba(255,255,255,.12)', trunk: '#6e4e3e' };
const NIGHT_PINE = { color: '#2f6656', light: 'rgba(255,255,255,.12)', trunk: '#6e4e3e' };
const DARK_PINE = { color: '#285a4c', light: 'rgba(255,255,255,.1)', trunk: '#5e4335' };
const BACK = (o) => ({ kind: 'stand', art: 'backdrop', opts: { aspect: 6, ...o }, x: 0, r: 1, w: .96 });

export const SCENES = [
  {
    ground: ['#a9d48a', '#cde8b0'],
    text: 'もりの はずれの ちいさな いえに、こねこの ミケが すんで いました。',
    items: [
      BACK({ sky: 'evening', sun: true, hills: '#9cc785' }),
      { kind: 'stand', art: 'pine', x: -.86, r: .62, h: .42, anim: 'sway' },
      { kind: 'stand', art: 'tree', x: -.52, r: .8, h: .44, anim: 'sway' },
      { kind: 'stand', art: 'house', x: .3, r: .66, h: .42 },
      { kind: 'stand', art: 'tree', opts: { fruit: '#ff8f8f' }, x: .82, r: .4, h: .36, anim: 'sway' },
      { kind: 'stand', art: 'catSit', x: -.12, r: .3, h: .26, tap: true },
      { kind: 'stand', art: 'mushroom', x: -.42, r: .1, h: .1, tap: true },
      { kind: 'float', art: 'cloud', x: -.3, r: .8, z: .3, h: .12, anim: 'bob' },
    ],
  },
  {
    ground: ['#4f7466', '#6f927e'],
    text: 'ある よる、そらを みあげて いると、ほしが ひとつ すーっと おちて いきました。',
    items: [
      BACK({ sky: 'night', moon: true, hills: '#4a628a' }),
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: -.86, r: .6, h: .45, anim: 'sway' },
      { kind: 'stand', art: 'house', opts: { lit: true, wall: '#e8dcc3', roof: '#b85d68' }, x: .42, r: .68, h: .42 },
      { kind: 'stand', art: 'tree', opts: NIGHT_TREE, x: .86, r: .3, h: .36, anim: 'sway' },
      { kind: 'stand', art: 'catBack', x: -.15, r: .3, h: .26, tap: true },
      { kind: 'float', art: 'shootingStar', x: 0, r: .85, z: .62, h: .09, anim: 'fall' },
    ],
  },
  {
    ground: ['#36594a', '#557a63'], fireflies: 12,
    text: '「どこに おちたのかな？」 ミケは ほしを さがしに、よるの もりへ でかけます。',
    items: [
      BACK({ sky: 'forest', moon: true, hills: '#2f4f5e' }),
      ...[[-.9, .92, .48], [-.55, .97, .52], [-.18, .9, .5], [.18, .96, .52], [.52, .9, .5], [.88, .95, .5]]
        .map(([x, r, h]) => ({ kind: 'stand', art: 'pine', opts: DARK_PINE, x, r, h })),
      ...[[-.75, .62, .42], [.7, .6, .42], [-.35, .7, .38], [.36, .68, .38]]
        .map(([x, r, h]) => ({ kind: 'stand', art: 'pine', opts: NIGHT_PINE, x, r, h, anim: 'sway' })),
      { kind: 'stand', art: 'catWalk', x: 0, r: .3, h: .24, anim: 'walk', tap: true },
      { kind: 'stand', art: 'mushroom', opts: { color: '#c06fd6' }, x: -.55, r: .15, h: .11, tap: true },
      { kind: 'stand', art: 'mushroom', x: .55, r: .1, h: .09, tap: true },
    ],
  },
  {
    ground: ['#3f6a52', '#5d8a68'], fireflies: 9,
    text: 'いけの ほとりで、ちいさな ほしが ないて いました。「そらへ かえれなく なっちゃったの」',
    items: [
      BACK({ sky: 'forest', hills: '#2f4f5e' }),
      ...[[-.85, .9, .48], [-.4, .86, .45], [.2, .92, .5], [.7, .88, .47]]
        .map(([x, r, h]) => ({ kind: 'stand', art: 'pine', opts: DARK_PINE, x, r, h })),
      { kind: 'flat', art: 'pond', x: .15, r: .45, w: .42 },
      { kind: 'stand', art: 'reeds', x: -.18, r: .62, h: .22, anim: 'sway' },
      { kind: 'stand', art: 'reeds', x: .58, r: .4, h: .2, anim: 'sway' },
      { kind: 'stand', art: 'starChar', opts: { face: 'cry' }, x: .32, r: .64, h: .17, anim: 'bob', tap: true },
      { kind: 'stand', art: 'catSit', x: -.45, r: .3, h: .26, tap: true },
      { kind: 'stand', art: 'tree', opts: NIGHT_TREE, x: -.88, r: .42, h: .36, anim: 'sway' },
    ],
  },
  {
    ground: ['#46695a', '#6a8f78'],
    text: 'ミケは ほしを つれて、いちばん たかい おかへ。ほしは 「ありがとう」と いって、そらへ かえって いきました。',
    items: [
      BACK({ sky: 'night', moon: true, hills: '#3f5a80' }),
      { kind: 'stand', art: 'hillBig', opts: { color: '#5b8f68', cat: true }, x: -.08, r: .62, w: .38 },
      { kind: 'float', art: 'starChar', opts: { face: 'smile' }, x: -.04, r: .58, z: .2, h: .11, anim: 'rise' },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: -.86, r: .45, h: .42, anim: 'sway' },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: .8, r: .52, h: .45, anim: 'sway' },
      { kind: 'stand', art: 'mushroom', x: .45, r: .15, h: .09, tap: true },
    ],
  },
  {
    ground: ['#4f7466', '#6f927e'],
    text: 'それから まいばん、ミケの いえの うえで、ひとつの ほしが ぴかぴか ひかって います。',
    sub: 'おしまい',
    items: [
      BACK({ sky: 'end', moon: true, hills: '#4a628a' }),
      { kind: 'float', art: 'starChar', opts: { face: 'smile' }, x: .5, r: .8, z: .32, h: .13, anim: 'twinkle', tap: true },
      { kind: 'stand', art: 'house', opts: { lit: true, wall: '#e8dcc3', roof: '#b85d68' }, x: .28, r: .66, h: .42 },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: -.84, r: .6, h: .45, anim: 'sway' },
      { kind: 'stand', art: 'tree', opts: NIGHT_TREE, x: .86, r: .38, h: .36, anim: 'sway' },
      { kind: 'stand', art: 'catSit', x: -.25, r: .3, h: .26, tap: true },
    ],
  },
];
