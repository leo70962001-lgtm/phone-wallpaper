// 池水：在照片上的水面圖層做「流動」——波紋把照片 UV 推來推去（折射感）＋水底光紋（caustics）＋太陽反光閃點。
// 用 MeshBasicMaterial.onBeforeCompile 改 map 取樣，顏色空間／alphaTest 流程照舊。
// 透視：照片是低角度拍的，越靠近池邊（地平線）波紋越密、越扁；用地面距離 z ∝ 1/(v − 消失線) 換算。
export function makeWater(material, { FW, FH, horizon, vanish, cx, caustic = 1, glint = [1, 1, 1], amp = 1 }) {
  const uniforms = {
    uTime: { value: 0 },
    uF: { value: [FW, FH] },
    uHz: { value: horizon },          // F px：池水最遠那排
    uVan: { value: vanish },          // F px：消失線（地平線上方一點）
    uCx: { value: cx },
    uAmp: { value: amp },             // 整體強度（拆開模式等可以調）
    uCaus: { value: caustic },        // 水底光紋（泳池才有；河面 0）
    uGlintCol: { value: glint },      // 閃點顏色（夕陽 → 暖色）
  };
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uHz, uVan, uCx, uAmp, uCaus; uniform vec2 uF; uniform vec3 uGlintCol;
vec2 hash2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1. + 2. * fract(sin(p) * 43758.5453); }
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(dot(hash2(i), f), dot(hash2(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
             mix(dot(hash2(i + vec2(0, 1)), f - vec2(0, 1)), dot(hash2(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
}
// 兩層往不同方向流的波
float waves(vec2 g, float t) {
  return gnoise(g * 1.0 + vec2(t * .35, t * .22)) * .6 + gnoise(g * 2.3 - vec2(t * .28, -t * .41)) * .3 + gnoise(g * 5.1 + vec2(-t * .6, t * .5)) * .1;
}
// 水底光紋：兩層 |noise| 的細亮線
float caustic(vec2 g, float t) {
  float a = 1. - abs(gnoise(g * 1.7 + vec2(t * .3, t * .17)));
  float b = 1. - abs(gnoise(g * 1.7 * 1.31 + vec2(-t * .21, t * .26) + 7.3));
  return pow(a, 9.) * .6 + pow(b, 9.) * .5 + pow(min(a, b), 6.) * .8;
}`)
      .replace('#include <map_fragment>', `
  vec2 fp = vec2(vMapUv.x * uF.x, (1. - vMapUv.y) * uF.y);       // F px
  float dv = max(fp.y - uVan, 4.);
  float z = 220. / dv;                                            // 地面距離（相對）
  vec2 g = vec2((fp.x - uCx) * z / 150., z * 1.8);                // 地面座標：遠處被壓扁
  float t = uTime;
  float e = .9 / dv;                                              // 有限差分的步長（地面座標）
  float h = waves(g, t), hx = waves(g + vec2(e * 6., 0.), t), hy = waves(g + vec2(0., e * 6.), t);
  vec2 nrm = vec2(hx - h, hy - h) / (e * 6.);
  float near = clamp((fp.y - uHz) / 500., 0., 1.);               // 越近越大的位移
  vec2 off = nrm * (2.2 + 9. * near) * uAmp / uF;                 // UV 位移（像素 → UV）
  vec4 sampledDiffuseColor = texture2D(map, vMapUv + vec2(off.x, -off.y));
  diffuseColor *= sampledDiffuseColor;
  float isWater = smoothstep(.15, .5, sampledDiffuseColor.a);
  float c = caustic(g * 1.4, t) * (.25 + .75 * near);
  float glint = smoothstep(.55, .9, waves(g * 3.7, t * 1.6)) * smoothstep(.0, .25, -nrm.y * .02 + .1);
  diffuseColor.rgb += isWater * uAmp * (vec3(.75, .95, 1.) * c * .22 * uCaus + uGlintCol * glint * .35 * (1. - near * .5));
`);
  };
  material.customProgramCacheKey = () => 'pool-water-v2';
  return uniforms;
}
