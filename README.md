# 本地習慣 Agent — 教師試用安裝說明

這是「雙核 AI 通訊管家」的電腦端 DSH 插件（Habit agent）。它要在老師自己的 Windows 電腦上，和 DeepSeek Harness（DSH）一起跑；手機 App 只是透過區網或 tunnel 連回這台電腦。

## 示範影片

- YouTube：<https://youtu.be/a-ZE7Y0nBqc>（雙核AI通訊管家 vibecoding期末專案錄影）

## 三步驟開啟

1. **解壓縮**：把 `habit-agent-teacher.zip` 解壓縮到固定位置（例如 `文件\habit-agent-teacher`）。解開後資料夾內要直接看得到 `package.json`、`index.js`、`lib`、`bin`、`data`。
2. **在 DSH 安裝**：開啟 DSH → 左側 **Plugins（插件）** → **Add plugin（新增插件）** → 選取剛剛解壓縮的資料夾，或直接貼上 GitHub 安裝字串 `github:uuuyy87/habit-agent-teacher`。**不需要切到創造模式**，也不用改任何程式。
3. **啟用並配對**：啟用 **本地習慣 Agent / Habit agent**。成功後插件頁／設定頁會顯示 Habit Agent 狀態、配對 QR 或配對連結；用手機 App 掃描或貼上連結即可。

## 使用前確認

- 電腦作業系統：**Windows**（本包附 Windows 版 cloudflared）。
- 已安裝並可正常開啟 DeepSeek Harness；本包已於 DSH `0.2.2-rc.5` 與 `0.3.0-rc.4` 實測可載入（舊版與新版都支援）。
- 電腦保持開機、DSH 保持開啟、電腦有網路。手機連不到時，先確認電腦的 DSH 還在跑。
- 第一次開 tunnel 網址可能等幾分鐘才生效；同一個 Wi-Fi 可以不用公網隧道，直接開本機 App（見下一節）。

## 同 Wi-Fi 直連（關閉公網隧道也能用）

> 這是 **v1.1.0** 新增的方式。原本在 HTTPS 的 MobiWebX 預覽頁直接抓 `http://<電腦IP>:8765` 會被瀏覽器 Mixed Content 擋下，所以改用 Agent 自己提供的本機 App 入口。

1. 在 DSH 打開 habit-agent 的**掃碼頁**（插件 dock 的「掃碼頁」，或電腦瀏覽器開 `http://127.0.0.1:8765/api/agent/qr-page`）。
2. 手機／iPad 連**同一個 Wi-Fi**，用相機或 Safari 掃頁面上方最大的綠色「**方式 1｜同 Wi-Fi 直接開本機 App（免公網）**」QR（不是下方較小的方式 2）。它會開啟 `http://<電腦區網IP>:8765/app/`，並用網址帶的一次性配對碼自動配對。
3. 第一次用這個本機 App 入口時，它會被視為新裝置；請到電腦 DSH 的 habit-agent 插件設定頁，把這個新裝置設為「已信任／一般裝置」，再回 App 按「重新檢查」。之後同一個 Safari 來源會沿用這台裝置。
4. **不需要**先開 tunnel。這條路徑的 App 頁面與 API 都由電腦的 habit-agent 在區網 HTTP 提供，彼此同源；只有 App 的前端程式庫仍會從 MobiWebX 的 CDN 載入（手機首次開啟仍需能連外網取得這些函式庫；習慣資料與 Agent API 不會經過公網）。
5. 要在最新 MobiWebX **HTTPS 預覽頁內用「App 內建掃碼」**掃方式 1 的話，請先重新匯入本 repo [`mobiwebx/app.json`](mobiwebx/app.json)（已含整頁導向本機 App 的修正；細節見 [`mobiwebx/README.md`](mobiwebx/README.md)）。若只是用手機相機／Safari 掃 QR，不需要重新匯入 MobiWebX。
6. 若開啟 tunnel，掃碼頁會保留「方式 2｜用已開啟的 App 內建掃碼」；公網模式下可在跨網路使用。關掉 tunnel 後只顯示方式 1。
7. 電腦的區網 IP 換了（例如換 Wi-Fi）時，請重新掃一次掃碼頁的新 QR；舊 IP 的網址會失效。

## 資料藏在哪裡

第一次啟用時，插件會在自己資料夾的 `data\` 自動建立新的本機資料（新的 Agent 身分、空習慣清單、空行程清單、自己的裝置白名單）。這個包**沒有包含開發者的裝置、配對碼、習慣或 tunnel 紀錄**。要備份、搬移或移除插件時，請到 `data\` 找自己的資料。

## 要給評分／展示看什麼

- 在 DSH 對話中請 AI 記錄或查詢習慣、檢查一個行程是否與習慣衝突。
- 在手機 App 的審核中心查看 DSH 權限請求與 AI 意見詢問；兩邊同步顯示，任一邊先按下都算。
- 在插件設定頁看裝置白名單、配對 QR、待審核數量。

更完整的功能、啟動行為與已知限制請看 `docs/DETAIL.md`（插件詳情頁也會顯示同一份）。遇到問題時先看 DSH 的錯誤訊息或 `data\tunnel.log`，並把當時的操作步驟記下來回報。

## 更新日誌

完整記錄見 [`CHANGELOG.md`](CHANGELOG.md)。

- **v1.1.0（2026-12-24）**：新增同 Wi-Fi 直連——habit-agent 內建 `web/` 前端並在 `http://<區網IP>:8765/app/` 提供；掃碼頁新增「方式 1」QR 自動帶配對碼；App 在 `/app/` 開啟時自動綁定同源 Agent、移除寫死的舊 trycloudflare 預設位址；修正關閉公網隧道後 App 接不上的問題。
- **v1.1.1（2026-12-24）**：修正掃碼頁／複製連結仍優先連公網——方式 1 改為唯一主要 QR、複製連結改複製同 Wi-Fi 本機連結；公網 QR 與「複製公網連結」只在 tunnel 開啟時以次要形式出現；掃碼頁加 `Cache-Control: no-store`。
- **v1.1.2（2026-12-24）**：最新 MobiWebX 預覽頁內用「App 內建掃碼」或貼上連結掃到同 Wi-Fi `/app/` 入口時，改整頁導向本機 App，不再從 HTTPS 直接 fetch 區網 HTTP（避免 Mixed Content 連不上）；`app.json` 與內建 `web/SettingsPage.vue` 同步更新。
- **v1.0.1**：支援較舊的 DSH `0.2.2-rc.5`；README 加入 YouTube 示範影片。
- **v1.0.0**：首次公開發布；採 AGPL-3.0-only 與商業授權雙軌（見 `LICENSE`、`COMMERCIAL.md`）。

## 授權

- **原創程式碼**：以 **GNU Affero General Public License v3.0 only（AGPL-3.0-only）** 釋出，版權所有 © 2026 uuuyy87。完整條文見 [`LICENSE`](LICENSE)。
- **商業授權**：若要在不符合 AGPL-3.0 的閉源產品或商業網路服務中使用本插件，請先取得著作權人的個別商業授權；詳見 [`COMMERCIAL.md`](COMMERCIAL.md)。AGPL 不會自動授予商業豁免。
- **第三方元件**：`bin/cloudflared.exe` 是 Cloudflare 的 cloudflared，依 **Apache License 2.0** 使用，不屬於本專案 AGPL 原創程式碼；授權全文見 [`bin/LICENSE.cloudflared`](bin/LICENSE.cloudflared)，其他第三方說明見 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
- **外部貢獻**：為維持雙授權，外部程式碼貢獻須先取得著作權人書面同意並簽署貢獻者授權協議（CLA）。Bug 回報與使用意見不受此限。
