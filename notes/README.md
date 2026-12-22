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

## 天空／雲的幅度 + 卡住再跳（2026-12-02 第二次，「左右上下的幅度可以再做調整 再多參考些」「天空跟雲的幅度在調整」）
使用者的第二段錄影（ScreenRecording_12-02-2026 11-05-22_1.mp4，220×480 31.7 s，App 內建瀏覽器）逐格量：
- 房子（軸心）完全不動，狗左右 14 px（6.3 % 畫面寬）、上下 12 px → 反推眼睛 x −1.9～+3.3 cm、y −1.4～+3.1 cm：一直頂到上限。
- 雲是動最多的東西：遠層 k = 0.46（螢幕位移／眼睛位移）→ 左右擺 38 % 畫面寬、上下 17 % 畫面高（狗只有 6 %）。
- 動作是「完全停住 0.5–1.5 秒 → 一格跳 4–6 % 畫面寬」：水面一直在動（畫面沒卡），是臉的偵測卡住
  （App 內建 WebView 的 video.currentTime 很久才跳一次／臉暫時丟失 → 1.5 s 後切到 idle → 臉回來時一格跳回去）。
改法：
- `face.js`：用 requestVideoFrameCallback 判斷新畫面，加保底「至少每 70 ms 偵測一次」，不再只看 currentTime。
- `main.js`：眼睛改用臨界阻尼彈簧＋速度上限（`follow()`，ω 14/s、最高 8 cm/s）→ 2 cm 的跳變成 0.35 s 的滑動（舊的一格跳 1.26 cm）；
  臉丟失：先停 0.4 s，再以 1.2 s 時間常數回正中，6 秒內不切到別的輸入。
- 左右／上下分開：`MOTION.gainX/gainY`、`capX/capY`。
- 天空／雲深度壓縮：雲深度 = clouds × depthRel^cloudsPow（物理 1/sinθ 的平方根，三層差距保留但不會差 6 倍）。
- 測試工具：`tools/amp_sheet.py`（左／中／右／上／下五格對照）、`tools/replay_video.py`（用錄影反推的頭部動作重播：舊 vs 新並排 mp4，
  眼睛軌跡 `work/rec3_eye.json`、`web/assets/_replay.json`）。

網路參考（研究整理，[S] = 來源寫的數字）：
- Apple MotionEffects 範例（UIInterpolatingMotionEffect）：背景 ±25 pt 橫／±32 pt 直、前景 ±15 pt [S] → 約 7.8 % 寬／5.6 % 高。
  iOS 7 Perspective Zoom 桌布多留邊：寬 +7–8 %、高 +10–11 % [S]（手機傾斜輸入，不是頭的位移）。
- parallax.js（wagerfield）：scalarX = scalarY = 10 % [S]；Parallax-Layer-Layout（Adevinta）：parallaxScaleVertical 範例 0.25 [S]。
- Samsung Watch Face Studio 視差教學：三層 ±60／±40／±20 px，±45° [S]。
- Teather & Stuerzlinger 2008：頭部視差放大 1/2/3/5 倍，8 人中 7 人選 3 倍 [S]；Jaekl 2002：覺得「世界不動」的增益約 1.45，
  左右與上下差不多 [S]；Ware 1993：延遲約 200 ms 就明顯變差 [S]。
- Cicek 2018（iPhone X 頭部追蹤）：上下點頭比左右轉頭不舒服 [S]；水平視差顯示器「人的移動以水平為主」[S]；
  HUD 眼框寬約 127 mm、高 50–76 mm [S] → 上下約左右的 0.4–0.6。
- Keshavarz & Hecht 2011：多軸運動比單軸更暈 [S]；Apple Reduce Motion：視差屬於要減弱的動態 [S]；WCAG 2.3.3。
- 手機觀看距離 32–37 cm [S]（我們 D0 = 32 cm）。
建議值（研究整理）：頭偏 5 cm，天空 ≈ 15 % 寬（10–20 %，上限約 25 %）、主體反方向 3–5 %；上下每 cm 約左右的 0.6 倍
（5 cm ≈ 4 % 高），上下上限約左右的一半；小死區；延遲 < 100 ms；Reduce Motion 要減弱。

定案：
- `MOTION = { gainX 0.5, gainY 0.3, capX 0.028, capY 0.016, dead 0.006, springFace 18, vmax 0.12 }`，上限改用 `softCap`
  （55 % 以內線性，之後 tanh）；頭的微動 x³/(x²+0.6²cm)；`prefers-reduced-motion` → 只留 30 %。
- `DEPTH = { sky 1.5, clouds 0.66, cloudsPow 0.5, cloudsMax 1.2 }` → 地平線小雲 1.2、大積雲 0.80、高空雲 0.56（視窗高）。
- 頭偏 5 cm：天空 14 % 寬／4.3 % 高、地平線小雲 12.5 %、大積雲 9.3 %／2.8 %、狗反方向 2.9 %、時鐘 4.2°（上限 5°）。
- 用錄影的頭部動作重播（`renders/replay_old_vs_new_2026-12-02.mp4`）：大積雲左右擺 33 → 21 % 寬、上下 15 → 5.5 % 高；
  最大一次跳動 15 → 4.7 % 寬；狗的擺動不變（6.4 %），所以立體的前後分離感保留。

## 6 張桌布 + 數字編排（2026-12-02 第三次）
使用者：華為 HarmonyOS「3D 空間壁紙」影片（youtube.com/shorts/7qOaqtx-43E）＋「增加、改變幾張桌布，照狗一樣細部分解跟時間的立體」→
「再生活化跟有美感些」「可以再自然些」「上網找也可以」→ 參考 Unsplash 河邊夕陽那頁「參考這個，再自然構圖」→
自己在 Gemini 生的兩張「用這 2 個」→「數字的編排分析」「這裡可以調整一下」→「轉動幅度可以再大 1.2 左右，再滑順」。

### 做法（每張一樣）
1. Gemini 9:16 一張（自然的手機隨拍感：柔和、不過飽和、沒有 HDR、主體不擺拍）。Unsplash 真照片看過：多是淺景深特寫、分不出層 → 不用。
2. Klein（本機 ComfyUI，1.8 MP，`tools/klein.py`）在同一張上一次拿掉一樣東西 → 對齊的板子（base / 拿掉主體 / 拿掉中景 / 只剩天空…）。
   注意：Klein 的 base（「保持一樣、更清楚」）常常調亮／偏色 → 用「拿掉主體」那張當顏色基準；天空板常常換顏色或挪雲 → 只用位置對的那張、整體色比校正。
3. `tools/build_<id>.py`（共用 `tools/scenekit.py`）：ECC 對齊、板子相減分層、BiRefNet 切主體、天空多項式漸層（座標夾住往外延伸）、雲 = 比漸層亮／色差的 alpha＋還原顏色、
   左右無縫（交叉淡化）→ `web/scenes/<id>/*.webp` + `scene.json`，全尺寸 PNG 在 `layers3/`（不進 repo）。
4. `web/js/scenes.js`：每張的深度、前景（畫在玻璃時鐘前面）、雲飄速度、隨風擺（sway：只挪貼圖取樣）、水波、時鐘位置／字型／編排／玻璃顏色。

| id | 圖層（後 → 前） | 特別 |
|---|---|---|
| cat 窗邊的貓 | 天空 1.6／雲 1.0（飄）／小鎮（地面式 0.95→0.32）／窗框 0／盆栽 −0.025／貓 −0.045／薄紗窗簾 −0.1 | 窗簾隨風擺；時鐘浮在窗外 |
| lane 夏日巷弄 | 天空／積雲（飄）／巷子（走廊透視的深度格子 32×64）／電線桿＋電線 0.33／柴犬 −0.02（含影子） | 深度格子：牆取它跟路面交界那排的深度 |
| sunset 河邊的夕陽 | 天空（含太陽、卷雲）／遠岸 0.9／斜張橋 0.6／河（水波、暖色閃光）／河堤／兩個人／樹枝 −0.12 | 樹枝隨風擺；遠岸跟河左右鏡射補邊 |
| beach 海邊的黃昏（使用者的圖） | 天空／粉紅雲（飄）／海（水波）／沙灘 | 色調校正到原圖 |
| wall 午後窗光（使用者的圖） | 牆 0.1（樹影用亮度閉運算補成整片陽光）／樹影（會晃）／地板／花瓶＋乾燥花 −0.03 | **時鐘的影子投在牆上**：平面投影＋只在陽光照到的地方（sunmask） |

- 換桌布：左右快速滑、長按 = 選單（縮圖＋拆開圖層）、電腦 ← →；網址 `#cat` 等；記住上次看的（localStorage）。
- 修正：照片圖層的 CustomBlending 會把畫布的 alpha 降低（three r187 的 context 一定有 alpha）→ 半透明的地方透出黑底（牆變灰、雲變怪）。
  改 `blendSrcAlpha = One, blendDstAlpha = OneMinusSrcAlpha`（alpha 永遠 1）。小獵犬那張其實也有一點。

### 華為「3D 空間壁紙」的數字編排（逐格看影片）
| 桌布 | 編排 | 字型 | 跟主體的關係 |
|---|---|---|---|
| 大橋 23:44 / 23:45 | 一行，或兩行斜錯開；整塊可調傾斜角度 | 很高的窄體、霧面描邊 | 橋的鋼索從前面穿過 |
| 飛機 23 / 45 | 兩行斜錯開：23 左上、45 右下 | 圓體霧面玻璃 | 飛機從兩行中間飛過 |
| 貝殼 23:49 | 一行、比較小 | 圓體粗字 | 貝殼頂端蓋住數字下緣 |
| 塔 23:47 | 一行、很大（約螢幕高 20–48 %） | 高窄體描邊 | 塔站在中間數字前面 |
共同：上面日期 → 下面一大塊時間（約 7 成寬、2.5–3.5 成高）→ 再下面小工具；**主體幾乎都蓋住一部分數字**；字大小一致、整塊傾斜（不是左小右大）。

我們的對應（`clock.js`：`layout: { mode: 'line' | 'stack', stagger, gap }`、`font: 'antonio' | 'rounded'(Nunito 800)`、`rot.x/y/z`）：
貓 = 兩行錯開圓體、貓頭探進「4」；巷弄 = 一行窄體、電線桿穿過；夕陽 = 一行窄體、樹枝蓋住「46」；海 = 兩行圓體、「46」貼著海平線；
牆 = 兩行圓體、乾燥花蓋住「46」右下、影子投在牆上；小獵犬 = 原樣（使用者的原圖）。亮天空上的白玻璃看不清 → 那幾張用帶色的玻璃（attenuation 暖灰／藍灰、transmission 0.85）。

### 晃動幅度 ×1.2、更滑順
`MOTION`：gain 0.6／0.36、上限 3.36／1.92 cm、idle 0.96 cm；追臉彈簧 18 → 11 /s（約 0.1 s 時間常數）、速度上限 0.15 m/s。
每張的眼睛可動範圍都比上限大（夕陽：遠岸／河左右鏡射補 160 px、橋 0.7 → 0.6）。

### 數字站在場景裡（使用者在截圖上畫線，2026-12-02）
- 海邊：畫了浪花前緣的斜線＋數字直直往下到那條線 → 一行高窄字，每個字保持直立、底部落在斜線上（`layout.baseSlope`），左大右小（ramp 1.08→0.92）；
  浪花前緣自動找（每欄最後一排白色低飽和的浪花，±170 px，中值 31），擬合 y = −0.160x + 1257（F px，右邊高 ≈ 9°）；
  濕沙灘從浪花前緣開始當前景蓋住數字的腳；時鐘深度 = 那一排的深度（沙灘地面 1074 → 0.2）。
- 午後窗光：畫了「15」在上、下面兩條直線到地板 → 兩行大字像房間裡的物件，下面那行站在地板上：
  時鐘最前面在玻璃（0）、牆 0.1 → 字站在牆前 0.03 的地板上 = 螢幕高 0.917 那排（地面透視算的）；乾燥花蓋住右下；
  「數字明顯些」→ 琥珀色煙燻玻璃（tint 0x857058、transmission 0.88、thickness 0.7），影子不透明度 0.26。

### 上傳自己的照片 + 細字 + 夕陽重影（2026-12-02）
- 「分割得更細把 3d 空間效果做得更好」＋圈出夕陽的斜張橋重影：重影在**樹枝層**——nopeople／nobranch 兩張的塔 Klein 畫差了幾 px，
  相減取樹枝時留下一座淡淡的塔（最前景、往反方向動 → 跟真的塔分開）。解法：橋的範圍（nobranch≠nobridge）裡，nobridge 是天空（亮）的地方不算樹枝。
  另外：樹枝底下那塊天空用 nobranch 補時先把橋挖掉（inpaint）＋中值濾波；卷雲拆成自己一層（1.15，天空＋太陽 1.6）；夕陽的玻璃薄一點（0.08）。
- 「追加上傳自己的照片的功能」`web/js/custom.js`（全部在手機上做，不上傳）：選單第一格「＋ 自己的照片」→
  DeepLab v3 找主體（門檻很低；沒認出來就在 7 個點用 MagicTouch 各切一次，挑面積 2–45 %、少碰邊、靠中間的）→ MagicTouch 細切、只留連在一起那塊 →
  編輯畫面（主體藍色、其他壓暗；點一下換主體；細字／圓字、一行／兩行、時間高低滑桿）→ 背景 push-pull 補洞（主體外擴 2.5 %）→
  背景上遠下近（0.5→0.18）、主體 −0.04、時鐘預設放在主體頭頂後面；背景亮就用帶色玻璃 → IndexedDB 存，選單裡可以刪（×）。
  坑：按鈕拿到焦點會把 #phone 捲上去（整個畫面錯位）→ `overflow: clip` + 關編輯器時 scrollTop = 0。
- 「數字的 font 參考這個」（華為 23:45 那格：細長高字、霧面）：新增 `thin` = Antonio 300（倒角變小），五張新桌布都改成細字；小獵犬保留原本的粗字。
- 每層的立體起伏（使用者同意下載 Depth Anything 3 mono large 1.24 GB → ComfyUI models/geometry_estimation）：
  `tools/da3.py` 對 5 張的 base 出深度圖（`work/da3/out/<id>_depth.png`，亮 = 近，天空剪掉）→ `tools/relief.py`：
  每一層在自己的深度區間 [近, 遠] 裡照 DA3 排遠近（3–97 % 百分位正規化）→ 深度格子寫進 scene.json（`layers[].grid`，前端雙線性內插）。
  區間：貓 town 0.30–0.95、cat −0.065…−0.03、plants；巷弄 town −0.03…0.9；夕陽 skyline 0.8–1.0、water 0.12–0.9、embank、branch −0.17…−0.07；
  海 sea 0.15–0.95、shore −0.05…0.2；牆 floor、vase。層跟層的前後還是由區間決定（時鐘夾在中間不會亂）。

### 數字的玻璃質感（「參考之前增加玻璃質感的設定」，2026-12-02）
- 問題：為了在亮天空／白牆上看得到，cat／lane／wall 用了深色 attenuation＋厚玻璃 → 看起來像灰／咖啡色塑膠，沒有玻璃感。
- 改法：
  1. 時鐘自己的反射環境（`makeStudioEnv`）：攝影棚式 equirect（上面帶天空色的亮頂、四條直立柔光燈條＋一條橫的、地平線以下深灰地板）→
     倒角／側面有亮線＋暗邊，白色背景上也看得出玻璃的輪廓（場景本身的亮貼圖反射不出對比）。
  2. 清玻璃 `GLASS_CLEAR`（5 張新桌布＋上傳的照片）：transmission 0.92、roughness 0.1、thickness 0.8（看得到後面、有折射）、dispersion 5、
     iridescence 0.3、env 2.2、attenuationDistance 0.6（顏色很淡）；貓／巷弄在白雲上加一點霧面（roughness 0.2、transmission 0.86）。
     小獵犬保留原本的乳白磨砂玻璃（transmission 0.55、roughness 0.32、iridescence 0.5）。
  3. 細字的玻璃做厚：擠出 0.05、倒角高 0.03／寬 0.013（原本 0.02／0.012／0.008），邊緣才抓得到光、折射得到後面。

### 時間的字型＝小獵犬參考鎖屏（「狗這張的時間的 font」「以圖為主」，2026-12-02）
- 原圖量字：很高的窄體、筆畫粗細一致、1 頂端有短斜旗、3 圓頂、4 頂點封閉、6 上鉤長、冒號是兩個圓點。
- 先排 16 種開源窄體（Antonio、Oswald、Big Shoulders、Saira、Barlow、League Gothic、Bebas…）→ 形狀最像 Antonio；
  再在小獵犬那張用 700／500／400／300 跟原圖並排 → **400** 最像（6 的圈約字寬 1/5、字腔大而長；700 太粗、300 太細）。
- `clock.js` 新字型 `ref` = Antonio 400，冒號改成同中心同大小的圓點；六張桌布（含小獵犬）和上傳的照片預設都用它。

### 玻璃設定介面＋玻璃跟參考圖一樣（「增加玻璃設定」「介面」「要一樣」「厚度也是」，2026-12-02）
- 參考圖的玻璃：薄的玻璃板（側面幾乎看不到）、乳白霧面、比天空亮、透得到後面的天空和雲、細亮邊。
  並排比三組（`work/_glassref2.jpg`）→ 預設 `GLASS_REF`：transmission 0.5、roughness 0.38、thickness 0.25、iridescence 0.45、dispersion 2.5、env 1.6；
  `GLASS_SHAPE`：厚度 0.012、倒角 0.008（字高 = 1）。六張＋上傳的照片都用；反光：天空（小獵犬、夕陽、海）／攝影棚（貓、巷弄、白牆，白背景看得清楚）。
- 介面：長按選單 →「玻璃設定」：厚度、倒角、透明度、霧面、折射、邊緣亮光、彩虹邊、色散 8 個滑桿＋顏色（預設／冰藍／暖白／粉／灰／琥珀）＋反光（天空／攝影棚）；
  即時改、每張桌布分開存（localStorage `wall.glass.<id>`），「重設（照參考圖）」回預設。厚度／倒角改的是字的擠出幾何（`clock.setShape`，換值就重建字形快取）。

### 小獵犬「做到一樣」（2026-12-02，使用者在截圖上畫了數字頂端線和底線：兩條都往右上）
- 量法：參考鎖屏 ref/screen.png 依 layers.json 的 photo 框換算到我們的渲染座標（`work/_refmap.py`），疊我們時鐘的輪廓（紅線，`work/_outline.py`）。
- 字的位置：參考圖每個字的上下左右（ref px）：1 = 107–150 / 335–630、3 = 175–245 / 301–、冒號上點 270–290 / 350、4 = 305–440 / 235–、6 = 450–557 / 195–582
  → 底線往右上（1 的底 630、6 的底 582），我們原本往右下（每個字以自己中心放大）。在瀏覽器裡自動擬合（座標下降）：
  RMS 17.6 → 9.5 px：rot x −0.425（往後仰 → 底線往右上）、y −0.5、ramp 0.85→1.12、字距 0.86、字寬 ×1.2（clock.js `layout.cond`）。
- 顏色：參考照片比 Gemini 板子亮、天空淡、雲暖。`tools/match_pool_colors.py`：逐層渲染（只開前 i 層）找出每層看得到的範圍，
  每個通道用分位數配對擬合一條直線（增益＋偏移）調色（自由曲線會讓雲邊變綠、地平線變粉紅 → 改直線；三層雲共用雲對雲的那條）。
  原檔在 layers2/_orig/。天空 64/122/180 → 97/145/191（參考）。
- 玻璃：數字裡面跟參考圖比（縮小 6 倍後的 MAE，避免背景雲形狀不同造成的偏差），自動搜尋 → 折射 thickness 0.6、彩虹邊 0.25；
  霧面上限 0.45（再高只是把我們跟參考不同的雲糊掉）。厚度比三種（0.012／0.03／0.06）→ 最薄的最像（參考是薄板）。

### 單車女孩、草地奔跑（使用者給的兩張，2026-12-02「加入這2張」）
- 圖裡本來就有 13:46 → `ref/new2/bike.png`、`meadow.png`（554×1212 截圖）。Klein 先「擦掉數字」（同時放大到 928×2032），
  再在乾淨的那張上拿掉人（noperson）、拿掉柵欄（nofence）；人＝BiRefNet，影子從 clean／noperson 的亮度比烤進前景；`tools/build_people.py bike|meadow`。
  背景層左右鏡射補 12 %、上下 6 %，視窗用整張的 95 %。深度：DA3（`tools/relief.py`：ground、rider、trees、grass、fence、legs、girl）。
- 第一次擬合（之後被下面的 pass line 取代）：bike RMS 3.9 px（一行、baseSlope −0.108）、meadow 5.6 px（stagger 1.04、gap 0.168）；
  漸層玻璃第一版 bike MAE 34.5 → 16.6、meadow 43.2 → 17.2。
- 草地那張原圖：「13」在女孩後面、「46」擋住她後面那隻腳（Klein 擦數字時把腳補回來了）→ 女孩切成上半身（前景）／下半身 `legs`（時鐘後面），
  切在第一排底和第二排頂中間（原圖 y 621），24 px 柔和交界。柵欄只取白色（亮、低飽和）而且兩張不一樣的地方、不補洞（欄杆圍起來的是草）。
- 數字位置：每個字的框自動擬合（`web/js/_fit.js`，不發布）：單車 RMS 3.8 px（底線往右下 −0.128、字寬 ×1.34、冒號往下 0.24 字高 → clock.js `colonDrop`）、
  草地 RMS 3.1 px（兩排：第二排從第一排寬 ×1.14 開始、行距 0.12 字高）。
- 玻璃：漸層玻璃（clock.js `setGrad`：每個字由下往上乘一個顏色再加一點；顏色可給 [r,g,b] 線性值、可以 > 1）。
  數字裡面跟原圖逐像素比（縮小 6 倍的 MAE，`web/js/_glassfit.js`，不發布）自動搜尋：單車 16.8（銀灰霧面，上暗下亮帶暖）、草地 17.5（乳白往下萊姆綠）。
  注意：換場景後第一格量的分數不準（透射緩衝還沒暖好），要等一兩格再量。

### 數字的 pass line＋詭異的白線（2026-12-02）
- 使用者在兩張的截圖上畫了數字上下緣的線（pass line）：單車 上緣斜率 0.23、下緣 0.31（右邊的字比較高）；草地「13」0.19／0.20、「46」0.18／0.17（每排各自斜）。
  做法：保留每個字現在的左右位置和平均高度，上下緣改成沿著那兩條線 → `_fit.js setTargets` 重新擬合（單車 RMS 1.6 px、草地 1.2 px）；
  兩排模式也能各自斜（clock.js stack + baseSlope，以每排中心為軸）。
- 截圖畫面比桌布窄（0.434 < 0.457）→ 左右被裁、「6」被切：fitClock 在 vwF < WIN.w 時把時鐘等比縮小（上緣不動）。
- 「詭異的白線」＝拆開圖層模式的卡片外框（從正中看拆開跟平常幾乎一樣，所以只看到線）：外框拿掉、空白鍵不再切換、拆開時上面顯示提示。
- 第二次 pass line（「17:16」的截圖）：時鐘改成一律用「13:46」擬合大小位置、再換成現在的時間（`FIT_TEXT`，不再依當下時間拉伸）；
  單車照新畫的線重新擬合（上緣 0.245、下緣 0.32）：13:46 RMS 0.9 px，17:16／10:08／23:59／20:41 每個字離線最多 3.7 px（504 寬）。
- 「要有空間感的角度」＋旋轉箭頭（字不要斜）：單車的時鐘不再一個字一個字往下錯開（baseSlope），改成整個時鐘在 3D 裡轉：
  往後仰 x 0.444、左後右前 y −0.651、不翻滾。擬合目標＝每個字的字框四個角落在兩條 pass line 上（`_fit.js corners/bandErr/runFn`）
  ＋字寬／字的中心維持原圖＋筆畫直立（傾斜懲罰）→ RMS 3.1 px；筆畫只剩透視收斂 ±0.03。第一次沒鎖字寬時，擬合把字壓成 14 % 寬來湊線（要加約束）。
- 草地「也調整」：同樣改成 3D 轉角（x 0.175、y −0.495、z 0）＋每排小斜 −0.075，擬合字框四角到使用者畫的每排兩條線＋字寬高／位置維持原圖＋筆畫直立。
  先確認參考圖跟 Klein 乾淨板對得上（`work/_reg_ref.py`：ECC cc 0.999，位移 < 0.3 px）。

### 海的空間角度、浪花上沖、依時間的光、拆開時補圖（2026-12-02）
- 海「這也是」：使用者畫的線往右收（上緣往右下 0.21、下緣往右上 0.25，右邊高度 ≈ 左邊 0.66）→ 時鐘 3D 轉（右邊往後 y 0.74）＋往右漸小 1→0.76、
  筆畫直立、字距維持原本（加了字中心位置的約束，不然擬合會把字距拉開來湊線）：RMS 6.5 px。純轉角要 y ≈ 1.24（快 71°）才收得到 0.66，字會被橫向拉很寬 → 轉角＋漸小一起用。
  注意：使用者會在同一個預覽分頁上點來點去（擬合中途被切到別張）→ 測試改用自己開的分頁。
- 「慢慢打上來，再退回去」：沙灘層 `swash`（main.js 的 shader）：以浪花前緣 y = −0.16x + 1257（F px）為起點，週期 9 s，上沖 35 %（ease-out）、
  回流 65 %；最遠 150 px × 沿岸變化；前緣白色泡沫線、水膜（透明、帶夕陽色、沙被折射）、退去後的濕沙變暗發亮、慢慢乾。
- 午後窗光「根據時間做出光的方向變化」：`sunByTime`。窗戶在左邊 → 太陽一整天都從左邊來，只有高度跟斜度變（早晚低、光很斜、影子往右拉長；中午高、影子短往下）；
  時鐘投影的方向跟深淺、樹影的位置（相對照片的光向量偏移）、整張的光色（#tint 乘色：早晚金黃、中午白、19:30 後暗藍）每分鐘更新。測試 `__wall.sunAt(14.5)`。
- 「拆圖的部分想辦法補圖」：拆開時卡片的邊會露出來 → 背景卡片在 edges 那幾邊往外延伸（左右 45 % 寬、上下 30 % 高），貼圖 MirroredRepeat 鏡射接下去；
  人／動物／花瓶等前景不延伸。平常的眼睛範圍照原本的卡片算（看不到鏡射），只有拆開時才補上。shader 的 F 座標用原本的 ext（vMapUv 本來就在貼圖空間）。

### 上傳照片：自動判定 主體／近／中／遠（2026-12-02「做一個自動判定的主體 近 中 遠 去網上搜尋參考」）
- 流程（`web/js/custom.js`）：DeepLab 找主體（人、動物優先）→ MagicTouch 切 → 碰到主體的 DeepLab 物件一起（騎的單車）→
  手機上跑 Depth Anything V2 small（transformers.js，Apache-2.0，約 27 MB）→ `autoLayers()` → `buildLayered()` 拆四層。
- `autoLayers()` 的判定（參考的做法）：
  1. 深度跳躍切開（門檻跟晃動量綁：跳 2 px 以上的視差才算）→ 連通區塊當物件，< 0.15 % 的碎塊併給鄰居 — Kopf 2020 One Shot 3D Photography https://arxiv.org/abs/2008.12298 、
     Shih 2020 3D Photo Inpainting https://arxiv.org/abs/2004.04727
  2. 天空：從上緣、disparity < 0.12、平順 → 最遠 — GaRe https://arxiv.org/pdf/2507.20512
  3. 地面：下半部 RANSAC 擬合 disparity = ax + by + c（反深度在影像上是平面）— P3Depth https://arxiv.org/pdf/2204.02091 ；站著的東西用腳底深度 — 3D Ken Burns https://arxiv.org/abs/1909.05483
  4. 分界：視差平均分三段（MPI 的平面在反深度上等距 → 每層晃的量差不多，Tucker & Snavely https://arxiv.org/abs/2004.11364 、LLFF https://arxiv.org/abs/1905.00889 ），
     再吸到 ±0.12 內「跨過最多跳躍邊」的地方。
  5. 每一塊：深度範圍小（p10–p90 ≤ 0.2：牆、樹、貓）→ 整塊用中位數（東西不切開）；範圍大（地面、往遠處的街、河岸）→ 逐點照分界切、標 `cont`
     （同一個連續面：接縫旁邊後面那層用原圖接下去，不挖洞 → 看不到補過的糊帶）。只在「旁邊真的有同一面的後段」時才這樣，圍欄上緣接樹是真的跳躍 → 照樣挖。
  6. 電線桿：水平 top-hat（比左右近）＋細長，橫擔切斷的段上下接起來；整根標「近」（在時間前面，使用者要求）。深度圖畫得比實際細 → 近景裡擴 1 %、後面整圈補。
  7. 主體旁邊被包住的碎塊（籃子裡的花，外框 > 45 % 碰到主體、深度差 < 0.1）併進主體。
  Google Cinematic Photos https://research.google/blog/the-technology-behind-cinematic-photos/ 、SLIDE https://arxiv.org/abs/2109.01068 （前景邊擴一點、柔邊）。
- 編輯畫面直接顯示判定：藍＝主體、綠＝近（都在時間前面）、黃＝中、暗＝遠；點一下加入（電線桿先用深度沿著追）／再點取消。
- 補洞（`filledCopy`）：洞擴 3 % 是為了從邊外面取色，貼回去只貼前景＋薄薄一圈（主體 0.5 %、深度切的 1 %）——之前整圈 3.5 % 都換成補的，
  單車輻條之間、座墊、狗旁邊的柏油變成一圈糊的。細的洞（≤ 20 % 寬）用同一排／欄兩邊外面 6 格的中位數內插（`thinFill`：雲、屋簷接得起來，電線不會拉成橫紋），
  再上下抹勻；寬的洞用 push-pull。中景那層只在「近景／主體擋住、而且挨著中景」的地方放補的顏色；近景那層補主體腳下。
- 深度：一條共用的 遠 1.0→0.5、中 0.5→0.15、近 0.15→−0.02（層跟層接得上）。時間最遠 0.4；在時間前面的主體、近景物件一定比時間近（不然被時間蓋住的房子反而動得比時間多）。
  近景蓋住時間框 > 30 % → 近景改到時間後面（iPhone 景深效果的規則）。主體也鏡射補邊（被照片邊切掉的單車之前左右完全不能晃）。
- 測試（不發布）：`autoRecord(blob)`、`_test.depthDebug(canvas)`、`_test.subjectDebug(canvas, pt)`；表單 `work/snaps/lc_*.png`；實際晃動上限 ±3.36 cm（MOTION.capX），測試用 `__wall.setEye(±0.0336, 0.0192)`。
- 還不夠好的地方：主體移開露出來的後面（寬的洞）是 push-pull 的糊色；要更好得換真的補圖模型（MI-GAN 約 30 MB、MIT https://github.com/Picsart-AI-Research/MI-GAN ）。
  細的主體（河邊那台單車）DeepLab 只認得一段 → 點一下就整台加進來。俯拍（單車女孩）深度被正規化成整段遠近 → 人跟地面差很多，露出來的補色比較明顯。
- 電線桿下半截（使用者在截圖上畫了兩根桿子的下半段，2026-12-02）：深度只看得到「插在天空裡」的上半段，下半截背後是房子 → 沒切到近景、一晃桿子就斷；
  後面那根細桿深度上整根看不出來。改成：
  - 天空裡也用顏色找細桿（跟左右 2–4 px 外都不一樣、左右彼此很像），只留直立的部分（左右放寬 1 px 後同一欄連續 ≥ 2 % 高；接在桿子上的斜電線不會把整塊帶歪）；
  - 桿子的上段兩邊要像天空（平順、亮，≥ 15 % 的高度）——遠方街景的線、斑馬線的邊、房子的邊都不算；
  - 從頂端沿著擬合的直線一路走到地面（最多偏 2 px）：每排有碎段／顏色接得上＋一邊有對比／跟兩邊都不一樣的均勻一條（底下漆白、前面有屋簷）就算，綠色的不算，
    最後只留到證據夠強的那一排（不會走進馬路）；寬度用每排左右兩個最強的顏色邊量（深度的糊邊會寬一倍）；
  - 吊在橫擔下面、在半空中就結束的電纜不算桿子（桿子一定往下穿過天空立在地上）；橫擔、路燈臂從桿子往旁邊長（跟每一個 6 px 外的天空點都差很多），框起來的洞填滿。
  - 天空的擴散遇到明顯的顏色邊就停（巷底遠處的房子之前被深度估成天空），但 2–4 px 的細線（電線）可以跳過去。
  - 變壓器的身體跟白雲顏色太像，還是留在後面那層（晃的時候會跟桿子差幾 px）。

## 第 7 輪：「有點卡」「分層也不是很明顯」（2026-12-03）

**卡**：手機上每一格做三件貴的事。
- 臉部偵測以前在 requestAnimationFrame 裡同步跑（最多 40 次／秒，FaceLandmarker 在手機上一次 10–30 ms）→ 一直掉格。
  現在 `web/js/faceworker.js`（一般 worker：MediaPipe 要 importScripts 載 wasm，module worker 不能用；jsDelivr 把 `vision_bundle.cjs` 標成
  application/node → 先 fetch 文字再 `new Function('exports', code)`），主執行緒每張新畫面 `createImageBitmap(video)` 傳過去、一次一張不排隊（約 30 次／秒），
  只回傳兩眼虹膜中心。worker 起不來（舊 Safari、沒有 OffscreenCanvas 的 WebView）或連續 15 次出錯 → 退回主執行緒，但另開 task、最多 15 次／秒。
  `?facemain` 強制主執行緒（測試）。桌機量：worker GPU 平均 11–12 ms／次、約 30 Hz，主執行緒那邊 0 ms。
- 玻璃時鐘的折射（transmission）那一輪＝把整個場景再畫一次到全解析度 MSAA 貼圖＋mipmap：佔每格 70–90 %。
  `renderer.transmissionResolutionScale = 0.5` → 桌機量 0.84 → 0.27 ms（小獵犬）；霧面玻璃本來就糊，跟全解析度比平均差 0.1–0.3 色階（看不出來）。
- 自動畫質：每 120 格看一次間隔中位數，> 20 ms（< 50 fps）→ 解析度 2 → 1.65 → 1.3；換桌布 1.8 秒內、分頁被節流（> 120 ms）、省電模式鎖 30 fps（幾乎每格 33 ms）不算。
- 其他：貼圖 anisotropy 16 → 4；載入時先 `img.decode()`；PMREM 環境貼圖之前只 dispose 貼圖、render target 留著 → 每換一張漏 2 個（現在整個 target dispose，來回換不再增加）。

**分層不明顯**：量每層在眼睛偏到上限（3.36 cm）時移動幾 % 畫面寬（腳本在對話紀錄裡，用 `__wall.setEye` + 頂點深度）：
單車女孩 −1 %、她身後的馬路 +4 %（差 5 %）；午後窗光整張都在 2 % 以內（像一張平的照片）；巷弄的柴犬 −0.5 %。小獵犬是 −4 %／0／天空 +21 %。
→ `scenes.js` 的 `zmap`：單調折線 [[原深度, 新深度], …] 套在每一層＋時鐘 near 上。單調 → 前後順序、碰在一起的地方（輪子壓馬路、腳踩草、花瓶站在地板、時鐘站在地板）
一樣碰在一起，只是拉開：主體推到玻璃前面（跟眼睛反方向動），主體後面那一圈往後。
| 桌布 | 之前（主體／身後／最遠） | 之後 |
|---|---|---|
| 單車 | −1 ／ +4 ／ +11 % | −5 ／ +3 ／ +14 % |
| 草地 | +0.7 ／ 柵欄 +3.8 ／ 樹 +13 % | −1.5 ／ 柵欄 +5.9 ／ 樹 +13 % |
| 窗光 | 花瓶 −0.4 ／ 牆 +2.2 % | 花瓶 −2.4 ／ 牆 +4 %，時鐘 −1 % |
| 巷弄 | 柴犬 −0.5 % | 柴犬 −3.9 % |
| 窗邊的貓 | 貓 −1 ／ 窗簾 −2.4 % | 貓 −1.6 ／ 窗簾 −3.9 % |
牆拉遠以後時鐘到牆的距離變大 → `clockShadow.lateral`＝原距離／新距離，把光的斜度照比例收，影子還是落在原本的位置。比較用 `?zmap=0`（舊深度）。
前後對照影片 `renders/layer_sep_before_after_2026-12-03.mp4`。

**拉開以後才看得出的鬼影**：單車輪框裡、鞋邊的半透明 alpha 帶著斑馬線的白（BiRefNet 的軟邊）→ 人一動就拖著一塊白。
`build_people.py`：alpha < 0.92 的地方跟乾淨背景板（noperson）比，幾乎一樣（差 < 10）就把 alpha 降到 0、10–35 之間漸變，剩下的顏色 `unpremultiply` 扣掉背景；
重建時保留 relief.py 加的深度格子（以前重建會洗掉）。

## 第 8 輪：桌面那一頁（2026-12-14「追加一個這這個 ui 的畫面」）

參考：使用者的 HarmonyOS 桌面截圖（927×2000；只留在本機，不公開）。
鎖定畫面往上滑 → 桌面；桌面往下滑、或點圓點左邊的鎖 → 回鎖定畫面。`?ui=home` 直接開桌面。

檔案：`web/js/home.js`（版面、動作、時間天氣步數）、`homeglass.js`（WebGL 玻璃）、`homeicons.js`（自己畫的 SVG 圖示，沒有用任何 App 的標誌）、
`tools/build_cards.py`（卡片的方形圖 `card.webp`）、`web/js/_hometest.js`（本機：用補掉圖示的參考圖當背景，跟參考圖同背景比）。

**版面**（單位 u = 畫面寬 / 927，全部照截圖量）：兩欄時鐘中心 x 267.5／660、數字高 77 寬約 275；卡片 56–430 × 905–1278 圓角 62；步數 498–870 × 906–1042；
資料夾 498–870 × 1143–1515（3×3、圖示 100.5、間距 14）；大圖示 137；圓點 y 1655；Dock 41–885 × 1746–1928、圖示 124。
畫面比較矮（有網址列的瀏覽器）：上面一組往上靠、下面一組貼底，中間的空隙縮小；矮於 1560 u 才整體縮小。390×664 看過沒有重疊。

**玻璃**：整個場景另外畫一張 256 px 寬的小圖（3D 時鐘不畫）→ 高斯模糊兩輪（σ ≈ 9 u）→ 每塊玻璃一個四邊形取樣。不用 `backdrop-filter`（不能折射，手機上蓋在 WebGL 上慢）。
- 面板：靠邊 26 u 把背景往內折；亮邊只比裡面亮 ~25 階（第一版 1 px 全白線太硬）；Dock／資料夾提亮 10 %、步數卡 66 %。
- 數字：Hanken Grotesk 800 → 有號距離場（TinySDF 的平方距離變換）→ 筆畫加粗到 18 u；提亮 43 %（暗處量到 48 → 140）、飽和 ×1.22（紅球後面的 8 是粉紅色）。
  後面很亮（白雲、白牆）時每個像素自己判斷 → 邊改成暗的＋影子加重，不然白字看不見。午後窗光那張（`ui` 是深色）字跟圓點用深色。
- 一格的成本（桌機 GPU，gl readPixels 量）：桌面 0.66 ms、鎖定畫面 0.69 ms（桌面不畫 3D 玻璃時鐘，省下折射那一輪）。
- 在桌面換桌布：切換前把畫面留一張 → 0.5 秒交叉淡化，玻璃後面也跟著淡；貼圖來回換不增加（pool 16、cat 14）。

**每個圖示都有用**：卡片＝建議的下一張桌布（點＝換、上下滑或每 7 秒＝翻下一張）、設定＝桌面玻璃五個滑桿＋城市、圖庫＝桌布選單、
資料夾：時鐘的玻璃／用自己的照片／隨機／拆開圖層（紅點＝這張有幾層）／重新置中／城市／只看桌布；Dock：電話 `tel:`、訊息 `sms:`、圓環＝柴犬（第 9 輪；原本是換下一張）、分享連結、相機拍一張當桌布。
- 步數：網頁拿不到手機的健康資料 → 用加速度計數，開著這一頁走路才算，每天歸零（存在手機）。
- 天氣：Open-Meteo（免金鑰），只送選的城市的經緯度，30 分鐘快取，沒網路顯示 `--°`。右邊城市預設＝裝置時區、左邊＝上海（裝置就在上海時是東京），點時鐘可換（24 個）。
- 狀態列只在桌機的手機框或全螢幕顯示（手機有自己的）。

**順便修的**：分頁在背景時 `img.decode()` 一直等 → 第一張桌布 5 秒以上才出來，現在最多等 0.6 秒（量到 5.4 → 1.0 秒）；版面算好之前鎖頭圖示超大（`--w` 沒有預設值）。

## 第 9 輪：圓環裡的柴犬（2026-12-14「把之前算的柴犬做到這裡 icon 裡面隨機撥動作」「上網搜尋相關的做法跟功能」「把它復現」）

素材：`D:\ai\shiba-phone\out\emo-*.webm`（H3 算的情緒動作，448×960、24 fps、158 格，頭尾同一個站姿）。用了 11 段：待機 2、開心、揮手、伸懶腰、齜牙、鬧脾氣、趴下、垂耳朵、轉身、大哈欠。
沒用的 3 段：喜 1、興奮 1、興奮 2（中間有整個屁股朝鏡頭的畫面，放在圖示中間不好看）。

**查到的做法 → 怎麼用**
| 來源 | 做法 | 這裡 |
|---|---|---|
| [華為 AI 語音互動主題](https://consumer.huawei.com/cn/support/content/zh-cn16070867/)、[IT 之家：毛球主題](https://www.ithome.com/0/891/707.htm) | 圓環＝小藝星環＝跟主題角色互動的入口；畫面跟著時間走 | 點圓環跟狗玩；早上多伸懶腰、深夜多打哈欠跟睡覺 |
| [VS Code 聊天寵物](https://code.visualstudio.com/docs/agents/reference/chat-pet) | 點一下＝隨機反應、不跟上一個重複；沒人理就睡著、泡泡；碰一下會醒 | 一樣；另外 4 秒內點 5 下會齜牙 |
| [待機動畫怎麼排](https://dev.to/arkfuldodger/programming-natural-idle-character-animations-4l0g)、[desktop-pet](https://github.com/Shirros/desktop-pet) | 待機為底、隨機間隔插動作、權重跟前一個動作有關（哈欠 → 伸懶腰） | `ACT`／`AFTER` 兩張表；最近 3 個動作不重複；動作後一半的機會接待機 |
| [透明影片](https://jakearchibald.com/2024/video-with-transparency/) | 各瀏覽器的透明影片格式不同，通用的是顏色＋alpha 疊成一支再用 shader 合 | 圖示很小 → 改用透明 WebP 圖集：沒有自動播放限制、可以停在任何一格、倒著播（睡覺的呼吸） |
| [探出圓框的頭像](https://smashingmagazine.com/2023/09/re-creating-pop-out-hover-effect-css-part1/) | 下半裁在圓裡、上半蓋在框上 | `.dIn`（環下面）＋`.dUp`（環上面，只露 −64°…+22°：頭出得去，尾巴留在環裡） |

**圖集**（`tools/build_shiba.py`，約 1.5 分鐘）：底是平的淺灰 → 用顏色差從外面灌水去背（白胸口不會被挖掉，比 BiRefNet 一段 3 分鐘快很多，縮到這個大小看不出差別）；
鏡頭跟著頭走（`tools/shiba_cam.json`：格、圓心、比例；洞的左右界不超出來源畫面，狗在畫面邊緣被切掉的地方不會露出來）；160×176 一格、每列 12 格；動得少的格子合併。一段 300–500 KB，全部 4.7 MB。
**播放**（`web/js/shiba.js`）：第一次看到桌面才下載，先抓揮手，其他的播到前一段才抓；解開的圖只留正在播的跟下一個（一張約 17 MB）。每格 0.01 ms。鎖定畫面／分頁在背景／只看桌布時停。
中途點到 → 140 ms 疊化。眼睛移動時狗跟環錯開一點（±2.6 %）。`prefers-reduced-motion`：平常不動，點了才動。

### 2026-12-17 柴犬互動頁待機節奏
- 依 [犬隻日活動分布](https://www.sciencedirect.com/science/article/pii/S0168159121002367) 設計，早晚高峰只是其中一種作息。時段與比例是演出設定。
- web/js/petidle.js 依裝置當地時間內插 14 個待機動作的權重。web/js/dogroom.js 共用入姿、停留及收尾速度，趴姿共用 tools/verify_pack.py 核對的錨點。手動趴下持續到喚醒。
- node tools/check_idle.mjs 每小時模擬一萬次選擇，檢查冷卻、素材與休息長度。活潑組為繞圈、開心、揮手、拜託、吐舌和長嚎，02/08/13/18 時分別為 0%、40.71%、12.90%、45.82%。比例為選取次數，非播放時長。
- node tools/build_site.js 產出 docs/。發布後核對 Pages 部署與手動喚醒。

### 2026-12-17 共用手機版面
- 依使用者 10.2 秒錄影的 5.8–6.6 秒檢查底欄遮擋與時鐘錯位。參考 [VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) 及 [WebKit 安全區](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)。
- web/js/main.js 合併視窗變更，web/js/home.js 與 web/style.css 共用工具列底距，web/js/dogroom.js 在圓形轉場中更新位置。建置輸出 docs/。
- 驗算 390×760、390×686（含 34px 安全區和無安全區）、320×540、393×852、306×662 均對齊。內嵌瀏覽器若不回報遮擋，仍須原機確認。

### 2026-12-17 手機全螢幕
- web/js/fullscreen.js 依 [Fullscreen API](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen) 在使用者點擊時切換。無支援時依 [Apple 主畫面說明](https://support.apple.com/zh-tw/guide/iphone/iphea86e5236/ios) 提示操作。
- web/js/main.js、web/style.css 調整直式手機底距並移除模擬手勢條。web/js/dogroom.js 直式頁內切換沿用目前歷史項目，以桌面鍵回去。
- 模擬進入、退出、無支援提示以及待機測試通過。docs/ 為發布版。外部播放器控制列及未回報工具列高度的內嵌瀏覽器仍受宿主控制。

### 2026-12-22 三花貓與寵物切換
- 依提供照片製作暖光三花貓。保留原版窗邊貓及柴犬。桌面中央圓鈕長按 420ms 顯示另一隻，上推超過鈕寬 65% 後鬆手切換，移回取消。短按開啟所選寵物。參考 [Pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture)。
- 原圖在 work/pet/calico/source.png。tools/render_calico.py 依 [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) 去背，ComfyUI H3 以同一張首尾格製作 56 格慢眨眼、39 格側看、舔鼻、打哈欠。[H3 節點](https://github.com/Comfy-Org/ComfyUI/blob/master/comfy_extras/nodes_minimax_h3.py) 會將 40 格上調至 56 格，已核實輸出並保留。tools/pack_calico.py 以閉眼段循環延長成打盹，五段均無音軌。tools/build_calico.py 輸出分層桌布與卡片。
- 依 [貓的慢眨眼研究](https://www.nature.com/articles/s41598-020-73426-0) 與 [活動時間研究](https://www.sciencedirect.com/science/article/pii/S0168159123002666) 規劃。權重由動畫設計決定，未推論單隻家貓的生理作息。
- tools/check_idle.mjs 各模擬 24 萬次。02、08、13、18 時，貓側看及舔鼻分別 4.47%、68.90%、13.47%、71.67%，柴犬活潑組 0%、50.89%、3.31%、55.79%。統計為待機次數，手動互動不受限。
- tools/check_calico.cjs docs 測試手機切換、取消、點擊、暫停、設定與回程。原先缺少卡片、柴犬預覽裁掉臉，補 card.webp 並修正取景。視差中圖示持續移動，依 [Playwright](https://playwright.dev/docs/actionability) 改用實際中心座標做觸控測試。實機相機仍待核對。

## 三花貓全身與圓鈕互動（2026-12-22）
- 對照前版 cad3197。原先球、散步和撞玻璃都側看，現在 19 格共用柴犬的圖示、物理掉落、玻璃與頁面流程。三花貓有 16 段無聲 H.264 動畫，從站姿進場，趴下再撲球、舔爪或伸展。睡覺可點醒，地圖能繞行、走出及叫回。撞擊取原片最後一幀做鼻口受壓，滑出後從右側走回。原相片在尾部裁切，保留自然出框。以 448×960 畫布量測，站高約 315 對柴犬 417，腳底 773 對 772。
- 第 10 案的 gen.py、prompt-idle1、prompt-fun2 和 shiba-moods-mid 圖提供固定鏡位及動作接點參考。用原照經 BiRefNet 去背後做 ComfyUI H3 首尾影格。第一次起身截頭，改寬構圖，兩個耳尖分別補邊。圖示換前後層只在透明幀，球落點依前掌換算。桌面用 136 格 WebP 和共用 WebGL 折射，按壓、上推及放開使用同一組彈簧參數。
- 參考 [Cats Protection](https://www.cats.org.uk/help-and-advice/cat-behaviour/cats-and-play) 追逐與拍玩具、[Blue Cross](https://www.bluecross.org.uk/advice/cat/how-to-make-a-cat-wand) 移動玩具、[FCI](https://fci.be/Nomenclature/Standards/257g05-en.pdf) 及 [家貓肩高](https://www.adoptapet.com/cat-breeds/domestic-shorthair)。尺寸與時段為演出調整。早晚較常撲抓與繞行，中午和深夜多休息。撞玻璃只由手動觸發。
- 重建時依序執行 tools/render_calico.py、tools/pack_calico.py blink look lick yawn sleep、tools/pack_cat_actions.py standup alert paw stretch groom meow walk、tools/build_cat_ring.py。測試 node tools/check_idle.mjs 和 node tools/check_calico.cjs docs --actions。測試桌面瀏覽器模擬觸控，實機相機及原生全螢幕待驗。

## 三花貓完整尾巴與四腳（2026-12-22 續作）
- 舊版 8e23e91 的圓鈕以臉部取景，原照尾巴在框外。改用 work/pet/calico/calico-standing-v1.jpg 的完整站姿（背部花紋比趴姿細）先由 BiRefNet 去背，再以本機 ComfyUI MiniMax H3 算擺尾、嗅聞、側耳、舉掌及起身銜接。原趴姿保留，站姿共用一個腳底高度，為容納尾尖及前掌，互動頁站高約柴犬的 61%。第 10 案的圖集遮罩、預乘透明度及分層延用，桌面圓鈕與長按預覽只用全身動作。
- 原始側聽第 18–25 格尾巴出右界。保留頭部轉向，在臀部固定處接同片前 17 格的完整尾巴弧線。尾尖捲回時穿過尾根同一欄，需檢查下方連續區間。嗅聞、抬掌取最左端，擺尾取最右端，全部 173 格共用固定取景。88 格 WebP 經解碼後檢查 4 個極限視差方向，適用 160×176 格與 42% 內圈半徑。
- [Cats Protection](https://www.cats.org.uk/help-and-advice/cat-behaviour/cats-and-play) 的追蹤及拍打、[MDN 影片影格時間](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) 與 [動畫時間](https://developer.mozilla.org/en-US/docs/Web/API/Animation/currentTime) 用於將撲球對準 paw 第 15 格。手動睡眠分成閉眼、閉眼循環和睜眼，點擊後完成這一輪才甦醒。
- 依上輪流程追加 tools/pack_calico.py settle nap wake，再執行 tools/pack_cat_actions.py tail getup sniff listen reach 覆蓋舊站姿，最後 tools/build_cat_ring.py、tools/check_calico_frames.py、node tools/check_idle.mjs、node tools/build_site.js、node tools/check_calico.cjs docs --actions。手機相機、原生全螢幕仍需實機。

## 2026-12-22　獨立選寵、透明圖集與夜間長睡（mxxz7951）

- 後續新圖依作者要求先去背，用原圖建立待機動作，確認光源方向、色溫、曝光、花紋、腳掌和尾巴，再將同一待機格作為 ComfyUI 動作首尾基準。先並排檢查亮暗背景及動作接點，避免跳光。這次重用原始 H3 素材，沒有另生成新角色。
- 參考 [X 設計討論](https://x.com/i/trending/1932199104316141763)、[Apple 互動玻璃](https://developer.apple.com/documentation/TechnologyOverviews/adopting-liquid-glass)及 [MDN pointercancel](https://developer.mozilla.org/en-US/docs/Web/API/Element/pointercancel_event)。原本常開的鏡片只在長按 420ms 後啟動，取消即釋放。切換只寫 wall.pet。舊 #calico 連結依目前桌布、上次非三花桌布、泳池的順序還原。移除暖光三花貓桌布及發佈檔，保留窗邊的貓與本機來源。
- 圓鈕改用 tools/build_pet_rings.py 重建，取代舊 build_cat_ring.py 對影片再解碼。直接讀取最初去背影格，限制亮度補償，依[預乘透明度](https://ciechanow.ski/alpha-compositing/)縮圖、只畫單層。715 格柴犬與 88 格貓在 WebP 解碼後四邊 alpha 最大值為零。狗的頭可以探出環頂。
- [貓的晨昏活動](https://www.cats.org.uk/help-and-advice/caring-for-your-cat/home-and-environment/cats-at-night)、[狗的肢體姿勢](https://www.dogstrust.org.uk/dog-advice/understanding-your-dog/body-language)與[犬隻夜間休息研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC10177158/)用於選方向。時間和機率是體驗設計值。晨間貓低頭聞、側耳、伸爪，狗伸展、揮手、踏步。傍晚貓側耳後伸爪拍打，狗回望再舉掌。互動頁 23 時自動睡 35–60 秒，0 至 4 時每輪 65–110 秒加上末段呼吸，手動叫醒可中斷。狗取 doze 第 42 至 45 格閉眼片段並銜接醒來，避免用睜眼喘息代替睡眠。
- 驗證用 node tools/check_idle.mjs、node tools/check_calico.cjs docs、同指令另加 --night 以及 --night --duration。檢查一般按下、長按、放棄、上推、桌布保持、舊連結、切回、重新整理、睡覺與喚醒。錄影及相機實機效果不在這次模擬範圍。
- Chrome 手機尺寸測試通過。00:02 自動睡眠一輪至醒來片段實測三花 108.708 秒、柴犬 96.325 秒。另測中途喚醒兩者皆通過。

## 2026-12-22 三花貓舔爪光線 mxy19ahn

- 與 1ba58db 同姿勢對照。參考 [OpenCV 亮度分布](https://docs.opencv.org/4.x/d1/db7/tutorial_py_histogram_begins.html) 與 [Alpha 合成](https://ciechanow.ski/alpha-compositing/)，只採樣不透明、位置穩定的白毛。拍爪及伸展的腳掌移動，不能沿用同一區域。限定 groom，依待機胸口與落地腳掌分區校色，跨七格平滑，排除深色花紋及下巴陰影，保留原始遮罩與節奏。
- tools/pack_cat_actions.py groom 重打。tools/check_groom_light.py 傳入上版影片路徑，比較第 15–40 格與待機的平均亮度差，胸口 10.85 → 1.03，腳掌 30.74 → 5.79，背部 4.55 → 3.47。56 格、21 fps。node tools/check_calico.cjs docs --groom 檢查 390×740 觸控進入、舔爪及接續播放。對照留在 work/pet/calico/groom-light-compare.png。
