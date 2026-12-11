// 엑셀 내려받기 (ExcelJS · 사이트에 함께 올린 파일) — 항목·순서·서체를 골라 저장해 두고 그 양식으로 내려받음
import { CH, SENT, fmtTime, toast, esc, modal, sourceName } from "./ui.js";

const COMMUNITY = new Set(["bobae", "clien", "ppomppu"]);
const GROUP = { news: "언론", cafe: "동호회", blog: "블로그", post: "블로그", youtube: "유튜브", instagram: "인스타그램" };
const n = (v) => (typeof v === "number" ? v : "");

// 고를 수 있는 항목 (key · 머리글 · 열 너비 · 값)
export const FIELDS = [
  { k: "no", t: "연번", w: 6, v: (p, i) => i + 1 },
  { k: "group", t: "카테고리", w: 13, v: (p) => (COMMUNITY.has(p.channel) ? "자동차 커뮤니티" : GROUP[p.channel] || CH[p.channel]?.name || p.channel) },
  { k: "source", t: "채널명", w: 20, v: (p) => (COMMUNITY.has(p.channel) ? CH[p.channel].name : sourceName(p) || p.source || CH[p.channel]?.name || "") },
  { k: "author", t: "작성자", w: 16, v: (p) => p.author || "" },
  { k: "region", t: "지역(닉네임 추정)", w: 14, v: (p) => (p.region ? (p.regionPlace && p.regionPlace !== p.region ? `${p.region} ${p.regionPlace}` : p.region) : "") },
  { k: "board", t: "게시판", w: 18, v: (p) => (COMMUNITY.has(p.channel) ? p.source || "" : "") },
  { k: "posted", t: "작성일", w: 17, v: (p) => (p.postedAt ? fmtTime(p.postedAt, true) : p.postedDay || "") },
  { k: "collected", t: "수집일", w: 17, v: (p) => fmtTime(p.collectedAt, true) },
  { k: "title", t: "제목", w: 60, v: (p) => p.title || "" },
  { k: "url", t: "URL", w: 45, v: (p) => p.url || "", link: true },
  { k: "views", t: "조회수", w: 9, v: (p) => n(p.views) },
  { k: "comments", t: "댓글수", w: 9, v: (p) => n(p.comments) },
  { k: "likes", t: "좋아요", w: 9, v: (p) => n(p.likes) },
  { k: "sent", t: "성향", w: 9, v: (p) => SENT[p.sentiment]?.name || "" },
  { k: "sentBy", t: "성향 판단", w: 11, v: (p) => (p.sentimentBy === "rule" ? "규칙" : p.sentimentBy === "manual" ? "담당자" : p.sentimentBy ? `AI(${p.sentimentBy})` : "") },
  { k: "reason", t: "판단 근거", w: 28, v: (p) => p.sentimentReason || "" },
  { k: "kw", t: "검색 키워드", w: 24, v: (p) => (p.kw || []).join(", ") || p.query || "" },
  { k: "grp", t: "키워드 그룹", w: 22, v: (p, i, ctx) => (p.kwGroups || []).map((g) => ctx.grpNames[g] || g).join(", ") },
  { k: "cats", t: "시스템 카테고리", w: 22, v: (p, i, ctx) => (p.cats || []).filter((c) => c !== "all").map((c) => ctx.catNames[c] || c).join(", ") },
  { k: "issue", t: "이슈 여부", w: 9, v: (p) => (p.isIssue || p.must ? "이슈" : "") },
  { k: "short", t: "숏츠", w: 7, v: (p) => (p.channel === "youtube" ? (p.short ? "숏츠" : "") : "") },
  { k: "dup", t: "유사 기사 수", w: 10, v: (p) => p.dupCount || "" },
  { k: "alerted", t: "카톡 발송", w: 17, v: (p) => (p.alerted ? fmtTime(p.alertedAt, true) : "") },
  { k: "star", t: "중요", w: 6, v: (p) => (p.star ? "★" : "") },
  { k: "memo", t: "메모", w: 24, v: (p) => p.memo || "" },
  { k: "desc", t: "내용", w: 60, v: (p) => p.desc || "" },
];
const BY = Object.fromEntries(FIELDS.map((f) => [f.k, f]));
export const DEFAULT_FORM = { cols: ["no", "group", "source", "posted", "title", "url", "views", "comments", "sent", "kw"], font: "Hyundai Sans Text KR", size: 10 };

const LS = "hdmon-excel-form";
function loadForm(settings) {
  let f = null;
  try { f = JSON.parse(localStorage.getItem(LS) || "null"); } catch {}
  f ||= settings?.excelForm || DEFAULT_FORM;
  const cols = (f.cols || []).filter((k) => BY[k]);
  return { cols: cols.length ? cols : DEFAULT_FORM.cols, font: f.font || DEFAULT_FORM.font, size: +f.size || DEFAULT_FORM.size };
}

// 양식 고르기 창: 체크로 넣고 빼기 · ↑↓ 로 순서 · 서체
async function pickForm(store, count) {
  const form = loadForm(store.settings);
  const order = [...form.cols, ...FIELDS.map((f) => f.k).filter((k) => !form.cols.includes(k))];
  const on = new Set(form.cols);
  const row = (k) => `<div class="xf-row ${on.has(k) ? "on" : ""}" data-k="${k}"><label><input type="checkbox" ${on.has(k) ? "checked" : ""}> ${esc(BY[k].t)}</label><span><button type="button" class="btn sm ghost" data-up title="위로">↑</button><button type="button" class="btn sm ghost" data-dn title="아래로">↓</button></span></div>`;
  const pr = modal(`엑셀 내려받기 · ${count.toLocaleString()}건`, `
    <p class="hint" style="margin:0 0 8px">넣을 항목을 체크하고 ↑↓ 로 순서를 정하세요. 체크한 순서대로 열이 만들어집니다.</p>
    <div class="xf-list" id="xfList">${order.map(row).join("")}</div>
    <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap">
      <label class="field" style="flex:1;min-width:200px">서체 (엑셀을 여는 PC에 설치된 이름)<input class="input" id="xfFont" value="${esc(form.font)}" list="xfFonts"></label>
      <datalist id="xfFonts"><option value="Hyundai Sans Text KR"><option value="현대산스 Text"><option value="Hyundai Sans Text"><option value="맑은 고딕"></datalist>
      <label class="field" style="width:90px">글자 크기<input class="input" id="xfSize" type="number" min="7" max="20" value="${form.size}"></label>
    </div>
    <label class="toggle-row" style="margin-top:8px"><input type="checkbox" id="xfSave" checked> 이 양식을 이 컴퓨터에 저장 (다음에도 이대로)</label>
    ${store.isAdmin?.() ? `<label class="toggle-row"><input type="checkbox" id="xfShare"> 모든 사용자의 기본 양식으로 저장 (관리자)</label>` : ""}
    <button type="button" class="btn sm ghost" id="xfReset" style="margin-top:6px">기본 양식으로 되돌리기</button>`, { ok: "내려받기", wide: true });
  const body = [...document.querySelectorAll(".modal-back .mbody")].pop();
  const list = body.querySelector("#xfList");
  list.addEventListener("click", (e) => {
    const r = e.target.closest(".xf-row");
    if (!r) return;
    if (e.target.closest("[data-up]") && r.previousElementSibling) r.parentNode.insertBefore(r, r.previousElementSibling);
    if (e.target.closest("[data-dn]") && r.nextElementSibling) r.parentNode.insertBefore(r.nextElementSibling, r);
  });
  list.addEventListener("change", (e) => { const r = e.target.closest(".xf-row"); r?.classList.toggle("on", e.target.checked); });
  body.querySelector("#xfReset").onclick = () => {
    on.clear();
    DEFAULT_FORM.cols.forEach((c) => on.add(c));
    list.innerHTML = [...DEFAULT_FORM.cols, ...FIELDS.map((f) => f.k).filter((k) => !on.has(k))].map(row).join("");
    body.querySelector("#xfFont").value = DEFAULT_FORM.font;
    body.querySelector("#xfSize").value = DEFAULT_FORM.size;
  };
  const res = await pr;
  if (!res) return null;
  const out = {
    cols: [...res.querySelectorAll(".xf-row")].filter((r) => r.querySelector("input").checked).map((r) => r.dataset.k),
    font: res.querySelector("#xfFont").value.trim() || DEFAULT_FORM.font,
    size: Math.min(20, Math.max(7, +res.querySelector("#xfSize").value || DEFAULT_FORM.size)),
  };
  if (!out.cols.length) { toast("항목을 하나 이상 고르세요", "err"); return null; }
  if (res.querySelector("#xfSave").checked) try { localStorage.setItem(LS, JSON.stringify(out)); } catch {}
  if (res.querySelector("#xfShare")?.checked) {
    try { await store.be.saveSettings({ excelForm: out }); try { localStorage.removeItem(LS); } catch {} toast("모든 사용자의 기본 양식으로 저장했습니다"); } catch (e) { toast(e.message, "err"); }
  }
  return out;
}

let loading;
function loadExcelJs() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  return (loading ||= new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "/vendor/exceljs.min.js";
    s.onload = () => ok(window.ExcelJS);
    s.onerror = () => { loading = null; no(new Error("엑셀 도구를 불러오지 못했습니다")); };
    document.head.append(s);
  }));
}

export async function exportExcel(posts, catName, store) {
  if (!posts.length) return toast("내려받을 글이 없습니다", "err");
  const [form, ExcelJS] = await Promise.all([pickForm(store, posts.length), loadExcelJs()]);
  if (!form) return;
  const settings = store.settings || {};
  const ctx = {
    catNames: Object.fromEntries((settings.categories || []).map((c) => [c.id, c.name])),
    grpNames: Object.fromEntries((settings.keywordGroups || settings.groups || []).map((g) => [g.id, g.name])),
  };
  const cols = form.cols.map((k) => BY[k]);
  const font = { name: form.font, size: form.size };
  const wb = new ExcelJS.Workbook();
  wb.creator = "온라인 이슈 모니터링";
  const ws = wb.addWorksheet("게시물", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((f) => ({ header: f.t, key: f.k, width: f.w }));
  // 글이 아주 많으면(수만 건) 칸마다 서식을 넣지 않고 열 서식으로 — 브라우저가 멈추지 않게
  const big = posts.length > 20000;
  if (big) {
    toast(`엑셀 ${posts.length.toLocaleString()}건 만드는 중… (조금 걸려요)`, "info", 8000);
    ws.columns.forEach((c, ci) => { c.font = cols[ci].link ? { ...font, color: { argb: "FF1F5FBF" }, underline: true } : font; c.alignment = { vertical: "middle" }; });
  }
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    if (big && i && i % 5000 === 0) await new Promise((r) => setTimeout(r)); // 화면이 굳지 않게 잠깐씩 숨 돌림
    const r = ws.addRow(cols.map((f) => f.v(p, i, ctx)));
    if (big) { cols.forEach((f, ci) => { if (f.link) { const c = r.getCell(ci + 1); if (c.value) c.value = { text: String(c.value), hyperlink: String(c.value) }; } }); continue; }
    cols.forEach((f, ci) => {
      const c = r.getCell(ci + 1);
      c.font = font;
      c.alignment = { vertical: "middle", wrapText: f.k === "title" || f.k === "desc" || f.k === "reason" };
      if (f.link && c.value) { c.value = { text: String(c.value), hyperlink: String(c.value) }; c.font = { ...font, color: { argb: "FF1F5FBF" }, underline: true }; }
    });
  }
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((c) => {
    c.font = { ...font, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF002C5F" } };
    c.alignment = { vertical: "middle", horizontal: "center" };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  const buf = await wb.xlsx.writeBuffer();
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `${ymd}_${catName.replace(/[\\/:*?"<>|()\s]+/g, "_")}_게시물_${posts.length}건.xlsx`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast(`엑셀 ${posts.length}건을 내려받았습니다`);
}

// 간단한 표 내려받기 (관심 동호회·관심 유튜브 목록 등) — cols: [{ t: 머리글, w: 너비, link? }], rows: 값 배열들
export async function exportTable(name, cols, rows) {
  if (!rows.length) return toast("내려받을 항목이 없습니다", "err");
  const ExcelJS = await loadExcelJs();
  const font = { name: "Hyundai Sans Text KR", size: 10 };
  const wb = new ExcelJS.Workbook();
  wb.creator = "온라인 이슈 모니터링";
  const ws = wb.addWorksheet(name.slice(0, 31), { views: [{ state: "frozen", ySplit: 2 }] });
  ws.columns = cols.map((c) => ({ width: c.w }));
  // 1행: 기준 시각 (한국 시간) · 2행: 머리글
  const k = new Date(Date.now() + 9 * 3600e3);
  const at = `${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${k.getUTCHours()}시 ${String(k.getUTCMinutes()).padStart(2, "0")}분`;
  const top = ws.addRow([`기준 : ${at}`]);
  top.height = 20;
  top.getCell(1).font = { ...font, bold: true, color: { argb: "FF5F6368" } };
  ws.addRow(cols.map((c) => c.t));
  for (const row of rows) {
    const r = ws.addRow(row);
    cols.forEach((col, ci) => {
      const c = r.getCell(ci + 1);
      c.font = font;
      c.alignment = { vertical: "middle", horizontal: col.center ? "center" : undefined };
      if (col.link && c.value) { c.value = { text: String(c.value), hyperlink: String(c.value) }; c.font = { ...font, color: { argb: "FF1F5FBF" }, underline: true }; }
    });
  }
  const head = ws.getRow(2);
  head.height = 22;
  head.eachCell((c) => {
    c.font = { ...font, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF002C5F" } };
    c.alignment = { vertical: "middle", horizontal: "center" };
  });
  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: cols.length } };
  const buf = await wb.xlsx.writeBuffer();
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `${ymd}_${name.replace(/[\\/:*?"<>|()\s]+/g, "_")}_${rows.length}곳.xlsx`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast(`엑셀 ${rows.length}곳을 내려받았습니다`);
}

// 관심 동호회 목록 — '모니터링 채널 리스트' 보고 양식 (제목 · 기준 시각 · 남색 머리글 · 줄무늬 · 구분은 카페 이름으로 추정)
const CAFE_KIND = [
  [/제네시스|제전클|GV\d|G\d0|genesis/i, "제네시스"],
  [/아이오닉|넥쏘|전기차|EV|ST1|수소/i, "친환경"],
  [/스타리아|MPV/i, "MPV"],
  [/캐스퍼/, "경차"],
  [/팰리세이드|싼타페|투싼|코나|베뉴|LX\d|NX\d|MX\d|SUV/i, "SUV"],
  [/그랜저|쏘나타|아반떼|CN\d|N ?Club|N ?Crew|DN8|LF|GN7/i, "승용"],
  [/포터|마이티|파비스|엑시언트|트럭|영운모|파일럿|버스|상용/, "상용"],
  [/현대|모터/, "브랜드팬덤"],
];
const cafeKind = (name) => (CAFE_KIND.find(([re]) => re.test(name || "")) || [, "기타"])[1];

export function exportCafes(list) {
  const rows = list.filter((c) => c.id || c.name);
  return exportReportList({
    title: "관심 동호회 모니터링 채널 리스트", sheet: "관심 동호회", file: "관심_동호회_모니터링_채널_리스트",
    cols: [{ t: "No", w: 7 }, { t: "구분", w: 13, center: true }, { t: "동호회 및 커뮤니티명", w: 40, bold: true }, { t: "바로가기 링크", w: 46, link: true }, { t: "특이사항 1", w: 16, center: true }, { t: "특이사항 2", w: 48 }],
    rows: rows.map((c) => [cafeKind(c.name), c.name || "", c.id ? `https://cafe.naver.com/${c.id}` : "", c.joined ? "가입됨" : "", ""]),
  });
}

export function exportYoutubeList(list) {
  const rows = list.filter((c) => c.id || c.name);
  return exportReportList({
    title: "관심 유튜브 모니터링 채널 리스트", sheet: "관심 유튜브", file: "관심_유튜브_모니터링_채널_리스트",
    cols: [{ t: "No", w: 7 }, { t: "채널명", w: 36, bold: true }, { t: "채널 ID", w: 35 }, { t: "바로가기 링크", w: 68, link: true }, { t: "필수 수집", w: 12, center: true }, { t: "특이사항", w: 40 }],
    rows: rows.map((c) => [c.name || "", c.id || "", c.id ? `https://www.youtube.com/channel/${c.id}` : "", c.must ? "O" : "", ""]),
  });
}

// 보고용 목록 양식 — 1행 제목 · 2행 기준 시각 · 3행 남색 머리글 · 징검다리 줄(조건부 서식) · No 는 수식 · 가로 인쇄
// cols[0] 은 No (자동), rows 는 No 를 뺀 나머지 칸 값
async function exportReportList({ title, sheet, file, cols, rows }) {
  if (!rows.length) return toast("내려받을 항목이 없습니다", "err");
  const ExcelJS = await loadExcelJs();
  const F = "Hyundai Sans Text KR";
  const NAVY = "FF0B2A5B";
  const L = String.fromCharCode(64 + cols.length); // 마지막 열 글자
  const thin = { style: "thin", color: { argb: "FF9AA3B2" } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };
  const wb = new ExcelJS.Workbook();
  wb.creator = "온라인 이슈 모니터링";
  const ws = wb.addWorksheet(sheet, { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
  ws.columns = cols.map((c) => ({ width: c.w }));
  ws.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "3:3", margins: { left: .3, right: .3, top: .4, bottom: .4, header: .2, footer: .2 } };
  // 1행 제목
  ws.mergeCells(`A1:${L}1`);
  const t = ws.getCell("A1");
  t.value = title;
  t.font = { name: F, size: 18, bold: true, color: { argb: "FF1F3A8A" } };
  t.alignment = { vertical: "middle", horizontal: "center" };
  ws.getRow(1).height = 38;
  // 2행 기준 시각 (한국 시간)
  const k = new Date(Date.now() + 9 * 3600e3);
  const p2 = (v) => String(v).padStart(2, "0");
  const hh = k.getUTCHours();
  const from = String.fromCharCode(64 + Math.max(1, cols.length - 2));
  ws.mergeCells(`${from}2:${L}2`);
  const u = ws.getCell(`${from}2`);
  u.value = `(기준 : ${k.getUTCFullYear()}.${k.getUTCMonth() + 1}.${k.getUTCDate()}. ${hh < 12 ? "am" : "pm"} ${p2(hh % 12 || 12)}:${p2(k.getUTCMinutes())} · 총 ${rows.length}곳)`;
  u.font = { name: F, size: 10, bold: true, color: { argb: "FF1F2937" } };
  u.alignment = { vertical: "middle", horizontal: "right" };
  ws.getRow(2).height = 20;
  // 3행 머리글
  const head = ws.getRow(3);
  head.values = cols.map((c) => c.t);
  head.height = 26;
  head.eachCell((c) => {
    c.font = { name: F, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.alignment = { vertical: "middle", horizontal: "center" };
    c.border = { top: { style: "medium", color: { argb: NAVY } }, bottom: { style: "medium", color: { argb: NAVY } }, left: { style: "thin", color: { argb: "FFFFFFFF" } }, right: { style: "thin", color: { argb: "FFFFFFFF" } } };
  });
  rows.forEach((vals, i) => {
    // No 는 수식 (행을 넣고 빼도 번호가 저절로 맞음 · 나머지 칸이 모두 비면 빈칸)
    const rn = i + 4;
    const r = ws.addRow([{ formula: `IF(COUNTA($B${rn}:$${L}${rn})=0,"",ROW()-3)`, result: i + 1 }, ...vals]);
    r.height = 18;
    r.eachCell({ includeEmpty: true }, (cell, ci) => {
      const col = cols[ci - 1];
      const mid = ci === 1 || col.center;
      cell.font = { name: F, size: 10, bold: !!col.bold };
      cell.alignment = { vertical: "middle", horizontal: mid ? "center" : "left", indent: mid ? 0 : 1 };
      cell.border = border;
      if (col.link && cell.value) { const url = String(cell.value); cell.value = { text: url, hyperlink: url }; cell.font = { name: F, size: 10, color: { argb: "FF1F5FBF" }, underline: true }; }
    });
  });
  // 징검다리 줄 색 · 테두리는 조건부 서식 (행을 넣거나 지워도 저절로 다시 칠함 · 내용 있는 행만)
  ws.addConditionalFormatting({ ref: `A4:${L}${rows.length + 500}`, rules: [
    { type: "expression", priority: 1, formulae: [`AND(COUNTA($B4:$${L}4)>0,MOD(ROW(),2)=1)`], style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFCE4D6" } }, border } },
    { type: "expression", priority: 2, formulae: [`COUNTA($B4:$${L}4)>0`], style: { border } },
  ] });
  const buf = await wb.xlsx.writeBuffer();
  const ymd = `${String(k.getUTCFullYear()).slice(2)}${p2(k.getUTCMonth() + 1)}${p2(k.getUTCDate())}`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `${ymd}_${file}_${rows.length}곳.xlsx`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast(`엑셀 ${rows.length}곳을 내려받았습니다`);
}
