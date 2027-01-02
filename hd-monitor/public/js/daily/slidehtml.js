// PPT 슬라이드 한 장을 화면에 PPT 에 앉혀진 그대로 (담당자 요청 2027-01-02)
//  PptRead.slideView 결과 → HTML · 모든 크기는 슬라이드 폭 기준 비율(cqw) 이라 작게·크게 모두 같은 모양
//  opt.placements: 슬라이드의 캡처 그림 대신 놓을 그림 칸 [{x,y,w,h}] (PPT 작성 미리보기) · opt.id: 칸 이름 앞부분
import { esc } from "../ui.js";
  // 글꼴: PPT 글꼴 이름 그대로 먼저 (PC 에 깔려 있으면 PPT 와 같게) · 없으면 비슷한 글꼴
const FONT_ALIAS = { "현대산스 Text": "'현대산스 Text','Hyundai Sans Text','HyundaiSansText'", "현대산스 Head": "'현대산스 Head','Hyundai Sans Head'", "현대하모니 M": "'현대하모니 M','Hyundai Harmony M','HyundaiHarmonyM'", "현대하모니 L": "'현대하모니 L','Hyundai Harmony L'", "현대하모니 B": "'현대하모니 B','Hyundai Harmony B'" };
const fam = (fs) => [...(fs || []).map((f) => FONT_ALIAS[f] || `'${f.replace(/'/g, "")}'`), "Pretendard", "'Malgun Gothic'", "sans-serif"].join(",");
export function slideHtml(v, opt = {}) {
    if (!v) return "";
    const edit = !!opt.placements;
    // 모든 크기는 슬라이드 폭 기준 비율 (cqw) → 작은 미리보기·크게 보기 모두 같은 모양
    const U = (n) => `${((n / v.W) * 100).toFixed(4)}cqw`;
    const pt = (n) => `${(((n == null || isNaN(n) ? 18 : n) * 12700) / v.W * 100).toFixed(4)}cqw`;
    // 굵기: 이 양식은 b 대신 글꼴로 굵기를 냄 (현대하모니 M = 중간 굵기 · Modern H Bold = 굵게) → 글꼴이 없는 PC 에서도 같은 굵기로
    const weight = (r) => (r.b ? 800 : /Bold/i.test(r.sym || "") || (r.font || []).some((f) => /Bold|\bB$|Head(?! Medium)/i.test(f)) ? 700 : /Medium/i.test(r.sym || "") || (r.font || []).some((f) => /하모니 M|Medium|\bM$/i.test(f)) ? 600 : 400);
    const runH = (r) => r.br ? "<br>" : `<span style="font-size:${pt(r.sz || 18)};font-family:${fam(r.font)};font-weight:${weight(r)};${r.i ? "font-style:italic;" : ""}${r.u ? "text-decoration:underline;" : ""}${r.spc ? `letter-spacing:${pt(r.spc)};` : ""}${r.color ? `color:${r.color};` : ""}">${esc(r.t)}</span>`;
    const para = (p) => { const r0 = p.runs.find((r) => !r.br) || {};
      const bu = p.bullet ? `<span style="position:absolute;left:${U(Math.max(0, (p.marL || 0) + (p.indent || 0)))};font-size:${pt(r0.sz || p.endSz)};font-family:${fam(r0.font)};font-weight:${weight(r0)};">${esc(p.bullet)}</span>` : "";
      const sz0 = r0.sz || p.endSz || 18;
      const lh = p.lnSpc ? (p.lnSpc.pt ? `line-height:${pt(p.lnSpc.pt)};` : `line-height:${(1.2 * p.lnSpc.pct).toFixed(3)};`) : "";
      const mt = p.spcBef && (p.spcBef.pt || p.spcBef.pct) ? `margin-top:${p.spcBef.pt != null ? pt(p.spcBef.pt) : pt(sz0 * p.spcBef.pct * 1.2)};` : "";
      return `<div style="position:relative;font-size:${pt(sz0)};${lh || "line-height:1.2;"}${mt}padding-left:${U(p.marL || 0)};text-align:${p.algn === "ctr" ? "center" : p.algn === "r" ? "right" : p.algn === "just" ? "justify" : "left"};${p.runs.length ? "" : `font-size:${pt(p.endSz)};`}">${bu}${p.runs.map(runH).join("") || "&nbsp;"}</div>`; };
    const txt = (o) => `<div class="sl-in" style="padding:${U(o.body.t)} ${U(o.body.r)} ${U(o.body.b)} ${U(o.body.l)};justify-content:${o.body.anchor === "ctr" ? "center" : o.body.anchor === "b" ? "flex-end" : "flex-start"}">${o.paras.map(para).join("")}</div>`;
    const pos = (o) => `left:${U(o.x)};top:${U(o.y)};width:${U(o.w)};height:${U(o.h)}`;
    const bd = (l) => (l ? `${Math.max(0.5, (l.w / 12700) * 0.75).toFixed(2)}px solid ${l.color}` : "none");
    const picH = (p) => { const cw = 1 - p.crop.l - p.crop.r || 1, ch = 1 - p.crop.t - p.crop.b || 1;
      return `<div class="sl-p" style="${pos(p)}"><img src="${p.url}" alt="" style="width:${(100 / cw).toFixed(3)}%;height:${(100 / ch).toFixed(3)}%;left:${((-p.crop.l / cw) * 100).toFixed(3)}%;top:${((-p.crop.t / ch) * 100).toFixed(3)}%"></div>`; };
    let out = "";
    for (const o of v.items) {
      // 차종 값은 가운데 (담당자 지정 2027-01-02)
      if (o.t === "cell" && o.label === "차종") for (const q of o.paras) q.algn = "ctr";
      if (o.t === "cell") out += `<div class="sl-c" style="${pos(o)};${o.fill ? `background:${o.fill};` : ""}border-left:${bd(o.bd.l)};border-right:${bd(o.bd.r)};border-top:${bd(o.bd.t)};border-bottom:${bd(o.bd.b)}">${txt(o)}</div>`;
      else if (o.t === "text") out += `<div class="sl-t" style="${pos(o)};${o.fill ? `background:${o.fill};` : ""}${o.line ? `border:${bd(o.line)};` : ""}">${txt(o)}</div>`;
      else if (o.t === "line") out += `<div class="sl-l" style="left:${U(o.x)};top:${U(o.y)};width:${U(Math.max(o.w, 1))};height:${U(Math.max(o.h, 1))};${o.h <= o.w ? `border-top:${bd(o)}` : `border-left:${bd(o)}`}"></div>`;
      else if (o.t === "pic" && (o.master || !edit)) out += picH(o);
    }
    if (edit) out += opt.placements.map((p, k) => `<div class="sl-p" style="${pos(p)}"><canvas data-pl="${opt.id}:${k}" style="width:100%;height:100%;display:block"></canvas></div>`).join("");
    return `<div class="sl" style="aspect-ratio:${v.W}/${v.H}">${out}</div>`;
  }
