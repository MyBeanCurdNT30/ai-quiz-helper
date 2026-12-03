// 把 index.html 嵌進 Worker，產生可直接貼到 Cloudflare 的 worker.js
import { readFileSync, writeFileSync } from "node:fs";
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const tpl = readFileSync(new URL("./worker.template.js", import.meta.url), "utf8");
writeFileSync(new URL("./worker.js", import.meta.url), tpl.replace("__HTML__", () => JSON.stringify(html)));
console.log("worker.js built,", html.length, "chars of HTML");
