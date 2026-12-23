# 更新日誌（Changelog）

## v1.1.0 — 2026-12-24

### 新增：同 Wi-Fi 直連 App（免公網隧道）

- 插件內建由 MobiWebX 匯出的前端（`web/`），由同一個 habit-agent HTTP server 在 `GET /app/` 提供；App 與 Agent API 同源，關閉 tunnel 也能在同一個 Wi-Fi 使用。
- 掃碼頁新增「方式 1｜同 Wi-Fi 直接開本機 App（免公網）」QR：內容為 `http://<電腦區網IP>:<埠>/app/?code=<一次性配對碼>&name=<Agent名>`，手機用相機／Safari 掃描即開 App，並自動用該配對碼配對；配對成功後移除網址上的碼並回首頁。
- `/api/health` 新增 `localAppUrl` 欄位（目前的區網 `/app/` 入口）。
- App 在 `/app/` 由 Agent 直接開啟時，會自動以目前網址來源作為 API base；若 localStorage 還留著之前公網 tunnel 的位址，會自動改成同源位址。

### 修正

- **修正關閉公網 tunnel 後 App 接不上**：原本 HTTPS 的 App 頁面 fetch `http://<區網IP>:8765` 會被瀏覽器 Mixed Content 擋住，或只保存了舊的 quick tunnel／過時的區網 IP；現在改由電腦直接提供 HTTP 的 App 入口，並在掃碼頁提供同 Wi-Fi QR。
- 移除 App 裡寫死的舊 `trycloudflare.com` 預設 Agent 位址；未配對時改顯示空白，等待掃碼／貼上連結／輸入配對碼。
- 掃碼頁的「方式 2」配對連結在 tunnel 關閉時改用區網位址，不再使用 `127.0.0.1`／localhost。

### 相容性與安全性

- 裝置白名單維持不變：同 Wi-Fi 本機 App 第一次配對是新裝置，仍需要在電腦 DSH 的 habit-agent 設定頁按「設為一般裝置」核准。
- DSH 相容範圍維持 `^0.2.2-rc.5 || ^0.3.0-rc.4`。
- 既有 API、工具、測試不變；原始碼授權維持 AGPL-3.0-only（商業授權見 `COMMERCIAL.md`）。

## v1.0.1 — 2026-12-19

- `engines.dsh` 放寬為 `^0.2.2-rc.5 || ^0.3.0-rc.4`，支援老師較舊的 DSH。
- README／插件詳情頁加入 YouTube 示範影片連結。

## v1.0.0 — 2026-12-18

- 首次發布：DSH 本地 habit-agent 插件（習慣／行程本機資料、雙核審核、一次性配對碼、裝置白名單、quick tunnel）。
- 採用 AGPL-3.0-only 公開授權，版權人保留商業授權。
