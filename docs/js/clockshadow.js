// 時鐘投在牆上的影子（午後窗光那張）：太陽從左邊窗戶斜射進來，玻璃時鐘離牆 1 cm 左右 → 影子很清楚。
// 做法：平面投影影子（每個字的幾何沿光線方向壓到牆的平面上），只在牆上被太陽照到的地方看得到（sunmask 貼圖）。
// 一樣用深度測試去重疊（同一點只畫一次），放在不透明那一輪 → 透過玻璃也看得到影子。
import * as THREE from 'three';

export function makeClockShadow(scene, clock, sunTex, opts) {
  const group = new THREE.Group();
  group.renderOrder = opts.order ?? 1.5;
  scene.add(group);
  const uni = {
    uMask: { value: sunTex },
    uMap: { value: new THREE.Vector4() },   // F 映射：cx, cy, 每 F px 幾公尺（在牆的深度）, 0
    uExt: { value: new THREE.Vector4(...opts.ext) },
    uColor: { value: new THREE.Color(opts.color ?? 0x5a4632) },
    uOpacity: { value: opts.opacity ?? 0.42 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: `
      varying vec2 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xy;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform sampler2D uMask; uniform vec4 uMap, uExt; uniform vec3 uColor; uniform float uOpacity;
      varying vec2 vW;
      void main() {
        vec2 f = vec2(uMap.x + vW.x / uMap.z, uMap.y - vW.y / uMap.z);              // F px
        vec2 uv = vec2((f.x - uExt.x) / (uExt.z - uExt.x), 1. - (f.y - uExt.y) / (uExt.w - uExt.y));
        float sun = texture2D(uMask, uv).r;
        gl_FragColor = vec4(uColor, uOpacity * sun);
      }`,
    depthTest: true, depthWrite: true, depthFunc: THREE.LessDepth,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const light = new THREE.Vector3(...opts.light).normalize();       // 光前進的方向
  const P = new THREE.Matrix4(), M = new THREE.Matrix4();
  let zw = 0, built = '';
  const proj = () => {
    // lateral：牆被拉遠（scenes.js 的 zmap）時把光的斜度照比例收 → 影子還是落在原本設計的地方
    const q = opts.lateral ?? 1, lx = q * light.x / light.z, ly = q * light.y / light.z;
    // P' = P − L (P.z − zw) / L.z，再往眼睛挪一點點（不會跟牆的圖層打架）
    P.set(1, 0, -lx, lx * zw,
      0, 1, -ly, ly * zw,
      0, 0, 0, zw + 1e-5,
      0, 0, 0, 1);
  };
  return {
    // 光的方向跟強度可以隨時換（午後窗光：依時間）
    setLight(v, opacity) { light.set(v[0], v[1], v[2]).normalize(); proj(); if (opacity != null) uni.uOpacity.value = opacity; },
    // 牆在世界座標 z = zw（深度 d → z = −d）；view: main.js 的 view
    place(view, S, dWall) {
      zw = -dWall;
      const k = (view.D0 + dWall) / view.D0;
      uni.uMap.value.set(S.WIN.cx, S.WIN.cy, view.s * k, 0);
      proj();
    },
    update() {
      const key = clock.text;
      if (key !== built) {
        group.clear();
        for (const m of clock.inner.children) {
          const s = new THREE.Mesh(m.geometry, mat);
          s.matrixAutoUpdate = false; s.frustumCulled = false; s.renderOrder = group.renderOrder; s.userData.src = m;
          group.add(s);
        }
        built = key;
      }
      clock.updateMatrixWorld(true);
      for (const s of group.children) s.matrix.multiplyMatrices(P, M.copy(s.userData.src.matrixWorld));
      group.updateMatrixWorld(true);
      for (const s of group.children) s.matrixWorld.copy(s.matrix);
    },
    show(v) { group.visible = v; },
    dispose() { scene.remove(group); mat.dispose(); sunTex.dispose(); },
  };
}
