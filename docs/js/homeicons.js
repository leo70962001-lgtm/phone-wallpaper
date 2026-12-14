// 桌面的圖示：全部自己畫的 SVG（100×100 的方圓形底），沒有用任何現成 App 的標誌。
const SQ = 'M28 0H72C92 0 100 8 100 28V72C100 92 92 100 72 100H28C8 100 0 92 0 72V28C0 8 8 0 28 0Z';
let uid = 0;
const lg = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
// 底：漸層＋上緣一條細細的亮邊；裡面的圖用 f(id 產生器) 畫
function tile(a, b, f) {
  const k = 'hi' + (++uid), id = (s) => k + s;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>${lg(id('b'), a, b)}${lg(id('r'), 'rgba(255,255,255,.75)', 'rgba(255,255,255,.08)')}</defs>
    <path d="${SQ}" fill="url(#${id('b')})"/>${f(id)}<path d="${SQ}" fill="none" stroke="url(#${id('r')})" stroke-width="1.6" transform="translate(.8 .8) scale(.984)"/></svg>`;
}
const W = '#fff';
const gear = (cx, cy, r, n, t, fill) => {
  let d = ''; const st = Math.PI * 2 / n;
  for (let i = 0; i < n; i++) for (const [k, q] of [[-0.3, r], [-0.2, r + t], [0.2, r + t], [0.3, r]]) { const a = (i + k) * st; d += `${d ? 'L' : 'M'}${(cx + q * Math.sin(a)).toFixed(2)} ${(cy - q * Math.cos(a)).toFixed(2)}`; }
  return `<path d="${d}Z" fill="${fill}" stroke="${fill}" stroke-width="1.4" stroke-linejoin="round"/>`;
};

export const ICONS = {
  // 大圖示
  settings: tile('#e9ebee', '#c3c7cd', (id) => `<defs>${lg(id('m'), '#f4f5f7', '#9aa1aa')}${lg(id('d'), '#2c333d', '#12161c')}</defs>
    <circle cx="50" cy="50" r="39" fill="url(#${id('d')})"/>${gear(50, 50, 28.5, 18, 5, `url(#${id('m')})`)}
    <circle cx="50" cy="50" r="21.5" fill="url(#${id('d')})"/><g stroke="url(#${id('m')})" stroke-width="6" stroke-linecap="round"><path d="M50 50V29.5M50 50L67.7 60.2M50 50L32.3 60.2"/></g>
    <circle cx="50" cy="50" r="7.5" fill="#d9dde2"/><circle cx="50" cy="50" r="3.4" fill="#232a33"/>`),
  // 桌布：三張疊起來、半透明的照片（這個 App 就是把照片拆成圖層）
  gallery: tile('#ffffff', '#e3e5e9', (id) => `<defs>${lg(id('1'), '#4fd6c4', '#19a0e6')}${lg(id('2'), '#b06bff', '#7a3cf0')}${lg(id('3'), '#ffc23d', '#ff6a3d')}</defs>
    <g stroke="#fff" stroke-opacity=".7" stroke-width="1.5"><rect x="30" y="20" width="40" height="52" rx="9" fill="url(#${id('2')})" opacity=".88" transform="rotate(16 50 80)"/>
    <rect x="30" y="20" width="40" height="52" rx="9" fill="url(#${id('1')})" opacity=".86" transform="rotate(-14 50 80)"/>
    <rect x="29" y="27" width="42" height="54" rx="9.5" fill="url(#${id('3')})" opacity=".93"/></g>
    <circle cx="59" cy="41" r="5.4" fill="#fff" opacity=".95"/><path d="M31.5 72L44 55.5Q46 53 48 55.5L55 64.5L58.5 60.5Q60.5 58.5 62.5 60.5L68.5 67V72Q68.5 78.5 62 78.5H38Q31.5 78.5 31.5 72Z" fill="#fff" opacity=".9"/>`),
  phone: tile('#27d83a', '#07a615', (id) => `<defs>${lg(id('w'), '#f4fff4', '#7fe08a', 1, 1)}</defs>
    <path d="M31.5 17.5C36 15.5 40.5 18.5 42.3 23.8L45 31.5C46.3 35.3 45 38.6 41.8 40.6L37.8 43.1C40.8 50.8 47.6 58.6 55.6 62.6L58.8 59C61.3 56.2 64.8 55.4 68.2 57.2L75.3 61C80 63.6 82.3 68.2 79.8 72.4C76.6 77.8 70.6 81.8 63.6 80.6C42.8 77 22.6 54.8 20.9 34.2C20.3 26.6 25 20.4 31.5 17.5Z" fill="url(#${id('w')})" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/>`),
  message: tile('#3f82ff', '#0a4ff0', (id) => `<defs>${lg(id('w'), '#ffffff', '#86abff')}</defs>
    <path d="M50 19C70 19 84 31 84 47.5S70 76 50 76C46.4 76 43 75.6 39.8 74.8L27 82.6C25.4 83.5 23.8 82.2 24.3 80.4L27.4 69.2C20.2 64 16 56.2 16 47.5C16 31 30 19 50 19Z" fill="url(#${id('w')})" stroke="#fff" stroke-width="1.4"/>`),
  ring: `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>${lg('hiRa', '#e6f0ff', '#7fabf7', 1, 1)}${lg('hiRb', '#ffffff', '#a9c8ff', -1, 1)}</defs>
    <circle cx="50" cy="50" r="40" fill="rgba(255,255,255,.06)"/><circle cx="50" cy="50" r="43.6" fill="none" stroke="url(#hiRa)" stroke-width="7.4" opacity=".8"/>
    <circle cx="50" cy="50" r="47.2" fill="none" stroke="url(#hiRb)" stroke-width="1.3"/><circle cx="50" cy="50" r="40" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1"/></svg>`,
  share: tile('#ffffff', '#e2e5ea', (id) => `<defs>${lg(id('g'), '#35a5ff', '#0062f0')}</defs><circle cx="50" cy="50" r="38" fill="url(#${id('g')})"/>
    <g fill="none" stroke="#fff" stroke-width="3" stroke-opacity=".95"><circle cx="50" cy="50" r="26.5"/><ellipse cx="50" cy="50" rx="11.5" ry="26.5"/><path d="M25 41.5H75M25 58.5H75"/></g>`),
  camera: tile('#ffffff', '#dfe2e6', (id) => `<defs>${lg(id('k'), '#4a4f57', '#15181c')}${lg(id('l'), '#f3f5f7', '#7f8790')}<radialGradient id="${id('g')}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#7fd0c8"/><stop offset=".45" stop-color="#1f4d63"/><stop offset="1" stop-color="#05080c"/></radialGradient></defs>
    <path d="M38 24H62Q65 24 66.5 27L69 32H79Q87 32 87 40V69Q87 77 79 77H21Q13 77 13 69V40Q13 32 21 32H31L33.5 27Q35 24 38 24Z" fill="url(#${id('k')})"/>
    <circle cx="50" cy="54" r="19.5" fill="url(#${id('l')})"/><circle cx="50" cy="54" r="16" fill="#0c0f13"/><circle cx="50" cy="54" r="12" fill="url(#${id('g')})"/><circle cx="45.6" cy="49" r="2.8" fill="#fff" opacity=".85"/><circle cx="77" cy="41.5" r="3" fill="#ff4a3d"/>`),
  // 資料夾裡的小圖示
  glass: tile('#19cf6a', '#06a94c', () => `<g fill="#fff"><rect x="19" y="25" width="43" height="43" rx="13" opacity=".62"/><rect x="38" y="36" width="43" height="43" rx="13" opacity=".9"/></g><path d="M47 46Q49 42.500 54 42.500" fill="none" stroke="#12b45a" stroke-width="3.6" stroke-linecap="round"/>`),
  add: tile('#ff3d57', '#f01437', () => `<g fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"><path d="M60 24H34Q22 24 22 36V66Q22 78 34 78H66Q78 78 78 66V44"/><path d="M72 17V37M62 27H82"/><path d="M27 70L41 54L52 66L59 59L72 72"/></g>`),
  shuffle: tile('#ff5c7a', '#f52a52', () => `<g fill="#fff"><rect x="20" y="20" width="60" height="60" rx="17"/></g><g fill="#f5365a"><circle cx="36" cy="36" r="6.4"/><circle cx="64" cy="36" r="6.4"/><circle cx="50" cy="50" r="6.4"/><circle cx="36" cy="64" r="6.4"/><circle cx="64" cy="64" r="6.4"/></g>`),
  layers: tile('#ff7a4d', '#ef4a31', () => `<g fill="#fff"><path d="M50 18L84 36L50 54L16 36Z"/><path d="M16 50L26.500 44.500L50 57L73.500 44.500L84 50L50 68Z" opacity=".78"/><path d="M16 64L26.500 58.500L50 71L73.500 58.500L84 64L50 82Z" opacity=".55"/></g>`),
  eyes: tile('#7ee01f', '#46b800', () => `<g fill="#fff"><circle cx="30.500" cy="50" r="19"/><circle cx="69.500" cy="50" r="19"/></g><g class="pupil" fill="#26323a"><circle cx="30.500" cy="50" r="9.500"/><circle cx="69.500" cy="50" r="9.500"/><g fill="#fff"><circle cx="27" cy="46" r="3"/><circle cx="66" cy="46" r="3"/></g></g>`),
  city: tile('#2467f5', '#0a35c8', () => `<circle cx="50" cy="50" r="31" fill="#fff"/><g stroke="#0f45dc" stroke-width="6" stroke-linecap="round" fill="none"><path d="M50 32V50L62 58"/></g>`),
};

// 小記號（單色，跟著字的顏色）
const line = (d, w = 2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const solid = (d) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
const CLOUD = 'M7 19.500A4.700 4.700 0 0 1 6.600 10.100A6.200 6.200 0 0 1 18.300 11.200A4.200 4.200 0 0 1 17.600 19.500Z';
const rays = (cx, cy, r0, r1, n, from = 0, to = n) => Array.from({ length: n }, (_, i) => i).filter((i) => i >= from && i < to).map((i) => { const a = i / n * 2 * Math.PI; return `M${(cx + r0 * Math.sin(a)).toFixed(1)} ${(cy - r0 * Math.cos(a)).toFixed(1)}L${(cx + r1 * Math.sin(a)).toFixed(1)} ${(cy - r1 * Math.cos(a)).toFixed(1)}`; }).join('');
const st = (d) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"/>`;
export const GLYPH = {
  home: solid('<path d="M12 2.200L1.800 10.700Q.9 11.600 2 12.300H4V19.500Q4 21.500 6 21.500H18Q20 21.500 20 19.500V12.300H22Q23.100 11.600 22.200 10.700Z M9 21.500V15.500A3 3 0 0 1 15 15.500V21.500Z" fill-rule="evenodd"/>'),
  pin: solid('<path d="M12 1.800A8.200 8.200 0 0 0 3.800 10C3.800 15.500 12 22.500 12 22.500S20.200 15.500 20.200 10A8.200 8.200 0 0 0 12 1.800ZM12 7A3 3 0 1 1 12 13A3 3 0 0 1 12 7Z" fill-rule="evenodd"/>'),
  lock: solid('<path d="M7 10V8a5 5 0 0 1 10 0v2h.5A1.500 1.500 0 0 1 19 11.500v8a1.500 1.500 0 0 1-1.500 1.500h-11A1.500 1.500 0 0 1 5 19.500v-8A1.500 1.500 0 0 1 6.500 10H7Zm2 0h6V8a3 3 0 0 0-6 0v2Z"/>'),
  swap: line('<path d="M4 8.500H18M14.500 4.500L18.500 8.500L14.500 12.500M20 15.500H6M9.500 11.500L5.500 15.500L9.500 19.500"/>', 2.2),
  walk: solid('<circle cx="13.800" cy="3.700" r="2.300"/><path d="M11 7.200C12.600 6.500 14.300 7 15 8.500L16.200 11L19 12.200A1.100 1.100 0 0 1 18.100 14.200L15 12.900A1.500 1.500 0 0 1 14.300 12.200L13.900 11.400L13 14.400L15.600 16.800A1.600 1.600 0 0 1 16 17.500L17 21.200A1.250 1.250 0 0 1 14.600 21.900L13.700 18.500L10.300 15.600A2 2 0 0 1 9.700 13.500L10.500 10.200L8.800 11.100L8.100 13.700A1.100 1.100 0 0 1 6 13.100L6.800 10.100A1.500 1.500 0 0 1 7.500 9.200ZM9.400 16.300L11.200 17.800L10.500 19A1.600 1.600 0 0 1 10 19.500L7 21.700A1.250 1.250 0 0 1 5.500 19.700L8.300 17.600Z"/>'),
  sun: solid(`<circle cx="12" cy="12" r="5.400"/>${st(rays(12, 12, 8.200, 10.600, 8))}`),
  moon: solid('<path d="M20.500 14.600A9 9 0 1 1 9.900 3.300A7.300 7.300 0 0 0 20.500 14.600Z"/>'),
  partly: solid(`<path d="M10.500 7.400A4.600 4.600 0 0 1 18.800 10.200A5 5 0 0 1 18.600 11.600" /><path d="${CLOUD}" transform="translate(-1.600 1.800)"/>${st(rays(14.600, 8.800, 6.700, 8.300, 10, 0, 4) + rays(14.600, 8.800, 6.700, 8.300, 10, 9, 10))}`),
  cloud: solid(`<path d="${CLOUD}" transform="translate(-.4 -1.500)"/>`),
  fog: solid(`<path d="${CLOUD}" transform="translate(-.4 -4.500)"/>${st('M5 18.500H19M8 21.500H16')}`),
  rain: solid(`<path d="${CLOUD}" transform="translate(-.4 -5)"/>${st('M8 17.500L7 21M12.300 17.500L11.300 21M16.600 17.500L15.600 21')}`),
  snow: solid(`<path d="${CLOUD}" transform="translate(-.4 -5)"/><circle cx="8" cy="18.500" r="1.200"/><circle cx="12.300" cy="20.600" r="1.200"/><circle cx="16.500" cy="18.500" r="1.200"/>`),
  storm: solid(`<path d="${CLOUD}" transform="translate(-.4 -5)"/><path d="M13 15.500L8.700 20H11.600L10.400 23.500L15 18.600H12.100Z"/>`),
};
// WMO 天氣代碼 → 圖示
export function weatherGlyph(code, day) {
  if (code === 0) return day ? 'sun' : 'moon';
  if (code <= 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code <= 48) return 'fog';
  if (code <= 67 || (code >= 80 && code <= 82)) return 'rain';
  if (code <= 77 || code === 85 || code === 86) return 'snow';
  return 'storm';
}
