# 泳池小獵犬 · 立體桌布（2026-11-30）

使用者給了一張鎖屏截圖（小獵犬站在泳池邊，玻璃立體時鐘 13:46 在狗後面），
說「做一個手機桌布」「把圖層給拆開」「圖用 gemini」「房子也分開」，
再給一段影片（`Downloads/VID_20260402_173228.mp4`，筆電上的 Unity 畫面：前鏡頭追臉，
時鐘／毛球角色／文字分在不同深度，人一動圖層就錯開）＋「加入臉部捕捉效果」。

## 成品
- `web/`：可以在手機上跑的立體桌布（three.js r187）。本機：launch 設定 `phone-wallpaper`（`node tools/serve.js 5250`）。
  - 5 張圖層卡片 + 玻璃立體時鐘（即時時間）+ 日期／農曆（Intl `zh-TW-u-ca-chinese`，日轉「廿七」）。
  - 左下鍵：臉部追蹤（MediaPipe Face Landmarker，沿用 claw-web 的 `face.js`；點兩下畫面重新置中）。
  - 右下鍵：拆開圖層（深度 ×4、背景變暗、卡片外框）。
  - 沒有臉部追蹤時：手指拖曳；放著不動會慢慢晃。
  - 測試掛勾 `window.__wall`：`setEye(x,y,z)`（公尺）、`setTime('13:46')`、`split(true)`、`snap(name)` → `work/snaps/`。`?ref` 疊參考圖。
- `layers/`：拆開的圖層 PNG（全幅 1082×2064）、`_sheet.jpg`（拆層總表）、
  `wallpaper_1080x2340.png`（靜態桌布，不含時鐘文字）、`wallpaper_subject_1080x2340.png`（只有狗，給景深鎖屏用）。

## 圖層怎麼拆
1. 參考圖取出：截圖只在對話裡 → 從 session 的 jsonl（`queued_command` 附件的 base64 webp）解出 `ref/lockscreen.png`，
   螢幕區 x 94–734、y 104–1513 → `ref/screen.png`（640×1409）。
2. Gemini 直接吃鎖屏截圖會拒絕（「I was not able to generate that image」→「encountered an error」）。
   先用 Klein 去掉 UI／時鐘（`work/klein/dogclean.png`，保留狗），再交給 Gemini 就可以。
3. Gemini 同一個對話依序拿掉：狗 → 房子 → 樹 → 泳池（9:16）。四張：
   `D:\ai\gemini\phone-wallpaper\plates\clean|nohouse|notrees|sky.png`（756×1344 / 768×1376）。第一張出 A/B 兩個選項，選 B。
4. `tools/align.py`：ECC affine 全部對到 nohouse 的框（雲 cc 0.91，照片 cc 0.76）。發現 Gemini 把畫面橫向拉寬 6.4 %
   （照片 warp x 0.7644 / y 0.7183）→ 所有圖層一起縮回（`SX`），狗才不會變胖。
5. `tools/build_layers.py`：
   - 地平線（池邊第一排水）master y = 836。
   - 樹 = nohouse 與 notrees 相差 > 40 的地方（不補洞：樹縫是真的天空）。
   - 房子 = clean 從屋頂線到地平線；屋頂線 = 每欄從上往下第一段連續 ≥ 8 行的暖灰瓦（sat < 0.26、r ≥ b+2），
     主屋頂與山牆各擬合一條直線（y = 0.0885x + 630.5；山牆 −0.1827x + 809.9）。
   - 泳池 = clean 地平線以下，狗影子 = 原照片 / clean 的低頻亮度比（只在照片範圍內）烤進地板。
   - 天空 = notrees（地平線上）+ 只有天空的板（地平線下，被泳池擋住）。
   - 狗 = BiRefNet 切 Klein 去 UI 版（和原圖幾乎一樣、邊緣沒有時鐘殘影），用同一個 warp 放進來。
   - 輸出 ×1.5：F = 1082×2064，手機視窗 [95, 84, 892, 1895]，左右各留 ~10 % 給視差。

## 深度（視窗高度為單位，手機上 1 ≈ 13 cm）
| 層 | 深度 |
|---|---|
| 狗 | 0（貼在螢幕玻璃上：照片左邊切到的身體永遠不會露邊） |
| 時鐘 | 最前面 0.07，往左越深（轉 −0.5 rad、字 0.8→1.12 漸大，模仿參考圖的透視） |
| 泳池 | 地面：狗腳那排 = 0，池邊 = 0.33，最下面 −0.05（在玻璃前），透視 1/(v − 消失線) |
| 房子 | 0.36 |
| 樹 | 0.48 |
| 天空 | 1.6（卡片放大 1.32 倍給邊） |

- 每張卡片的頂點從「正中的眼睛」(0,0,D0) 往後投影到自己的深度 → 眼睛在正中時跟原圖一模一樣。D0 手機 0.32 m、桌機 0.55 m。
- 眼睛偏移上限：樹那層不能露邊 → `e ≤ margin·(z+d樹)/d樹`，tanh 軟限制。
- off-axis：`makePerspective(l,r,t,b)` 視錐從眼睛連到螢幕四角（同 claw-web peek.js）。
- 玻璃：MeshPhysicalMaterial transmission 0.55、roughness 0.32、iridescence 0.5、dispersion 2.5、env = 天空貼圖 PMREM。
  剪影圖層用 alphaTest + alphaToCoverage，才進得了透射緩衝（玻璃折射得到後面的樹和房子）。
- 字型 Antonio 700（OFL，@fontsource woff）→ TTFLoader → ExtrudeGeometry（深 0.018 + 倒角 0.016，字高 = 1）。

## 待辦／可再加強
- 解析度：Gemini「フルサイズ」只有 756×1344，手機寬 1170 px 要放大約 2 倍，照片偏軟。
- 臉部追蹤要 HTTPS 才能在手機上開前鏡頭 → 需要發布（GitHub Pages，同 glass-phone／claw-web 的 tools/publish.js 做法）。
- 參考照片（狗）來自別人的鎖屏截圖，公開前要想一下版權。

## v2（2026-11-30 晚）：Doui Lab「のぞいて」那種強烈的窗戶視差
使用者回饋：「沒有臉部捕捉的功能」（這台電腦沒有相機，舊版要按左下鍵、失敗只閃一下提示）→「是臉部的動態捕捉效果」→
給了 Doui Lab のぞいてクレーン 新影片（x.com/DouiLabApps/status/2127042734540431751）「這個效果」→「不需要顯示，打開就使用」→
「穿幫的部分」（滑鼠模式看到卡片邊）→「軸心的轉移照影片」（選：軸心移到狗後面，狗也會動）→
「房子跟樹分開」「雲跟天空分開」「水也分開」「這也拆開」（池邊地板）→「做水流的效果跟質感」。

- 量 Doui Lab 影片：機台內部相對前框滑動約三成畫面寬；舊版為了不露邊把眼睛鎖在 ±4 cm，房子／樹只動一成 → 感覺不到。
- 延伸背景：Gemini 補邊兩次都「重新構圖」（16:9 跟 1:1 灰框都一樣，房子大小位置變了）→ 不能對齊。
  Klein 一次補太寬也會重構；**一次只補 ~28 %**（`tools/pad.py` + `klein.py` 1.79 MP）中間完全不變 → `work/klein/e1_clean`，
  再用 Klein 在同一張上拿掉房子／樹／泳池 → `e1_nohouse|notrees|sky`（四張同一個構圖）。
- `tools/build_layers2.py` → `layers2/`、`web/assets/`（F2 = 1409×1940，視窗 [326,156,757,1623]）：
  天空 = e1_sky 逐行藍天中位數（純漸層，3 倍大卡片）；雲 = 飽和度掉多少（先模糊，避開 JPEG 色度 8×8 方塊）＋比天空亮多少，
  顏色用中性灰；邊緣 90 px 淡出。樹 = nohouse−notrees，草地往下多畫 80 px（藏在水後面，抬頭時補縫）。
  房子 = 屋頂直線（y = 0.0899x + 697.2；山牆 −0.6108x + 1483.9）。水／地板：飽和青色 = 水，交界池邊直線 y = 0.4177x + 898.4。
  狗影子烤在地板。狗身體在照片左邊被切 → 不補（Klein 補出第二條尾巴），改用移動範圍限制。
- 深度（視窗高為單位，軸心 = 房子 = 螢幕玻璃）：天空 3.2、雲 1.7、樹 0.12、房子 0、地面從池遠端 0 到狗腳 −0.17（透視）、
  狗 −0.17、時鐘最前 −0.08。
- 不穿幫：`eyeBounds(ez)` 對每張有邊的卡片（天空、樹、狗的左切邊、地面最近排）解線性不等式，得到眼睛 x／y 範圍；
  `softRange` 中間不變、邊界 3 cm 內慢慢收住。手機上 x 約 −4～+25 cm、y −15～+30 cm。
- 所有照片圖層留在不透明那一輪、用 CustomBlending 的 alpha 混合（照 renderOrder 由後往前），玻璃的折射緩衝才看得到雲。
- 池水 `web/js/water.js`：onBeforeCompile 改 map 取樣，地面座標 z ∝ 1/(v − 消失線) 的兩層流動噪聲推 UV＋水底光紋＋閃點。
- 介面：開頁就自動開前鏡頭（MediaPipe），沒有任何按鈕／狀態；沒相機：手機陀螺儀、電腦滑鼠。長按 = 拆開，點兩下 = 重新置中。
  `?fakecam`（本機）用 mirrorme-demo 的 sample-face.jpg 當假鏡頭測試：自動追到臉、eye 跟著臉動。
- `tools/export_wallpaper2.py` → `layers2/wallpaper_1080x2340.png`（靜態桌布）、`wallpaper_subject_*.png`。

## 雲的飄動（真實速度）
「雲慢慢的飄動 參考真實的速度」：雲的移動 = 雲高度的風（WMO 雲圖集）。晴天積雲雲底 370–1,980 m（Met Office），取 1.2 km；
風取晴天邊界層的 7 m/s（網路上「雲速」的數字來源都不可靠，這是一般氣象值，可在 build_layers2.py 的 WIND／BASE 改）。
從地面看仰角 θ 的雲：斜距 h/sinθ → 角速度 v·sinθ/h。照片直向視角約 70° → 0.0407°/px。
雲層做成左右無縫循環（週期 1149 px，左邊 260 px 交叉淡入），依每朵雲的「alpha 重心仰角」分三層（同一朵雲不拆開）：
遠 4°（0.57 px/s）、中 12.9°（大積雲，1.84 px/s ≈ 40 秒飄過一成畫面寬）、近 27.3°（3.77 px/s）；深度 ∝ 1/sinθ（越高越近）。
地平線以下 70 px 之後的雲切掉（永遠被房子／水擋住，留著會把整片雲判成貼地平線）。

## 晃動幅度（2026-12-02，「調整一下轉動的幅度 上網找一下參考的相關影片」）
使用者的 iPhone 螢幕錄影（ScreenRecording_12-02-2026 09-41-47_1.mp4，220×480 18 s）：臉部追蹤有作用，但雲整片換掉、
時鐘被看成 9° 以上的斜角（甚至像「80:41」），農曆只顯示「十月」。
參考影片（頭／手機偏約 5 cm 時，遠景相對主體滑動多少畫面寬）：
- iOS 26 Spatial Scenes（YouTube XwmE8LBpRKY，手機螢幕錄影）：約 3 %，很細微。
- Amazon Fire Phone Dynamic Perspective（YouTube MMW_KxD5TYQ，2014，前鏡頭追頭的鎖屏）：大角度傾斜時約 15–25 %，前景飛機是 3D 模型。
- Doui Lab のぞいてクレーン：約 30 %（遊戲，機台內部很深）。
- 舊版：直接用臉的位置 → 雲 32–49 %。
調整：`MOTION = { gain: 0.36, capX: 0.035, capY: 0.03, idle: 0.008 }`（臉／陀螺儀／拖曳都乘 gain，再柔性夾在 ±3.5 cm／±3 cm），
天空 3.2→2.2、雲 1.7→1.1（上限 3.0→2.0）。臉偏 5 cm：眼睛 1.8 cm，中層大積雲約 12 %＋狗 2 % ≈ 14 %，時鐘 ≤ 6°。
農曆：iPhone Safari 的 day 不一定是阿拉伯數字 → `lunarText()` 數字、中文數字都接，缺 part 時用單獨的 month／day 格式補。
