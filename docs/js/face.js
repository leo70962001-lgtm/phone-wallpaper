// 前鏡頭臉部追蹤 → 眼睛位置（真實公尺，相對螢幕中心）。MediaPipe Face Landmarker，全部在瀏覽器裡跑、不上傳。
// 深度用兩眼虹膜中心的距離（成人瞳距約 63 mm）＋假設的相機視角換算；左右上下用同一個焦距。
// 前鏡頭不在螢幕正中央、每台位置不同 → 開始時（和按「置中」時）把當下位置當成正中。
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
  }

  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
    const { FilesetResolver, FaceLandmarker } = await import(`${BASE}/vision_bundle.mjs`);
    const vision = await FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numFaces: 1 });
    try { this.lm = await FaceLandmarker.createFromOptions(vision, opts('GPU')); }
    catch (e) { this.lm = await FaceLandmarker.createFromOptions(vision, opts('CPU')); }
    this.running = true;
    this.recenter();
    this._last = -1; this._lastDet = 0; this._fresh = false;
    // 有些 App 內建瀏覽器（iOS WebView）的 currentTime 很久才跳一次 → 偵測卡住 1–2 秒再一口氣跳。
    // 改用「每一張新畫面」的回呼；再加保底：最少每 70 ms 偵測一次。
    const v = this.video;
    if (v.requestVideoFrameCallback) {
      const cb = () => { this._fresh = true; if (this.running) v.requestVideoFrameCallback(cb); };
      v.requestVideoFrameCallback(cb);
    }
  }

  stop() {
    this.running = false;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.eye = null;
  }

  recenter() { this.zero = null; this._calib = []; }

  // 每一幀呼叫；有新的影像才跑一次偵測
  tick(now) {
    if (!this.running || !this.lm) return;
    const v = this.video;
    if (v.readyState < 2) return;
    const fresh = this._fresh || v.currentTime !== this._last || now - this._lastDet > 70;
    if (!fresh || now - this._lastDet < 25) return;              // 最多約 40 次／秒
    this._fresh = false; this._lastDet = now;
    const dt = this._lastNow ? Math.min(0.2, Math.max(0.005, (now - this._lastNow) / 1000)) : 1 / 30;
    this._last = v.currentTime; this._lastNow = now;
    const res = this.lm.detectForVideo(v, now);
    const p = res.faceLandmarks && res.faceLandmarks[0];
    if (!p || p.length < 478) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    const L = p[468], R = p[473];
    const dpx = Math.hypot((L.x - R.x) * vw, (L.y - R.y) * vh);
    if (dpx < 4) return;
    const fpx = Math.hypot(vw, vh) / 2 / Math.tan(DIAG_FOV / 2);
    const z = IPD * fpx / dpx;
    const mx = (L.x + R.x) / 2, my = (L.y + R.y) / 2;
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
    this.seen = now;
  }
}
