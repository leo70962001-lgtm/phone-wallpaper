# 泳池小獵犬 · 立體桌布

https://leo70962001-lgtm.github.io/phone-wallpaper/

一張照片拆成 5 個圖層（天空／樹／房子／泳池／狗），中間放一個 three.js 玻璃立體時鐘（即時時間＋農曆日期）。
開啟左下的臉部追蹤，前鏡頭找到你的眼睛位置，畫面用 off-axis 視角重算：頭一動，越遠的圖層移得越多，狗貼在螢幕玻璃上。
右下的按鈕把圖層拆開來看。影像只在瀏覽器裡運算（MediaPipe Face Landmarker），不會上傳。

- `web/`：網頁原始檔（three.js r187，importmap，不用打包）
- `docs/`：GitHub Pages 用的建置結果（`node tools/build_site.js`）
- `tools/`：拆圖層、對齊、建置、發布的腳本；做法寫在 `notes/README.md`
- 字型 Antonio（SIL OFL），背景圖層由 Gemini 生成
