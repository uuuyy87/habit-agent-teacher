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
- 第一次開 tunnel 網址可能等幾分鐘才生效；區網內也可以用 `http://<電腦IP>:8765` 直接連。

## 資料藏在哪裡

第一次啟用時，插件會在自己資料夾的 `data\` 自動建立新的本機資料（新的 Agent 身分、空習慣清單、空行程清單、自己的裝置白名單）。這個包**沒有包含開發者的裝置、配對碼、習慣或 tunnel 紀錄**。要備份、搬移或移除插件時，請到 `data\` 找自己的資料。

## 要給評分／展示看什麼

- 在 DSH 對話中請 AI 記錄或查詢習慣、檢查一個行程是否與習慣衝突。
- 在手機 App 的審核中心查看 DSH 權限請求與 AI 意見詢問；兩邊同步顯示，任一邊先按下都算。
- 在插件設定頁看裝置白名單、配對 QR、待審核數量。

更完整的功能、啟動行為與已知限制請看 `docs/DETAIL.md`（插件詳情頁也會顯示同一份）。遇到問題時先看 DSH 的錯誤訊息或 `data\tunnel.log`，並把當時的操作步驟記下來回報。

## 授權

- **原創程式碼**：以 **GNU Affero General Public License v3.0 only（AGPL-3.0-only）** 釋出，版權所有 © 2026 uuuyy87。完整條文見 [`LICENSE`](LICENSE)。
- **商業授權**：若要在不符合 AGPL-3.0 的閉源產品或商業網路服務中使用本插件，請先取得著作權人的個別商業授權；詳見 [`COMMERCIAL.md`](COMMERCIAL.md)。AGPL 不會自動授予商業豁免。
- **第三方元件**：`bin/cloudflared.exe` 是 Cloudflare 的 cloudflared，依 **Apache License 2.0** 使用，不屬於本專案 AGPL 原創程式碼；授權全文見 [`bin/LICENSE.cloudflared`](bin/LICENSE.cloudflared)，其他第三方說明見 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
- **外部貢獻**：為維持雙授權，外部程式碼貢獻須先取得著作權人書面同意並簽署貢獻者授權協議（CLA）。Bug 回報與使用意見不受此限。
