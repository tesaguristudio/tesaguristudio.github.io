// インカメラで顔（黒目）の位置を追いかけて、画面から見た目の位置（cm）を返す。
// 映像はこの端末の中だけで使う。
//
// 遅れを少なくするために：
//  - 顔を見つける処理は、できれば別のスレッド（ワーカー）で動かす
//  - 映像を撮った時刻（t）もいっしょに返す。表示する時刻までの動きを、使う側で先読みできる

const MP_VER = '0.10.21';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const IPD_CM = 6.3;        // 黒目と黒目のあいだ（大人の平均）
const CAM_HFOV_DEG = 66;   // インカメラの画角（長い辺方向・おおよそ）。ずれは「距離あわせ」で直す

export async function startHeadTracking({ video, onEye, onStatus }) {
  onStatus('warn', 'カメラを準備しています…');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } }, audio: false,
  });
  video.srcObject = stream;
  await video.play().catch(() => {});

  onStatus('warn', '顔を見つける仕組みを読み込み中…');
  const info = { fps: 0, worker: false };
  let count = 0, fpsT = performance.now(), lastSeen = 0;
  const handle = (lm, vw, vh, t) => {
    count++;
    const now = performance.now();
    if (now - fpsT > 1000) { info.fps = count; count = 0; fpsT = now; }
    const eye = lm && eyeFromLandmarks(lm, vw, vh);
    if (eye) {
      lastSeen = now; eye.t = t;
      onEye(eye);
      onStatus('ok', `追跡中 ・ 画面まで約 ${Math.round(eye.z)} cm`);
    } else if (now - lastSeen > 600) {
      onEye(null);
      onStatus('warn', '顔が見つかりません');
    }
  };

  // 映像の1コマごとに呼ぶ。撮った時刻がわかるときは、その時刻を使う
  const eachFrame = (fn) => {
    if (video.requestVideoFrameCallback) {
      const cb = (now, meta) => { fn(meta && meta.captureTime ? meta.captureTime : now - 25); video.requestVideoFrameCallback(cb); };
      video.requestVideoFrameCallback(cb);
    } else {
      let last = -1;
      const loop = () => { if (video.readyState >= 2 && video.currentTime !== last) { last = video.currentTime; fn(performance.now() - 25); } requestAnimationFrame(loop); };
      loop();
    }
  };

  if (await startWorker(video, handle, eachFrame)) { info.worker = true; return info; }
  await startMainThread(video, handle, eachFrame);
  return info;
}

// ---- ワーカーで動かす（うまくいかない端末では false を返す） ----
async function startWorker(video, handle, eachFrame) {
  if (!window.Worker || !window.createImageBitmap || typeof OffscreenCanvas === 'undefined') return false;
  let worker;
  try { worker = new Worker(new URL('./track-worker.js?v=11', import.meta.url)); }
  catch (e) { return false; }
  const ok = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 25000);
    worker.onmessage = (e) => {
      if (e.data.type === 'ready') { clearTimeout(timer); resolve(true); }
      if (e.data.type === 'error') { clearTimeout(timer); console.warn('ワーカーで動かせませんでした', e.data.message); resolve(false); }
    };
    worker.onerror = (e) => { clearTimeout(timer); console.warn('ワーカーで動かせませんでした', e.message); resolve(false); };
    worker.postMessage({ type: 'init', mpUrl: MP_URL, modelUrl: MODEL_URL });
  });
  if (!ok) { worker.terminate(); return false; }

  let busy = false, ts = 0;
  worker.onmessage = (e) => {
    if (e.data.type !== 'result') return;
    busy = false;
    const lm = e.data.lm && { 468: e.data.lm[0], 473: e.data.lm[1], 33: e.data.lm[2], 263: e.data.lm[3] };
    handle(lm, e.data.w, e.data.h, e.data.t);
  };
  eachFrame(async (t) => {
    if (busy || video.readyState < 2) return;   // ひとつずつ。終わってないときは、そのコマはとばす
    busy = true;
    try {
      const bitmap = await createImageBitmap(video);
      ts = Math.max(ts + 1, Math.round(performance.now()));
      worker.postMessage({ type: 'frame', bitmap, ts, t, w: video.videoWidth, h: video.videoHeight }, [bitmap]);
    } catch (e) { busy = false; }
  });
  return true;
}

// ---- いままでどおり、同じスレッドで動かす ----
async function startMainThread(video, handle, eachFrame) {
  const { FaceLandmarker, FilesetResolver } = await import(`${MP_URL}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO', numFaces: 1,
  });
  let landmarker;
  try {
    landmarker = await FaceLandmarker.createFromOptions(files, opts('GPU'));
  } catch (e) {
    console.warn('GPU が使えないので CPU で動かします', e);
    landmarker = await FaceLandmarker.createFromOptions(files, opts('CPU'));
  }
  let ts = 0;
  eachFrame((t) => {
    if (video.readyState < 2) return;
    ts = Math.max(ts + 1, Math.round(performance.now()));
    const res = landmarker.detectForVideo(video, ts);
    handle(res.faceLandmarks && res.faceLandmarks[0], video.videoWidth, video.videoHeight, t);
  });
}

function eyeFromLandmarks(lm, vw, vh) {
  // 黒目の中心（468, 473）。無ければ目じり（33, 263）で代用
  const a = lm[468] || lm[33], b = lm[473] || lm[263];
  if (!a || !b) return null;
  const ipdScale = lm[468] ? 1 : 1.42;
  const px = Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh) / ipdScale;
  if (px < 4) return null;
  const f = (Math.max(vw, vh) / 2) / Math.tan(CAM_HFOV_DEG / 2 * Math.PI / 180);
  const z = IPD_CM * f / px;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  // インカメラの映像は、こちらから見ると左右が反対
  return { x: -(mx - .5) * vw * z / f, y: -(my - .5) * vh * z / f, z };
}
