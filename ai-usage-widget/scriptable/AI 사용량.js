// Variables used by Scriptable.
// These must be at the top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: tachometer-alt;

// ChatGPT · Claude · Gemini 사용량 위젯 (중간 크기, 한 줄에 셋)
//  바깥 링 = 주간 한도 · 안쪽 링 = 5시간 한도 · 가운데 = 더 많이 쓴 쪽 %
//  맥의 수집기(ai_usage.py)가 30분마다 iCloud Drive/Scriptable/ai-usage/usage.json 을 갱신
//  위젯 매개변수에 https://… 주소를 넣으면 그 주소의 JSON 을 대신 읽음

const TITLE = ["Ryan's", "AI Usage"]  // 위젯 맨 위 제목 (앞: 진하게, 뒤: 옅게)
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
  if (param.startsWith("http")) {
    const r = new Request(param)
    r.timeoutInterval = 15
    return await r.loadJSON()
  }
  const fm = FileManager.iCloud()
  const path = fm.joinPath(fm.documentsDirectory(), "ai-usage/usage.json")
  if (!fm.fileExists(path)) throw new Error("usage.json 없음 — 맥 수집기를 먼저 실행하세요")
  await fm.downloadFileFromiCloud(path)
  return JSON.parse(fm.readString(path))
}

// ------------------------------------------------------------ 글자 줄이기

function untilShort(iso) {
  if (!iso) return ""
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60000)
  if (isNaN(min)) return ""
  if (min <= 0) return "곧"
  if (min < 60) return `${min}분`
  if (min < 24 * 60) return `${Math.round(min / 60)}시간`
  return `${Math.round(min / 1440)}일`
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

  // 링 시작점(12시) 바로 왼쪽에 이름표: 바깥 "주", 안쪽 "5h"
  for (const [txt, r, fs, wTxt] of [["주", rO, size * 0.095, size * 0.095], ["5h", rI, size * 0.085, size * 0.1]]) {
    const d = (wTxt / 2 + size * 0.03) / r
    const ang = -Math.PI / 2 - d
    const x = cx + r * Math.cos(ang), y = cy + r * Math.sin(ang)
    ctx.setTextAlignedCenter()
    ctx.setTextColor(new Color("#FFFFFF", 0.92))
    ctx.setFont(Font.boldSystemFont(fs))
    ctx.drawTextInRect(txt, new Rect(x - wTxt, y - fs * 0.6, wTxt * 2, fs * 1.4))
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

function addLine(stack, text, color, size = 8.5, weight = "medium") {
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
  row(svc.name, new Color(textColorOf(svc)), 11.5, "bold")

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
    im.imageSize = new Size(8, 8)
    st.addSpacer(2.5)
    addLine(st, text, dim)
    st.addSpacer()
    col.addSpacer(1)
  }
  legendRow("outer", part("주간", w), w)
  legendRow("inner", part("5시간", s), s)

  if (entry && entry.ok === false) row(`⚠︎ ${entry.error || "오류"}`, new Color("#FF9F0A"))
  else if (entry && entry.extra) row(entry.extra, new Color(svc.color))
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
  const t = h.addText(`${hhmm(updated)} 갱신`)
  t.font = Font.mediumSystemFont(8.5)
  t.textColor = new Color("#FFFFFF", 0.4)
  h.addSpacer(8)
}

async function build() {
  const w = new ListWidget()
  const g = new LinearGradient()
  g.colors = [new Color("#23232A"), new Color("#0C0C10")]
  g.locations = [0, 1]
  g.startPoint = new Point(0, 0)
  g.endPoint = new Point(1, 1)
  w.backgroundGradient = g
  w.setPadding(9, 6, 6, 6)
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MIN * 60 * 1000)

  let data
  try {
    data = await loadData()
  } catch (e) {
    const t = w.addText(`사용량을 읽지 못했어요\n${e.message}`)
    t.font = Font.mediumSystemFont(12)
    t.textColor = Color.white()
    return w
  }

  header(w, data.updated)
  w.addSpacer(7)

  const row = w.addStack()
  row.layoutHorizontally()
  row.addSpacer()
  SERVICES.forEach((svc, i) => {
    column(row, svc, (data.services || {})[svc.key], data.updated)
    row.addSpacer()
  })

  // 데이터가 75분 넘게 안 바뀌면 맥 수집기가 멈춘 것
  const age = (Date.now() - new Date(data.updated).getTime()) / 60000
  if (age > 75) {
    w.addSpacer(2)
    const t = w.addText(`맥 수집기 ${Math.round(age / 60)}시간째 멈춤`)
    t.font = Font.mediumSystemFont(8.5)
    t.textColor = new Color("#FF9F0A")
    t.centerAlignText()
  }
  return w
}

const widget = await build()
if (config.runsInWidget) Script.setWidget(widget)
else await widget.presentMedium()
Script.complete()
