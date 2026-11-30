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
