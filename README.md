# AI 複習出題小幫手

貼上或上傳講義（.txt／.pdf／.docx）→ AI 自動整理重點筆記、章節列表、主題分類與對照表 → 勾選考試範圍 → 自動出題、交卷計分，並附解析與出處。

- 線上版（Cloudflare）：[https://ai-quiz-helper.akame50419.workers.dev](https://mybeancurdnt30.github.io/ai-quiz-helper/)
- GitHub Pages 版：本 repo 的 `index.html`

## 運作方式

| 部分 | 說明 |
|---|---|
| 網頁 `index.html` | 單一 HTML 檔，所有介面與流程都在這裡 |
| AI | Google Gemini 免費模型（`gemini-3.1-flash-lite`、`gemini-3.5-flash`），只允許免費方案模型 |
| 後端 `worker/` | Cloudflare Worker：代替網頁呼叫 Gemini，金鑰存在 Worker 的 Secret（`GEMINI_API_KEY`），不會出現在網頁上；每個 IP 每小時最多 40 次 |

## 設計重點

- **長講義分段整理**：依頁數切成約 5000 字一段，分別整理後再合併，最後統一做跨章節的主題分類，避免小模型漏掉後面的內容。
- **配對題由程式出題**：從對照表直接產生「何者正確／何者錯誤」，答案保證唯一且正確。
- **觀念題由 AI 出題 + AI 審查**：出題後再請 AI 逐題判斷正確選項，不是剛好一個的題目會自動剔除。
- **免費模型偶爾卡住的處理**：6 秒沒回應就再多發一個請求（兩個模型輪流，最多 4 個），誰先回答就用誰；並關閉模型的「思考」以加快速度。
- 使用者可在「設定」填入自己的 Gemini 金鑰（只存在自己的瀏覽器），改用自己的免費額度。

## 自行部署 Worker

```bash
cd worker
node build.mjs      # 把 index.html 嵌進 worker.template.js，產生 worker.js
node test.mjs       # 本機測試（配對題邏輯、Worker 白名單與限流）
```

把產生的 `worker.js` 貼到 Cloudflare Workers，並在 Settings → Variables and Secrets 新增 Secret `GEMINI_API_KEY`。

> 送出的講義內容會傳給 Google Gemini 免費方案，可能被用於改進產品，請勿上傳個資或機密文件。
