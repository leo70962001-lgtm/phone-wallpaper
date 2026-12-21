# 立體桌布 · 拆層照片＋玻璃時鐘

https://leo70962001-lgtm.github.io/phone-wallpaper/

手機用的網頁立體桌布。每張照片拆成好幾個圖層，中間放一個 three.js 玻璃立體時鐘（即時時間＋農曆日期）。
一打開就用前鏡頭追臉（沒有相機時手機用陀螺儀、電腦用滑鼠），用 off-axis 視角重算畫面：頭一動，遠景和近景往相反方向錯開；
每一層都算過可移動範圍，不會看到邊。影像只在瀏覽器裡運算（MediaPipe Face Landmarker），不會上傳。

## 三個畫面

### 鎖定畫面
- **9 張桌布**：泳池小獵犬、暖光三花貓、窗邊的貓、夏日巷弄、河邊的夕陽、單車女孩、草地奔跑、海邊的黃昏、午後窗光。
  每張都有自己的深度、時鐘位置／字型／編排、玻璃顏色，主體會蓋住一部分數字（`web/js/scenes.js`、`web/scenes/<id>/scene.json`）。
- 會動的地方：池水流動、雲照真實風速飄、浪花上沖再退回、窗簾／樹枝／樹影隨風擺、午後窗光依時間改變光的方向和顏色，時鐘的影子投在牆上。
- **上傳自己的照片**（`web/js/custom.js`）：在手機上用 DeepLab＋MagicTouch 切主體、Depth Anything V2 判定 主體／近／中／遠，補洞後存在 IndexedDB。
- **玻璃設定**：厚度、倒角、透明度、霧面、折射、邊緣亮光、彩虹邊、色散＋顏色／反光，每張桌布分開存。

### 桌面（往上滑）
- 玻璃 Dock、兩個城市的時鐘、天氣（Open-Meteo，只送城市經緯度）、步數（加速度計，開著頁面才算）、建議桌布卡片、資料夾。
- 玻璃是 WebGL 自己畫的（模糊＋折射），沒有用 `backdrop-filter`。圖示都是自己畫的 SVG。

### 柴犬與三花貓（Dock 的圓環）
- 長按中央圓鈕約半秒，另一隻寵物出現在上方。往上推至顯示「放開切換」後鬆手，短按進入互動頁。往回移再鬆手可取消。鍵盤聚焦圓鈕後按 ↑ 也可切換。
- 三花貓可慢眨眼、側看、舔鼻、打哈欠和打盹。點貓或玻璃圖示互動。從桌面切回柴犬時會恢復切換前的桌布。
- 貓咪直接入口為 `?ui=calico#calico`，鎖屏為 `#calico`。
- 透明 WebP 圖集＋直式影片的柴犬，點柴犬會隨機反應；畫面上每個玻璃圖示對應一個動作（摸摸、零食、玩球、哄睡、散步、揮手、長嚎…）。
- 待機動作依裝置當地時間調整機率（深夜多睡、早晚活潑，`web/js/petidle.js`），趴下、打盹、起身會接在一起。
- 玻璃圖示會用 Matter.js 掉落、彈跳；可以切換底色、暫停、隱藏圖示。

## 操作
| 動作 | 效果 |
|---|---|
| 左右快速滑／電腦 ← → | 換桌布 |
| 往上滑／往下滑 | 進桌面／回鎖定畫面 |
| 長按 | 選單（桌布縮圖、拆開圖層、玻璃設定） |
| 點兩下 | 重新置中 |
| 全螢幕鍵 | 進入／退出全螢幕；不支援的瀏覽器會提示「加入主畫面」 |

網址參數：`#cat` 等直接開某張桌布（id：`pool` `cat` `lane` `sunset` `bike` `meadow` `beach` `wall`）、
`?ui=home` 直接開桌面、`?ui=shiba` 直接開柴犬頁。會記住上次看的桌布（localStorage）。
系統開了「減少動態效果」時，視差只留 30 %。

## 目錄
- `web/`：網頁原始檔（three.js r187 用 importmap 從 CDN 載入，不用打包）。檔名 `_` 開頭的是本機測試用，不會發布。
- `docs/`：GitHub Pages 用的建置結果，由 `node tools/build_site.js` 從 `web/` 產生（import 加版本戳，避免手機快取到舊 JS）。
- `tools/`：拆圖層、對齊、去背、深度、柴犬圖集、建置和發布的腳本。
- `notes/README.md`：每一輪的做法、量測數字和參考資料。

## 本機開發
```
node tools/serve.js 5250        # 以 web/ 為根目錄，http://localhost:5250
node tools/build_site.js        # web/ → docs/
node tools/check_idle.mjs       # 模擬柴犬待機的選擇比例
node tools/publish.js "訊息"    # 建置、commit、push，確認 Pages 用 main 的 /docs
```
手機要用前鏡頭必須是 HTTPS（發布後的 GitHub Pages 就可以）。測試掛勾在 `window.__wall`（`setEye`、`setTime`、`split` 等）。

## 素材與授權
- 三花貓採用使用者提供的照片，以 BiRefNet 分層、ComfyUI MiniMax H3 生成動作。
- 其他背景由 Gemini 生成；往外延伸和拆層用本機 FLUX.2 Klein，主體用 BiRefNet 去背，每層的起伏用 Depth Anything 3。
- 字型：Antonio、Nunito、Hanken Grotesk（SIL OFL）。
- 函式庫：three.js（MIT）、Matter.js 0.20.0（MIT，`web/vendor/matter-LICENSE.txt`）、MediaPipe Tasks Vision（Apache-2.0）、transformers.js（Apache-2.0）。
