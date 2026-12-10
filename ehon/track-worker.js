// 顔を見つける処理を、絵を描く処理とは別のスレッドで動かす（描画が止まらず、遅れが少なくなる）。
// 映像はこの端末の中だけで使う。
/* global importScripts, exports */
self.exports = {};
let landmarker = null;

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      importScripts(`${m.mpUrl}/vision_bundle.cjs`);
      const { FaceLandmarker, FilesetResolver } = self.exports;
      const files = await FilesetResolver.forVisionTasks(`${m.mpUrl}/wasm`);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: m.modelUrl, delegate },
        runningMode: 'VIDEO', numFaces: 1,
      });
      try { landmarker = await FaceLandmarker.createFromOptions(files, opts('GPU')); }
      catch (err) { landmarker = await FaceLandmarker.createFromOptions(files, opts('CPU')); }
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err && err.message || err) });
    }
  } else if (m.type === 'frame') {
    let lm = null;
    try {
      const res = landmarker.detectForVideo(m.bitmap, m.ts);
      const f = res.faceLandmarks && res.faceLandmarks[0];
      // 使うのは黒目（468, 473）と目じり（33, 263）だけ
      if (f) lm = [468, 473, 33, 263].map((i) => f[i] ? { x: f[i].x, y: f[i].y } : null);
    } catch (err) { /* 1枚くらい失敗しても気にしない */ }
    m.bitmap.close();
    self.postMessage({ type: 'result', lm, w: m.w, h: m.h, t: m.t });
  }
};
