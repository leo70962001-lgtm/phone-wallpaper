import { ICONS } from './homeicons.js?v=mxpgmrn6';

const svg = art => `<svg aria-hidden="true" viewBox="0 0 100 100">${art}</svg>`;
const tile = (color,art) => svg(`<rect width="100" height="100" rx="25" fill="${color}" fill-opacity=".28"/>${art}`);
const paper = art => tile('#fff',art);
const reuse = key => ICONS[key].replaceAll('id="hi','id="petHi').replaceAll('#hi','#petHi').replace('<path ', '<path fill-opacity=".22" ');
const numbers = Array.from({length:12}, (_,i) => `<text x="${50+32*Math.sin(i*Math.PI/6)}" y="${54-32*Math.cos(i*Math.PI/6)}">${i||12}</text>`).join('');
const flower = ['#ffac07','#ffdb08','#78c837','#05baa5','#397dee','#8049c1','#ea4879','#ff6034'].map((c,i)=>
  `<ellipse fill="${c}" opacity=".79" cx="50" cy="28" rx="13" ry="20" transform="rotate(${45*i} 50 50)"/>`).join('');
const note = '<path fill="#cd4763" d="M35 28 76 18V67a11 9 0 1 1-6-8V37L41 44V74a11 9 0 1 1-6-8Z"/>';
export const apps = {
  fun2: ['Mail',tile('#40bafa','<rect x="13" y="27" width="74" height="48" rx="5" fill="#fff"/><path d="m14 73 25-24m22 0 25 24M14 29l36 29 36-29" stroke="#6793b4" stroke-width="2"/>')],
  fun1: ['Calendar',paper('<g fill="#333" text-anchor="middle" font-family="system-ui" font-weight="400"><text class="weekday" x="50" y="28" font-size="17"/><text class="date" x="50" y="80" font-size="58"/></g>')],
  beg: ['Photos',paper(flower)],
  anger2: ['Camera',reuse('camera')],
  walk: ['Maps',tile('#73d688','<path stroke="#65baf4" stroke-width="19" d="M0 70 100 92"/><path stroke="white" stroke-width="17" d="M0 24 100 75M23 100 48 0"/><path stroke="#ffbd36" stroke-width="10" d="M0 24 100 75"/><circle cx="34" cy="55" r="19" fill="#3284e3"/><path fill="white" d="m34 42-9 24 9-6 9 6Z"/>')],
  moon: ['Clock',tile('#393845',`<circle cx="50" cy="50" r="44" fill="#fff"/><g fill="#222" text-anchor="middle" font-size="11">${numbers}</g><g stroke="#272431" stroke-width="3.5"><path class="hour" d="M50 50V32"/><path class="minute" d="M50 50V25"/></g><circle cx="50" cy="50" r="3" fill="#f54"/>`)],
  joy2: ['Weather',tile('#82c8ff','<circle cx="34" cy="36" r="18" fill="#ffba20"/><path fill="#ddf5ff" d="M26 78a15 15 0 0 1-1-30 22 22 0 0 1 43 4 13 13 0 0 1 5 26Z"/>')],
  anger1: ['News',paper('<rect x="18" y="20" width="64" height="61" rx="7" fill="#f9eee8" opacity=".7"/><path stroke="#e4534e" stroke-width="8" d="M31 48V30l19 18V30"/><path stroke="#9c908a" stroke-width="4" d="M60 32h10m-10 12h10M30 59h40M30 69h40"/>')],
  love: ['Home',paper('<path fill="#ffa319" d="M9 46 50 10 91 46 84 53 80 50V84H20V50L16 53Z"/><path stroke="#ffdc6b" stroke-width="6" d="M31 70V46L50 30 69 46V70Z"/>')],
  sorrow2: ['Notes',paper('<path fill="#ffca3f" d="M0 28Q0 0 28 0H72Q100 0 100 28Z"/><path stroke="#9d918b" stroke-width="2" d="M0 44H100M0 61H100M0 78H100"/>')],
  hype1: ['Stocks',tile('#0b1633','<path stroke="#ffffff88" d="M25 0V100M50 0V100M75 0V100"/><path stroke="#fff" stroke-width="3" d="M0 65 19 54 33 63 53 34 66 49 100 21"/>')],
  idle2: ['Reminders',paper(['#fe9447','#42a2ef','#29ce7f'].map((c,i)=>`<circle cx="22" cy="${26+24*i}" r="7" stroke="${c}" stroke-width="3"/><path stroke="#999" stroke-width="2" d="M39 ${26+24*i}H85"/>`).join(''))],
  idle1: ['TV',tile('#1b2541','<rect x="13" y="23" width="74" height="49" rx="6" fill="#203c63"/><path fill="#49bfbe" d="M17 27H83L17 67Z"/><path stroke="#333" stroke-width="5" d="M34 79H66"/>')],
  ball: ['App Store',tile('#4da8ff','<path stroke="#fff" stroke-width="9" d="M22 76 55 21M45 21 78 76M16 62H84"/>')],
  howl: ['iTunes Store',tile('#d84fa4','<path fill="#fa8ab0" stroke="#fff" stroke-width="3" d="m50 10 12 27 30 3-23 20 7 29-26-16-26 16 7-29L8 40l30-3Z"/><circle fill="white" cx="50" cy="51" r="10"/>')],
  sorrow1: ['iBooks',tile('#ffa629','<path fill="#fff1c6" d="M13 23Q30 17 48 28V81Q31 69 13 76ZM87 23Q70 17 52 28V81Q69 69 87 76Z"/>')],
  snack: ['Health',paper('<path fill="#ef3c59" d="M60 65C0 29 48 4 60 28 72 4 120 29 60 65Z"/>')],
  meh2: ['Wallet',paper('<rect x="15" y="21" width="70" height="60" rx="7" fill="#464857"/><path stroke="#fecc22" stroke-width="10" d="M21 33H79"/><path stroke="#59ce97" stroke-width="9" d="M21 42H79"/><path fill="#f7eee6" d="M15 47H39Q50 65 61 47H85V77H15Z"/>')],
  meh1: ['Settings',reuse('settings')],
};
export const dock = [
  paper('<path fill="#23bc72" d="M18 15Q5 32 34 64Q70 97 85 79L86 68 65 55 55 64Q41 57 34 43L43 33 31 13Z"/>'),
  paper('<circle cx="50" cy="50" r="41" fill="#369bdc"/><path fill="#fff" d="M20 80 43 43 57 57Z"/><path fill="#ee5444" d="M80 20 43 43 57 57Z"/>'),
  paper('<path fill="#3cca73" d="M23 81 29 69A37 30 0 1 1 45 75Z"/>'),
  paper(note),
];

export function setAppTime(panel, now) {
  panel.querySelector('.date').textContent = now.getDate();
  panel.querySelector('.weekday').textContent = now.toLocaleDateString('en-US',{weekday:'long'});
  panel.querySelector('.minute').setAttribute('transform', `rotate(${now.getMinutes()*6} 50 50)`);
  panel.querySelector('.hour').setAttribute('transform', `rotate(${now.getHours()*30+now.getMinutes()/2} 50 50)`);
}
