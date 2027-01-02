// 온라인 오전 일일동향 · 월간 실적 보고 (담당자 요청 2027-01-02: 확장 '월간 실적 보고' 화면을 웹으로)
//  확장 ppt/monthly.js 규칙 그대로:
//   보고일 = 매월 25일(주말·휴일이면 바로 전 근무일) · 특정일 기준 요청(moDateOverride)이 있으면 그 날 · 기간 = 지난 보고일 다음 날 ~ 보고일
//   보고 월 = 보고일이 지났어도 그 달 보고서를 안 만들었으면 그 달(D+N), 만들었으면 다음 달
//   틀 = 그 전 달 보고서(보관함) · 집계 = 보고일까지의 일일동향 엑셀에서 '보고된 날' 기준 (지난 보고일 엑셀에 이미 있던 글은 지난달분)
//   차량 화재/급발진 = 엑셀 '내용'의 본문 요약(댓글 반응 빼고)에 화재·급발진(또는 불난 흔적)이 있는 글
//  1페이지 숫자·개요·주요 이슈·번외 보고는 확장에서 써 둔 그 달 초안(moDraft) 그대로 보여 줌 (여기서 고친 값은 저장 안 됨)
//  만들기는 업무를 웹으로 옮길 때 붙임 (두 곳에서 따로 만들면 최종본이 갈라짐)
import { esc, toast, busy, fmtNum } from "../ui.js";
import * as SaveDir from "../daily/savedir.js";
import { pad, cachedIndex, cachedFile } from "../daily/common.js";

const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ymKey = (y, m) => `${y}-${pad(m)}`;
const prevYm = (y, m) => (m === 1 ? [y - 1, 12] : [y, m - 1]);
const nextYm = (y, m) => (m === 12 ? [y + 1, 1] : [y, m + 1]);
const dow = (d) => "일월화수목금토"[d.getDay()];
const fmt = (d) => `${dk(d)}(${dow(d)})`;
const serialOf = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const holidayMap = (text) => { const out = new Map(); for (const line of String(text || "").split("\n")) { const m = line.trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s*(.*)$/); if (m) out.set(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, m[4] || "휴일"); } return out; };
const fixName = (n) => String(n || "").normalize("NFC").replace(/^(\d{6,8}_\d{1,2}월) \d{1,2}월(?=[_ ])/, "$1");
const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };
const unpack = (v) => {
  if (Array.isArray(v)) return v.map(unpack);
  if (v && typeof v === "object") { if ("$u8" in v || "$blob" in v) return null; if ("$date" in v) return new Date(v.$date); const o = {}; for (const k of Object.keys(v)) o[k] = unpack(v[k]); return o; }
  return v;
};
// 확장 monthly.js 화재·급발진 규칙 그대로
const FIRE_RE = /화재|발화|(?<!충)전소|불이\s?(났|나|붙)|불\s?붙|차량\s?불|급발진/;
const fireBody = (r) => String(r.content || "").split(/댓글\s*반응/)[0].replace(/\s+/g, " ").trim();
const FIRE_SIGN_RE = /합선|녹아|녹고|녹았|녹은|그을|탄\s?냄새|타는\s?냄새|탄내|스파크|불꽃|(?<!(배기|머플러|흰|하얀|매)\s?)연기\s?(가\s?)?(발생|나|피어)/;
const isFireRow = (r) => FIRE_RE.test(fireBody(r)) || (FIRE_SIGN_RE.test(fireBody(r)) && !/냉각수|수증기|부동액|스팀|김이\s?(나|모락)/.test(fireBody(r)));
function catLabel(labels, kind) {
  const k = String(kind || "").trim();
  for (const [kr, lr] of [[/품질/, /품질/], [/결품/, /결품/], [/응대|서비스/, /서비스|응대/], [/^제도/, /^제도/]]) if (kr.test(k)) return labels.find((l) => lr.test(l)) || k;
  return labels.find((l) => l === k) || k;
}
function chanLabel(labels, media) {
  const m = String(media || "").trim();
  if (/동호회/.test(m)) return labels.find((l) => /동호회/.test(l)) || m;
  if (/커뮤니티/.test(m)) return labels.find((l) => /커뮤니티/.test(l)) || m;
  return labels.find((l) => l === m) || m;
}
const NUMS = [["online", "온라인 상시 모니터링 (건)"], ["fire", "차량 화재 / 급발진 (건)"], ["collect", "모니터링 시스템 수집 (건)"], ["cafes", "모니터링 동호회 (개)"], ["youtube", "유튜브 채널 (건)"], ["extraCount", "번외 추가 요청 보고 (회)"]];
let toolsReady = null;
const loadTools = () => toolsReady || (toolsReady = (async () => {
  for (const src of ["/js/daily/zip.js", "/js/daily/dtrendxlsx.js", "/js/daily/monthlypptx.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
})());

export async function render(root, store) {
  root.innerHTML = `<div id="moBody"><div class="card"><p class="hint">월간 실적 자료를 읽는 중…</p></div></div>`;
  const body = root.querySelector("#moBody");
  let idx = null, y = 0, m = 0, st = null, draft = null, tpl = null, msg = "", loading = true;
  const files = new Map();
  const bytesOf = async (path, name) => { if (!files.has(path)) files.set(path, new Uint8Array(await (await cachedFile(store.be, path, name)).arrayBuffer())); return files.get(path); };

  const hol = () => holidayMap((idx.cal || {}).holidays);
  const dayOff = (d) => hol().has(dk(d)) || !String((idx.cal || {}).workdays || "1,2,3,4,5").split(",").map(Number).includes(d.getDay());
  const reportDate = (yy, mm) => { const d = new Date(yy, mm - 1, 25); for (let i = 0; i < 15 && dayOff(d); i++) d.setDate(d.getDate() - 1); return d; };
  const effDate = (yy, mm) => { const ov = (idx.moOverride || {})[ymKey(yy, mm)]; return ov && /^\d{4}-\d{2}-\d{2}$/.test(ov) ? new Date(`${ov}T00:00`) : reportDate(yy, mm); };
  const months = () => (idx.months || []).map((h) => ({ ...h, name: fixName(h.name) })).sort((a, b) => (b.ym || "").localeCompare(a.ym || "") || b.at - a.at);
  const done = (yy, mm) => months().some((h) => h.ym === ymKey(yy, mm));
  function upcoming() {
    const now = new Date();
    let [yy, mm] = prevYm(now.getFullYear(), now.getMonth() + 1);
    for (let i = 0; i < 3; i++) { if (dk(now) <= dk(effDate(yy, mm)) || !done(yy, mm)) return [yy, mm]; [yy, mm] = nextYm(yy, mm); }
    return [yy, mm];
  }
  const period = () => { const [py, pm] = prevYm(y, m); const pe = effDate(py, pm); return { start: new Date(pe.getFullYear(), pe.getMonth(), pe.getDate() + 1), end: effDate(y, m) }; };
  const nextWorkSerial = (serial) => { const d = new Date(Date.UTC(1899, 11, 30) + serial * 86400000); const x = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); for (let i = 0; i < 15 && dayOff(x); i++) x.setDate(x.getDate() + 1); return serialOf(x); };
  // 확장 excelFor · excelOn: 보고일까지의 가장 최근 일일동향 엑셀 / 그날 엑셀
  const dts = () => (idx.dts || []).filter((h) => h.file && h.date);
  const excelFor = (d) => dts().filter((h) => h.date <= dk(d)).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)[0] || null;
  const excelOn = (d) => dts().filter((h) => h.date === dk(d)).sort((a, b) => b.at - a.at)[0] || null;

  async function compute() {
    loading = true; st = null; draft = null; tpl = null; msg = ""; draw();
    const ym = ymKey(y, m);
    const { start, end } = period();
    try {
      await loadTools();
      draft = await store.be.dailyDbFile(`idb/moDraft:${ym}.json`, `moDraft-${ym}.json`).then((b) => b.text()).then((t) => unpack(JSON.parse(t))).catch(() => null);
      const te = months().find((h) => h.ym && h.ym < ym && h.file);
      if (te) tpl = { entry: te, info: await window.MonthlyPptx.read(await bytesOf(te.file, te.name)), labels: await window.MonthlyPptx.labels(await bytesOf(te.file, te.name)) };
      const xl = excelFor(end);
      if (!tpl) msg = "지난달 월간 실적 보고 PPT 가 보관함에 없어요 (확장에서 넣어 두면 올라와요)";
      else if (!xl) msg = "이 기간의 일일동향 엑셀이 보관돼 있지 않아요";
      else {
        const DT = window.DailyTrend;
        const rows = await DT.readRows(await bytesOf(xl.file, xl.name));
        const a = serialOf(start), b = serialOf(end);
        const prevDay = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);
        const px = excelOn(prevDay);
        const prevKeys = px && px.name !== xl.name ? new Set((await DT.readRows(await bytesOf(px.file, px.name))).map((r) => DT.urlKey(r.url)).filter(Boolean)) : null;
        const capEnd = !xl.date || xl.date > dk(end);
        const sel = rows.filter((r) => { const rd = nextWorkSerial(r.serial); if (capEnd && rd > b) return false; const k = DT.urlKey(r.url); if (prevKeys && k) return !prevKeys.has(k); return rd >= a && rd <= b; });
        const prev = tpl.info.prev, labels = tpl.labels;
        const cnt = new Map(); for (const r of sel) cnt.set(r.code, (cnt.get(r.code) || 0) + 1);
        const prevCar = new Map(prev.cars.map((c) => [c.code, c.count]));
        const cars = [...new Set([...cnt.keys(), ...prevCar.keys()])].map((code) => ({ code, cur: cnt.get(code) || 0, prev: prevCar.get(code) || 0 })).filter((c) => c.cur || c.prev).sort((p, q) => q.cur - p.cur || q.prev - p.prev || p.code.localeCompare(q.code));
        const by = (f) => { const mp = new Map(); for (const r of sel) { const l = f(r); mp.set(l, (mp.get(l) || 0) + 1); } return mp; };
        const catCnt = by((r) => catLabel(labels.cats, r.kind)), chanCnt = by((r) => chanLabel(labels.chans, r.media));
        const prevOf = (list, name) => (list.find((x) => x.name === name) || { count: 0 }).count;
        const cats = labels.cats.map((name) => ({ name, cur: catCnt.get(name) || 0, prev: prevOf(prev.cats, name) }));
        const chans = labels.chans.map((name) => ({ name, cur: chanCnt.get(name) || 0, prev: prevOf(prev.chans, name) }));
        st = { total: sel.length, cars, cats, chans, fires: sel.filter(isFireRow), lost: sel.length - cats.reduce((s, c) => s + c.cur, 0), xl, basis: prevKeys ? `지난 보고일(${dk(prevDay)}) 일일동향 엑셀 이후 새로 실린 글` : "게시일 다음 근무일(보고된 날) 기준" };
      }
    } catch (e) { msg = `읽지 못했어요: ${e.message}`; }
    loading = false; draw();
  }

  // 확장 renderPreview · renderPreview2 그대로 (1페이지·2페이지 미리보기)
  function pv1() {
    const { start, end } = period();
    const prev = (tpl && tpl.info.s1) || {}, notes = prev.notes || {}, d = draft || {};
    const pm = prevYm(y, m)[1], yy = String(y).slice(2), md = (x) => `${x.getMonth() + 1}/${x.getDate()}`;
    const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);
    const v = (k) => { const x = d[k]; if (x != null && x !== "") return String(x); if (st && k === "online") return String(st.total); if (st && k === "fire") return String(st.fires.length); return ""; };
    const num = (k, unit) => (v(k) === "" ? `<span class="pv-empty">?</span> ${unit}` : `${Number(String(v(k)).replace(/,/g, "")).toLocaleString()} ${unit}`);
    const pnum = (k, unit) => (prev[k] != null ? `${Number(prev[k]).toLocaleString()} ${unit}` : "-");
    const list = (arr, plain) => (arr.length ? arr.map((t) => `<div class="${plain ? "plain" : ""}">${esc(t)}</div>`).join("") : `<div class="plain">-</div>`);
    const ov = lines(d.ov1), issues = lines(d.issues);
    const ex = (d.extras || (prev.extras || [])).filter((x) => (x.title || "").trim()).map((x) => `${x.title.trim()}${(x.date || "").trim() ? ` (${x.date.trim()})` : ""}`);
    const fireL = lines(d.fireNotes);
    const cafesNote = (notes.cafes && notes.cafes[0] ? notes.cafes[0] : "").replace(/\d{2}(?=\s*년)/, yy).replace(/\d{1,2}(?=\s*월)/, String(m)).replace(/\d+(?=\s*개)/, v("cafes") || "$&");
    return `<div class="pv-title">■ ‘${yy}.${m}월 온라인 여론 동향 정리 <small>(‘${String(start.getFullYear()).slice(2)}.${md(start)} ~ ‘${yy}.${md(end)})</small></div>
      <div class="pv-row"><div class="pv-lab">개요</div><div class="pv-ov">${ov.length ? ov.map((t) => `<div>○ ${esc(t)}</div>`).join("") : '<span class="pv-empty">④ 에서 개요를 써 주세요</span>'}</div></div>
      <table class="pv-t"><colgroup><col style="width:24%"><col style="width:15%"><col style="width:15%"><col></colgroup>
        <tr><th>항 목</th><th>${y}년 ${m}월</th><th>${pm}월</th><th>내 용</th></tr>
        <tr><td>온라인 상시 모니터링 (오전)</td><td class="cur">${num("online", "건")}</td><td class="prv">${pnum("online", "건")}</td><td class="txt">${issues.length ? list(issues) : '<div class="plain pv-empty">④ 주요 이슈</div>'}</td></tr>
        <tr><td>차량 화재 / 급발진</td><td class="cur">${num("fire", "건")}</td><td class="prv">${pnum("fire", "건")}</td><td class="txt">${list(fireL)}</td></tr>
        <tr><td>모니터링 시스템 수집</td><td class="cur">${num("collect", "건")}</td><td class="prv">${pnum("collect", "건")}</td><td class="txt">${list(notes.collect || [], true)}</td></tr>
        <tr><td>모니터링 동호회</td><td class="cur">${num("cafes", "개")}</td><td class="prv">${pnum("cafes", "개")}</td><td class="txt">${cafesNote ? list([cafesNote]) : list([])}</td></tr>
        <tr><td>유튜브 채널</td><td class="cur">${num("youtube", "건")}</td><td class="prv">${pnum("youtube", "건")}</td><td class="txt">${list(notes.youtube || [])}</td></tr>
        <tr><td>번외 추가 요청 보고</td><td class="cur">${num("extraCount", "회")}</td><td class="prv">${pnum("extraCount", "회")}</td><td class="txt">${list(ex)}</td></tr>
      </table>`;
  }
  function pv2() {
    if (!st) return `<p class="pv-empty" style="padding:20px 0">집계가 끝나면 나와요</p>`;
    const { start, end } = period();
    const pm = prevYm(y, m)[1], yy = String(y).slice(2), md = (x) => `${x.getMonth() + 1}/${x.getDate()}`;
    const pct = (n, t, dg = 2) => `${(t ? (n / t) * 100 : 0).toFixed(dg)}%`;
    const ov = String((draft || {}).ov2 || "").split("\n").map((x) => x.trim()).filter(Boolean).join(" ");
    const tbl = (cap, head, list, dg, top) => {
      const prevT = list.reduce((a, c) => a + c.prev, 0), n5 = Math.min(5, list.length);
      return `<div class="pv2-cap">${cap}</div><table class="pv-t s"><tr><th>${head}</th><th>${m}월</th><th>비율</th><th>${pm}월</th></tr>${list.map((c, i) => `<tr class="${top && i < n5 ? `t5${i === 0 ? " t5-first" : ""}${i === n5 - 1 ? " t5-last" : ""}` : ""}"><td>${esc(c.code || c.name)}</td><td>${c.cur}</td><td class="r">${pct(c.cur, st.total, dg)}</td><td>${c.prev}</td></tr>`).join("")}<tr class="sum"><td>합계</td><td>${st.total}</td><td>${pct(st.total, st.total, dg)}</td><td>${prevT}</td></tr></table>`;
    };
    return `<div class="pv-title">■ ‘${yy}.${m}월 온라인 여론 동향 정리 <small>(‘${String(start.getFullYear()).slice(2)}.${md(start)} ~ ‘${yy}.${md(end)})</small></div>
      <div class="pv-row"><div class="pv-lab">개요</div><div class="pv-ov">${ov ? `○ ${esc(ov)}` : '<span class="pv-empty">④ 에서 2페이지 개요를 써 주세요</span>'}</div></div>
      <div class="pv2-body"><div>${tbl("이슈 보고 內 차종 별 비율", "차종", st.cars, 2, true)}</div><div>${tbl("이슈 보고 內 카테고리 비율", "이슈 항목", st.cats, 2, false)}<div style="height:6px"></div>${tbl("이슈 보고 內 채널 별 비율", "채널", st.chans, 0, false)}</div></div>`;
  }
  const pvBox = (n, sub, html) => `<div class="pv-wrap"><div class="pv-cap">📄 ${n}페이지 미리보기<span>${sub}</span></div><div class="pv-slide">${html}</div></div>`;

  function draw() {
    const { start, end } = period();
    const diff = Math.round((new Date(end.getFullYear(), end.getMonth(), end.getDate()) - new Date(new Date().toDateString())) / 86400000);
    const isDone = done(y, m);
    const dlab = diff === 0 ? "D-Day" : diff > 0 ? `D-${diff}` : `D+${-diff}`;
    const late = diff < 0 && !isDone;
    const s1 = (tpl && tpl.info.s1) || {};
    const d = draft || {};
    const pct = (n, t, dg = 2) => `${(t ? (n / t) * 100 : 0).toFixed(dg)}%`;
    const tbl = (head, list, dg, top) => { const pt = list.reduce((s, c) => s + c.prev, 0); return `<table class="tbl mo-t"><thead><tr><th>${head}</th><th>${m}월</th><th>비율</th><th>${prevYm(y, m)[1]}월</th></tr></thead><tbody>${list.map((c, i) => `<tr class="${top && i < 5 ? "mo-top5" : ""}"><td>${esc(c.code || c.name)}</td><td>${fmtNum(c.cur)}</td><td>${pct(c.cur, st.total, dg)}</td><td>${fmtNum(c.prev)}</td></tr>`).join("")}<tr class="mo-sum"><td>이슈 보고 건수 합계</td><td>${fmtNum(st.total)}</td><td>${pct(st.total, st.total, dg)}</td><td>${fmtNum(pt)}</td></tr></tbody></table>`; };
    const val = (k) => { const v = d[k]; if (v != null && v !== "") return v; if (st && k === "online") return String(st.total); if (st && k === "fire") return String(st.fires.length); return ""; };
    const isAuto = (k) => (k === "online" && d.onlineAuto !== false && st) || (k === "fire" && d.fireAuto !== false && st) || (k === "collect" && d.collectAuto !== false && d.collect) || (k === "youtube" && d.ytAuto !== false && d.youtube);
    const lines = (t) => String(t || "").split("\n").map((s) => s.trim()).filter(Boolean);
    const hist = months();
    body.innerHTML = `
      <div class="page-head"><div><h1><span class="wk-ico">📈</span>월간 실적 보고</h1>
        <p>지난달 보고서를 틀로, 보고일까지의 일일동향 엑셀에서 차종·카테고리·채널을 집계해요. 확장 프로그램과 같은 규칙이에요.</p></div></div>
      <div class="card cl-note">🧩 지금은 <b>일일동향 확장 프로그램</b>이 만든 자료를 그대로 보여 줘요. 숫자·개요·주요 이슈는 확장에서 써 둔 이 달 초안이고, 여기서는 고칠 수 없어요. 만들기는 업무를 웹으로 옮길 때 열려요 (두 곳에서 따로 만들면 최종본이 갈라져서).</div>
      <div class="pr-top">
        <div class="card"><h3>① 보고 월 · 보고일</h3>
          <div class="wk-when"><input type="month" class="input" id="moMonth" value="${ymKey(y, m)}"><button class="btn sm" id="moPrev">◀ 지난달</button><button class="btn sm" id="moNext">다음 달 ▶</button><button class="btn sm ghost" id="moNow">📍 지금 보고 월</button></div>
          <p style="margin:10px 0 4px">보고일 <span class="mo-rdate${late ? " late" : ""}">${fmt(end)} ${dlab}</span>${(idx.moOverride || {})[ymKey(y, m)] ? ` <span class="hint">(특정일 기준 요청)</span>` : ""}${isDone ? ` <span class="badge b-daily">작성함</span>` : ""}</p>
          <p class="hint">기간 ${fmt(start)} ~ ${fmt(end)} · 매월 25일(주말·휴일이면 바로 전 근무일)</p></div>
        <div class="card"><h3>틀 · 집계 자료</h3><p class="hint" style="margin-top:8px;line-height:1.7">
          ${tpl ? `📎 틀: <b>${esc(tpl.entry.name)}</b>${tpl.info.period ? ` (${esc(tpl.info.period)})` : ""}` : loading ? "읽는 중…" : "📎 틀: 없음"}<br>
          ${st ? `📊 일일동향 엑셀: <b>${esc(st.xl.name)}</b><br>✅ 게시글 ${fmtNum(st.total)}건 집계 (${esc(st.basis)}) · 차량 화재/급발진 ${st.fires.length}건${st.lost ? ` · ⚠ 카테고리 표에 없는 불만구분 ${st.lost}건` : ""}` : ""}
          ${msg ? `<span class="mo-err">${esc(msg)}</span>` : ""}</p></div>
      </div>
      <div class="card"><h3>② 1페이지 숫자 · 번외 추가 요청 보고 <span class="sub">${draft ? "확장 초안" : "초안 없음 · 집계 값만"}</span></h3><div class="mo-split"><div>${pvBox(1, "입력한 값이 들어가는 자리", pv1())}</div><div>
        <div class="mo-nums">${NUMS.map(([k, label]) => `<div class="mo-num"><div class="k">${label}</div><div class="v${isAuto(k) ? " auto" : ""}">${esc(val(k) !== "" ? fmtNum(Number(String(val(k)).replace(/,/g, "")) || 0) : "-")}</div><div class="p">${s1[k] != null ? `지난달 ${fmtNum(s1[k])}` : ""}</div></div>`).join("")}</div>
        <div class="mo-2col">
          <div><div class="mo-lab">차량 화재 / 급발진 내용</div>${lines(d.fireNotes).length ? `<ul class="mo-ul">${lines(d.fireNotes).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : st && st.fires.length ? `<ul class="mo-ul">${st.fires.map((r) => `<li>${esc(r.code)} ${esc(fireBody(r).slice(0, 60))}</li>`).join("")}</ul>` : `<p class="hint">없음</p>`}</div>
          <div><div class="mo-lab">번외 추가 요청 보고</div>${(d.extras || s1.extras || []).length ? `<ul class="mo-ul">${(d.extras || s1.extras).map((x) => `<li>${esc(x.title)}${x.date ? ` (${esc(x.date)})` : ""}${x.count !== undefined && x.count !== "" ? ` · <b>${esc(String(x.count))}</b>회` : ""}</li>`).join("")}</ul>` : `<p class="hint">없음</p>`}</div>
        </div></div></div></div>
      <div class="card"><h3>③ 2페이지 표 · 차종 / 카테고리 / 채널</h3><div class="mo-split r"><div>
        ${st ? `<div class="mo-tbls"><div><div class="mo-lab">이슈 보고 內 차종 별 비율 (TOP5 파란 점선)</div>${tbl("차종", st.cars, 2, true)}</div><div><div class="mo-lab">이슈 보고 內 카테고리 비율</div>${tbl("이슈 항목", st.cats, 2, false)}<div class="mo-lab" style="margin-top:12px">이슈 보고 內 채널 별 비율</div>${tbl("채널", st.chans, 0, false)}</div></div>` : `<p class="hint">${loading ? "집계하는 중…" : "집계할 자료가 없어요"}</p>`}</div><div>${pvBox(2, "집계 결과와 ④의 2페이지 개요가 들어가는 자리", pv2())}</div></div></div>
      <div class="card"><h3>④ 개요 · 주요 이슈 <span class="sub">${d.aiOut ? "AI 초안 있음" : ""}</span></h3>
        <div class="mo-lab">1페이지 개요</div>${lines(d.ov1).length ? lines(d.ov1).map((s) => `<p class="mo-ov">○ ${esc(s)}</p>`).join("") : `<p class="hint">아직 안 썼어요</p>`}
        <div class="mo-lab">2페이지 개요</div>${lines(d.ov2).length ? `<p class="mo-ov">○ ${esc(lines(d.ov2).join(" "))}</p>` : `<p class="hint">아직 안 썼어요</p>`}
        <div class="mo-lab">주요 이슈 (온라인 상시 모니터링 내용)</div>${lines(d.issues).length ? `<ul class="mo-ul">${lines(d.issues).map((s) => `<li>${esc(s.replace(/^[-·•]\s*/, ""))}</li>`).join("")}</ul>` : `<p class="hint">아직 안 썼어요</p>`}</div>
      <div class="card"><h3>⑤ 월간 실적 보고 만들기</h3><p class="hint" style="margin-top:8px">지난달 보고서의 서체·칸·점선을 그대로 두고 글자만 바꿔요.</p>
        <button class="btn primary" disabled title="업무를 웹으로 옮길 때 열려요">📄 월간 실적 보고 만들기 (전환 후)</button></div>
      <div class="card"><h3>월간 실적 보고 보관함 (월간 DB) <span class="sub">${fmtNum(hist.length)}개</span></h3>
        ${hist.length ? `<div class="dd-wrap"><table class="tbl dd-tbl"><thead><tr><th>보고 월</th><th>보고일</th><th>파일 이름</th><th>넣은 방법</th><th>만든 일시</th><th></th></tr></thead><tbody>${hist.map((h) => `<tr><td>${esc(h.ym || "-")}</td><td>${esc(h.date || "-")}</td><td>${esc(h.name)}</td><td>${h.uploaded ? `<span class="badge b-neu">직접 넣음</span>` : `<span class="badge b-daily">시스템 작성</span>`}</td><td>${dtm(h.at)}</td><td>${h.file ? `<button class="btn sm" data-folder="${esc(String(h.date || "").replace(/-/g, ""))}" data-file="${esc(h.file)}" data-name="${esc(h.name)}">⬇ 받기</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="hint">아직 보관된 월간 보고서가 없어요.</p>`}</div>`;
  }

  const go = (yy, mm) => { y = yy; m = mm; compute(); };
  body.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#moPrev")) return go(...prevYm(y, m));
    if (t.closest("#moNext")) return go(...nextYm(y, m));
    if (t.closest("#moNow")) return go(...upcoming());
    const g = t.closest("[data-file]");
    if (g) { const saving = SaveDir.saveStored(() => cachedFile(store.be, g.dataset.file, g.dataset.name), g.dataset.file, g.dataset.name, g.dataset.folder || ""); saving.catch(() => {}); busy(g, async () => { try { toast(`받음 → ${await saving}`, "ok"); } catch (err) { toast(err.message, "err"); } }); }
  });
  body.addEventListener("change", (e) => { if (e.target.id === "moMonth") { const v = e.target.value.match(/^(\d{4})-(\d{2})$/); if (v) go(+v[1], +v[2]); } });
  try {
    idx = await cachedIndex(store.be, (v) => { idx = v; });
    [y, m] = upcoming();
    await compute();
  } catch (e) { body.innerHTML = `<div class="card"><p class="hint">읽지 못했어요: ${esc(e.message)}</p></div>`; }
  return { cleanup: () => {} };
}
