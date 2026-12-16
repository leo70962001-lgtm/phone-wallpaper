// 鎖屏沿用歷次字形和材質參數。桌面把 glass-phone 的透鏡風格換算成 HomeGlass 的倍率。
export const CLOCK_STYLES = {
  薄玻璃: { depth: .012, bevel: .008, transmission: .5, roughness: .38, thickness: .25, envMapIntensity: 1.6, iridescence: .45, dispersion: 2.5 },
  清透: { depth: .05, bevel: .03, transmission: .92, roughness: .1, thickness: .8, envMapIntensity: 2.2, iridescence: .3, dispersion: 5, env: 'studio', attenuationDistance: .6 },
  霧面: { depth: .02, bevel: .012, transmission: .55, roughness: .32, thickness: .6, envMapIntensity: 1.6, iridescence: .5, dispersion: 2.5 },
  稜鏡: { depth: .065, bevel: .024, transmission: .96, roughness: .06, thickness: 1.15, envMapIntensity: 2.6, iridescence: .9, dispersion: 8, env: 'studio' },
};
export const HOME_STYLES = {
  液態玻璃: { blur: 1, white: 1, bend: 1, rim: 1, lift: 1 },
  清透: { blur: .25, white: .45, bend: .65, rim: .85, lift: .8 },
  厚透鏡: { blur: .2, white: .35, bend: 1.85, rim: 1.4, lift: 1.15 },
  霧面: { blur: 2.4, white: 1.35, bend: .35, rim: .6, lift: 1.35 },
};
export function styleButtons(styles) {
  return '<div class="glassStyles" role="group" aria-label="玻璃質感">' +
    Object.keys(styles).map(name => `<button type="button" data-style="${name}">${name}</button>`).join('') + '</div>';
}
export function markStyle(panel, styles, values) {
  for (const btn of panel.querySelectorAll('[data-style]')) {
    const preset = styles[btn.dataset.style];
    btn.setAttribute('aria-pressed', String(Object.entries(preset).every(([k, v]) => values[k] === v)));
  }
}
