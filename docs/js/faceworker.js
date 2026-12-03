// 臉部偵測放在背景執行緒（Web Worker）：手機上一次偵測要 10–30 ms，放在畫面那條執行緒會一直卡。
// 一般（classic）worker：MediaPipe 用 importScripts 載 wasm 載入器，module worker 不能用 importScripts。
// 主執行緒每拿到一張新的相機畫面就 createImageBitmap 傳過來（一次只處理一張，不會排隊），這裡只回傳兩眼虹膜中心。
/* global importScripts */
self.exports = {};                // vision_bundle.cjs 會把東西掛在 exports 上
let lm = null;

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    try {
      // jsDelivr 把 .cjs 標成 application/node → importScripts 會被擋（MIME），所以先抓文字再執行
      const code = await (await fetch(`${m.base}/vision_bundle.cjs`)).text();
      new Function('exports', code)(self.exports);
      const { FilesetResolver, FaceLandmarker } = self.exports;
      const vision = await FilesetResolver.forVisionTasks(`${m.base}/wasm`);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: m.model, delegate }, runningMode: 'VIDEO', numFaces: 1,
        canvas: typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : undefined,
      });
      let delegate = 'GPU';
      try { lm = await FaceLandmarker.createFromOptions(vision, opts('GPU')); }
      catch (err) { delegate = 'CPU'; lm = await FaceLandmarker.createFromOptions(vision, opts('CPU')); }
      postMessage({ type: 'ready', delegate });
    } catch (err) {
      postMessage({ type: 'error', msg: String((err && err.message) || err) });
    }
    return;
  }
  if (m.type === 'frame') {
    const t0 = performance.now();
    let pts = null, err = null;
    try {
      const res = lm.detectForVideo(m.bmp, m.ts);
      const p = res.faceLandmarks && res.faceLandmarks[0];
      if (p && p.length >= 478) pts = [p[468].x, p[468].y, p[473].x, p[473].y];
    } catch (ex) { err = String((ex && ex.message) || ex); }
    m.bmp.close();
    postMessage({ type: 'result', pts, ts: m.ts, w: m.w, h: m.h, ms: performance.now() - t0, err });
  }
};
