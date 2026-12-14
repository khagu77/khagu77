// Variables used by Scriptable.
// These must be at the top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: tachometer-alt;

// ChatGPT · Claude · Gemini 사용량 위젯 (중간 크기, 한 줄에 셋)
//  바깥 링 = 주간 한도 · 안쪽 링 = 5시간 한도 · 가운데 = 더 많이 쓴 쪽 %
//  맥의 수집기(ai_usage.py)가 30분마다 iCloud Drive/Scriptable/ai-usage/usage.json 을 갱신
//  위젯 매개변수에 https://… 주소를 넣으면 그 주소의 JSON 을 대신 읽음

const TITLE = ["Ryan's", "AI Usage"]  // 위젯 맨 위 제목 (앞: 진하게, 뒤: 옅게)
// 맥 수집기가 올리는 비밀 Gist 주소 (install.sh 가 채워 줌, 비어 있으면 iCloud 에서 읽음)
const DATA_URL = ""
const REFRESH_MIN = 30
const SERVICES = [
  { key: "chatgpt", name: "ChatGPT", color: "#19C37D" },
  { key: "claude", name: "Claude", color: "#E8825A" },
  { key: "gemini", name: "Gemini", color: "#5B8CFF" },
]
const DANGER = "#FF453A"

// ------------------------------------------------------------ 데이터

async function loadData() {
  const param = (args.widgetParameter || "").trim()
  const url = param.startsWith("http") ? param : DATA_URL
  if (url) {
    // 인터넷이 안 될 때는 마지막으로 받은 값을 보여 줌
    const lf = FileManager.local()
    const cache = lf.joinPath(lf.documentsDirectory(), "ai-usage-cache.json")
    try {
      const r = new Request(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now())
      r.timeoutInterval = 15
      const data = await r.loadJSON()
      if (!data || !data.services) throw new Error("bad data")
      lf.writeString(cache, JSON.stringify(data))
      return data
    } catch (e) {
      if (lf.fileExists(cache)) return JSON.parse(lf.readString(cache))
      throw new Error("Couldn't reach usage URL")
    }
  }
  const fm = FileManager.iCloud()
  const path = fm.joinPath(fm.documentsDirectory(), "ai-usage/usage.json")
  if (!fm.fileExists(path)) throw new Error("usage.json not found — run the Mac collector first")
  await fm.downloadFileFromiCloud(path)
  return JSON.parse(fm.readString(path))
}

// ------------------------------------------------------------ 글자 줄이기

function untilShort(iso) {
  if (!iso) return ""
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60000)
  if (isNaN(min)) return ""
  if (min <= 0) return "soon"
  if (min < 60) return `${min}m`
  if (min < 24 * 60) return `${Math.round(min / 60)}h`
  return `${Math.round(min / 1440)}d`
}

function hhmm(iso) {
  const d = new Date(iso)
  if (isNaN(d)) return "-"
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

function usedOf(w) {
  return w && typeof w.used === "number" ? w.used : null
}

// ------------------------------------------------------------ 시계 모양 링

function mix(hex, toHex, t) {
  const a = hex.replace("#", ""), b = toHex.replace("#", "")
  const c = [0, 2, 4].map(i => {
    const x = parseInt(a.substr(i, 2), 16), y = parseInt(b.substr(i, 2), 16)
    return Math.round(x + (y - x) * t).toString(16).padStart(2, "0")
  })
  return "#" + c.join("")
}

function arcPoints(cx, cy, r, from, to) {
  // 12시 방향에서 시계 방향, from/to 는 0~1
  const pts = []
  const steps = Math.max(2, Math.ceil((to - from) * 120))
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI / 2 + 2 * Math.PI * (from + (to - from) * (i / steps))
    pts.push(new Point(cx + r * Math.cos(a), cy + r * Math.sin(a)))
  }
  return pts
}

function strokeArc(ctx, cx, cy, r, width, frac, color, alpha = 1) {
  if (frac <= 0) return
  frac = Math.min(frac, 0.9999)
  const p = new Path()
  p.addLines(arcPoints(cx, cy, r, 0, frac))
  ctx.addPath(p)
  ctx.setStrokeColor(new Color(color, alpha))
  ctx.setLineWidth(width)
  ctx.strokePath()
  // 둥근 끝
  ctx.setFillColor(new Color(color, alpha))
  for (const t of [0, frac]) {
    const a = -Math.PI / 2 + 2 * Math.PI * t
    const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a)
    ctx.fillEllipse(new Rect(x - width / 2, y - width / 2, width, width))
  }
}

// ------------------------------------------------------------ 작은 로고 (단순화한 모양)

function fillPoly(ctx, pts, color) {
  const p = new Path()
  p.addLines(pts)
  p.closeSubpath()
  ctx.addPath(p)
  ctx.setFillColor(color)
  ctx.fillPath()
}

function drawLogo(ctx, key, x, y, s, hex) {
  const cx = x + s / 2, cy = y + s / 2, col = new Color(hex)
  if (key === "claude") {
    // 가늘어지는 빛살 12개
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 2 * Math.PI + 0.13, w = 0.2
      const r = s * (i % 2 ? 0.42 : 0.5)
      fillPoly(ctx, [
        new Point(cx + s * 0.07 * Math.cos(a - Math.PI / 2), cy + s * 0.07 * Math.sin(a - Math.PI / 2)),
        new Point(cx + r * Math.cos(a - w * 0.25), cy + r * Math.sin(a - w * 0.25)),
        new Point(cx + r * Math.cos(a + w * 0.25), cy + r * Math.sin(a + w * 0.25)),
        new Point(cx + s * 0.07 * Math.cos(a + Math.PI / 2), cy + s * 0.07 * Math.sin(a + Math.PI / 2)),
      ], col)
    }
  } else if (key === "gemini") {
    // 안으로 휜 네 갈래 별
    const pts = [], R = s * 0.5
    for (let i = 0; i <= 160; i++) {
      const t = (i / 160) * 2 * Math.PI
      const c = Math.cos(t), sn = Math.sin(t)
      pts.push(new Point(cx + R * Math.sign(c) * Math.abs(c) ** 3, cy + R * Math.sign(sn) * Math.abs(sn) ** 3))
    }
    fillPoly(ctx, pts, col)
  } else {
    // ChatGPT: 60°씩 돌린 고리 여섯 개
    ctx.setStrokeColor(col)
    ctx.setLineWidth(Math.max(1, s * 0.1))
    for (let k = 0; k < 6; k++) {
      const rot = (k / 6) * 2 * Math.PI, a = s * 0.27, b = s * 0.13, off = s * 0.17
      const pts = []
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * 2 * Math.PI
        const ex = off + b * Math.cos(t), ey = a * Math.sin(t)
        pts.push(new Point(cx + ex * Math.cos(rot) - ey * Math.sin(rot), cy + ex * Math.sin(rot) + ey * Math.cos(rot)))
      }
      const p = new Path()
      p.addLines(pts)
      ctx.addPath(p)
      ctx.strokePath()
    }
  }
}

// ------------------------------------------------------------ 시계 모양 링

// 자간을 줄여 "41%" 를 한 줄로 그림 (DrawContext 에는 자간 설정이 없어 글자마다 놓음)
function drawTight(ctx, cx, cy, num, hex, fs) {
  const ps = fs * 0.56
  const dAdv = fs * 0.55, pAdv = ps * 0.88, gap = -fs * 0.02
  const total = num.length * dAdv + (num === "–" ? 0 : gap + pAdv)
  let x = cx - total / 2
  // iOS 는 글상자 위에서 기준선까지 ASC, 숫자 높이 CAP → 숫자 한가운데를 원 중심에 맞춤
  const ASC = 0.95, CAP = 0.7
  const top = cy - fs * (ASC - CAP / 2)
  ctx.setTextAlignedCenter()
  ctx.setTextColor(new Color(hex))
  ctx.setFont(Font.boldRoundedSystemFont(fs))
  for (const ch of num) {
    ctx.drawTextInRect(ch, new Rect(x - fs * 0.2, top, dAdv + fs * 0.4, fs * 1.3))
    x += dAdv
  }
  if (num === "–") return
  x += gap
  ctx.setTextColor(new Color(hex, 0.75))
  ctx.setFont(Font.boldRoundedSystemFont(ps))
  ctx.drawTextInRect("%", new Rect(x - ps * 0.2, top + (fs - ps) * ASC, pAdv + ps * 0.4, ps * 1.3))
}

function ringImage(svc, entry, size) {
  const W = size + 20, H = size
  const ctx = new DrawContext()
  ctx.size = new Size(W, H)
  ctx.opaque = false
  ctx.respectScreenScale = true

  const c = size / 2, cx = W / 2, cy = c
  const wO = size * 0.095, wI = size * 0.065
  const rTick = size * 0.47
  const rO = size * 0.385, rI = rO - wO - size * 0.035
  const ok = entry && entry.ok !== false
  const base = ok ? svc.color : "#8E8E93"
  const inner = mix(base, "#FFFFFF", 0.38)

  // 좌상단 작은 로고
  drawLogo(ctx, svc.key, 0.5, 0.5, size * 0.245, svc.color)

  // 시계 눈금 12개 (12·3·6·9시는 길게)
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + (i / 12) * 2 * Math.PI
    const long = i % 3 === 0
    const r1 = rTick - (long ? size * 0.05 : size * 0.028)
    const p = new Path()
    p.move(new Point(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)))
    p.addLine(new Point(cx + rTick * Math.cos(a), cy + rTick * Math.sin(a)))
    ctx.addPath(p)
    ctx.setStrokeColor(new Color("#FFFFFF", long ? 0.55 : 0.25))
    ctx.setLineWidth(long ? 1.4 : 1)
    ctx.strokePath()
  }

  // 바탕 링
  for (const [r, w, col] of [[rO, wO, base], [rI, wI, inner]]) {
    ctx.setStrokeColor(new Color(col, 0.17))
    ctx.setLineWidth(w)
    ctx.strokeEllipse(new Rect(cx - r, cy - r, r * 2, r * 2))
  }

  const weekly = usedOf(entry && entry.weekly)
  const session = usedOf(entry && entry.session)
  const fade = ok ? 1 : 0.55
  // 잔량 10% 이하(사용 90% 이상) → 빨간 번짐 효과
  const hot = v => v != null && v >= 90
  if (hot(weekly) || hot(session)) {
    // 원 밖으로 퍼져 나가는 물결 (안쪽 진하게 → 바깥 흐리게)
    for (let k = 0; k < 4; k++) {
      const r = rO + wO / 2 + 1.2 + k * 1.15
      ctx.setStrokeColor(new Color(DANGER, 0.5 - k * 0.12))
      ctx.setLineWidth(1.3 - k * 0.2)
      ctx.strokeEllipse(new Rect(cx - r, cy - r, r * 2, r * 2))
    }
    // 가운데가 붉게 달아오른 느낌
    const rc = rI - wI / 2
    for (let k = 0; k < 4; k++) {
      const r = rc * (1 - k * 0.22)
      ctx.setFillColor(new Color(DANGER, 0.07))
      ctx.fillEllipse(new Rect(cx - r, cy - r, r * 2, r * 2))
    }
  }
  const glow = (r, w, frac) => {
    for (let k = 5; k >= 1; k--) strokeArc(ctx, cx, cy, r, w + k * 2.4, frac, DANGER, 0.06 + (5 - k) * 0.025)
  }
  if (hot(weekly)) glow(rO, wO, weekly / 100)
  if (hot(session)) glow(rI, wI, session / 100)
  if (weekly != null) strokeArc(ctx, cx, cy, rO, wO, weekly / 100, hot(weekly) ? DANGER : base, fade)
  if (session != null) strokeArc(ctx, cx, cy, rI, wI, session / 100, hot(session) ? DANGER : inner, fade)
  // 번쩍: 빨간 링 끝에 밝은 불꽃
  for (const [v, r] of [[weekly, rO], [session, rI]]) {
    if (!hot(v)) continue
    const a = -Math.PI / 2 + 2 * Math.PI * Math.min(v / 100, 0.9999)
    const x = cx + r * Math.cos(a), y = cy + r * Math.sin(a)
    for (const [d, al] of [[7, 0.25], [4.6, 0.5], [2.6, 1]]) {
      ctx.setFillColor(new Color(d < 3 ? "#FFFFFF" : "#FF7A70", al))
      ctx.fillEllipse(new Rect(x - d / 2, y - d / 2, d, d))
    }
  }

  // 가운데 = 더 많이 쓴 쪽, "41%" 한 줄 · 서비스 색
  const vals = [weekly, session].filter(v => v != null)
  const top = vals.length ? Math.max(...vals) : null
  const label = top == null ? "–" : `${Math.round(top)}`
  const fs = label.length >= 3 ? size * 0.175 : size * 0.2
  drawTight(ctx, cx, cy, label, top != null && top >= 90 ? DANGER : textColorOf(svc, ok), fs)
  return ctx.getImage()
}

function textColorOf(svc, ok = true) {
  return ok ? mix(svc.color, "#FFFFFF", 0.12) : "#AEAEB2"
}

// ------------------------------------------------------------ 위젯

function addLine(stack, text, color, size = 7.5, weight = "medium") {
  const t = stack.addText(text || " ")
  t.font = weight === "bold" ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
  t.textColor = color
  t.lineLimit = 1
  t.minimumScaleFactor = 0.65
  t.centerAlignText()
  return t
}

function legendIcon(which, hex) {
  const ctx = new DrawContext()
  ctx.size = new Size(8, 8)
  ctx.opaque = false
  ctx.respectScreenScale = true
  for (const [name, r, lw] of [["outer", 3.2, 1.5], ["inner", 1.3, 1.3]]) {
    ctx.setStrokeColor(name === which ? new Color(hex) : new Color("#FFFFFF", 0.22))
    ctx.setLineWidth(lw)
    ctx.strokeEllipse(new Rect(4 - r, 4 - r, r * 2, r * 2))
  }
  return ctx.getImage()
}

// 예전 수집기가 만든 한글 오류 문구도 영문으로
const ERROR_EN = { "연결 실패": "Offline", "로그인 필요": "Login needed", "저장 실패": "Save failed", "재로그인": "Re-login",
  "권한 없음": "No permission", "agy 없음": "agy missing", "읽기 실패": "Parse failed", "시간 초과": "Timed out", "오류": "Error" }
function errorEn(t) {
  if (!t) return "Error"
  return ERROR_EN[t] || t.replace(/^오류 /, "Error ")
}

// 예전 수집기가 만든 한글 문구도 영문으로
function extraEn(t) {
  return t.replace(/^추가 (.+) 남음$/, "Extra $1 left").replace(/^추가 (.+) 사용$/, "Extra $1 used")
    .replace(/^추가 무제한$/, "Extra unlimited").replace(/^추가 /, "Extra ")
}

function column(parent, svc, entry, updated) {
  const col = parent.addStack()
  col.layoutVertically()
  col.centerAlignContent()
  col.size = new Size(98, 0)

  const ringRow = col.addStack()
  ringRow.addSpacer()
  const img = ringRow.addImage(ringImage(svc, entry, 62))
  img.imageSize = new Size(82, 62)
  ringRow.addSpacer()
  col.addSpacer(2)

  const row = (text, color, size, weight) => {
    const s = col.addStack()
    s.addSpacer()
    addLine(s, text, color, size, weight)
    s.addSpacer()
    col.addSpacer(1)
  }
  const dim = new Color("#FFFFFF", 0.62)
  row(svc.name, new Color(textColorOf(svc)), 10, "bold")

  const w = entry && entry.weekly, s = entry && entry.session
  const part = (label, win) => {
    const u = usedOf(win)
    if (u == null) return `${label} –`
    const r = untilShort(win.resetsAt)
    return r ? `${label} ${Math.round(u)}% · ${r}` : `${label} ${Math.round(u)}%`
  }
  // 줄 앞 작은 이중 원: 바깥이 칠해지면 주간, 안쪽이 칠해지면 5시간 (링 색과 같음)
  const ok = !entry || entry.ok !== false
  const base = ok ? svc.color : "#8E8E93", inner = mix(base, "#FFFFFF", 0.38)
  const legendRow = (which, text, win) => {
    const st = col.addStack()
    st.centerAlignContent()
    st.addSpacer()
    const u = usedOf(win)
    const hot = u != null && u >= 90
    const im = st.addImage(legendIcon(which, hot ? DANGER : which === "outer" ? base : inner))
    im.imageSize = new Size(7, 7)
    st.addSpacer(2.5)
    addLine(st, text, dim)
    st.addSpacer()
    col.addSpacer(1)
  }
  legendRow("outer", part("Weekly", w), w)
  legendRow("inner", part("5h", s), s)

  if (entry && entry.ok === false) row(`⚠︎ ${errorEn(entry.error)}`, new Color("#FF9F0A"))
  else if (entry && entry.extra) row(extraEn(entry.extra), new Color(svc.color))
  else row(" ", new Color("#FFFFFF", 0))
}

function header(w, updated) {
  const h = w.addStack()
  h.layoutHorizontally()
  h.centerAlignContent()
  h.addSpacer(8)
  // 서비스 색 점 세 개
  for (const svc of SERVICES) {
    const d = h.addText("●")
    d.font = Font.boldSystemFont(6.5)
    d.textColor = new Color(svc.color)
    h.addSpacer(1.5)
  }
  h.addSpacer(4)
  const a = h.addText(TITLE[0])
  a.font = Font.heavyRoundedSystemFont(12.5)
  a.textColor = Color.white()
  h.addSpacer(3.5)
  const b = h.addText(TITLE[1])
  b.font = Font.semiboldRoundedSystemFont(12.5)
  b.textColor = new Color("#FFFFFF", 0.55)
  h.addSpacer()
  const t = h.addText(`update. ${hhmm(updated)}`)
  t.font = Font.mediumSystemFont(7)
  t.textColor = new Color("#FFFFFF", 0.4)
  h.addSpacer(8)
}

// ------------------------------------------------------------ 배경 (AI 느낌)
// iCloud Drive/Scriptable/ai-usage/background.jpg 가 있으면 그 사진을 쓰고(어둡게 덮음),
// 없으면 서비스 색 빛번짐 + 신경망 점·선 + 잔잔한 격자를 직접 그림

function rand(seed) {
  let x = seed
  return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646
}

function glow(ctx, x, y, r, hex, peak) {
  for (let k = 0; k < 18; k++) {
    const rr = r * (1 - k / 18)
    ctx.setFillColor(new Color(hex, peak / 18))
    ctx.fillEllipse(new Rect(x - rr, y - rr, rr * 2, rr * 2))
  }
}

async function backgroundImage() {
  const W = 338, H = 158
  const ctx = new DrawContext()
  ctx.size = new Size(W, H)
  ctx.opaque = true
  ctx.respectScreenScale = true

  // 바탕: 아주 어두운 남색
  ctx.setFillColor(new Color("#0A0B14"))
  ctx.fillRect(new Rect(0, 0, W, H))

  let photo = null
  try {
    const fm = FileManager.iCloud()
    const p = fm.joinPath(fm.documentsDirectory(), "ai-usage/background.jpg")
    if (fm.fileExists(p)) { await fm.downloadFileFromiCloud(p); photo = fm.readImage(p) }
  } catch (e) {}

  if (photo) {
    const sc = Math.max(W / photo.size.width, H / photo.size.height)
    const pw = photo.size.width * sc, ph = photo.size.height * sc
    ctx.drawImageInRect(photo, new Rect((W - pw) / 2, (H - ph) / 2, pw, ph))
    ctx.setFillColor(new Color("#000000", 0.55))
    ctx.fillRect(new Rect(0, 0, W, H))
    return ctx.getImage()
  }

  // 서비스 색 빛번짐 (각 링 뒤쪽)
  glow(ctx, W * 0.18, H * 0.30, 105, SERVICES[0].color, 0.42)
  glow(ctx, W * 0.52, H * 0.85, 120, SERVICES[1].color, 0.34)
  glow(ctx, W * 0.86, H * 0.25, 110, SERVICES[2].color, 0.46)
  glow(ctx, W * 0.62, H * 0.05, 80, "#9B6BFF", 0.32)

  // 잔잔한 격자
  ctx.setStrokeColor(new Color("#FFFFFF", 0.035))
  ctx.setLineWidth(0.5)
  for (let x = 0; x <= W; x += 14) { const p = new Path(); p.move(new Point(x, 0)); p.addLine(new Point(x, H)); ctx.addPath(p); ctx.strokePath() }
  for (let y = 0; y <= H; y += 14) { const p = new Path(); p.move(new Point(0, y)); p.addLine(new Point(W, y)); ctx.addPath(p); ctx.strokePath() }

  // 신경망 점·선 (늘 같은 모양이 나오게 고정 씨앗)
  const r = rand(20261213)
  const nodes = Array.from({ length: 34 }, () => ({ x: r() * W, y: r() * H, s: 0.6 + r() * 1.4 }))
  ctx.setLineWidth(0.5)
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (d > 58) continue
      ctx.setStrokeColor(new Color("#B8C6FF", 0.16 * (1 - d / 58)))
      const p = new Path(); p.move(new Point(a.x, a.y)); p.addLine(new Point(b.x, b.y)); ctx.addPath(p); ctx.strokePath()
    }
  }
  for (const n of nodes) {
    glow(ctx, n.x, n.y, n.s * 3, "#CFE0FF", 0.25)
    ctx.setFillColor(new Color("#FFFFFF", 0.55))
    ctx.fillEllipse(new Rect(n.x - n.s / 2, n.y - n.s / 2, n.s, n.s))
  }

  // 글씨가 잘 읽히게 아래쪽을 살짝 어둡게
  for (let k = 0; k < 12; k++) {
    ctx.setFillColor(new Color("#05060C", 0.035))
    ctx.fillRect(new Rect(0, H * 0.45 + k * H * 0.045, W, H))
  }
  return ctx.getImage()
}

// ------------------------------------------------------------ 아이폰이 직접 확인 (Claude · ChatGPT)
// 맥에서 만든 위젯 전용 로그인(설정 코드 AIUSAGE1:...)을 Scriptable 키체인에 넣어 두면
// 맥이 꺼져 있어도 아이폰이 직접 사용량을 확인. 맥의 Claude Code·Codex 로그인과는 별개.
// 직접 확인이 실패하면 맥이 Gist 에 올린 값을 대신 보여 줌. Gemini 는 늘 맥(Gist) 값.

const KC = { claude: "aiusage.claude", chatgpt: "aiusage.chatgpt" }
const CLAUDE_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e"
const CLAUDE_SCOPES = "user:profile user:inference user:sessions:claude_code user:mcp_servers"
const CLAUDE_TOKEN_URLS = ["https://platform.claude.com/v1/oauth/token", "https://console.anthropic.com/v1/oauth/token"]
const CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"

class DirectError extends Error {
  constructor(short, detail) { super(detail || short); this.short = short }
}

function kcGet(key) {
  try { return Keychain.contains(key) ? JSON.parse(Keychain.get(key)) : null } catch (e) { return null }
}
function kcSet(key, v) { Keychain.set(key, JSON.stringify(v)) }

async function http(url, { method = "GET", headers = {}, body = null } = {}) {
  const r = new Request(url)
  r.method = method
  r.timeoutInterval = 15
  r.headers = { "Accept": "application/json", ...headers }
  if (body) { r.headers["Content-Type"] = "application/json"; r.body = JSON.stringify(body) }
  let json = null
  try { json = await r.loadJSON() } catch (e) {
    if (!r.response || !r.response.statusCode) throw new DirectError("Offline", String(e))
  }
  const code = (r.response && r.response.statusCode) || 0
  return { code, json }
}

function pctOf(v) { const n = Number(v); return isNaN(n) ? null : Math.max(0, Math.min(100, n)) }

// --- Claude
async function claudeRefresh(t) {
  for (const url of CLAUDE_TOKEN_URLS) {
    const { code, json } = await http(url, { method: "POST", body: {
      grant_type: "refresh_token", refresh_token: t.refresh, client_id: CLAUDE_CLIENT_ID, scope: CLAUDE_SCOPES } })
    if (code === 200 && json && json.access_token) {
      t.access = json.access_token
      if (json.refresh_token) t.refresh = json.refresh_token
      t.expiresAt = Date.now() + (json.expires_in || 3600) * 1000
      kcSet(KC.claude, t)   // 새 refresh token 은 받은 즉시 저장 (옛 것은 무효)
      return t
    }
    if (code === 400 || code === 401) throw new DirectError("Re-login", "Claude refresh rejected")
  }
  throw new DirectError("Offline", "Claude refresh failed")
}

async function claudeDirect(t) {
  if (!t.expiresAt || t.expiresAt < Date.now() + 120000) t = await claudeRefresh(t)
  const get = () => http("https://api.anthropic.com/api/oauth/usage", { headers: {
    "Authorization": `Bearer ${t.access}`, "anthropic-beta": "oauth-2025-04-20", "User-Agent": "claude-code/2.1.42" } })
  let { code, json } = await get()
  if (code === 401) { t = await claudeRefresh(t); ({ code, json } = await get()) }
  if (code === 403) throw new DirectError("No permission")
  if (code !== 200 || !json) throw new DirectError(`Error ${code}`)
  const win = k => json[k] && json[k].utilization != null ? { used: pctOf(json[k].utilization), resetsAt: json[k].resets_at } : null
  const out = { session: win("five_hour"), weekly: win("seven_day") }
  const ex = json.extra_usage || {}
  if (ex.is_enabled && typeof ex.used_credits === "number") {
    out.extra = ex.monthly_limit
      ? `Extra $${Math.round(Math.max(0, ex.monthly_limit - ex.used_credits) / 100)} left`
      : `Extra $${Math.round(ex.used_credits / 100)} used`
  }
  return out
}

// --- ChatGPT (Codex 로그인)
function jwtExp(tok) {
  try {
    const p = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    const pad = p + "===".slice((p.length + 3) % 4)
    return JSON.parse(Data.fromBase64String(pad).toRawString()).exp * 1000
  } catch (e) { return 0 }
}

async function chatgptRefresh(t) {
  const { code, json } = await http("https://auth.openai.com/oauth/token", { method: "POST", body: {
    client_id: CODEX_CLIENT_ID, grant_type: "refresh_token", refresh_token: t.refresh, scope: "openid profile email" } })
  if (code === 200 && json && json.access_token) {
    t.access = json.access_token
    if (json.refresh_token) t.refresh = json.refresh_token
    kcSet(KC.chatgpt, t)
    return t
  }
  if (code === 400 || code === 401) throw new DirectError("Re-login", "ChatGPT refresh rejected")
  throw new DirectError("Offline", "ChatGPT refresh failed")
}

async function chatgptDirect(t) {
  const exp = jwtExp(t.access)
  if (exp && exp < Date.now() + 120000) t = await chatgptRefresh(t)
  const get = () => {
    const h = { "Authorization": `Bearer ${t.access}`, "User-Agent": "codex_cli_rs/0.177.4" }
    if (t.accountId) h["ChatGPT-Account-Id"] = t.accountId
    return http("https://chatgpt.com/backend-api/wham/usage", { headers: h })
  }
  let { code, json } = await get()
  if (code === 401) { t = await chatgptRefresh(t); ({ code, json } = await get()) }
  if (code !== 200 || !json) throw new DirectError(`Error ${code}`)
  const rl = json.rate_limit || {}
  const win = w => {
    if (!w || w.used_percent == null) return null
    let reset = w.reset_at != null ? w.reset_at * 1000 : (w.reset_after_seconds != null ? Date.now() + w.reset_after_seconds * 1000 : null)
    return { used: pctOf(w.used_percent), resetsAt: reset ? new Date(reset).toISOString() : null, sec: w.limit_window_seconds || 0 }
  }
  let a = win(rl.primary_window), b = win(rl.secondary_window), session = a, weekly = b
  if (a && b && a.sec > b.sec) { session = b; weekly = a }
  else if (a && !b && a.sec >= 86400) { session = null; weekly = a }
  const cr = json.credits || {}
  let extra = "Extra 0"
  if (cr.unlimited) extra = "Extra unlimited"
  else if (cr.has_credits || (cr.balance != null && Number(cr.balance) !== 0)) extra = `Extra ${Math.round(Number(cr.balance) || 0)} left`
  return { session, weekly, extra }
}

// 설정 코드를 Scriptable 에서 실행할 때 한 번 받아 키체인에 저장
async function importSetupCode() {
  let text = ""
  try { text = (Pasteboard.paste() || "").trim() } catch (e) {}
  if (!text.startsWith("AIUSAGE1:")) {
    const has = Keychain.contains(KC.claude) || Keychain.contains(KC.chatgpt)
    if (has) return
    const a = new Alert()
    a.title = "아이폰 직접 확인 설정"
    a.message = "맥에서 만든 설정 코드(AIUSAGE1:로 시작)를 붙여 넣으세요. 없으면 '건너뛰기'"
    a.addTextField("AIUSAGE1:...")
    a.addAction("저장")
    a.addCancelAction("건너뛰기")
    if (await a.presentAlert() === -1) return
    text = a.textFieldValue(0).trim()
    if (!text.startsWith("AIUSAGE1:")) return
  }
  try {
    const c = JSON.parse(Data.fromBase64String(text.slice(9)).toRawString())
    if (c.claude) kcSet(KC.claude, c.claude)
    if (c.chatgpt) kcSet(KC.chatgpt, c.chatgpt)
    Pasteboard.copy("")  // 클립보드에 로그인 정보가 남지 않게
    const ok = new Alert()
    ok.title = "저장 완료"
    ok.message = `아이폰이 직접 확인: ${[c.claude && "Claude", c.chatgpt && "ChatGPT"].filter(Boolean).join(", ")}`
    ok.addAction("확인")
    await ok.presentAlert()
  } catch (e) {
    const bad = new Alert()
    bad.title = "설정 코드를 읽지 못했어요"
    bad.message = String(e)
    bad.addAction("확인")
    await bad.presentAlert()
  }
}

async function loadDirect() {
  const out = {}
  const jobs = [["claude", claudeDirect], ["chatgpt", chatgptDirect]]
  await Promise.all(jobs.map(async ([key, fn]) => {
    const t = kcGet(KC[key])
    if (!t || !t.refresh) return
    try {
      out[key] = { ok: true, ...(await fn(t)), checkedAt: new Date().toISOString(), direct: true }
    } catch (e) {
      out[key] = { ok: false, error: e.short || "Error", checkedAt: new Date().toISOString(), direct: true }
    }
  }))
  return out
}

async function build() {
  const w = new ListWidget()
  w.backgroundImage = await backgroundImage()
  w.setPadding(9, 6, 6, 6)
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MIN * 60 * 1000)

  let data = { services: {} }, gistError = null
  try {
    data = await loadData()
  } catch (e) {
    gistError = e
  }
  // Claude · ChatGPT 는 아이폰이 직접 확인한 값 우선, 실패하면 맥(Gist) 값
  const direct = await loadDirect()
  const hasDirect = Object.keys(direct).length > 0
  data.services = data.services || {}
  for (const [k, v] of Object.entries(direct)) {
    const g = data.services[k]
    if (v.ok || !g || g.ok === false) data.services[k] = v
  }
  if (gistError && !hasDirect) {
    const t = w.addText(`Couldn't load usage\n${gistError.message}`)
    t.font = Font.mediumSystemFont(12)
    t.textColor = Color.white()
    return w
  }
  const times = Object.values(data.services).map(e => e && e.checkedAt).filter(Boolean).concat(data.updated || [])
  const updated = times.sort().slice(-1)[0]

  header(w, updated)
  w.addSpacer(7)

  const row = w.addStack()
  row.layoutHorizontally()
  row.addSpacer()
  SERVICES.forEach((svc, i) => {
    column(row, svc, data.services[svc.key], updated)
    row.addSpacer()
  })

  // 맥이 올린 값이 75분 넘게 안 바뀌면 맥이 꺼진 것 (직접 확인을 쓰면 Gemini 만 영향)
  const macTime = data.updated || (data.services.gemini || {}).checkedAt
  const age = macTime ? (Date.now() - new Date(macTime).getTime()) / 60000 : 0
  if (age > 75) {
    // 빨간 둥근 알약 + 흰 글씨, 바깥에 붉은 빛 테두리 두 겹으로 번쩍이는 느낌
    w.addSpacer(3)
    const h = Math.round(age / 60)
    const line = w.addStack()
    line.addSpacer()
    const halo2 = line.addStack()
    halo2.backgroundColor = new Color(DANGER, 0.18)
    halo2.cornerRadius = 9
    halo2.setPadding(1.5, 1.5, 1.5, 1.5)
    const halo1 = halo2.addStack()
    halo1.backgroundColor = new Color(DANGER, 0.38)
    halo1.cornerRadius = 7.5
    halo1.setPadding(1.5, 1.5, 1.5, 1.5)
    const pill = halo1.addStack()
    pill.backgroundColor = new Color(DANGER)
    pill.cornerRadius = 6
    pill.borderColor = new Color("#FFB3AD", 0.9)
    pill.borderWidth = 0.6
    pill.setPadding(1.5, 6, 1.5, 6)
    pill.centerAlignContent()
    const t = pill.addText(hasDirect ? `⚡︎ Mac offline · Gemini last update ${h}h ago` : `⚡︎ Mac collector stalled · last update ${h}h ago`)
    t.font = Font.boldSystemFont(6.5)
    t.textColor = Color.white()
    t.lineLimit = 1
    line.addSpacer()
  }
  return w
}

if (!config.runsInWidget) await importSetupCode()
const widget = await build()
if (config.runsInWidget) Script.setWidget(widget)
else await widget.presentMedium()
Script.complete()
