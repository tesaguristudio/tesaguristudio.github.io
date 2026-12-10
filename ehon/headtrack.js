// インカメラで顔（黒目）の位置を追いかけて、画面から見た目の位置（cm）を返す。
// 映像はこの端末の中だけで使う。

const MP_VER = '0.10.21';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const IPD_CM = 6.3;        // 黒目と黒目のあいだ（大人の平均）
const CAM_HFOV_DEG = 66;   // インカメラの画角（長い辺方向・おおよそ）

export async function startHeadTracking({ video, onEye, onStatus }) {
  onStatus('warn', 'カメラを準備しています…');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false,
  });
  video.srcObject = stream;
  await video.play().catch(() => {});

  onStatus('warn', '顔を見つける仕組みを読み込み中…');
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

  const info = { fps: 0 };
  let lastVideoTime = -1, lastSeen = 0, count = 0, fpsT = performance.now();
  const loop = () => {
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const res = landmarker.detectForVideo(video, performance.now());
      count++;
      const lm = res.faceLandmarks && res.faceLandmarks[0];
      const eye = lm && eyeFromLandmarks(lm, video.videoWidth, video.videoHeight);
      if (eye) {
        lastSeen = performance.now();
        onEye(eye);
        onStatus('ok', `追跡中 ・ 画面まで約 ${Math.round(eye.z)} cm`);
      } else if (performance.now() - lastSeen > 600) {
        onEye(null);
        onStatus('warn', '顔が見つかりません');
      }
    }
    const now = performance.now();
    if (now - fpsT > 1000) { info.fps = count; count = 0; fpsT = now; }
    requestAnimationFrame(loop);
  };
  loop();
  return info;
}

function eyeFromLandmarks(lm, vw, vh) {
  // 黒目の中心（468, 473）。無ければ目じり（33, 263）で代用
  const a = lm[468] || lm[33], b = lm[473] || lm[263];
  const ipdScale = lm[468] ? 1 : 1.42;
  const px = Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh) / ipdScale;
  if (px < 4) return null;
  const f = (Math.max(vw, vh) / 2) / Math.tan(CAM_HFOV_DEG / 2 * Math.PI / 180);
  const z = IPD_CM * f / px;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  // インカメラの映像は、こちらから見ると左右が反対
  return { x: -(mx - .5) * vw * z / f, y: -(my - .5) * vh * z / f, z };
}
