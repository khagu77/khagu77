// 브라우저에서 Scriptable 위젯 코드를 돌려 보기 위한 최소한의 흉내 (시안 이미지용)
class Point { constructor(x, y) { this.x = x; this.y = y } }
class Size { constructor(w, h) { this.width = w; this.height = h } }
class Rect { constructor(x, y, w, h) { Object.assign(this, { x, y, width: w, height: h }) } }
class Color {
  constructor(hex, a = 1) { this.hex = hex.replace("#", ""); this.alpha = a }
  get css() { const h = this.hex; return `rgba(${parseInt(h.substr(0, 2), 16)},${parseInt(h.substr(2, 2), 16)},${parseInt(h.substr(4, 2), 16)},${this.alpha})` }
  static white() { return new Color("#FFFFFF") }
}
const FONT = "-apple-system, 'SF Pro', 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans CJK KR', sans-serif"
const ROUND = "'SF Pro Rounded', ui-rounded, 'Nunito', " + FONT
class Font {
  constructor(css) { this.css = css }
  static boldSystemFont(s) { return new Font(`700 ${s}px ${FONT}`) }
  static mediumSystemFont(s) { return new Font(`500 ${s}px ${FONT}`) }
  static heavyRoundedSystemFont(s) { return new Font(`800 ${s}px ${ROUND}`) }
  static boldRoundedSystemFont(s) { return new Font(`700 ${s}px ${ROUND}`) }
  static semiboldRoundedSystemFont(s) { return new Font(`600 ${s}px ${ROUND}`) }
}
class Path {
  constructor() { this.ops = [] }
  move(p) { this.ops.push(["m", p]) }
  addLine(p) { this.ops.push(["l", p]) }
  addLines(ps) { ps.forEach((p, i) => this.ops.push([i ? "l" : "m", p])) }
  closeSubpath() { this.ops.push(["z"]) }
}
class DrawContext {
  constructor() { this.align = "left"; this.path = null }
  set size(s) {
    this._size = s
    this.cv = document.createElement("canvas")
    this.cv.width = s.width * 3; this.cv.height = s.height * 3
    this.g = this.cv.getContext("2d"); this.g.scale(3, 3); this.g.lineCap = "butt"
  }
  addPath(p) { this.path = p }
  setStrokeColor(c) { this.g.strokeStyle = c.css }
  setFillColor(c) { this.g.fillStyle = c.css }
  setLineWidth(w) { this.g.lineWidth = w }
  trace() { const g = this.g; g.beginPath(); for (const [o, p] of this.path.ops) o === "z" ? g.closePath() : o === "m" ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y) }
  strokePath() { this.trace(); this.g.stroke() }
  fillPath() { this.trace(); this.g.fill() }
  strokeEllipse(r) { const g = this.g; g.beginPath(); g.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, 7); g.stroke() }
  fillRect(r) { this.g.fillRect(r.x, r.y, r.width, r.height) }
  fillEllipse(r) { const g = this.g; g.beginPath(); g.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, 7); g.fill() }
  setTextAlignedCenter() { this.align = "center" }
  setTextColor(c) { this.textColor = c }
  setFont(f) { this.font = f }
  drawTextInRect(t, r) { const g = this.g; g.font = this.font.css; g.fillStyle = this.textColor.css; g.textBaseline = "alphabetic"; g.textAlign = this.align; const fs = parseFloat(this.font.css.match(/([\d.]+)px/)[1]); g.fillText(t, this.align === "center" ? r.x + r.width / 2 : r.x, r.y + fs * 0.95) }  // iOS 처럼 글상자 위 + 0.95em 이 기준선
  getImage() { return this.cv.toDataURL() }
}
class LinearGradient {}
class Stack {
  constructor(el) { this.el = el; el.style.display = "flex"; el.style.alignItems = "center" }
  layoutVertically() { this.el.style.flexDirection = "column" }
  layoutHorizontally() { this.el.style.flexDirection = "row" }
  centerAlignContent() { this.el.style.alignItems = "center" }
  set size(s) { if (s.width) this.el.style.width = s.width + "px"; if (s.height) this.el.style.height = s.height + "px"; this.el.style.flex = "none" }
  set backgroundColor(c) { this.el.style.background = c.css }
  set cornerRadius(r) { this.el.style.borderRadius = r + "px" }
  set borderColor(c) { this.el.style.borderStyle = "solid"; this.el.style.borderColor = c.css }
  set borderWidth(w) { this.el.style.borderWidth = w + "px" }
  setPadding(t, l, b, r) { this.el.style.padding = `${t}px ${r}px ${b}px ${l}px` }
  addStack() { const d = document.createElement("div"); this.el.appendChild(d); const s = new Stack(d); d.style.alignSelf = "stretch"; return s }
  addSpacer(n) { const d = document.createElement("div"); if (n == null) d.style.flex = "1"; else { d.style.flex = "none"; d.style.width = d.style.height = n + "px" } this.el.appendChild(d) }
  addText(t) {
    const d = document.createElement("div"); d.textContent = t; d.style.whiteSpace = "pre"; this.el.appendChild(d)
    return { set font(f) { d.style.font = f.css }, set textColor(c) { d.style.color = c.css }, set lineLimit(n) { d.style.overflow = "hidden"; d.style.textOverflow = "ellipsis" }, set minimumScaleFactor(x) {}, centerAlignText() { d.style.textAlign = "center" } }
  }
  addImage(src) { const i = document.createElement("img"); i.src = src; this.el.appendChild(i); return { set imageSize(s) { i.style.width = s.width + "px"; i.style.height = s.height + "px" } } }
}
class ListWidget extends Stack {
  constructor() { super(document.getElementById("widget")); this.layoutVertically(); this.el.style.justifyContent = "center" }
  set backgroundImage(src) { this.el.style.background = `url(${src}) center/cover` }
  set backgroundGradient(g) { this.el.style.background = `linear-gradient(135deg, ${g.colors.map(c => c.css).join(",")})` }
  setPadding(t, l, b, r) { this.el.style.padding = `${t}px ${r}px ${b}px ${l}px` }
  async presentMedium() {}
}
const args = { widgetParameter: "" }
const config = { runsInWidget: false }
const Script = { setWidget() {}, complete() {} }
const FileManager = { iCloud: () => ({ documentsDirectory: () => "", joinPath: (a, b) => b, fileExists: p => p.endsWith("usage.json"), downloadFileFromiCloud: async () => {}, readString: () => JSON.stringify(window.SAMPLE) }) }

// --- 아이폰 직접 확인 흉내 (Keychain · Request · Data · Pasteboard · Alert)
const _kc = Object.assign({}, window.KEYCHAIN || {})
const Keychain = { contains: k => k in _kc, get: k => _kc[k], set: (k, v) => { _kc[k] = v; window.KC_WRITES = (window.KC_WRITES || []).concat(k) } }
const Pasteboard = { paste: () => "", copy: () => {} }
class Alert { addTextField() {} addAction() {} addCancelAction() {} async presentAlert() { return -1 } textFieldValue() { return "" } }
const Data = { fromBase64String: b => ({ toRawString: () => atob(b) }) }
class Request {
  constructor(url) { this.url = url; this.method = "GET"; this.headers = {}; this.body = null; this.response = null }
  async loadJSON() {
    const r = (window.MOCK || (() => null))(this)
    if (!r) throw new Error("offline")
    this.response = { statusCode: r.code }
    window.CALLS = (window.CALLS || []).concat(`${this.method} ${this.url.split("?")[0]} ${r.code}`)
    return r.json
  }
}
