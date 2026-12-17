export function setupFullscreen(phone,requestLayout){
  const root=document.documentElement;
  const installed=matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const help=document.createElement('dialog');
  help.className='fullHelp';
  help.setAttribute('aria-label','全螢幕顯示');
  help.innerHTML='<strong>全螢幕顯示</strong><p></p><form method="dialog"><button>知道了</button></form>';
  phone.append(help);
  const buttons=[phone,phone.querySelector('#dogRoom header')].map(parent=>{
    const button=document.createElement('button');
    button.className='fullToggle';
    button.type='button';
    button.innerHTML='<span aria-hidden="true"></span>';
    button.onclick=async()=>{
      try{
        if(document.fullscreenElement) await document.exitFullscreen();
        else if(document.fullscreenEnabled) await root.requestFullscreen({navigationUI:'hide'});
        else explain();
      }catch{ explain(); }
    };
    parent.append(button);
    return button;
  });
  function explain(){
    const apple=/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    help.querySelector('p').textContent=apple
      ? '請用 Safari 打開這個網址，點「分享」→「加入主畫面」，開啟「打開為網頁 App」，再從主畫面的「立體桌布」圖示啟動。'
      : '目前的瀏覽器未允許全螢幕。請用系統瀏覽器開啟，再點全螢幕，或從瀏覽器選單安裝到主畫面。';
    if(!help.open) help.showModal();
  }
  function update(){
    const active=!!document.fullscreenElement;
    for(const button of buttons){
      button.hidden=!active && (installed.matches || navigator.standalone===true);
      button.title=active?'退出全螢幕':'全螢幕';
      button.setAttribute('aria-label',button.title);
      button.setAttribute('aria-pressed',String(active));
    }
    requestLayout();
  }
  document.addEventListener('fullscreenchange',update);
  installed.addEventListener('change',update);
  update();
}
