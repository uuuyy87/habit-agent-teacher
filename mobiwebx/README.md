# MobiWebX App 原始專案（v1.1.2 對應）

`app.json` 是由工作區的 MobiWebX 專案存檔整理而來，已清除 `chatLogs`／歷程，只保留 App 原始碼與專案設定，供重新匯入 MobiWebX 產生最新預覽。

## 需要重新匯入的時機

- 你之前在 MobiWebX 線上專案裡的預覽是 2026-12-18 以前的版本；在 HTTPS 預覽頁內用「App 內建掃碼」掃同 Wi-Fi QR 會被 Mixed Content 擋住。
- 本版 `SettingsPage.vue` 已改為：掃到 `http://<區網IP>:8765/app/?code=...` 時直接整頁導向本機 App（由 habit-agent 的 `/app/` 同源提供並自動配對）。

## 匯入步驟

1. 下載本資料夾的 [`app.json`](app.json)。
2. 在 MobiWebX 專案中匯入這份存檔（或把 `generatedFiles` 換成這份內容）。
3. 重新開啟預覽；搭配電腦端 `habit-agent` **v1.1.2** 插件使用。
4. 同 Wi-Fi 請用掃碼頁最大、標題為「方式 1｜同 Wi-Fi 直接開本機 App（免公網）」的 QR；若用 App 內建掃碼，更新後的 App 會自動整頁導向 `http://<目前區網IP>:8765/app/`（目前電腦 Wi-Fi IP 可能由 DHCP 改變，以掃碼頁當下顯示為準）。

> 前端口依賴（vue3-sfc-loader、Ionic、Tailwind 等）仍會從 MobiWebX 的 CDN 載入；習慣資料與 Agent API 只走同 Wi-Fi 的電腦。
