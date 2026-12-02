// 飄落的花瓣：分在不同深度（時鐘後面一群、前面一群），每片自己翻轉、左右擺、往下飄，出畫面再從上面回來。
// 位置用 F 影像座標 + 深度（跟圖層一樣從正中的眼睛往後投影）→ 頭一動，近的花瓣跟遠的花瓣錯開。
import * as THREE from 'three';

function petalTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  // 櫻花瓣：上寬、尖端有缺口、下面收成細柄
  g.translate(32, 34);
  const grd = g.createRadialGradient(0, 16, 2, 0, 0, 30);
  grd.addColorStop(0, '#fbd9e4'); grd.addColorStop(0.6, '#f7bfd2'); grd.addColorStop(1, '#ee9fbb');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(0, 26);
  g.bezierCurveTo(-20, 12, -24, -14, -8, -26);
  g.lineTo(0, -19);
  g.lineTo(8, -26);
  g.bezierCurveTo(24, -14, 20, 12, 0, 26);
  g.fill();
  g.strokeStyle = 'rgba(230,140,170,.35)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(0, 24); g.lineTo(0, -12); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// opts: { groups: [{ n, d: [近, 遠]（視窗高單位）, size: F px, front }], area: [u0, v0, u1, v1]（F px）, fall: F px／秒 }
export function makePetals(scene, opts) {
  const map = petalTexture();
  const groups = opts.groups.map((G, gi) => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      ...(G.front ? { transparent: true } : { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }) });
    const mesh = new THREE.InstancedMesh(geo, mat, G.n);
    mesh.frustumCulled = false;
    mesh.renderOrder = G.order ?? (G.front ? 30 : 5);
    let seed = 1234 + gi * 999;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const P = [];
    for (let i = 0; i < G.n; i++) {
      P.push({ u: rnd(), v: rnd(), d: G.d[0] + (G.d[1] - G.d[0]) * rnd(), s: 0.6 + 0.8 * rnd(), ph: rnd() * 6.283,
        spin: 0.6 + 1.4 * rnd(), sway: 0.4 + 0.7 * rnd(), fall: 0.7 + 0.6 * rnd(), ax: rnd() * 6.283 });
      mesh.setColorAt(i, new THREE.Color().setHSL(0.94 + 0.03 * rnd(), 0.6, 0.86 + 0.1 * rnd()));
    }
    scene.add(mesh);
    return { G, mesh, P };
  });
  const st = { view: null, S: null, spread: 1 };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  return {
    place(view, S, spread) { Object.assign(st, { view, S, spread }); },
    update(t) {
      const { view, S, spread } = st; if (!view || !view.s) return;
      const [a0, b0, a1, b1] = opts.area, W = a1 - a0, H = b1 - b0;
      for (const { G, mesh, P } of groups) {
        P.forEach((o, i) => {
          // 往下飄 + 左右擺（風往右一點）；超過下緣就從上面回來
          const v = b0 + ((o.v * H + t * opts.fall * o.fall) % H);
          const u = a0 + ((o.u * W + t * opts.fall * 0.35 + Math.sin(t * o.sway + o.ph) * 40 + W * 10) % W);
          const d = o.d * view.Href * spread, k = (view.D0 + d) / view.D0;
          p.set((u - S.WIN.cx) * view.s * k, -(v - S.WIN.cy) * view.s * k, -d);
          e.set(Math.sin(t * o.spin + o.ph) * 1.2, Math.cos(t * o.spin * 0.8 + o.ax) * 1.1, t * o.spin * 0.6 + o.ax);
          q.setFromEuler(e);
          const size = G.size * o.s * view.s * k;
          sc.set(size, size, size);
          m4.compose(p, q, sc);
          mesh.setMatrixAt(i, m4);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const { mesh } of groups) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
      map.dispose();
    },
  };
}
