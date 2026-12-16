// 前鏡頭臉部追蹤 → 眼睛位置（真實公尺，相對螢幕中心）。MediaPipe Face Landmarker，全部在瀏覽器裡跑、不上傳。
// 深度用兩眼虹膜中心的距離（成人瞳距約 63 mm）＋假設的相機視角換算；左右上下用同一個焦距。
// 前鏡頭不在螢幕正中央、每台位置不同 → 開始時（和按「置中」時）把當下位置當成正中。
// 2026-12-03（使用者：「有點卡」）：偵測搬到背景執行緒（faceworker.js），畫面那條執行緒只負責畫圖。
//   以前每一幀都在 requestAnimationFrame 裡同步跑偵測（最多 40 次／秒，手機上一次 10–30 ms）→ 一直掉格。
//   worker 不能用（舊 Safari、某些 App 內建瀏覽器）→ 退回主執行緒，但另開 task 跑、最多 15 次／秒。
const VER = '0.10.14';
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const IPD = 0.063;
const DIAG_FOV = 72 * Math.PI / 180;     // 手機／平板前鏡頭大約 70–80°（對角）

// One Euro filter：慢的時候很穩，快的時候跟得上
class OneEuro {
  constructor(minCut = 1.2, beta = 6, dCut = 1) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.x = null; this.dx = 0; }
  static a(cut, dt) { const r = 2 * Math.PI * cut * dt; return r / (r + 1); }
  f(v, dt) {
    if (this.x === null) { this.x = v; return v; }
    const dv = (v - this.x) / dt;
    this.dx += OneEuro.a(this.dCut, dt) * (dv - this.dx);
    const cut = this.minCut + this.beta * Math.abs(this.dx);
    this.x += OneEuro.a(cut, dt) * (v - this.x);
    return this.x;
  }
}

export class FaceTracker {
  constructor(video) {
    this.video = video;
    this.eye = null;          // {x,y,z} 最新（已平滑、已扣中心）
    this.seen = 0;            // 最後看到臉的時間
    this.f = [new OneEuro(), new OneEuro(), new OneEuro(0.8, 3)];
    this.zero = null;         // 中心校正
    this._calib = [];
    this.running = false;
    this.mode = null;         // 'worker' | 'main'
    this.stats = { n: 0, ms: 0, faces: 0 };
  }

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    if (await this._startWorker()) this.mode = 'worker';
    else await this._startMain();
    this.running = true;
    this.recenter();
    this._last = -1; this._lastDet = 0; this._fresh = false; this.busy = false; this._lastNow = 0; this._errs = 0;
    // 有些 App 內建瀏覽器（iOS WebView）的 currentTime 很久才跳一次 → 用「每一張新畫面」的回呼當訊號，
    // 再加保底：超過 70 ms 沒有新畫面也照樣偵測一次。
    const v = this.video;
    if (v.requestVideoFrameCallback) {
      const cb = () => { this._fresh = true; if (this.running) v.requestVideoFrameCallback(cb); };
      v.requestVideoFrameCallback(cb);
    }
    this._loop();
  }

  // 主執行緒（備用）：worker 不能用、或一直出錯時
  async _startMain() {
    const { FilesetResolver, FaceLandmarker } = await import(`${BASE}/vision_bundle.mjs`);
    const vision = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1 });
    try { this.lm = await FaceLandmarker.createFromOptions(vision, opts('GPU')); this.delegate = 'GPU'; }
    catch (e) { this.lm = await FaceLandmarker.createFromOptions(vision, opts('CPU')); this.delegate = 'CPU'; }
    this.mode = 'main';
  }

  // 背景執行緒：一般 worker（MediaPipe 要 importScripts）＋ createImageBitmap 傳畫面
  _startWorker() {
    if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined' || /[?&]facemain\b/.test(location.search)) return Promise.resolve(false);
    return new Promise((res) => {
      let w;
      try { w = new Worker(new URL('./faceworker.js' + new URL(import.meta.url).search, import.meta.url)); }
      catch (e) { res(false); return; }
      const fail = (why) => { clearTimeout(to); w.terminate(); console.warn('face worker → main thread:', why); res(false); };
      const to = setTimeout(() => fail('timeout'), 45000);
      w.onerror = (e) => fail(e.message || 'error');
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'error') { fail(m.msg); return; }
        if (m.type !== 'ready') return;
        clearTimeout(to);
        this.worker = w; this.delegate = m.delegate;
        w.onmessage = (ev) => this._onResult(ev.data);
        w.onerror = null;
        res(true);
      };
      w.postMessage({ type: 'init', base: BASE, model: MODEL });
    });
  }

  stop() {
    this.running = false;
    clearTimeout(this._timer);
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.eye = null;
  }

  recenter() { this.zero = null; this._calib = []; }

  // 以前每一幀從畫面迴圈呼叫；現在偵測自己跑（_loop），這裡什麼都不做
  tick() {}

  // 自己的計時迴圈（不在 requestAnimationFrame 裡）：有新畫面、上一張做完了，才送下一張
  _loop() {
    if (!this.running) return;
    this._timer = setTimeout(() => this._loop(), this.suspended ? 250 : 12);
    if (this.suspended) return;
    const v = this.video, now = performance.now();
    if (this.busy || v.readyState < 2) return;
    const gap = this.worker ? 30 : 66;                        // worker 最多約 33 次／秒；主執行緒最多 15 次／秒
    const fresh = this._fresh || v.currentTime !== this._last || now - this._lastDet > 70;
    if (!fresh || now - this._lastDet < gap) return;
    this._fresh = false; this._last = v.currentTime; this._lastDet = now;
    const w = v.videoWidth, h = v.videoHeight;
    this.busy = true;
    if (this.worker) {
      createImageBitmap(v).then(
        (bmp) => { if (this.worker) this.worker.postMessage({ type: 'frame', bmp, ts: now, w, h }, [bmp]); else bmp.close(); },
        () => { this.busy = false; });
      // 保險：worker 半秒都沒回 → 不要永遠卡在 busy
      clearTimeout(this._guard); this._guard = setTimeout(() => { this.busy = false; }, 500);
      return;
    }
    const t0 = performance.now();
    let pts = null;
    try {
      const res = this.lm.detectForVideo(v, now);
      const p = res.faceLandmarks && res.faceLandmarks[0];
      if (p && p.length >= 478) pts = [p[468].x, p[468].y, p[473].x, p[473].y];
    } catch (e) { /* 偶爾一張失敗沒關係 */ }
    this._onResult({ pts, ts: now, w, h, ms: performance.now() - t0 });
  }

  _onResult(m) {
    this.busy = false; clearTimeout(this._guard);
    if (!this.running || m.type === 'error') return;
    // worker 連續出錯（某些手機的 GPU 在背景執行緒不行）→ 換回主執行緒
    if (m.err) {
      if (++this._errs > 15 && this.worker && !this._switching) {
        this._switching = true; this.worker.terminate(); this.worker = null; this.busy = true;
        console.warn('face worker failing → main thread:', m.err);
        this._startMain().then(() => { this.busy = false; }, () => { this.running = false; });
      }
      return;
    }
    this._errs = 0;
    this.stats.n++; this.stats.ms += m.ms;
    if (!m.pts) return;
    const now = m.ts;
    const dt = this._lastNow ? Math.min(0.2, Math.max(0.005, (now - this._lastNow) / 1000)) : 1 / 30;
    this._lastNow = now;
    const vw = m.w, vh = m.h, [lx, ly, rx, ry] = m.pts;
    const dpx = Math.hypot((lx - rx) * vw, (ly - ry) * vh);
    if (dpx < 4) return;
    const fpx = Math.hypot(vw, vh) / 2 / Math.tan(DIAG_FOV / 2);
    const z = IPD * fpx / dpx;
    const mx = (lx + rx) / 2, my = (ly + ry) / 2;
    // 前鏡頭影像沒有鏡像：人往自己的右邊移，臉在影像裡往左（x 變小）
    let x = -(mx - 0.5) * vw * z / fpx;
    let y = -(my - 0.5) * vh * z / fpx;
    if (!this.zero) {
      this._calib.push([x, y]);
      if (this._calib.length < 12) return;
      const n = this._calib.length;
      this.zero = [this._calib.reduce((s, c) => s + c[0], 0) / n, this._calib.reduce((s, c) => s + c[1], 0) / n];
    }
    x -= this.zero[0]; y -= this.zero[1];
    this.eye = { x: this.f[0].f(x, dt), y: this.f[1].f(y, dt), z: this.f[2].f(z, dt) };
    this.stats.faces++;
    this.seen = performance.now();
  }
}
