const key = 'wall.petGlass';
const controls = [
  ['clear','透明度',72], ['blur','霧度',18], ['shine','反光',75],
  ['depth','立體感',65], ['rim','邊框厚度',56], ['ink','圖案濃度',76],
];

export function setupGlass(panel, turn) {
  const settings = panel.querySelector('[data-clip="meh1"]');
  settings.title = '玻璃設定';
  settings.setAttribute('aria-label','Settings，玻璃設定');
  settings.setAttribute('aria-haspopup','dialog');
  const sheet = document.createElement('dialog');
  sheet.className = 'petGlass';
  sheet.setAttribute('aria-label','圖示玻璃設定');
  sheet.innerHTML = `<form method="dialog">
    <div><strong>圖示玻璃</strong><button>完成</button></div>
    ${controls.map(([name,label,value])=>`<label>${label}<input type="range" name="${name}" min="0" max="100" value="${value}"><output></output></label>`).join('')}
    <div><button type="button" class="restore">還原預設</button><button class="turn">柴犬轉身</button></div>
  </form>`;
  panel.append(sheet);
  const form = sheet.querySelector('form');
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  for (const [name] of controls) {
    if (Number.isFinite(saved?.[name])) form.elements[name].value = saved[name];
  }
  function apply(save) {
    const values = {};
    for (const [name] of controls) {
      const input = form.elements[name];
      values[name] = input.valueAsNumber;
      input.nextElementSibling.textContent = input.value + '%';
    }
    const set = (name,value) => panel.style.setProperty('--pet-'+name,value);
    set('frost', values.blur*.12 + 'px');
    set('tint', 1-values.clear/100);
    set('ink', values.ink/100);
    set('shine', values.shine/100);
    set('depth', values.depth/100);
    set('rim', values.rim*.05+'px');
    if (save) try { localStorage.setItem(key,JSON.stringify(values)); } catch {}
  }
  apply(false);
  form.oninput = () => apply(true);
  form.querySelector('.restore').onclick = () => { form.reset(); apply(true); };
  form.querySelector('.turn').onclick = turn;
  settings.onclick = () => sheet.showModal();
  sheet.onclick = e => { if(e.target === sheet) sheet.close(); };
  return sheet;
}
