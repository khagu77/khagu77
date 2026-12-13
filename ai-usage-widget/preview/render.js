// 시안 이미지 만들기: node preview/render.js  → preview/widget-preview.png
const { chromium } = require("playwright")
const fs = require("fs")
const path = require("path")

const dir = __dirname
const code = fs.readFileSync(path.join(dir, "../scriptable/ai-usage.js"), "utf8")
const shim = fs.readFileSync(path.join(dir, "shim.js"), "utf8")
const H = h => new Date(Date.now() + h * 3600e3).toISOString()
const SAMPLE = {
  updated: new Date(Date.now() - (process.env.STALE ? 3 * 3600e3 : 0)).toISOString(),
  services: {
    chatgpt: { ok: true, weekly: { used: 41, resetsAt: H(70) }, session: { used: 18, resetsAt: H(3.2) }, extra: "Extra 120 left" },
    claude: { ok: true, weekly: { used: 63, resetsAt: H(50) }, session: { used: 92, resetsAt: H(1.4) }, extra: "추가 $12 남음" },
    gemini: { ok: !process.env.ERR, error: "로그인 필요", weekly: { used: 22, resetsAt: H(120) }, session: { used: 35, resetsAt: H(4) }, checkedAt: new Date().toISOString() },
  },
}

const icon = (bg, label) => `<div class="app"><div class="ic" style="background:${bg}"></div><span>${label}</span></div>`
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;background:#000;font-family:-apple-system,'Noto Sans KR','Noto Sans CJK KR',sans-serif}
  .phone{width:393px;height:520px;position:relative;overflow:hidden;
    background:radial-gradient(120% 80% at 20% 0%,#5b4bd6 0%,#2a2366 40%,#0d0b24 100%)}
  .status{display:flex;justify-content:space-between;padding:16px 30px 0;color:#fff;font:600 16px -apple-system,sans-serif}
  .grid{display:grid;grid-template-columns:repeat(4,64px);gap:26px 27px;justify-content:center;margin-top:30px}
  .app{display:flex;flex-direction:column;align-items:center;gap:5px;color:#fff;font-size:11px}
  .ic{width:62px;height:62px;border-radius:14px;opacity:.9}
  #wrap{margin:26px auto 6px;width:338px}
  #widget{width:338px;height:158px;border-radius:22px;box-sizing:border-box;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35)}
  .wlabel{color:#fff;font-size:11px;text-align:center;margin-top:6px}
</style></head><body><div class="phone">
  <div class="status"><span>9:41</span><span>●●● ▮</span></div>
  <div id="wrap"><div id="widget"></div><div class="wlabel">Scriptable</div></div>
  <div class="grid">${icon("#34c759", "메시지")}${icon("#0a84ff", "Safari")}${icon("#ff9f0a", "사진")}${icon("#8e8e93", "설정")}
  ${icon("#ff375f", "음악")}${icon("#5e5ce6", "Scriptable")}${icon("#30b0c7", "날씨")}${icon("#ffd60a", "메모")}</div>
</div>
<script>window.SAMPLE=${JSON.stringify(SAMPLE)}</script>
<script>${shim}
;(async()=>{ try { await (new (Object.getPrototypeOf(async function(){}).constructor)(${JSON.stringify(code)}))(); } catch(e){ document.title="ERR "+e.stack } window.done=true })()
</script></body></html>`

;(async () => {
  const b = await chromium.launch()
  const p = await b.newPage({ viewport: { width: 393, height: 520 }, deviceScaleFactor: 2 })
  p.on("console", m => console.log("console:", m.text()))
  p.on("pageerror", e => console.log("pageerror:", e.message))
  await p.setContent(html)
  await p.waitForFunction("window.done", null, { timeout: 8000 })
  const t = await p.title()
  if (t.startsWith("ERR")) console.error(t)
  await p.screenshot({ path: path.join(dir, "widget-preview.png") })
  await b.close()
  console.log("saved", path.join(dir, "widget-preview.png"))
})()
