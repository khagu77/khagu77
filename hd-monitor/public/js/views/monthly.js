// 온라인 오전 일일동향 · 월간 실적 보고 (담당자 요청 2027-01-02: 확장 '월간 실적 보고' 화면을 웹으로)
//  확장 ppt/monthly.js 규칙 그대로:
//   보고일 = 매월 25일(주말·휴일이면 바로 전 근무일) · 특정일 기준 요청(moDateOverride)이 있으면 그 날 · 기간 = 지난 보고일 다음 날 ~ 보고일
//   보고 월 = 보고일이 지났어도 그 달 보고서를 안 만들었으면 그 달(D+N), 만들었으면 다음 달
//   틀 = 그 전 달 보고서(보관함) · 집계 = 보고일까지의 일일동향 엑셀에서 '보고된 날' 기준 (지난 보고일 엑셀에 이미 있던 글은 지난달분)
//   차량 화재/급발진 = 엑셀 '내용'의 본문 요약(댓글 반응 빼고)에 화재·급발진(또는 불난 흔적)이 있는 글
//  1페이지 숫자·개요·주요 이슈는 확장에서 써 둔 그 달 초안(moDraft)에서 시작 · 여기서 고친 값은 ⑤ 만들기 때 수집 PC 로 보냄
//  만들기는 수집 PC 확장(1.10.202~)이 함 (웹에서 고친 값 → 초안 → 원하면 AI 개요·사이트 수치 → PPT 저장) · 진행은 실시간 (담당자 요청 2027-01-02)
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
// 번외 보고 건수 자동 규칙 (확장 monthly.js AUTO_COUNT_RULES 그대로): 기간 안 근무일 수 · 주 수
const AUTO_COUNT_RULES = [
  { re: /주간\s*품질\s*모니터링/, label: "주 수 (주간 보고)", f: (w) => w.weeks },
  { re: /raw\s*data.*일일\s*보고|전차종.*raw/i, label: "근무일 수", f: (w) => w.days },
  { re: /블루\s*핸즈.*주간\s*모니터링|정비\s*예약.*주간/, label: "주 수", f: (w) => w.weeks },
  { re: /LX3.*시트.*(사고|일일\s*동향)|북미\s*시트/, label: "근무일 수", f: (w) => w.days },
  { re: /일일동향\s*엑셀화|엑셀화.*일일\s*전달/, label: "근무일 수", f: (w) => w.days },
  { re: /GV90.*전\s*채널.*(일일\s*)?모니터링/i, label: "근무일 수 (11/10 시작)", since: "2026-11-10", f: (w) => w.days, addTitle: "‘GV90’ 관련 전 채널 일일 모니터링", addDate: "11/10~" },
];
const autoRuleOf = (title) => AUTO_COUNT_RULES.find((r) => r.re.test(String(title || "")));
let toolsReady = null;
const loadTools = () => toolsReady || (toolsReady = (async () => {
  for (const src of ["/js/daily/zip.js", "/js/daily/dtrendxlsx.js", "/js/daily/monthlypptx.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
})());

export async function render(root, store) {
  root.innerHTML = `<div id="moBody"><div class="card"><p class="hint">월간 실적 자료를 읽는 중…</p></div></div>`;
  const body = root.querySelector("#moBody");
  let idx = null, y = 0, m = 0, st = null, draft = null, tpl = null, msg = "", loading = true;
  let edit = {}; // 웹에서 고친 칸 (보고 월이 바뀌면 비움)
  const ed = store.isEditor();
  const job = { on: false, live: null, wait: null, t: 0, gone: false };
  try { const w = JSON.parse(sessionStorage.getItem("moWait") || "null"); if (w && Date.now() - w.at < 3600e3) job.wait = w; } catch { /* 없음 */ }
  function jobHtml() {
    const l = job.live;
    if (!job.on && !job.wait) return "";
    return job.on ? `<div class="cl-livebar" style="margin-top:10px"><div class="cl-prog ind"><i style="width:100%"></i></div><span class="cl-spin"></span><b>월간 실적 보고 작성 중</b> · ${esc((l && l.msg) || "준비 중")}${ed ? ` <button class="btn sm ghost danger" id="moStop">■ 중지</button>` : ""}</div>`
      : `<div class="cl-livebar wait" style="margin-top:10px"><span class="cl-spin"></span><b>만들기 요청을 보냈어요</b> · 수집 PC 가 곧 시작해요</div>`;
  }
  const jobDraw = () => { const el = body.querySelector("#moJob"); if (el) el.innerHTML = jobHtml(); const b = body.querySelector("#moBuild"); if (b) b.disabled = !tpl || !!job.wait || job.on; };
  async function jobPoll() {
    clearTimeout(job.t);
    if (job.gone) return;
    const [stt, lr] = await Promise.all([store.be.dailyCollect({ op: "status" }).catch(() => null), store.be.dailyCollect({ op: "liveRun" }).then((r) => r.run).catch(() => null)]);
    job.live = lr && lr.kind === "monthly" ? lr : null;
    job.on = !!(job.live && job.live.running && Date.now() - job.live.at < 120e3);
    if (job.wait && stt && stt.last && stt.last.id === job.wait.id && stt.last.final) {
      toast(`수집 PC: ${stt.last.result || "끝"}`, /못 함|못함/.test(stt.last.result || "") ? "err" : "ok");
      job.wait = null; sessionStorage.removeItem("moWait"); edit = {};
      const reload = async () => { if (job.gone) return; try { idx = await cachedIndex(store.be, (v) => { idx = v; }); files.clear(); await compute(); } catch { /* 다음에 */ } };
      setTimeout(reload, 20e3); setTimeout(reload, 80e3); // 새 보고서·초안이 보관함에 올라오는 데 1분쯤
    } else if (job.wait && Date.now() - job.wait.at > 3600e3) { job.wait = null; sessionStorage.removeItem("moWait"); }
    jobDraw();
    if (job.on || job.wait) job.t = setTimeout(jobPoll, job.on ? 5000 : 3000);
  }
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
  // 만들 파일 이름 (확장 monthly.js fileName 그대로): 틀 이름의 날짜·월을 이번 보고일·월로
  const moFileName = () => {
    if (!tpl) return "";
    const d = period().end, ymd8 = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    let name = String(tpl.entry.name || "").normalize("NFC").replace(/\.pptx$/i, "");
    if (/^\d{8}/.test(name)) name = name.replace(/^\d{8}/, ymd8); else if (/^\d{6}/.test(name)) name = name.replace(/^\d{6}/, ymd8.slice(2)); else name = `${ymd8.slice(2)}_${name}`;
    const info = tpl.info || {}, tm = Number(info.month) || 0;
    let hit = false;
    const sub = (re) => { name = name.replace(re, (_, a, b) => { hit = true; return `${a}${m}${b}`; }); };
    if (tm) sub(new RegExp(`(^|[^0-9])0?${tm}(\\s*월)`, "g"));
    if (!hit) sub(/(^|[^0-9])\d{1,2}(\s*월)/g);
    if (!hit) name = name.replace(/^(\d{6,8})_?/, `$1_${m}월 `);
    if (info.year && Number(info.year) !== y) name = name.replace(new RegExp(`${info.year}(\\s*년)`, "g"), `${y}$1`);
    return `${name}.pptx`;
  };
  let moDir = null;
  SaveDir.where("monthly").then((n) => { moDir = n; const el = body.querySelector("#moWhere"); if (el) el.innerHTML = whereHtml(); }).catch(() => {});
  const whereHtml = () => { const f = dk(period().end).replace(/-/g, ""), n = moFileName(); return `💾 저장 위치: 수집 PC <b>월간 저장 폴더/${f}/</b>${n ? `<b>${esc(n)}</b>` : ""}<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;이 PC 에서 받을 때: <b>${SaveDir.canPick() ? `${esc(moDir || "처음 받을 때 고르는 폴더")}/${f}/` : `다운로드 폴더`}</b> (같은 이름이면 덮어씀)`; };
  // 기간 안 근무일 수 · 주 수 (since 부터) — 확장 periodWork 그대로
  const periodWork = (since) => {
    const { start, end } = period();
    let days = 0; const weeks = new Set();
    const from = since && since > dk(start) ? new Date(`${since}T00:00`) : new Date(start);
    for (let d = from; d <= end; d.setDate(d.getDate() + 1)) { if (dayOff(d)) continue; days++; weeks.add(dk(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)))); }
    return { days, weeks: weeks.size };
  };
  // 번외 보고 목록: 웹에서 고친 것 > 확장 초안 > 지난달 목록(건수 비움) · 자동 항목 건수는 매번 다시 계산 (직접 고친 건수는 그대로)
  const curExtras = () => {
    const src = edit.extras || (draft && draft.extras) || (((tpl && tpl.info.s1) || {}).extras || []).map((x) => ({ title: x.title, date: x.date, count: "" }));
    const list = src.map((x) => ({ title: String(x.title || ""), date: String(x.date || ""), count: x.count == null ? "" : String(x.count), countAuto: !!x.countAuto }));
    const { end } = period();
    for (const r of AUTO_COUNT_RULES.filter((r) => r.addTitle && r.since && r.since <= dk(end))) if (!list.some((x) => r.re.test(x.title))) list.push({ title: r.addTitle, date: r.addDate || "", count: "", countAuto: true });
    const w = periodWork();
    for (const x of list) { const r = autoRuleOf(x.title); if (r && (x.count.trim() === "" || x.countAuto)) { x.count = String(r.f(r.since ? periodWork(r.since) : w)); x.countAuto = true; } }
    return list;
  };
  const exSum = (list) => { const f = list.filter((x) => String(x.count).trim() !== ""); return f.length ? f.reduce((a, x) => a + (Number(x.count) || 0), 0) : null; };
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
    const prev = (tpl && tpl.info.s1) || {}, notes = prev.notes || {}, exL = curExtras(), exT = exSum(exL), d = { ...(draft || {}), ...edit, extras: exL, ...(exT != null ? { extraCount: String(exT) } : {}) };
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
      <div class="pv-row"><div class="pv-lab">개요</div><div class="pv-ov" data-pk="ov1">${ov.length ? ov.map((t) => `<div>○ ${esc(t)}</div>`).join("") : '<span class="pv-empty">④ 에서 개요를 써 주세요</span>'}</div></div>
      <table class="pv-t"><colgroup><col style="width:24%"><col style="width:15%"><col style="width:15%"><col></colgroup>
        <tr><th>항 목</th><th>${y}년 ${m}월</th><th>${pm}월</th><th>내 용</th></tr>
        <tr><td>온라인 상시 모니터링 (오전)</td><td class="cur" data-pk="online">${num("online", "건")}</td><td class="prv">${pnum("online", "건")}</td><td class="txt" data-pk="issues">${issues.length ? list(issues) : '<div class="plain pv-empty">④ 주요 이슈</div>'}</td></tr>
        <tr><td>차량 화재 / 급발진</td><td class="cur" data-pk="fire">${num("fire", "건")}</td><td class="prv">${pnum("fire", "건")}</td><td class="txt" data-pk="fireNotes">${list(fireL)}</td></tr>
        <tr><td>모니터링 시스템 수집</td><td class="cur" data-pk="collect">${num("collect", "건")}</td><td class="prv">${pnum("collect", "건")}</td><td class="txt">${list(notes.collect || [], true)}</td></tr>
        <tr><td>모니터링 동호회</td><td class="cur" data-pk="cafes">${num("cafes", "개")}</td><td class="prv">${pnum("cafes", "개")}</td><td class="txt" data-pk="cafes">${cafesNote ? list([cafesNote]) : list([])}</td></tr>
        <tr><td>유튜브 채널</td><td class="cur" data-pk="youtube">${num("youtube", "건")}</td><td class="prv">${pnum("youtube", "건")}</td><td class="txt">${list(notes.youtube || [])}</td></tr>
        <tr><td>번외 추가 요청 보고</td><td class="cur" data-pk="extraCount extras">${num("extraCount", "회")}</td><td class="prv">${pnum("extraCount", "회")}</td><td class="txt" data-pk="extras">${list(ex)}</td></tr>
      </table>`;
  }
  function pv2() {
    if (!st) return `<p class="pv-empty" style="padding:20px 0">집계가 끝나면 나와요</p>`;
    const { start, end } = period();
    const pm = prevYm(y, m)[1], yy = String(y).slice(2), md = (x) => `${x.getMonth() + 1}/${x.getDate()}`;
    const pct = (n, t, dg = 2) => `${(t ? (n / t) * 100 : 0).toFixed(dg)}%`;
    const ov = String(({ ...(draft || {}), ...edit }).ov2 || "").split("\n").map((x) => x.trim()).filter(Boolean).join(" ");
    const tbl = (cap, head, list, dg, top) => {
      const prevT = list.reduce((a, c) => a + c.prev, 0), n5 = Math.min(5, list.length);
      return `<div class="pv2-cap">${cap}</div><table class="pv-t s"><tr><th>${head}</th><th>${m}월</th><th>비율</th><th>${pm}월</th></tr>${list.map((c, i) => `<tr class="${top && i < n5 ? `t5${i === 0 ? " t5-first" : ""}${i === n5 - 1 ? " t5-last" : ""}` : ""}"><td>${esc(c.code || c.name)}</td><td>${c.cur}</td><td class="r">${pct(c.cur, st.total, dg)}</td><td>${c.prev}</td></tr>`).join("")}<tr class="sum"><td>합계</td><td>${st.total}</td><td>${pct(st.total, st.total, dg)}</td><td>${prevT}</td></tr></table>`;
    };
    return `<div class="pv-title">■ ‘${yy}.${m}월 온라인 여론 동향 정리 <small>(‘${String(start.getFullYear()).slice(2)}.${md(start)} ~ ‘${yy}.${md(end)})</small></div>
      <div class="pv-row"><div class="pv-lab">개요</div><div class="pv-ov" data-pk="ov2">${ov ? `○ ${esc(ov)}` : '<span class="pv-empty">④ 에서 2페이지 개요를 써 주세요</span>'}</div></div>
      <div class="pv2-body"><div>${tbl("이슈 보고 內 차종 별 비율", "차종", st.cars, 2, true)}</div><div>${tbl("이슈 보고 內 카테고리 비율", "이슈 항목", st.cats, 2, false)}<div style="height:6px"></div>${tbl("이슈 보고 內 채널 별 비율", "채널", st.chans, 0, false)}</div></div>`;
  }
  const pvBox = (n, sub, html) => `<div class="pv-wrap"><div class="pv-cap">📄 ${n}페이지 미리보기<span>${sub}</span></div><div class="pv-slide" id="pvSlide${n}">${html}</div></div>`;

  function draw() {
    const { start, end } = period();
    const diff = Math.round((new Date(end.getFullYear(), end.getMonth(), end.getDate()) - new Date(new Date().toDateString())) / 86400000);
    const isDone = done(y, m);
    const dlab = diff === 0 ? "D-Day" : diff > 0 ? `D-${diff}` : `D+${-diff}`;
    const late = diff < 0 && !isDone;
    const s1 = (tpl && tpl.info.s1) || {};
    const d = { ...(draft || {}), ...edit };
    const pct = (n, t, dg = 2) => `${(t ? (n / t) * 100 : 0).toFixed(dg)}%`;
    const tbl = (head, list, dg, top) => { const pt = list.reduce((s, c) => s + c.prev, 0); return `<table class="tbl mo-t"><thead><tr><th>${head}</th><th>${m}월</th><th>비율</th><th>${prevYm(y, m)[1]}월</th></tr></thead><tbody>${list.map((c, i) => `<tr class="${top && i < 5 ? "mo-top5" : ""}"><td>${esc(c.code || c.name)}</td><td>${fmtNum(c.cur)}</td><td>${pct(c.cur, st.total, dg)}</td><td>${fmtNum(c.prev)}</td></tr>`).join("")}<tr class="mo-sum"><td>이슈 보고 건수 합계</td><td>${fmtNum(st.total)}</td><td>${pct(st.total, st.total, dg)}</td><td>${fmtNum(pt)}</td></tr></tbody></table>`; };
    const exList = curExtras(), exTot = exSum(exList);
    const val = (k) => { if (k === "extraCount" && exTot != null) return String(exTot); const v = d[k]; if (v != null && v !== "") return v; if (st && k === "online") return String(st.total); if (st && k === "fire") return String(st.fires.length); return ""; };
    const isAuto = (k) => (k === "online" && d.onlineAuto !== false && st) || (k === "fire" && d.fireAuto !== false && st) || (k === "collect" && d.collectAuto !== false && d.collect) || (k === "youtube" && d.ytAuto !== false && d.youtube);
    const lines = (t) => String(t || "").split("\n").map((s) => s.trim()).filter(Boolean);
    const hist = months();
    body.innerHTML = `
      <div class="page-head"><div><h1><span class="wk-ico">📈</span>월간 실적 보고</h1>
        <p>지난달 보고서를 틀로, 보고일까지의 일일동향 엑셀에서 차종·카테고리·채널을 집계해요. 확장 프로그램과 같은 규칙이에요.</p></div></div>
      <div class="card cl-note">🧩 숫자·개요·주요 이슈는 확장에서 써 둔 이 달 초안에서 시작해요. 여기서 고친 뒤 ⑤ 만들기를 누르면 <b>수집 PC 가 고친 값 그대로</b> 만들어 저장해요 (확장 1.10.202~).${Object.keys(edit).length ? ` <b class="mo-edited">✎ 고친 칸 ${Object.keys(edit).length}개 — 만들기 때 보내요</b>` : ""}</div>
      <div class="pr-top mo-top">
        <div class="card"><h3>① 보고 월 · 보고일 <span class="mo-rdate${late ? " late" : ""}">${fmt(end)} ${dlab}</span>${(idx.moOverride || {})[ymKey(y, m)] ? ` <span class="hint">(특정일 기준 요청)</span>` : ""}${isDone ? ` <span class="badge b-daily">작성함</span>` : ""}</h3>
          <div class="wk-when"><input type="month" class="input" id="moMonth" value="${ymKey(y, m)}"><button class="btn sm" id="moPrev">◀ 지난달</button><button class="btn sm" id="moNext">다음 달 ▶</button><button class="btn sm ghost" id="moNow">📍 지금 보고 월</button><div class="mo-rinfo"><div class="hint" title="매월 25일 (주말·휴일이면 바로 전 근무일)">기간 ${fmt(start)} ~ ${fmt(end)}</div></div></div>
          </div>
        <div class="card"><h3>틀 · 집계 자료</h3><p class="hint" style="margin-top:8px;line-height:1.7">
          ${tpl ? `📎 틀: <b>${esc(tpl.entry.name)}</b>${tpl.info.period ? ` (${esc(tpl.info.period)})` : ""}` : loading ? "읽는 중…" : "📎 틀: 없음"}<br>
          ${st ? `📊 일일동향 엑셀: <b>${esc(st.xl.name)}</b><br>✅ 게시글 ${fmtNum(st.total)}건 집계 (${esc(st.basis)}) · 차량 화재/급발진 ${st.fires.length}건${st.lost ? ` · ⚠ 카테고리 표에 없는 불만구분 ${st.lost}건` : ""}` : ""}
          ${msg ? `<span class="mo-err">${esc(msg)}</span>` : ""}</p><p class="hint mo-where" id="moWhere">${whereHtml()}</p></div>
      </div>
      <div class="card"><h3>② 1페이지 숫자 · 번외 추가 요청 보고 <span class="sub">${draft ? "확장 초안" : "초안 없음 · 집계 값만"}</span></h3><div class="mo-split"><div>${pvBox(1, "입력한 값이 들어가는 자리", pv1())}</div><div>
        <div class="mo-nums">${NUMS.map(([k, label]) => `<div class="mo-num"><div class="k">${ed && (k === "collect" || k === "youtube") ? `<button class="mo-rf" data-refetch="${k === "collect" ? "hd" : "yt"}" title="${k === "collect" ? "모니터링 사이트" : "유튜브 모니터링 사이트"}에서 이 기간 수치를 새로 읽어요 (수집 PC)" ${job.wait || job.on ? "disabled" : ""}>🔄</button>` : ""}${label}${k in edit ? ` <span class="mo-tag me">직접</span>` : (k === "extraCount" && exTot != null) || isAuto(k) ? ` <span class="mo-tag auto">자동</span>` : ""}</div>${ed ? `<input class="input v mo-in${isAuto(k) && !(k in edit) ? " auto" : ""}${k in edit ? " edited" : ""}" inputmode="numeric" data-num="${k}" value="${esc(val(k) !== "" ? fmtNum(Number(String(val(k)).replace(/,/g, "")) || 0) : "")}" placeholder="-">` : `<div class="v${isAuto(k) ? " auto" : ""}">${esc(val(k) !== "" ? fmtNum(Number(String(val(k)).replace(/,/g, "")) || 0) : "-")}</div>`}<div class="p">${s1[k] != null ? `지난달 ${fmtNum(s1[k])}` : ""}</div></div>`).join("")}</div>
        <div class="mo-2col">
          <div><div class="mo-lab">차량 화재 / 급발진 내용</div>${ed ? `<textarea class="input mo-ta${"fireNotes" in edit ? " edited" : ""}" data-txt="fireNotes" rows="4" placeholder="한 줄에 하나 (비우면 집계한 글로 자동)">${esc(d.fireNotes != null && d.fireNotes !== "" ? d.fireNotes : st && st.fires.length ? st.fires.map((r) => `${r.code} ${fireBody(r).slice(0, 60)}`).join("\n") : "")}</textarea>` : ""}${ed ? "" : lines(d.fireNotes).length ? `<ul class="mo-ul">${lines(d.fireNotes).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : st && st.fires.length ? `<ul class="mo-ul">${st.fires.map((r) => `<li>${esc(r.code)} ${esc(fireBody(r).slice(0, 60))}</li>`).join("")}</ul>` : `<p class="hint">없음</p>`}</div>
          ${ed ? `<div><div class="mo-lab">번외 추가 요청 보고 <span class="hint">정기 업무 건수는 근무일·주 수로 자동 (초록) · 직접 고치면 그 값 유지 · 합계가 '번외 추가 요청 보고 (회)'</span></div>
            <div class="mo-ex">${exList.map((x, i) => { const r = autoRuleOf(x.title); return `<div class="mo-exr"><input class="input" data-ex="${i}" data-f="title" value="${esc(x.title)}" placeholder="제목 (예: ‘NX5 시승기’ 관련 유튜버 콘텐츠 모니터링)"><input class="input" data-ex="${i}" data-f="date" value="${esc(x.date)}" placeholder="날짜 (11/20)"><input class="input cnt${r && x.countAuto ? " auto" : ""}" data-ex="${i}" data-f="count" inputmode="numeric" value="${esc(x.count)}" placeholder="건수" title="${r && x.countAuto ? `자동: ${esc(r.label)} (직접 고치면 그 값 유지)` : ""}">${r && x.countAuto ? `<span class="mo-tag auto" title="${esc(r.label)}">자동</span>` : x.count !== "" ? `<span class="mo-tag me">직접</span>` : `<span class="mo-tag"></span>`}<button class="btn sm ghost" data-exmv="${i}:-1" ${i === 0 ? "disabled" : ""} title="위로">↑</button><button class="btn sm ghost" data-exmv="${i}:1" ${i === exList.length - 1 ? "disabled" : ""} title="아래로">↓</button><button class="btn sm ghost danger" data-exdel="${i}" title="삭제">🗑</button></div>`; }).join("")}</div>
            <button class="btn sm" id="moExAdd" style="margin-top:6px">＋ 번외 보고 추가</button>${exTot != null ? ` <span class="hint">✓ 자동 합계 <b>${fmtNum(exTot)}회</b></span>` : ""}</div>` : ""}${ed ? "" : `<div><div class="mo-lab">번외 추가 요청 보고</div>${exList.length ? `<ul class="mo-ul">${exList.map((x) => `<li>${esc(x.title)}${x.date ? ` (${esc(x.date)})` : ""}${x.count !== undefined && x.count !== "" ? ` · <b>${esc(String(x.count))}</b>회` : ""}</li>`).join("")}</ul>` : `<p class="hint">없음</p>`}</div>`}
        </div></div></div></div>
      <div class="card"><h3>③ 2페이지 표 · 차종 / 카테고리 / 채널</h3><div class="mo-split r"><div>
        ${st ? `<div class="mo-tbls"><div><div class="mo-lab">이슈 보고 內 차종 별 비율 (TOP5 파란 점선)</div>${tbl("차종", st.cars, 2, true)}</div><div><div class="mo-lab">이슈 보고 內 카테고리 비율</div>${tbl("이슈 항목", st.cats, 2, false)}<div class="mo-lab" style="margin-top:12px">이슈 보고 內 채널 별 비율</div>${tbl("채널", st.chans, 0, false)}</div></div>` : `<p class="hint">${loading ? "집계하는 중…" : "집계할 자료가 없어요"}</p>`}</div><div>${pvBox(2, "집계 결과와 ④의 2페이지 개요가 들어가는 자리", pv2())}</div></div></div>
      ${ed ? `<div class="card"><h3>④ 개요 · 주요 이슈 <span class="sub">${d.aiOut ? "AI 초안 있음" : ""}</span></h3><div class="mo-lab">✍ AI 참고 메모 <span class="hint">AI 가 쓰기 전에 먼저 참고할 내용 — 비우면 AI 가 한 달 일일 동향만 보고 알아서 써요</span></div>
        <textarea class="input mo-ta mo-note${"aiNote" in edit ? " edited" : ""}" data-txt="aiNote" rows="3" placeholder="예) 1페이지 첫 줄은 CN8 계기반 꺼짐으로 · GV90 전 채널 모니터링 꼭 넣기 · 시트 이슈는 짧게">${esc(d.aiNote || "")}</textarea>
        <p class="hint" style="margin:2px 0 10px">아래 개요·주요 이슈는 직접 고쳐도 되고, 비워 두고 ⑤ 에서 'AI 로 쓰기'를 켜면 수집 PC 가 위 메모를 참고해 AI 로 써요. 한 줄에 한 문장.</p>
        <div class="mo-lab">1페이지 개요</div><textarea class="input mo-ta${"ov1" in edit ? " edited" : ""}" data-txt="ov1" rows="3">${esc(d.ov1 || "")}</textarea>
        <div class="mo-lab">2페이지 개요</div><textarea class="input mo-ta${"ov2" in edit ? " edited" : ""}" data-txt="ov2" rows="2">${esc(d.ov2 || "")}</textarea>
        <div class="mo-lab">주요 이슈 (온라인 상시 모니터링 내용)</div><textarea class="input mo-ta${"issues" in edit ? " edited" : ""}" data-txt="issues" rows="6">${esc(d.issues || "")}</textarea></div>
      ` : ""}${ed ? "" : `<div class="card"><h3>④ 개요 · 주요 이슈 <span class="sub">${d.aiOut ? "AI 초안 있음" : ""}</span></h3>
        <div class="mo-lab">1페이지 개요</div>${lines(d.ov1).length ? lines(d.ov1).map((s) => `<p class="mo-ov">○ ${esc(s)}</p>`).join("") : `<p class="hint">아직 안 썼어요</p>`}
        <div class="mo-lab">2페이지 개요</div>${lines(d.ov2).length ? `<p class="mo-ov">○ ${esc(lines(d.ov2).join(" "))}</p>` : `<p class="hint">아직 안 썼어요</p>`}
        <div class="mo-lab">주요 이슈 (온라인 상시 모니터링 내용)</div>${lines(d.issues).length ? `<ul class="mo-ul">${lines(d.issues).map((s) => `<li>${esc(s.replace(/^[-·•]\s*/, ""))}</li>`).join("")}</ul>` : `<p class="hint">아직 안 썼어요</p>`}</div>`}
      <div class="card"><h3>⑤ 월간 실적 보고 만들기</h3><p class="hint" style="margin-top:8px">지난달 보고서의 서체·칸·점선을 그대로 두고 글자만 바꿔요.</p>
        ${ed ? `<div class="mo-opts"><label class="check"><input type="checkbox" id="moSites" checked> 🔄 모니터링·유튜브 사이트 수치 새로 읽기 <span class="hint">(직접 고친 칸은 그대로)</span></label>
          <label class="check"><input type="checkbox" id="moAi" ${!lines(d.ov1).length && !lines(d.issues).length ? "checked" : ""}> ✍ AI 로 개요·주요 이슈 쓰기 <span class="hint">(켜면 ④ 내용을 AI 가 새로 써요 · Claude 비용)</span></label></div>
          <button class="btn primary cl-xbig cl-pptgo" id="moBuild" ${!tpl || job.wait || job.on ? "disabled" : ""}>📄 월간 실적 보고 PPT 만들기 (수집 PC)</button>` : ""}
        <div id="moJob">${jobHtml()}</div></div>
      <div class="card"><h3>월간 실적 보고 보관함 (월간 DB) <span class="sub">${fmtNum(hist.length)}개</span></h3>
        ${hist.length ? `<div class="dd-wrap"><table class="tbl dd-tbl"><thead><tr><th>보고 월</th><th>보고일</th><th>파일 이름</th><th>넣은 방법</th><th>만든 일시</th><th></th></tr></thead><tbody>${hist.map((h) => `<tr><td>${esc(h.ym || "-")}</td><td>${esc(h.date || "-")}</td><td>${esc(h.name)}</td><td>${h.uploaded ? `<span class="badge b-neu">직접 넣음</span>` : `<span class="badge b-daily">시스템 작성</span>`}</td><td>${dtm(h.at)}</td><td>${h.file ? `<button class="btn sm" data-folder="${esc(String(h.date || "").replace(/-/g, ""))}" data-file="${esc(h.file)}" data-name="${esc(h.name)}">⬇ 받기</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : `<p class="hint">아직 보관된 월간 보고서가 없어요.</p>`}</div>`;
  }

  const go = (yy, mm) => { y = yy; m = mm; compute(); };
  body.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#moPrev") || t.closest("#moNext") || t.closest("#moNow")) edit = {};
    if (t.closest("#moPrev")) return go(...prevYm(y, m));
    if (t.closest("#moNext")) return go(...nextYm(y, m));
    if (t.closest("#moNow")) return go(...upcoming());
    const redraw = () => { const sy = window.scrollY; draw(); window.scrollTo(0, sy); };
    if (t.closest("#moExAdd")) { edit.extras = curExtras(); edit.extras.push({ title: "", date: "", count: "", countAuto: false }); redraw(); body.querySelector(`[data-ex="${edit.extras.length - 1}"][data-f="title"]`)?.focus(); return; }
    const mv = t.closest("[data-exmv]");
    if (mv) { const [i, dir] = mv.dataset.exmv.split(":").map(Number); const l = curExtras(); [l[i], l[i + dir]] = [l[i + dir], l[i]]; edit.extras = l; redraw(); return; }
    const del = t.closest("[data-exdel]");
    if (del) { const l = curExtras(); l.splice(+del.dataset.exdel, 1); edit.extras = l; redraw(); return; }
    const mb = t.closest("#moBuild");
    if (mb) {
      const ai = body.querySelector("#moAi").checked, sites = body.querySelector("#moSites").checked;
      if (!confirm(`${y}년 ${m}월 월간 실적 보고를 만들까요?\n(수집 PC 가 ${Object.keys(edit).length ? `여기서 고친 ${Object.keys(edit).length}칸을 넣고 ` : ""}${sites ? "사이트 수치를 새로 읽고 " : ""}${ai ? "AI 로 개요·이슈를 쓰고 " : ""}월간 저장 폴더의 날짜 폴더에 저장해요)`)) return;
      busy(mb, async () => {
        try {
          const r = await store.be.dailyCollect({ op: "act", kind: "monthly", ym: ymKey(y, m), draft: Object.keys(edit).length ? { ...edit, ...(edit.extras ? { extras: curExtras() } : {}) } : null, ai, sites });
          job.wait = { id: r.cmd.id, at: Date.now() }; sessionStorage.setItem("moWait", JSON.stringify(job.wait));
          toast("수집 PC 에 월간 실적 보고 만들기를 보냈어요 — 곧 시작해요", "ok"); jobPoll();
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    const rf = t.closest("[data-refetch]");
    if (rf) {
      const only = rf.dataset.refetch, key = only === "hd" ? "collect" : "youtube";
      busy(rf, async () => {
        try {
          delete edit[key];
          const r = await store.be.dailyCollect({ op: "act", kind: "monthly", ym: ymKey(y, m), only, draft: Object.keys(edit).length ? { ...edit, ...(edit.extras ? { extras: curExtras() } : {}) } : null });
          job.wait = { id: r.cmd.id, at: Date.now() }; sessionStorage.setItem("moWait", JSON.stringify(job.wait));
          toast(`수집 PC 가 ${only === "hd" ? "모니터링 사이트" : "유튜브 사이트"} 수치를 새로 읽어요 — 1~2분 뒤 칸이 바뀌어요`, "ok"); jobPoll();
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    const ms = t.closest("#moStop");
    if (ms) { busy(ms, async () => { try { await store.be.dailyCollect({ op: "stop" }); toast("중지를 보냈어요", "ok"); } catch (err) { toast(err.message, "err"); } }); return; }
    const g = t.closest("[data-file]");
    if (g) { const saving = SaveDir.saveStored(() => cachedFile(store.be, g.dataset.file, g.dataset.name), g.dataset.file, g.dataset.name, g.dataset.folder || ""); saving.catch(() => {}); busy(g, async () => { try { toast(`받음 → ${await saving}`, "ok"); } catch (err) { toast(err.message, "err"); } }); }
  });
  // 고친 칸: 입력할 땐 값만 기억하고, 칸을 벗어나면 미리보기까지 다시 그림
  const takeEdit = (el) => {
    if (el.dataset.num) { const v = el.value.replace(/[^\d]/g, ""); edit[el.dataset.num] = v; return true; }
    if (el.dataset.txt) { edit[el.dataset.txt] = el.value; return true; }
    if (el.dataset.ex != null) {
      if (!edit.extras) edit.extras = curExtras();
      const x = edit.extras[+el.dataset.ex]; if (!x) return false;
      if (el.dataset.f === "count") { x.count = el.value.replace(/[^\d]/g, ""); x.countAuto = false; } else x[el.dataset.f] = el.value;
      return true;
    }
    return false;
  };
  // 칸을 누르면 미리보기의 그 자리를 노랗게 (확장 PV_FOR 와 같게) · 입력하면 미리보기만 바로 다시 그림
  let pvKey = "";
  const keyOf = (el) => (el.dataset.num || el.dataset.txt || (el.dataset.ex != null ? (el.dataset.f === "count" ? "extraCount extras" : "extras") : ""));
  const paintHl = () => { for (const x of body.querySelectorAll(".pv-hl")) x.classList.remove("pv-hl"); if (!pvKey) return; const ks = pvKey.split(" "); for (const x of body.querySelectorAll("[data-pk]")) if (x.dataset.pk.split(" ").some((k) => ks.includes(k))) x.classList.add("pv-hl"); };
  const redrawPv = () => { const a = body.querySelector("#pvSlide1"), b = body.querySelector("#pvSlide2"); if (a) a.innerHTML = pv1(); if (b) b.innerHTML = pv2(); paintHl(); };
  body.addEventListener("focusin", (e) => { const k = keyOf(e.target); if (k) { pvKey = k; paintHl(); } });
  body.addEventListener("focusout", (e) => { if (keyOf(e.target)) { pvKey = ""; setTimeout(paintHl, 0); } });
  body.addEventListener("input", (e) => { if (takeEdit(e.target)) { e.target.classList.add("edited"); redrawPv(); } });
  body.addEventListener("change", (e) => { if (e.target.dataset.ex != null && takeEdit(e.target)) { const sy = window.scrollY; draw(); window.scrollTo(0, sy); return; } if (takeEdit(e.target)) redrawPv(); });
  body.addEventListener("change", (e) => { if (e.target.id === "moMonth") { edit = {}; const v = e.target.value.match(/^(\d{4})-(\d{2})$/); if (v) go(+v[1], +v[2]); } });
  try {
    idx = await cachedIndex(store.be, (v) => { idx = v; });
    [y, m] = upcoming();
    await compute();
  } catch (e) { body.innerHTML = `<div class="card"><p class="hint">읽지 못했어요: ${esc(e.message)}</p></div>`; }
  jobPoll();
  return { cleanup: () => { job.gone = true; clearTimeout(job.t); } };
}
