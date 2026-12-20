# 本地習慣 Agent（Habit agent）

雙核 AI 通訊管家（Shuang-He AI Communication Butler）的電腦端插件：把習慣、行程、權限審核與 AI 詢問意見集中在自己的電腦上，再讓手機 App 透過區網或 HTTPS tunnel 連回來。

## 示範影片

- YouTube 影片說明：<https://youtu.be/a-ZE7Y0nBqc>

## 功能

- 提供 `record_habit`、`query_habits`、`check_fit`、`ask_user_opinion` 四個 DSH 工具。
- 在電腦端啟動獨立 HTTP API（預設埠 8765），供雙核 AI 通訊管家 App 呼叫。
- 手機優先的 DSH 權限審核（DSH approval）與 AI 意見詢問；電腦端與手機端會同步看到同一張審核卡，任一方先回覆就算數。
- 裝置白名單與一次性配對碼；手機 App 可查看已連線裝置、逐台或全部踢掉。
- 習慣與行程存在本機 `data/`，不送上雲端；API 金鑰只留在使用者的手機。
- 自動啟動 cloudflared quick tunnel，讓手機在區網外也能連回電腦。

## 安裝（Windows，教師試用）

1. 先安裝並能正常開啟 DeepSeek Harness（DSH）。本包在 DSH `0.2.2-rc.5` 與 `0.3.0-rc.4` 上實測可載入；**不需要開啟創造模式**。
2. 把 `habit-agent-teacher.zip` 解壓縮到固定資料夾（例如 `文件\habit-agent-teacher`）。之後不要移動或刪除這個資料夾，也不要直接在壓縮檔裡點選。
3. 開啟 DSH 的 **Plugins（插件）** 頁，選 **Add plugin／新增插件**，選擇解壓縮後的那個資料夾（裡面直接看得到 `package.json` 的那一層）。
4. 安裝後啟用 **本地習慣 Agent / Habit agent**。插件會自己在那台電腦開啟連接埠 8765；畫面下方或插件設定頁應出現 Habit Agent 狀態與配對 QR。
5. 手機要連線時，從插件頁掃描 QR Code 或複製配對連結，貼進雙核 AI 通訊管家 App 的配對欄位。配對碼一次性、5 分鐘內有效。

## 首次啟動會發生什麼

- 第一次啟動會在自己的 `data/` 資料夾建立新的 Agent 身分、隨機主權杖、空白的習慣／行程／裝置清單；**不會沿用開發者的任何資料**。
- 首次連外網需要下載行事曆假日資料；之後會快取在 `data/`。
- quick tunnel 第一次取得網址時，DNS 可能要等幾分鐘才生效；等待期間可先用同區網的 `http://<這台電腦的IP>:8765`。

## 手動檢查

- 區網健康檢查：瀏覽器開 `http://127.0.0.1:8765/api/health`，應回傳含 `ok` 的 JSON。
- 插件設定頁可重新命名這台 Agent 與各裝置、複製新的配對連結、查看待審核數量。

## 已知限制

- **目前只支援 Windows**：插件自帶 `bin/cloudflared.exe`；macOS／Linux 尚未打包對應的 cloudflared。
- 需要這台電腦保持開機，且 DSH 正在執行；手機連不到時先確認兩者在線。
- 電腦的區網 IP 可能改變；配對連結與 quick tunnel 網址以插件頁當下顯示為準，重載插件或重開後可能更新。
- quick tunnel 是 Cloudflare 的暫時性公開網址，不是正式固定網域；正式營運要換 named tunnel 並加上存取控管。不要把主權杖、`data/` 內的裝置憑證或傾印檔傳給別人。
- 目前是教師試用／開發版：尚未上架 npm 公開市集，也未提供自動更新。

## 資料與隱私

- 習慣、行程、裝置白名單、通知與 tunnel 紀錄都存在插件自己資料夾的 `data/`。這是本機資料，移除插件前請先自行備份需要的習慣與行程。
- 對外 API 需要配對取得的裝置權杖；新裝置預設是待信任，必須由已信任裝置或 DSH 插件頁核准，通過後才能使用受保護端點。

## 授權

- 本專案原創程式碼以 **AGPL-3.0-only** 釋出（見 `LICENSE`）；商業閉源使用需另取得商業授權（見 `COMMERCIAL.md`）。
- `bin/cloudflared.exe` 為第三方 Cloudflare cloudflared，依 **Apache License 2.0** 使用（全文見 `bin/LICENSE.cloudflared`），不受本專案 AGPL 涵蓋。
