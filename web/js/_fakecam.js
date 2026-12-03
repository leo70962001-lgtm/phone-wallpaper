// 測試用（不會發布）：用一張臉的照片做成假的前鏡頭串流，讓 MediaPipe 真的去追。
// window.__fake = { auto: true }：臉自己左右上下晃；auto false 時用 x, y（px）、s（大小）手動擺。
export function installFakeCam(src = 'assets/_testface.jpg') {
  const img = new Image(); img.src = src;
  const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  const g = c.getContext('2d');
  const f = window.__fake = { auto: true, x: 0, y: 0, s: 1 };
  const t0 = performance.now();
  (function draw() {
    const t = (performance.now() - t0) / 1000;
    const dx = f.auto ? Math.sin(t * 0.9) * 150 : f.x, dy = f.auto ? Math.sin(t * 0.63) * 50 : f.y;
    g.fillStyle = '#cfc8c0'; g.fillRect(0, 0, 640, 480);
    if (img.complete && img.naturalWidth) {
      const sx = 170, sy = 250, sw = 510, sh = 630;           // 照片裡臉的那一塊
      const h = 430 * f.s, w = h * sw / sh;
      g.drawImage(img, sx, sy, sw, sh, 320 - w / 2 + dx, 240 - h / 2 + dy, w, h);
    }
    setTimeout(draw, 33);                                   // setTimeout：分頁在背景時 rAF 不跑，假鏡頭也要有畫面
  })();
  const stream = c.captureStream(30);
  navigator.mediaDevices.getUserMedia = async () => stream;
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', label: 'fake', deviceId: 'fake', groupId: 'fake' }];
}
