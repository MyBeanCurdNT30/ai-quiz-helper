// 本機測試：網頁腳本語法、配對題邏輯、Worker 行為（用假的 Gemini 回應）
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
new Function(script); // 語法檢查
console.log("✔ 網頁腳本語法正確");

// 取出配對題函式來測
const pick = (name) => script.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0];
const ctx = new Function(`const LETTERS=["A","B","C","D"];
function shuffle(a){ a = a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
${pick("makeMatchQuestions")}${pick("matchWrongOne")}${pick("matchRightOne")}
return {makeMatchQuestions};`)();
const table = { name:"細胞壁成分", colA:"生物", colB:"成分", rows:[
  {a:"陸生植物",b:"纖維素、半纖維素和果膠"},{a:"細菌",b:"肽聚醣"},{a:"古菌",b:"S層、假肽聚醣或多醣"},
  {a:"真菌",b:"幾丁質"},{a:"藻類",b:"醣蛋白和多醣"},{a:"矽藻",b:"生物矽"}]};
const truth = Object.fromEntries(table.rows.map(r => [r.a, r.b]));
for (let i = 0; i < 2000; i++) {
  const [q] = ctx.makeMatchQuestions([table], 1);
  const ok = q.options.map(o => { const [a, b] = o.split(" － "); return truth[a] === b; });
  const wantWrong = q.stem.includes("錯誤");
  const hits = ok.map((v, j) => (wantWrong ? !v : v) ? "ABCD"[j] : null).filter(Boolean);
  assert.deepStrictEqual(hits, [q.answer], JSON.stringify(q));
  assert.strictEqual(new Set(q.options.map(o => o.split(" － ")[0])).size, 4);
}
assert.strictEqual(ctx.makeMatchQuestions([{ ...table, rows: table.rows.slice(0, 3) }], 2).length, 0);
console.log("✔ 配對題 2000 次隨機測試：每題都剛好一個正確答案");

// Worker 測試
writeFileSync(new URL("./_w.mjs", import.meta.url), readFileSync(new URL("./worker.js", import.meta.url)));
const { default: worker } = await import("./_w.mjs");
let lastUpstream;
globalThis.fetch = async (url, init) => { lastUpstream = { url, init }; return new Response('{"ok":1}', { status: 200 }); };
const env = { GEMINI_API_KEY: "TESTKEY" };
let r = await worker.fetch(new Request("https://x/"), env);
assert.strictEqual(r.status, 200); assert.ok((await r.text()).includes("AI 複習出題小幫手"));
r = await worker.fetch(new Request("https://x/api/gemini", { method: "POST", body: JSON.stringify({ model: "gemini-3.1-pro-preview", contents: [], tools: [{ x: 1 }] }) }), env);
assert.strictEqual(r.status, 200);
assert.ok(lastUpstream.url.includes("gemini-3.1-flash-lite"), "付費模型應被換成免費模型");
assert.ok(!JSON.parse(lastUpstream.init.body).tools, "不應轉送 tools");
assert.strictEqual(lastUpstream.init.headers["x-goog-api-key"], "TESTKEY");
r = await worker.fetch(new Request("https://x/api/gemini", { method: "POST", body: "{bad" }), env);
assert.strictEqual(r.status, 400);
r = await worker.fetch(new Request("https://x/api/gemini", { method: "POST", body: "{}" }), {});
assert.strictEqual(r.status, 500);
let last;
for (let i = 0; i < 45; i++) last = await worker.fetch(new Request("https://x/api/gemini", { method: "POST", headers: { "CF-Connecting-IP": "9.9.9.9" }, body: JSON.stringify({ contents: [] }) }), env);
assert.strictEqual(last.status, 429);
console.log("✔ Worker：網頁、免費模型白名單、過濾參數、錯誤處理、限流 都正確");
const mbody = JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: "AAAA" } }, { text: "hi" }] }] });
const mreq = (model, extra = {}) => new Request(`https://x/api/gemini-media?model=${model}`, { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": String(mbody.length), ...extra }, body: mbody });
r = await worker.fetch(mreq("gemini-3.1-pro-preview"), env);
assert.strictEqual(r.status, 200);
assert.ok(lastUpstream.url.includes("gemini-3.1-flash-lite"), "照片／錄音：付費模型應被換成免費模型");
assert.strictEqual(lastUpstream.init.headers["x-goog-api-key"], "TESTKEY");
r = await worker.fetch(mreq("gemini-3.5-flash"), env);
assert.ok(lastUpstream.url.includes("gemini-3.5-flash"));
r = await worker.fetch(new Request("https://x/api/gemini-media", { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": "30000000" }, body: "{}" }), env);
assert.strictEqual(r.status, 413);
r = await worker.fetch(new Request("https://x/api/gemini-media", { method: "POST", headers: { "Content-Type": "text/plain", "Content-Length": "2" }, body: "{}" }), env);
assert.strictEqual(r.status, 400);
for (let i = 0; i < 85; i++) last = await worker.fetch(mreq("gemini-3.1-flash-lite", { "CF-Connecting-IP": "8.8.8.8" }), env);
assert.strictEqual(last.status, 429);
r = await worker.fetch(new Request("https://x/api/gemini-media", { method: "OPTIONS", headers: { Origin: "https://abc.github.io" } }), env);
assert.strictEqual(r.headers.get("Access-Control-Allow-Origin"), "https://abc.github.io");
console.log("✔ Worker：錄音／照片轉送（免費模型、大小限制、格式檢查、限流、跨網域）都正確");
