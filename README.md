# 泳池小獵犬 · 立體桌布

https://leo70962001-lgtm.github.io/phone-wallpaper/

一張照片拆成 7 個圖層（天空／雲／樹／房子／水／池邊地板／狗），中間放一個 three.js 玻璃立體時鐘（即時時間＋農曆日期），池水會流動。
一打開就用前鏡頭追臉（沒有相機時手機用陀螺儀、電腦用滑鼠），畫面用 off-axis 視角重算：軸心在房子，
頭一動，天空和雲跟著移、狗和池邊往反方向移；每一層卡片都算過可移動範圍，不會看到邊。長按畫面把圖層拆開來看，點兩下重新置中。
影像只在瀏覽器裡運算（MediaPipe Face Landmarker），不會上傳。

- `web/`：網頁原始檔（three.js r187，importmap，不用打包）
- `docs/`：GitHub Pages 用的建置結果（`node tools/build_site.js`）
- `tools/`：拆圖層、對齊、建置、發布的腳本；做法寫在 `notes/README.md`
- 字型 Antonio（SIL OFL）；背景由 Gemini 生成，往外延伸和拆層用本機 FLUX.2 Klein（Gemini 補邊時會重新構圖）
