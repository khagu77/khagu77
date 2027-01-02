// 온라인 오전 일일동향 · 데일리 DB (담당자 요청 2027-01-02)
//  일일동향 확장 프로그램이 저장할 때마다 웹 보관함으로 올린 기록을 보고 받는 화면 (확장의 '데일리 DB' 탭과 같은 구성)
//  수집 기록 · 일일 보고서 PPT 최종본 · RAW data · 일일동향 엑셀 리스트 · 주간 보고서 · 월간 실적 보고
import { esc, toast, busy, modal, fmtNum } from "../ui.js";
import * as SaveDir from "../daily/savedir.js";
import { loadXlsx, toRows, saveBytes, downloadRunXlsx, isSafetyRow, cachedIndex, forget } from "../daily/common.js";

const pad = (n) => String(n).padStart(2, "0");
const dt = (t) => { if (!t) return "-"; const d = new Date(t); return `<span class="dd-nw">${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}</span>`; };
const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}시간 ${m}분` : m ? `${m}분 ${s % 60}초` : `${s}초`; };
const mb = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(2)}GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round((n || 0) / 1024))}KB`);
const wd = (date) => { const d = new Date(`${date}T00:00:00`); return isNaN(d) ? "" : "일월화수목금토"[d.getDay()]; };
const PPT_KIND = { full: "전체 PPT(첨부)", edited: "담당자 수정본", system: "시스템 작성본" };
// 그날 최종본: 전체가 다 든 PPT > 일부 · 담당자가 올린 것 > 시스템 작성본 · 그 안에서 가장 나중 (확장 dailyppt.js 와 같게)
const rank = (e) => (e.partial ? 0 : 4) + (e.kind === "system" ? 0 : 2);
const PER = 15;
// PPT · 엑셀 아이콘 (담당자 요청 2027-01-02: 일일 보고서 PPT 최종본 · 일일동향 엑셀 리스트)
const FILE_ICO = (bg, ch) => `<svg class="dd-fico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2.5h7.5L19 7v13a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 6 20V4a1.5 1.5 0 0 1 1-1.5z" fill="#fff" opacity=".92"/><path d="M14.5 2.5V7H19" fill="none" stroke="#cbd5e1" stroke-width="1.2"/><rect x="2" y="9" width="12" height="10" rx="2" fill="${bg}"/><text x="8" y="16.9" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff" font-family="Arial,sans-serif">${ch}</text></svg>`;
const ICO = { "📊": FILE_ICO("#d24726", "P"), "📋": FILE_ICO("#1d6f42", "X") };
const ico = (e) => ICO[e] || e;
// 좁은 화면에서 카드처럼 보일 때 칸 이름을 앞에 붙이려고 각 칸에 머리글 이름을 적어 둠
const labelCells = (el) => { for (const t of el.querySelectorAll(".dd-tbl")) { const hs = [...t.querySelectorAll("thead th")].map((x) => x.textContent.trim()); for (const tr of t.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => td.setAttribute("data-l", hs[i] || "")); } };

// ── 비용 계산 (확장 app.js 의 monthlyPeriod · costsByPeriod · costTd 와 같게) ──
const ymdKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function holidayMap(text) {
  const out = new Map();
  for (const line of String(text || "").split("\n")) { const m = line.trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s*(.*)$/); if (m) out.set(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, m[4] || "휴일"); }
  return out;
}
const dayOff = (d, cal, hol) => hol.has(ymdKey(d)) || !String(cal.workdays || "1,2,3,4,5").split(",").map(Number).includes(d.getDay());
// 월간 실적 보고일: 매월 25일 (주말·휴일이면 바로 전 근무일) · 특정일 기준 요청이 있으면 그 날
function periodOf(y, m, d) {
  const hol = holidayMap(d.cal?.holidays);
  const ymOf = (yy, mm) => `${yy}-${pad(mm)}`;
  const endOf = (yy, mm) => {
    const ov = d.moOverride?.[ymOf(yy, mm)];
    if (ov && /^\d{4}-\d{2}-\d{2}$/.test(ov)) return new Date(`${ov}T00:00`);
    const x = new Date(yy, mm - 1, 25);
    for (let i = 0; i < 15 && dayOff(x, d.cal || {}, hol); i++) x.setDate(x.getDate() - 1);
    return x;
  };
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const pe = endOf(py, pm);
  return { ym: ymOf(y, m), start: ymdKey(new Date(pe.getFullYear(), pe.getMonth(), pe.getDate() + 1)), end: ymdKey(endOf(y, m)) };
}
function costsOf(p, d) {
  const inP = (k) => k >= p.start && k <= p.end;
  const col = { usd: 0, calls: 0 }, ppt = { usd: 0, calls: 0 }, mo = { usd: 0, calls: 0 };
  for (const e of d.runs || []) if (e.costUsd && inP(ymdKey(new Date(e.finishedAt)))) { col.usd += e.costUsd; col.calls++; }
  for (const e of Object.values(d.costLog || {})) {
    if (e.section === "ppt" && inP(e.key)) { ppt.usd += e.usd; ppt.calls += e.calls; }
    if (e.section === "monthly" && e.key === p.ym) { mo.usd += e.usd; mo.calls += e.calls; }
  }
  return { col, ppt, mo, total: { usd: col.usd + ppt.usd + mo.usd } };
}
const costCell = (cur, prev, label = "", bold = false) => {
  if (!cur || !cur.usd) return `<td>-</td>`;
  const c = (v) => Math.round(v * 100);
  const diff = prev && prev.usd ? c(cur.usd) - c(prev.usd) : null;
  const tip = `${prev && prev.usd ? `${label} $${prev.usd.toFixed(2)} 대비` : ""}${cur.calls ? `${prev && prev.usd ? " · " : ""}AI 호출 ${cur.calls}회` : ""}`;
  const amt = `$${cur.usd.toFixed(2)}`;
  return `<td title="${esc(tip)}"><span class="dd-nw">${bold ? `<b>${amt}</b>` : amt}${diff == null ? "" : diff === 0 ? ` <span class="hint">– $0.00</span>` : ` <span class="${diff > 0 ? "dd-up" : "dd-down"}">${diff > 0 ? "▲" : "▼"} $${(Math.abs(diff) / 100).toFixed(2)}</span>`}</span></td>`;
};
const won = (v) => `약 ${Math.round(v * 1400).toLocaleString("ko-KR")}원`;
export async function render(root, store) {
  root.innerHTML = `
    <div class="page-head"><div><h1>🗄 데일리 DB <span class="dd-total" id="ddTotal"></span></h1>
      <p>일일동향 확장 프로그램이 저장할 때마다 웹 보관함에 같이 올라온 기록이에요. 여기서 지난 기록을 보고 파일을 다시 받을 수 있어요.</p></div>
      <div class="actions"><button class="btn" id="ddReload">↻ 다시 읽기</button></div></div>
    ${SaveDir.canPick() ? `<div class="card dd-dirs" id="ddDirs"></div>` : `<div class="card cl-note">이 브라우저는 저장 폴더를 고를 수 없어 다운로드 폴더로 받아요 (맥에서는 크롬으로 열면 폴더를 정할 수 있어요).</div>`}
    <nav class="dd-tabs" id="ddTabs">${[["cost", "💰", "AI 비용"], ["runs", "🔍", "수집 기록"], ["ppts", "📊", "PPT 최종본"], ["raws", "🧾", "RAW data"], ["dts", "📋", "일일동향 엑셀"], ["weeks", "🗓", "주간 보고서"], ["months", "📈", "월간 실적"], ["mocost", "📆", "월간 AI 비용"], ["safety", "🛡", "안전 우려"]].map(([k, i, t]) => `<a href="#" data-go="${k}"><span>${ico(i)}</span>${t}<b class="dd-tc" data-c="${k}"></b></a>`).join("")}</nav>
    <div id="ddBody"><div class="card"><p class="hint">웹 보관함을 읽는 중…</p></div></div>`;
  const body = root.querySelector("#ddBody");
  // 이 PC(맥) 저장 폴더: 받기 버튼이 종류별로 이 폴더에 같은 이름으로 덮어씀 (수집 PC 확장 폴더와는 따로 · 담당자 요청 2027-01-02)
  const dirsEl = root.querySelector("#ddDirs");
  const drawDirs = async () => {
    if (!dirsEl) return;
    const kinds = ["collect", "ppt", "dtrend", "weekly", "monthly"];
    const names = await Promise.all(kinds.map((k) => SaveDir.where(k).catch(() => null)));
    dirsEl.innerHTML = `<div class="dd-dirs-in"><b>📁 이 PC 저장 폴더</b><span class="hint">받기를 누르면 종류별로 이 폴더에 같은 이름으로 덮어써요 (처음 받을 때 한 번 고름)</span>
      <div class="dd-dirs-list">${kinds.map((k, i) => `<span class="dd-dir">${esc(SaveDir.KIND_LABEL[k])}: <b>${esc(names[i] || "아직 안 고름")}</b> <button class="btn sm ghost" data-dirpick="${k}">📁 바꾸기</button></span>`).join("")}</div></div>`;
  };
  drawDirs();
  dirsEl?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-dirpick]");
    if (b) SaveDir.pick(b.dataset.dirpick).then((h) => { toast(`${SaveDir.KIND_LABEL[b.dataset.dirpick]} 저장 폴더: ${h.name}`, "ok"); drawDirs(); }).catch((err) => { if (err && err.name !== "AbortError") toast(`폴더를 고르지 못했어요: ${err.message}`, "err"); });
  });
  const pages = {};
  let data = null;

  async function load() {
    try { data = await cachedIndex(store.be, (v) => { data = v; head(); draw(); }); } catch (e) { body.innerHTML = `<div class="card"><p class="hint">웹 보관함을 읽지 못했어요: ${esc(e.message)}</p></div>`; return; }
    head();
    draw();
  }
  const head = () => { root.querySelector("#ddTotal").innerHTML = `· 파일 ${fmtNum(data.files)}개 · ${mb(data.size)} · 마지막으로 올라온 때 ${dt(data.last)}`; };
  root.querySelector("#ddReload").onclick = (e) => busy(e.currentTarget, () => { forget(); return load(); });
  // 책갈피 탭: 누르면 그 표로 · 스크롤하면 지금 보이는 표의 탭에 불
  const tabs = root.querySelector("#ddTabs");
  tabs.addEventListener("click", (e) => {
    const a = e.target.closest("[data-go]");
    if (!a) return;
    e.preventDefault();
    root.querySelector(`#dd-${a.dataset.go}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  });
  const spy = () => {
    const secs = [...root.querySelectorAll(".dd-sec[id]")];
    const y = tabs.getBoundingClientRect().bottom + 20;
    let on = secs[0];
    for (const x of secs) if (x.getBoundingClientRect().top <= y) on = x;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) on = secs[secs.length - 1];
    for (const a of tabs.querySelectorAll("a")) a.classList.toggle("on", !!on && `dd-${a.dataset.go}` === on.id);
    tabs.querySelector("a.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  let spyT = 0;
  const onScroll = () => { if (spyT) return; spyT = requestAnimationFrame(() => { spyT = 0; spy(); }); };
  addEventListener("scroll", onScroll, { passive: true });

  // 표 하나 (쪽 넘기기 포함)
  const section = (key, title, hint, head, items, rowHtml, empty, sumRow = "") => {
    const p = Math.min(pages[key] || 0, Math.max(0, Math.ceil(items.length / PER) - 1));
    const slice = items.slice(p * PER, p * PER + PER);
    const n = Math.ceil(items.length / PER);
    const pager = n > 1 ? `<div class="dd-pager" data-key="${key}">${Array.from({ length: n }, (_, i) => `<button class="btn sm ${i === p ? "primary" : "ghost"}" data-p="${i}">${i + 1}</button>`).join("")}</div>` : "";
    return `<div class="card dd-sec dd-${key}" id="dd-${key}" style="margin-top:14px"><h3 class="dd-h">${title.replace(/^(\S+)\s/, (_, e) => `<span class="dd-ic">${ico(e)}</span>`)} <span class="sub">${items.length ? `${fmtNum(items.length)}개` : ""}</span></h3><p class="hint">${hint}</p>
      ${items.length ? `<div class="dd-wrap"><table class="tbl dd-tbl"><thead><tr>${head.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${sumRow}${slice.map(rowHtml).join("")}</tbody></table></div>${pager}` : `<p class="hint">${empty}</p>`}</div>`;
  };
  const getBtn = (file, name, label = "받기", cls = "primary", folder = "") => file ? `<button class="btn sm ${cls}"${folder ? ` data-folder="${esc(String(folder).replace(/-/g, ""))}"` : ""} data-file="${esc(file)}" data-name="${esc(name || "")}">⬇ ${label}</button>` : `<span class="hint">파일 없음</span>`;

  function draw() {
    const d = data;
    // ── 수집 기록 ──
    const runs = d.runs || [];
    const tot = runs.reduce((a, e) => ({ n: a.n + (e.count || 0), r: a.r + (e.report || 0), c: a.c + (e.costUsd || 0), t: a.t + Math.max(0, (e.finishedAt || 0) - (e.startedAt || 0)) }), { n: 0, r: 0, c: 0, t: 0 });
    const byTime = [...runs].sort((a, b) => a.finishedAt - b.finishedAt);
    const prev = new Map(byTime.map((e, i) => [e.id, i ? byTime[i - 1] : null]));
    const cost = (e) => {
      if (!e.costUsd) return "-";
      const p = prev.get(e.id);
      const c = (v) => Math.round(v * 100);
      const diff = p && p.costUsd ? c(e.costUsd) - c(p.costUsd) : null;
      return `$${e.costUsd.toFixed(2)}${diff == null ? "" : diff === 0 ? ` <span class="hint">– $0.00</span>` : ` <span class="${diff > 0 ? "dd-up" : "dd-down"}">${diff > 0 ? "▲" : "▼"} $${(Math.abs(diff) / 100).toFixed(2)}</span>`}`;
    };
    const runRow = (e) => `<tr><td>${dt(e.finishedAt)}</td><td>${e.range ? `${dt(e.range.start)} ~ ${dt(e.range.end)}` : "-"}</td>
      <td><b class="dd-red">${fmtNum(e.count)}건</b></td><td>${fmtNum(e.report)}건</td><td>${dur(e.finishedAt - e.startedAt)}</td><td>${cost(e)}</td>
      <td class="hint">${[e.base ? `합본(${esc(e.base)})` : "", e.auto ? "자동" : "", e.stopped ? "중지됨" : "", e.blocked ? "네이버 중단" : "", e.recovered ? "복구" : ""].filter(Boolean).join(" · ")}</td>
      <td class="dd-acts"><button class="btn sm primary" data-xlsx="${esc(e.id)}">⬇ 엑셀 받기</button><button class="btn sm ghost" data-run="${esc(e.id)}">🔍 결과 보기</button></td></tr>`;
    // ── 💰 섹션별 AI 비용 (이번 실적 기간 · 누적) ──
    const now = new Date();
    let cur = periodOf(now.getFullYear(), now.getMonth() + 1, d);
    if (ymdKey(now) > cur.end) cur = now.getMonth() === 11 ? periodOf(now.getFullYear() + 1, 1, d) : periodOf(now.getFullYear(), now.getMonth() + 2, d);
    const cc = costsOf(cur, d);
    const logs = Object.values(d.costLog || {});
    const all = { col: runs.reduce((n, e) => n + (e.costUsd || 0), 0), ppt: logs.filter((e) => e.section === "ppt").reduce((n, e) => n + (e.usd || 0), 0), mo: logs.filter((e) => e.section === "monthly").reduce((n, e) => n + (e.usd || 0), 0) };
    const allT = all.col + all.ppt + all.mo;
    const $f = (v) => `$${v.toFixed(2)}`;
    let top = `<div class="card dd-sec dd-cost" id="dd-cost" style="margin-top:4px"><h3 class="dd-h"><span class="dd-ic">💰</span>섹션별 AI 비용</h3>
      <div class="dd-wrap"><table class="tbl dd-tbl dd-costtbl"><thead><tr><th></th><th>① 수집</th><th>② PPT·RAW 작성</th><th>⑤ 월간 실적 보고</th><th>합계</th></tr></thead><tbody>
      <tr><td>이번 실적 기간 (${cur.ym.replace("-", "년 ")}월 · ${cur.start} ~ ${cur.end})</td><td>${$f(cc.col.usd)}</td><td>${$f(cc.ppt.usd)}</td><td>${$f(cc.mo.usd)}</td><td><b>${$f(cc.total.usd)} (${won(cc.total.usd)})</b></td></tr>
      <tr><td>누적</td><td>${$f(all.col)}</td><td>${$f(all.ppt)}</td><td>${$f(all.mo)}</td><td><b>${$f(allT)} (${won(allT)})</b></td></tr></tbody></table></div>
      <p class="hint" style="margin-top:8px">③ 일일동향 엑셀 · ④ 주간 보고서는 AI 를 쓰지 않아 비용이 없어요. PPT·월간 보고 비용은 확장 v1.10.105 부터 쌓여요 (그 전 비용은 기록이 없음). 달마다 정리는 아래 '월간 AI 비용'.</p></div>`;
    let html = top + section("runs", "🔍 수집 기록", "수집할 때마다 저장된 결과예요. [결과 보기]로 그때 모은 부정 이슈 글을 볼 수 있어요.",
      ["수집 일시", "수집 기간", "건수", "보고 필요", "소요", "AI 비용", "비고", ""], runs, runRow, "아직 올라온 수집 기록이 없어요.",
      runs.length ? `<tr class="dd-sum"><td><b>합계 (${runs.length}회)</b></td><td></td><td><b class="dd-red">${fmtNum(tot.n)}건</b></td><td>${fmtNum(tot.r)}건</td><td>${dur(tot.t)}</td><td><b>$${tot.c.toFixed(2)}</b></td><td class="hint">합본에 들어간 기록도 따로 셈</td><td></td></tr>` : "");

    // ── 일일 보고서 PPT 최종본 (날짜별) ──
    const pptCost = (date) => (d.costLog || {})[`ppt|${date}`];
    const moCost = (ym) => (d.costLog || {})[`monthly|${ym}`];
    const byDate = new Map();
    for (const e of d.ppts || []) { if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date).push(e); }
    const days = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, es]) => { es.sort((a, b) => rank(b) - rank(a) || b.at - a.at); return { date, es, f: es[0] }; });
    html += section("ppts", "📊 일일 보고서 PPT 최종본", "날짜별 그날의 최종 PPT 예요 (주간 보고서의 바탕). 최종본 = 전체 PPT 첨부 &gt; 담당자 수정본 &gt; 시스템 작성본.",
      ["보고 날짜", "최종본", "파일 이름", "건수", "소요", "AI 비용", "올린 일시", "보관된 파일", ""], days, (x) => { const pc = pptCost(x.date); const i = days.indexOf(x); const pv = days.slice(i + 1).find((y) => pptCost(y.date)); return `<tr><td><b>${esc(x.date)} (${wd(x.date)})</b></td>
        <td><span class="badge ${x.f.kind === "system" ? "b-neu" : "b-daily"}">${PPT_KIND[x.f.kind] || esc(x.f.kind)}</span>${x.f.partial ? ` <span class="badge b-neu">일부</span>` : ""}</td>
        <td>${esc(x.f.name)}</td><td><b class="dd-red">${fmtNum(x.f.count)}건</b></td><td>${pc && pc.ms ? dur(pc.ms) : "-"}</td>${costCell(pc, pv && pptCost(pv.date), pv ? `전 보고일(${pv.date})` : "")}<td>${dt(x.f.at)}</td><td class="hint">${x.es.map((e) => `${PPT_KIND[e.kind] || e.kind}${e.size ? ` ${mb(e.size)}` : ""}`).join(" · ")}</td>
        <td class="dd-acts">${getBtn(x.f.file, x.f.name, "최종본 받기")}${x.es.slice(1).map((e) => getBtn(e.file, e.name, PPT_KIND[e.kind] || "받기", "ghost")).join("")}</td></tr>`; }, "아직 보관된 PPT 가 없어요.",
      days.length ? (() => { const ms = days.reduce((n, x) => n + ((pptCost(x.date) || {}).ms || 0), 0), usd = days.reduce((n, x) => n + ((pptCost(x.date) || {}).usd || 0), 0); return `<tr class="dd-sum"><td><b>합계 (${days.length}일)</b></td><td></td><td></td><td><b class="dd-red">${fmtNum(days.reduce((n, x) => n + (x.f.count || 0), 0))}건</b></td><td><b>${ms ? dur(ms) : "-"}</b></td><td><b>${usd ? `$${usd.toFixed(2)}` : "-"}</b></td><td class="hint" colspan="3">소요·AI 비용은 확장 v1.10.105~106 부터 기록</td></tr>`; })() : "");

    // ── RAW data ──
    const raws = [...(d.raws || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
    html += section("raws", "🧾 RAW data 파일", "PPT·RAW 작성에서 만든 'YYMMDD_차종별 온라인 동향 raw data.xlsx' 예요 (보고 날짜 최근 순).",
      ["보고 날짜", "만든·올린 일시", "파일 이름", "시트별", "크기", ""], raws, (x) => `<tr><td><b>${esc(x.date || "-")}</b></td><td>${dt(x.at)}</td><td>${esc(x.name)}${x.edited || x.uploaded ? ` <span class="badge b-daily">담당자 수정본</span>` : ""}</td><td class="hint">${esc(x.detail || "")}</td><td class="hint">${x.size ? mb(x.size) : ""}</td><td>${getBtn(x.file, x.name)}</td></tr>`, "아직 만든 RAW data 파일이 없어요.");

    // ── 일일동향 엑셀 리스트 ──
    const dts = [...(d.dts || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
    html += section("dts", "📋 일일동향 엑셀 리스트", "일일동향 엑셀 리스트에서 만든 파일과 넣은 기준 파일이에요 (보고 날짜 최근 순).",
      ["보고 날짜", "파일 이름", "더한 글", "만든·넣은 일시", ""], dts, (x) => `<tr><td><b>${esc(x.date || "-")}</b></td><td>${esc(x.name)}${x.uploaded ? ` <span class="badge b-neu">넣은 파일</span>` : x.attached ? ` <span class="badge b-neu">첨부</span>` : ""}</td><td>${x.added != null ? `<b class="dd-red">${fmtNum(x.added)}건</b>` : x.rows != null ? `${fmtNum(x.rows)}행` : "-"}</td><td>${dt(x.at)}</td><td>${getBtn(x.file, x.name)}</td></tr>`, "아직 만든 일일동향 엑셀이 없어요.");

    // ── 주간 보고서 ──
    const weeks = [...(d.weeks || [])].sort((a, b) => (b.end || "").localeCompare(a.end || "") || b.at - a.at);
    html += section("weeks", "🗓 주간 보고서", "주간 보고서에서 만든 보고서와 올린 수정본(최종본)이에요. 최종본 = 담당자 수정본 &gt; 시스템 작성본.",
      ["주", "최종본", "파일 이름", "건수", "만든·올린 일시", ""], weeks, (x) => { const f = x.final; return `<tr><td><b>${esc(x.start || "")} ~ ${esc(x.end || "")}</b></td>
        <td>${f ? `<span class="badge b-daily">담당자 수정본</span>` : x.uploaded ? `<span class="badge b-daily">올린 파일</span>` : "시스템 작성본"}</td><td>${esc(f ? f.name : x.name)}</td>
        <td><b class="dd-red">${fmtNum(f ? f.count : x.count)}건</b></td><td>${dt(f ? f.at : x.at)}</td>
        <td class="dd-acts">${f ? getBtn(f.file, f.name, "최종본 받기", "primary", x.end) + (x.uploaded ? "" : getBtn(x.file, x.name, "시스템본 받기", "ghost", x.end)) : getBtn(x.file, x.name, "받기", "primary", x.end)}</td></tr>`; }, "아직 보관된 주간 보고서가 없어요.");

    // ── 월간 실적 보고 ──
    const months = [...(d.months || [])].sort((a, b) => (b.ym || "").localeCompare(a.ym || "") || b.at - a.at);
    html += section("months", "📈 월간 실적 보고", "월간 실적 보고에서 만든 보고서와 넣은 지난 보고서예요 (보고 월 최근 순).",
      ["보고 월", "보고일", "파일 이름", "만든·넣은 일시", "소요", "AI 비용", ""], months, (x) => { const mc = moCost(x.ym); const i = months.indexOf(x); const pv = months.slice(i + 1).find((y) => moCost(y.ym)); return `<tr><td><b>${esc(x.ym || "-")}</b></td><td>${esc(x.date || "-")}</td><td>${esc(x.name)}${x.uploaded ? ` <span class="badge b-neu">넣은 파일</span>` : ""}</td><td>${dt(x.at)}</td><td>${mc && mc.ms ? dur(mc.ms) : "-"}</td>${costCell(mc, pv && moCost(pv.ym), pv ? `전월(${pv.ym})` : "")}<td>${getBtn(x.file, x.name, "받기", "primary", x.date)}</td></tr>`; }, "아직 보관된 월간 실적 보고가 없어요.",
      months.length ? (() => { const ms = months.reduce((n, x) => n + ((moCost(x.ym) || {}).ms || 0), 0), usd = months.reduce((n, x) => n + ((moCost(x.ym) || {}).usd || 0), 0); return `<tr class="dd-sum"><td><b>합계 (${months.length}개)</b></td><td></td><td></td><td class="hint">소요·AI 비용은 확장 v1.10.105~106 부터 기록</td><td><b>${ms ? dur(ms) : "-"}</b></td><td><b>${usd ? `$${usd.toFixed(2)}` : "-"}</b></td><td></td></tr>`; })() : "");

    // ── 📆 월간 AI 비용 (월간 실적 보고 기간마다) ──
    {
      const keys = [...runs.filter((e) => e.costUsd).map((e) => ymdKey(new Date(e.finishedAt))), ...logs.filter((e) => e.section === "ppt").map((e) => e.key), ...logs.filter((e) => e.section === "monthly").map((e) => `${e.key}-01`)].filter(Boolean).sort();
      const rows = [];
      if (keys.length) {
        let [y, m] = [now.getFullYear(), now.getMonth() + 1];
        if (ymdKey(now) > periodOf(y, m, d).end) [y, m] = m === 12 ? [y + 1, 1] : [y, m + 1];
        for (let i = 0; i < 36; i++) { const p = periodOf(y, m, d); if (p.end < keys[0]) break; rows.push({ p, c: costsOf(p, d) }); [y, m] = m === 1 ? [y - 1, 12] : [y, m - 1]; }
      }
      html += section("mocost", "📆 월간 AI 비용", "월간 실적 보고 기간(지난 보고일 다음 날 ~ 이번 보고일: 25일 · 주말·휴일이면 전 근무일 · 특정일 기준 요청 반영)마다 섹션별 AI 비용이에요. 전월 대비 늘면 ▲ 빨강, 줄면 ▼ 파랑.",
        ["보고 월", "기간", "① 수집", "② PPT·RAW 작성", "⑤ 월간 실적 보고", "합계"], rows, (r) => { const i = rows.indexOf(r); const pv = rows[i + 1]; const lb = pv ? `전월(${pv.p.ym})` : ""; const [yy, mm] = r.p.ym.split("-");
          return `<tr><td><b>${yy}년 ${+mm}월</b></td><td><span class="dd-nw">${r.p.start} ~ ${r.p.end}</span></td>${costCell(r.c.col, pv && pv.c.col, lb)}${costCell(r.c.ppt, pv && pv.c.ppt, lb)}${costCell(r.c.mo, pv && pv.c.mo, lb)}${costCell(r.c.total, pv && pv.c.total, lb, true)}</tr>`; }, "아직 비용 기록이 없어요.");
    }

    // ── 🛡 안전 우려 게시글 모음 (연보라색) · 확장이 계산해 올린 그대로 ──
    {
      const sd = d.safety || [];
      const total = sd.reduce((n, x) => n + x.count, 0);
      const head = total ? `<div class="dd-big">총 ${fmtNum(total)}건</div><div class="dd-acts" style="align-items:center;margin-bottom:10px"><span class="hint">${esc(sd[sd.length - 1].dayKey)} ~ ${esc(sd[0].dayKey)} · ${sd.length}일 · 하루 평균 ${(total / sd.length).toFixed(1)}건</span><button class="btn sm primary" data-safety-all>⬇ 누적 엑셀 받기 (모든 날짜 한 파일)</button></div>` : "";
      const sec = section("safety", "🛡 안전 우려 게시글 모음 (연보라색)", d.safety ? "지금까지 수집한 기록에서 결과 표에 연보라색으로 표시된 안전사고 우려 글만 모았어요. 1인용으로 수집한 날은 그날 전체 데이터 기준이에요." : "확장 프로그램 1.10.168 부터 올라와요 (설치 뒤 데일리 DB 탭을 한 번 열거나 다음 수집이 끝나면).",
        ["보고 날짜", "건수", "전일 대비", "게시글", ""], sd, (x) => { const i = sd.indexOf(x); const pv = sd[i + 1]; const df = pv ? x.count - pv.count : null;
          return `<tr><td><b class="dd-nw">${esc(x.dayKey)}(${wd(x.dayKey)})</b>${x.solo ? `<div class="hint">1인용 · 전체 데이터 기준</div>` : ""}</td><td><b class="${x.count ? "dd-red" : ""}">${x.count}건</b></td>
            <td>${df == null ? `<span class="hint">-</span>` : df === 0 ? `<span class="hint dd-nw">– 0</span>` : `<span class="${df > 0 ? "dd-up" : "dd-down"}">${df > 0 ? "▲" : "▼"} ${Math.abs(df)}건</span>`}</td>
            <td class="dd-safetxt">${esc(x.text)}</td><td>${x.count ? `<button class="btn sm primary" data-safety="${esc(x.dayKey)}">⬇ 엑셀 받기</button>` : ""}</td></tr>`; }, "아직 안전 우려 글이 없어요.");
      html += sec.replace(/(<p class="hint">[^<]*<\/p>)/, `$1${head}`);
    }

    body.innerHTML = html;
    labelCells(body);
    // 탭 옆 개수
    const cnt = { runs: runs.length, ppts: days.length, raws: raws.length, dts: dts.length, weeks: weeks.length, months: months.length, safety: (d.safety || []).reduce((n, x) => n + x.count, 0) };
    for (const b of root.querySelectorAll(".dd-tc")) b.textContent = cnt[b.dataset.c] ? fmtNum(cnt[b.dataset.c]) : "";
    spy();
  }

  // 결과 보기 · 파일 받기 · 쪽 넘기기
  body.addEventListener("click", async (e) => {
    const pg = e.target.closest("[data-p]");
    if (pg) { pages[pg.closest(".dd-pager").dataset.key] = +pg.dataset.p; draw(); return; }
    const fb = e.target.closest("[data-file]");
    if (fb) {
      const saving = SaveDir.saveStored(() => store.be.dailyDbFile(fb.dataset.file, fb.dataset.name), fb.dataset.file, fb.dataset.name, fb.dataset.folder || "");
      saving.catch(() => {});
      busy(fb, async () => {
        try {
          toast(`받음 → ${await saving}`, "ok");
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    // 수집 기록 엑셀 받기: 확장과 같은 보고서 엑셀 (파일 이름도 확장 설정 그대로)
    const xb = e.target.closest("[data-xlsx]");
    if (xb) {
      if (SaveDir.canPick() && !SaveDir.hasDir("collect")) toast("처음 한 번만: 확장 설정의 '엑셀 저장 폴더'와 같은 폴더를 골라 주세요 (다음부터는 그 파일에 바로 덮어씀)"); const ready = SaveDir.prepare("collect"); // 버튼 누른 그 순간에 폴더 허락 (처음이면 확장 '엑셀 저장 폴더'와 같은 폴더 고르기)
      busy(xb, async () => {
        try {
          await ready;
          toast(`엑셀 → ${await downloadRunXlsx(store.be, xb.dataset.xlsx, data.cal || {})}`, "ok");
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    // 안전 우려: 날짜 하나 · 누적(모든 날짜 한 파일 + '일별 건수' 시트) — 확장과 같은 양식
    const sb = e.target.closest("[data-safety],[data-safety-all]");
    if (sb) {
      busy(sb, async () => {
        try {
          const one = sb.dataset.safety;
          const [X, r] = await Promise.all([loadXlsx(), store.be.dailyDbSafety(one || "")]);
          if (one) { const dd = r.days[0]; if (!dd) throw new Error("그날 기록을 찾지 못했어요"); saveBytes(X.build(toRows(dd.rows)), `${one.slice(2).replace(/-/g, "")}_안전 우려 이슈 관련.xlsx`); return; }
          const all = [...r.days].sort((a, b) => (a.dayKey < b.dayKey ? -1 : 1));
          const days = all.filter((x) => x.rows.length);
          if (!days.length) throw new Error("안전 우려 글이 없어요");
          const rows = toRows(days.flatMap((x) => x.rows));
          const avg = (rows.length / all.length).toFixed(1);
          const daily = [
            [{ v: "안전 우려 이슈 관련 일별 건수", s: "header" }, { v: "", s: "header" }, { v: "", s: "header" }, { v: "", s: "header" }, { v: "", s: "header" }],
            [{ v: `총 ${rows.length}건 · ${all[0].dayKey} ~ ${all[all.length - 1].dayKey} · ${all.length}일 · 하루 평균 ${avg}건`, s: "text" }],
            [],
            ["보고 날짜", "요일", "건수", "전일 대비", "게시글"].map((v) => ({ v, s: "header" })),
            ...all.map((x, i) => { const pv = all[i - 1]; const df = pv ? x.rows.length - pv.rows.length : null;
              return [{ v: x.dayKey }, { v: wd(x.dayKey) }, { v: x.rows.length }, { v: df === null ? "-" : df === 0 ? "– 0" : `${df > 0 ? "▲" : "▼"} ${Math.abs(df)}` }, { v: x.rows.map((y) => `${y.car} ${y.summary}`).join(" · "), s: "text" }]; }),
            [{ v: "합계", s: "header" }, { v: "", s: "header" }, { v: rows.length, s: "header" }, { v: `하루 평균 ${avg}`, s: "header" }, { v: "", s: "header" }],
          ];
          const last = days[days.length - 1];
          saveBytes(X.build(rows, { extraSheets: [{ name: "일별 건수", cols: [14, 7, 8, 12, 110], merges: ["A1:E1", "A2:E2"], rows: daily }] }), `${last.dayKey.slice(2).replace(/-/g, "")}_안전 우려 이슈 관련.xlsx`);
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    const rb = e.target.closest("[data-run]");
    if (rb) {
      let r;
      await busy(rb, async () => { try { r = await store.be.dailyDbRun(rb.dataset.run); } catch (err) { toast(err.message, "err"); } });
      if (!r) return;
      {
        const rows = [...r.rows].sort((a, b) => (b.report - a.report) || (b.date || 0) - (a.date || 0));
        const shown = modal(`수집 결과 · ${dt(r.finishedAt).replace(/<[^>]+>/g, "")} · ${fmtNum(rows.length)}건 (보고 필요 ${fmtNum(r.report)}건)`,
          `<p class="hint">수집 기간 ${r.range ? `${dt(r.range.start)} ~ ${dt(r.range.end)}` : "-"}${r.base ? ` · 합본(${esc(r.base)})` : ""}</p>
          <div style="max-height:62vh;overflow-y:auto;overflow-x:hidden"><table class="tbl dd-tbl"><thead><tr><th>보고</th><th>구분</th><th>차종</th><th>동호회·커뮤니티</th><th>게시일</th><th>요약</th><th>조회</th><th>댓글</th></tr></thead><tbody>
          ${rows.map((x) => `<tr${isSafetyRow(x) ? ` class="dd-safe" title="안전 우려 글"` : ""}><td>${x.report ? `<span class="badge b-daily">보고</span>` : ""}</td><td>${esc(x.category)}</td><td><b>${esc(x.car)}</b></td><td>${esc(x.community)}</td><td class="hint">${x.date ? dt(x.date) : "-"}</td>
            <td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.summary || x.title)}</a></td><td>${x.views != null ? fmtNum(x.views) : "-"}</td><td>${x.ccount != null ? fmtNum(x.ccount) : "-"}</td></tr>`).join("")}
          </tbody></table></div>`, { ok: "닫기", cancel: null, wide: true });
        const m = [...document.querySelectorAll(".modal-back .modal")].pop();
        if (m) { m.style.maxWidth = "1240px"; m.style.width = "calc(100vw - 24px)"; labelCells(m); }
        await shown;
      }
    }
  });

  await load();
  return { cleanup: () => removeEventListener("scroll", onScroll) };
}
