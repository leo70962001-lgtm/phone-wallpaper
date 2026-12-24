// 貓咪待機：各時段模擬 10 萬次選擇，印出「選到的比例」和「播放時間的比例」。
//   node tools/check_cat_idle.mjs
// 時間：每段 56 格 16 fps = 3.5 秒；揣手手 = 趴下＋起身（共 3.5 秒）＋後面每段睡覺／打盹 3.5 秒。
import { chooseCatIdle, catRest } from '../web/js/petcat.js';
const keys = ['idle1', 'idle2', 'groom', 'lick', 'yawn', 'stretch', 'loaf', 'knead', 'chatter', 'blink', 'swat', 'pounce', 'charge', 'walkout'];
const names = { idle1: '發呆', idle2: '東張西望', groom: '洗臉', lick: '舔毛', yawn: '打哈欠', stretch: '伸懶腰', loaf: '揣手手（含睡）', knead: '踩奶', chatter: '看鳥', blink: '慢眨眼', swat: '撥圖示', pounce: '撲', charge: '衝鏡頭', walkout: '離開（含不在）' };
const slots = [['深夜 23–05', 2], ['清晨 05–08', 6], ['早上 08–11', 9], ['白天 11–13', 12], ['午後 13–16', 14], ['傍晚 16–18', 17], ['黃昏 18–21', 19], ['晚上 21–23', 22]];
let s = 1;
const rand = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
// 模擬時沒人碰牠（noteCatUser 從沒被呼叫），所以搗蛋權重都是 ×2.5 的「無聊」狀態。
const N = 100000, CLIP = 3.5;
const rows = [];
for (const [name, h] of slots) {
  const now = new Date(2026, 11, 21, h);
  const count = {}, time = {};
  let history = [], total = 0;
  for (let i = 0; i < N; i++) {
    const k = chooseCatIdle(history, now, rand);
    // 離開：走出去 3.5 秒＋不在 15–60 秒，回來那段 3.5 秒算在離開裡（沒人碰牠時的作息）。
    const t = k === 'loaf' ? CLIP * (1 + catRest(now, rand).length) : k === 'walkout' ? CLIP * 2 + 15 + 45 * rand() : CLIP;
    count[k] = (count[k] || 0) + 1; time[k] = (time[k] || 0) + t; total += t;
    history = [...history.slice(-8), k];
    if (k === 'walkout') history = [...history.slice(-8), 'return'];
  }
  const row = { 時段: name };
  for (const k of keys) row[names[k]] = `${(100 * (count[k] || 0) / N).toFixed(1)}% / ${(100 * (time[k] || 0) / total).toFixed(1)}%`;
  rows.push(row);
}
console.log('每格：選到的比例 / 播放時間的比例');
console.table(rows);
