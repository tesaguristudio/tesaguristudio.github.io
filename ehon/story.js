// 絵本の中身：切り抜きの絵（ART）と、場面（SCENES）。
// お話を差しかえるときは、SCENES を書きかえる。
//
// 場面の部品（items）の書き方
//   kind: 'stand' … ページから起き上がる切り抜き（下のふちが床につく）
//         'float' … 宙に浮かぶもの（月・星・雲など）
//         'flat'  … 床に寝ている絵（池など）
//   art:  ART の名前。opts はその絵への指定
//   x:    左右の位置（-1 = 左はし、1 = 右はし）
//   z:    奥行き（0 = 画面のすぐ奥、1 = いちばん奥のページ）
//   h:    高さ（画面の高さに対する割合）。w を書くと幅（画面の幅に対する割合）で決める
//   y:    float の高さ（-1 = 下はし、1 = 上はし）。ふだんの位置から見たときの、画面の上での高さ。
//         上のほうは文章の枠と重なるので、0.4 くらいまでにする
//   lift: stand を床から持ち上げる量（画面の高さに対する割合）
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
  } }),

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

const FLOOR = { cover: '#f3dfb6', evening: '#b9dc95', night: '#4d6f63', forest: '#37594b', pond: '#4e7a5c', hill: '#47695a' };
const LIGHT = {
  day: { hemi: 1.7, hemiColor: '#ffffff', ground: '#d9c7a0', sun: 2.0, sunColor: '#ffffff' },
  evening: { hemi: 1.5, hemiColor: '#ffe6cf', ground: '#c9a98a', sun: 1.9, sunColor: '#ffd2a0' },
  night: { hemi: 1.15, hemiColor: '#c9d2ff', ground: '#5a5480', sun: 1.2, sunColor: '#d6dcff' },
};

const NIGHT_TREE = { color: '#4f8a6e', light: 'rgba(255,255,255,.12)', trunk: '#6e4e3e' };
const NIGHT_PINE = { color: '#2f6656', light: 'rgba(255,255,255,.12)', trunk: '#6e4e3e' };
const NIGHT_GRASS = { colors: ['#4f8a62', '#3f7554', '#5d9a6c'], flowerColors: ['#c9b8ff', '#fff3b0', '#ffffff'] };

export const SCENES = [
  {
    // 表紙
    sky: 'cover', floor: FLOOR.cover, light: LIGHT.day,
    text: 'ミケと おちてきた ほし',
    sub: '▶ を おして、ページを めくろう',
    items: [
      { kind: 'stand', art: 'tree', opts: { fruit: '#ff8f8f' }, x: -.86, z: .82, h: .62, anim: 'sway' },
      { kind: 'stand', art: 'tree', x: .84, z: .75, h: .55, anim: 'sway' },
      { kind: 'stand', art: 'sign', opts: { lines: ['ミケと', 'おちてきた ほし'] }, x: .05, z: .55, h: .62 },
      { kind: 'stand', art: 'catSit', x: -.55, z: .32, h: .36, tap: true },
      { kind: 'float', art: 'starChar', opts: { face: 'smile' }, x: .6, y: .05, z: .4, h: .2, anim: 'bob', tap: true },
      { kind: 'float', art: 'cloud', x: -.45, y: .25, z: .95, h: .18, anim: 'bob' },
      { kind: 'stand', art: 'grass', x: 0, z: .04, w: 1.08 },
    ],
  },
  {
    sky: 'evening', floor: FLOOR.evening, light: LIGHT.evening,
    text: 'もりの はずれの ちいさな いえに、こねこの ミケが すんで いました。',
    items: [
      { kind: 'float', art: 'sun', x: .6, y: .3, z: 1, h: .28 },
      { kind: 'float', art: 'cloud', x: -.6, y: .25, z: .97, h: .18, anim: 'bob' },
      { kind: 'float', art: 'cloud', x: .05, y: .38, z: .9, h: .13, anim: 'bob' },
      { kind: 'stand', art: 'hills', x: 0, z: .96, w: 1.2, lift: -.22 },
      { kind: 'stand', art: 'pine', x: -.88, z: .55, h: .6, anim: 'sway' },
      { kind: 'stand', art: 'tree', x: -.5, z: .75, h: .62, anim: 'sway' },
      { kind: 'stand', art: 'house', x: .35, z: .58, h: .6 },
      { kind: 'stand', art: 'tree', opts: { fruit: '#ff8f8f' }, x: .86, z: .38, h: .5, anim: 'sway' },
      { kind: 'stand', art: 'catSit', x: -.1, z: .32, h: .32, tap: true },
      { kind: 'stand', art: 'mushroom', x: -.42, z: .2, h: .13, tap: true },
      { kind: 'stand', art: 'grass', x: 0, z: .04, w: 1.08 },
    ],
  },
  {
    sky: 'night', floor: FLOOR.night, light: LIGHT.night,
    text: 'ある よる、そらを みあげて いると、ほしが ひとつ すーっと おちて いきました。',
    items: [
      { kind: 'float', art: 'moon', x: -.62, y: .3, z: 1, h: .26 },
      { kind: 'float', art: 'shootingStar', x: 0, y: .38, z: .92, h: .11, anim: 'fall' },
      { kind: 'stand', art: 'hills', opts: { color: '#4a628a' }, x: 0, z: .96, w: 1.2, lift: -.22 },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: -.86, z: .6, h: .62, anim: 'sway' },
      { kind: 'stand', art: 'house', opts: { lit: true, wall: '#e8dcc3', roof: '#b85d68' }, x: .45, z: .62, h: .6 },
      { kind: 'stand', art: 'tree', opts: NIGHT_TREE, x: .9, z: .3, h: .5, anim: 'sway' },
      { kind: 'stand', art: 'catBack', x: -.12, z: .34, h: .32, tap: true },
      { kind: 'stand', art: 'grass', opts: NIGHT_GRASS, x: 0, z: .04, w: 1.08 },
    ],
  },
  {
    sky: 'forest', floor: FLOOR.forest, light: LIGHT.night, fireflies: 12,
    text: '「どこに おちたのかな？」 ミケは ほしを さがしに、よるの もりへ でかけます。',
    items: [
      { kind: 'float', art: 'moon', x: .72, y: .3, z: 1, h: .2 },
      ...[[-.92, .92, .75], [-.58, .98, .8], [-.22, .9, .72], [.12, .97, .8], [.46, .9, .74], [.84, .96, .78]]
        .map(([x, z, h]) => ({ kind: 'stand', art: 'pine', opts: { color: '#285a4c', light: 'rgba(255,255,255,.1)', trunk: '#5e4335' }, x, z, h })),
      ...[[-.78, .62, .64], [.72, .6, .62], [-.38, .7, .58], [.36, .68, .56]]
        .map(([x, z, h]) => ({ kind: 'stand', art: 'pine', opts: NIGHT_PINE, x, z, h, anim: 'sway' })),
      { kind: 'stand', art: 'catWalk', x: .02, z: .36, h: .3, anim: 'walk', tap: true },
      { kind: 'stand', art: 'mushroom', opts: { color: '#c06fd6' }, x: -.55, z: .25, h: .14, tap: true },
      { kind: 'stand', art: 'mushroom', x: .55, z: .2, h: .11, tap: true },
      { kind: 'stand', art: 'grass', opts: { ...NIGHT_GRASS, flowers: false, seed: 9 }, x: 0, z: .04, w: 1.08 },
    ],
  },
  {
    sky: 'forest', floor: FLOOR.pond, light: LIGHT.night, fireflies: 9,
    text: 'いけの ほとりで、ちいさな ほしが ないて いました。「そらへ かえれなく なっちゃったの」',
    items: [
      ...[[-.85, .95, .72], [-.4, .9, .68], [.2, .96, .74], [.7, .92, .7]]
        .map(([x, z, h]) => ({ kind: 'stand', art: 'pine', opts: { color: '#285a4c', light: 'rgba(255,255,255,.1)', trunk: '#5e4335' }, x, z, h })),
      { kind: 'flat', art: 'pond', x: .12, z: .52, w: .62 },
      { kind: 'stand', art: 'reeds', x: -.3, z: .62, h: .3, anim: 'sway' },
      { kind: 'stand', art: 'reeds', x: .62, z: .45, h: .26, anim: 'sway' },
      { kind: 'stand', art: 'starChar', opts: { face: 'cry' }, x: .3, z: .74, h: .22, anim: 'bob', tap: true },
      { kind: 'stand', art: 'catSit', x: -.45, z: .3, h: .32, tap: true },
      { kind: 'stand', art: 'tree', opts: NIGHT_TREE, x: -.9, z: .4, h: .5, anim: 'sway' },
      { kind: 'stand', art: 'grass', opts: NIGHT_GRASS, x: 0, z: .04, w: 1.08 },
    ],
  },
  {
    sky: 'night', floor: FLOOR.hill, light: LIGHT.night,
    text: 'ミケは ほしを つれて、いちばん たかい おかへ。ほしは 「ありがとう」と いって、そらへ かえって いきました。',
    items: [
      { kind: 'float', art: 'moon', x: .62, y: .28, z: 1, h: .3 },
      { kind: 'stand', art: 'hills', opts: { color: '#3f5a80' }, x: 0, z: .98, w: 1.2, lift: -.22 },
      { kind: 'stand', art: 'hillBig', opts: { color: '#5b8f68' }, x: -.12, z: .62, w: .6 },
      { kind: 'stand', art: 'catBack', x: -.12, z: .6, h: .22, lift: .33, tap: true },
      { kind: 'float', art: 'starChar', opts: { face: 'smile' }, x: -.02, y: .05, z: .56, h: .14, anim: 'rise' },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: -.9, z: .4, h: .55, anim: 'sway' },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: .82, z: .5, h: .6, anim: 'sway' },
      { kind: 'stand', art: 'grass', opts: NIGHT_GRASS, x: 0, z: .04, w: 1.08 },
    ],
  },
  {
    sky: 'end', floor: FLOOR.night, light: LIGHT.night, ending: true,
    text: 'それから まいばん、ミケの いえの うえで、ひとつの ほしが ぴかぴか ひかって います。',
    sub: 'おしまい',
    items: [
      { kind: 'float', art: 'moon', x: -.7, y: .3, z: 1, h: .22 },
      { kind: 'float', art: 'starChar', opts: { face: 'smile' }, x: .62, y: .3, z: .8, h: .16, anim: 'twinkle', tap: true },
      { kind: 'stand', art: 'hills', opts: { color: '#4a628a' }, x: 0, z: .96, w: 1.2, lift: -.22 },
      { kind: 'stand', art: 'house', opts: { lit: true, wall: '#e8dcc3', roof: '#b85d68' }, x: .3, z: .62, h: .6 },
      { kind: 'stand', art: 'pine', opts: NIGHT_PINE, x: -.85, z: .6, h: .6, anim: 'sway' },
      { kind: 'stand', art: 'tree', opts: NIGHT_TREE, x: .88, z: .4, h: .5, anim: 'sway' },
      { kind: 'stand', art: 'catSit', x: -.25, z: .32, h: .32, tap: true },
      { kind: 'stand', art: 'grass', opts: NIGHT_GRASS, x: 0, z: .04, w: 1.08 },
    ],
  },
];
