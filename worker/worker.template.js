// AI 複習出題小幫手 — Cloudflare Worker
// 1. GET  /            → 回傳網頁
// 2. POST /api/gemini  → 代替網頁呼叫 Gemini（金鑰藏在 Worker 的環境變數 GEMINI_API_KEY）
//
// 安全設計：
// - 只允許免費方案模型（白名單），不會呼叫到付費模型
// - 每個 IP 每小時最多 RATE_LIMIT 次請求（盡力而為的簡易限流）
// - 只轉送 contents 與 generationConfig，不允許其他參數（例如工具呼叫）

const FREE_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash"];
const RATE_LIMIT = 40;            // 每 IP 每小時次數
const MAX_BODY = 250_000;         // 請求最大位元組
const hits = new Map();           // ip -> { count, resetAt }

const HTML = __HTML__;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return new Response(HTML, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    if (url.pathname === "/api/gemini") {
      // 允許 GitHub Pages（*.github.io）上的網頁跨網域呼叫
      const origin = request.headers.get("Origin") || "";
      const cors = /^https:\/\/[a-z0-9-]+\.github\.io$/i.test(origin)
        ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" }
        : {};
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      const res = await handleGemini(request, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    }

    return new Response("Not found", { status: 404 });
  },
};

async function handleGemini(request, env) {
  {
      if (request.method !== "POST") return json({ error: "只接受 POST" }, 405);
      if (!env.GEMINI_API_KEY) return json({ error: "伺服器尚未設定 GEMINI_API_KEY" }, 500);

      // 限流
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const now = Date.now();
      const h = hits.get(ip);
      if (!h || h.resetAt < now) hits.set(ip, { count: 1, resetAt: now + 3600_000 });
      else if (++h.count > RATE_LIMIT) return json({ error: "請求太頻繁，請一小時後再試。" }, 429);
      if (hits.size > 5000) hits.clear();

      // 讀取並檢查內容
      const raw = await request.text();
      if (raw.length > MAX_BODY) return json({ error: "內容太長" }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: "格式錯誤" }, 400); }
      const model = FREE_MODELS.includes(body.model) ? body.model : FREE_MODELS[0];
      if (!Array.isArray(body.contents)) return json({ error: "缺少 contents" }, 400);

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
          body: JSON.stringify({ contents: body.contents, generationConfig: body.generationConfig || {} }),
        }
      );
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
  }
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
