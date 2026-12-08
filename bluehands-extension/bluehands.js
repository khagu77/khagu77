// 블루핸즈/하이테크센터 정비 예약 관련 주간 보고서
// 1) 기사목록 파일(모니터링 사이트의 .xls = HTML 표)에서 네이버 카페 글을 읽고
// 2) 지난 보고서에 없는 글만 탭으로 열어 작성자(닉네임)를 확인한다.
//    본문이 안 보이면 네이버 검색 카페 탭에서 제목으로 같은 글을 찾아 그 링크로 들어가 확인하고,
//    '처음부터 검색으로 들어갈 카페'(넥쏘카페·영운모)는 바로 검색으로 들어간다. 그래도 못 보면 패스.
//    삭제된 게시물(삭제되었거나 존재하지 않는 글 - 알림창으로 알려 주는 경우 포함)은 목록에 빨간 취소선으로 표시하고
//    엑셀에는 넣지 않는다(연번도 주지 않음).
// 3) 지난 보고서 아래에 날짜순으로 이어 쓰고(연번·작성자·URL), 파일명 앞 날짜를 오늘로 바꿔 받는다.
// 4) 받은 보고서의 모든 행을 DB 목록(이 PC 크롬 저장소)에 모은다.
// 네이버 API 는 부르지 않는다 - 화면(탭)을 열어 보이는 내용만 읽는다(cafe-common.js).

const DEFAULT_SEARCH_FIRST = "nexocafe\n넥쏘카페\n영운모";
const DEFAULT_SEARCH_URL = "https://search.naver.com/search.naver?ssc=tab.cafe.all&query={q}";
const DEFAULT_REPORT_NAME = "정비 예약 관련 게시물 보고서.xlsx";
const DEFAULT_SHEET_NAME = "정비 예약 모니터링";
const CHANNEL = "동호회";
const HEADERS = ["No", "채널", "채널명", "작성일", "제목", "작성자", "URL"];

let items = []; // { key, srcNo, date, cafe, title, url, slug, cafeId, articleId, state, author, status, note, no }
let listName = "";
let report = null; // { name, bytes, info }
let db = {}; // 글 키 → { no, channel, cafe, date, title, author, url, file, savedAt }
let history = [];
let cafeSlugs = {};
let running = false;
let stopRequested = false;

// ---------------------------------------------------------------------------
// 공통
// ---------------------------------------------------------------------------

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

function log(text) {
  const box = $("#log");
  box.hidden = false;
  const line = document.createElement("div");
  line.textContent = text;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

function setSummary(text, cls = "") {
  $("#summary").textContent = text;
  $("#summary").className = `summary ${cls}`;
}

function setHint(sel, text, cls = "") {
  $(sel).textContent = text;
  $(sel).className = `hint ${cls}`;
}

// 같은 글인지 비교하는 키: '카페주소/글번호' (카페 번호만 알면 'id:번호/글번호')
function articleKey(url) {
  const p = parseArticleUrl(url);
  if (!p.articleId) return clean(url).toLowerCase();
  const cafe = p.cafeUrl ? p.cafeUrl.toLowerCase() : p.cafeId ? `id:${p.cafeId}` : "";
  return `${cafe}/${p.articleId}`;
}

function sameArticle(a, b) {
  if (a === b) return true;
  const [ca, ia] = [a.slice(0, a.lastIndexOf("/")), a.slice(a.lastIndexOf("/") + 1)];
  const [cb, ib] = [b.slice(0, b.lastIndexOf("/")), b.slice(b.lastIndexOf("/") + 1)];
  if (ia !== ib || !ia) return false;
  // 한쪽이 카페 번호로만 되어 있으면 기억해 둔 영문 주소로 맞춰 본다
  const slugOf = (c) => (c.startsWith("id:") ? (cafeSlugs[c.slice(3)] || "").toLowerCase() || c : c);
  return slugOf(ca) === slugOf(cb);
}

function normalizeUrl(raw) {
  const p = parseArticleUrl(raw);
  if (!p.articleId || !/naver\.com/i.test(String(raw))) return { url: clean(raw), slug: "", cafeId: "", articleId: "" };
  const slug = p.cafeUrl || (p.cafeId && cafeSlugs[p.cafeId]) || "";
  const url = slug ? shortArticleUrl(slug, p.articleId) : `https://cafe.naver.com/f-e/cafes/${p.cafeId}/articles/${p.articleId}`;
  return { url, slug, cafeId: p.cafeId || "", articleId: p.articleId };
}

// "2026-10-12 09:59:00", "2026.10.12. 09:59", 엑셀 날짜 일련번호 → Date
function toDate(v) {
  if (v instanceof Date) return isNaN(v) ? null : v;
  if (typeof v === "number" && isFinite(v) && v > 20000) {
    const ms = Math.round(v * 86400000) + Date.UTC(1899, 11, 30);
    const u = new Date(ms);
    return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds());
  }
  const m = String(v ?? "").match(/(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
}

const dateText = (d) => (d ? formatDateTime(d) : "");

function ymdNumber(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

// ---------------------------------------------------------------------------
// 설정
// ---------------------------------------------------------------------------

async function loadSettings() {
  const s = await chrome.storage.local
    .get(["bhSearchFirst", "bhSearchUrl", "bhKeepGaps", "bhExtraHolidays", "bhDb", "bhHistory", "bhReadMode", "bhSheetName"])
    .catch(() => ({}));
  $("#searchFirst").value = s.bhSearchFirst ?? DEFAULT_SEARCH_FIRST;
  $("#searchUrl").value = s.bhSearchUrl || DEFAULT_SEARCH_URL;
  $("#keepGaps").checked = s.bhKeepGaps ?? true;
  $("#extraHolidays").value = s.bhExtraHolidays || "";
  $("#readMode").value = s.bhReadMode === "window" ? "window" : "hidden";
  $("#sheetName").value = s.bhSheetName ?? DEFAULT_SHEET_NAME;
  db = s.bhDb || {};
  history = s.bhHistory || [];
  cafeSlugs = await loadCafeSlugs();
}

function saveSettings() {
  let url = $("#searchUrl").value.trim() || DEFAULT_SEARCH_URL;
  if (!url.includes("{q}")) url = url.replace(/([?&]query=)[^&#]*/, "$1{q}");
  if (!url.includes("{q}")) url += `${url.includes("?") ? "&" : "?"}query={q}`;
  $("#searchUrl").value = url;
  return chrome.storage.local
    .set({
      bhSearchFirst: $("#searchFirst").value,
      bhSearchUrl: url,
      bhKeepGaps: $("#keepGaps").checked,
      bhExtraHolidays: $("#extraHolidays").value,
      bhReadMode: $("#readMode").value,
      bhSheetName: $("#sheetName").value.trim(),
    })
    .catch(() => {});
}

function searchFirstWords() {
  return $("#searchFirst").value.split(/[\r\n,]+/).map(clean).filter(Boolean);
}

function isSearchFirst(x) {
  return searchFirstWords().some(
    (w) => (x.slug && w.toLowerCase() === x.slug.toLowerCase()) || (x.cafe && x.cafe.replace(/\s+/g, "").includes(w.replace(/\s+/g, ""))),
  );
}

// ---------------------------------------------------------------------------
// 보고 일정
// ---------------------------------------------------------------------------

// 업로드할 게시글 기간: 지난 보고일 오전 10:00 ~ 이번 보고일 오전 10:00
const UPLOAD_HOUR = 10;

function koreanDateTime(d, hour = UPLOAD_HOUR) {
  const ampm = hour < 12 ? "오전" : "오후";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${ampm} ${pad(h12)}:00`;
}

function uploadWindowText(plan) {
  return `${koreanDateTime(plan.prev.day)} ~ ${koreanDateTime(plan.next.day)}까지 게시글 파일 업로드 하세요.`;
}

async function renderSchedule() {
  const extra = parseExtraHolidays($("#extraHolidays").value);
  const plan = reportSchedule(new Date(), extra);
  const { bhLastReportDay } = await chrome.storage.local.get("bhLastReportDay").catch(() => ({}));
  const moved = (w) => (w.moved ? ` - 월요일 ${dayLabel(w.monday)}이 ${w.reason}이라 다음 근무일에 보고` : "");
  const box = $("#schedule");
  if (plan.isReportDay) {
    const done = bhLastReportDay === ymd(plan.today);
    box.className = done ? "schedule" : "schedule due";
    box.textContent = done
      ? `✔ 오늘 ${dayLabel(plan.today)} 주간 보고서를 받았습니다${moved(plan.next)}.`
      : `오늘 ${dayLabel(plan.today)}은 주간 보고일입니다${moved(plan.next)}.`;
  } else {
    box.className = "schedule";
    box.textContent = `다음 보고일: ${dayLabel(plan.next.day)}${moved(plan.next)} · 지난 보고일: ${dayLabel(plan.prev.day)}`;
  }
  // 옆에 빨간 둥근 상자: 이번 보고에 올릴 게시글 기간
  const pill = document.createElement("span");
  pill.className = "upload-window";
  pill.textContent = uploadWindowText(plan);
  box.appendChild(pill);
}

// ---------------------------------------------------------------------------
// 1. 기사목록 파일 읽기
// ---------------------------------------------------------------------------

// 표(2차원 배열)에서 머리글 줄을 찾아 열 위치를 정한다
function findColumns(table) {
  const pick = (cells, re) => cells.findIndex((c) => re.test(clean(c)));
  for (let r = 0; r < Math.min(table.length, 20); r++) {
    const cells = table[r].map((c) => clean(c));
    const title = pick(cells, /^제목$/);
    const url = pick(cells, /^(link|url|주소|링크|원문)$/i);
    if (title < 0 || url < 0) continue;
    return {
      header: r,
      title,
      url,
      cafe: pick(cells, /^(출처|채널명|카페명?|매체명?|사이트명?)$/),
      date: pick(cells, /^(작성시간|작성일시?|게시일시?|등록일시?)$/),
      no: pick(cells, /^(no|연번|순번|번호)$/i),
      // 새 기사목록(YYMMDD_관심_동호회_게시물_N건.xlsx): 작성자 · 카테고리(동호회) 열이 함께 있음
      author: pick(cells, /^(작성자|닉네임|글쓴이)$/),
      category: pick(cells, /^(카테고리|채널|분류)$/),
    };
  }
  throw new Error("머리글(제목 · Link)을 찾지 못했습니다. 모니터링 사이트에서 받은 기사목록 파일인지 확인해 주세요.");
}

async function readTableFromFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const wb = await XlsxTemplate.Workbook.open(bytes);
    const rows = await wb.readRows(wb.sheetNames()[0]);
    return rows.map((r) => {
      const arr = [];
      for (const [col, v] of Object.entries(r.cells)) {
        let n = 0;
        for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
        arr[n - 1] = v;
      }
      return Array.from(arr, (v) => v ?? "");
    });
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    throw new Error("예전 엑셀(.xls) 형식이라 읽지 못합니다. 엑셀에서 열어 '다른 이름으로 저장 → Excel 통합 문서(.xlsx)'로 바꾼 뒤 골라 주세요.");
  let text = new TextDecoder("utf-8").decode(bytes);
  if (/charset\s*=\s*["']?(euc-kr|ks_c_5601|cp949)/i.test(text.slice(0, 2000))) text = new TextDecoder("euc-kr").decode(bytes);
  const doc = new DOMParser().parseFromString(text, "text/html");
  const table = [...doc.querySelectorAll("table")].find((t) => /제목/.test(t.textContent)) || doc.querySelector("table");
  if (!table) throw new Error("파일에서 표를 찾지 못했습니다.");
  return [...table.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("th, td")].map((td) => td.textContent));
}

async function loadListFile(file) {
  if (!file) return;
  setHint("#listInfo", "파일 읽는 중…");
  try {
    const table = await readTableFromFile(file);
    const col = findColumns(table);
    const rows = [];
    table.slice(col.header + 1).forEach((cells, i) => {
      const title = clean(cells[col.title]);
      const raw = clean(cells[col.url]);
      if (!title && !raw) return;
      const n = normalizeUrl(raw);
      rows.push({
        key: articleKey(n.url),
        srcNo: col.no >= 0 ? Number(cells[col.no]) || i + 1 : i + 1,
        date: col.date >= 0 ? toDate(cells[col.date]) : null,
        cafe: col.cafe >= 0 ? clean(cells[col.cafe]) : "",
        title,
        ...n,
        channel: col.category >= 0 && /동호회|카페/.test(clean(cells[col.category])) ? clean(cells[col.category]) : CHANNEL,
        state: n.articleId ? "new" : "notcafe",
        // 기사목록에 작성자가 있으면 그대로 쓰고, 빈 글만 찾아서 채운다
        author: n.articleId && col.author >= 0 ? clean(cells[col.author]) : "",
        status: n.articleId && col.author >= 0 && clean(cells[col.author]) ? "file" : "",
        note: n.articleId ? "" : "네이버 카페 글 주소가 아님",
      });
    });
    if (!rows.length) throw new Error("글이 하나도 없습니다.");
    // 날짜순(오래된 글 먼저). 같은 시간이면 기사목록에서 아래쪽(먼저 올라온) 글 먼저
    rows.sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0) || b.srcNo - a.srcNo);
    items = rows;
    listName = file.name;
    const dates = rows.map((x) => x.date).filter(Boolean);
    const span = dates.length ? ` (${dateText(dates[0])} ~ ${dateText(dates[dates.length - 1])})` : "";
    const given = rows.filter((x) => x.status === "file").length;
    const blank = rows.filter((x) => x.state === "new" && !x.author).length;
    setHint(
      "#listInfo",
      `✔ ${file.name} - 글 ${rows.length}개${span}` +
        (col.author >= 0 ? ` · 작성자 있음 ${given}개 · 빈 작성자 ${blank}개(이것만 찾아서 채웁니다)` : ""),
      "ok",
    );
    $("#log").innerHTML = "";
    $("#log").hidden = true;
    setSummary("");
    setHint("#saveInfo", "");
    markDuplicates();
    persist();
  } catch (e) {
    setHint("#listInfo", `파일을 읽지 못했습니다: ${e.message}`, "err");
  }
}

// ---------------------------------------------------------------------------
// 2. 지난 보고서 파일
// ---------------------------------------------------------------------------

function pickReportSheet(wb) {
  return wb.sheetNames()[0];
}

// 보고서 시트 → 머리글 행, 마지막 행·연번, 서식 견본 행, 전체 행(DB 용)
async function analyzeReport(wb) {
  const sheet = pickReportSheet(wb);
  const rows = await wb.readRows(sheet);
  const head = rows.find((r) => Object.values(r.cells).some((v) => /^url$/i.test(clean(v))));
  if (!head) throw new Error("머리글(No · 채널 · 채널명 · 작성일 · 제목 · 작성자 · URL)을 찾지 못했습니다.");
  const colOf = {};
  for (const [c, v] of Object.entries(head.cells)) colOf[clean(v)] = c;
  const C = (name, fallback) => colOf[name] || fallback;
  const cols = { no: C("No", "A"), channel: C("채널", "B"), cafe: C("채널명", "C"), date: C("작성일", "D"), title: C("제목", "E"), author: C("작성자", "F"), url: C("URL", "G") };
  const data = rows.filter((r) => r.r > head.r && Object.values(r.cells).some((v) => clean(v)));
  let lastNo = 0;
  const records = [];
  for (const r of data) {
    const no = Number(r.cells[cols.no]);
    if (Number.isFinite(no)) lastNo = Math.max(lastNo, no);
    const d = toDate(r.cells[cols.date]);
    const url = clean(r.cells[cols.url]);
    records.push({
      no: Number.isFinite(no) ? no : "",
      channel: clean(r.cells[cols.channel]) || CHANNEL,
      cafe: clean(r.cells[cols.cafe]),
      date: dateText(d),
      title: clean(r.cells[cols.title]),
      author: clean(r.cells[cols.author]),
      url,
    });
  }
  const lastRow = data.length ? Math.max(...data.map((r) => r.r)) : head.r;
  const sameFormat = HEADERS.every((h, i) => colOf[h] === String.fromCharCode(65 + i));
  return { sheet, headerRow: head.r, lastRow, lastNo, styleRow: data.length ? lastRow : head.r + 1, records, sameFormat };
}

async function loadReportFile(file) {
  if (!file) return; // 파일 고르기 창을 그냥 닫은 경우: 고른 파일 그대로
  report = null;
  setHint("#reportInfo", "파일 읽는 중…");
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = await analyzeReport(await XlsxTemplate.Workbook.open(bytes));
    report = { name: file.name, bytes, info };
    chrome.storage.local.set({ bhReport: { name: file.name, b64: toBase64(bytes) } }).catch(() => {});
    try {
      localStorage.setItem("bhReportName", file.name);
    } catch {
      /* 무시 */
    }
  } catch (e) {
    setHint("#reportInfo", `파일을 읽지 못했습니다: ${e.message}`, "err");
    markDuplicates();
    return;
  }
  renderReportInfo();
  markDuplicates();
}

async function clearReportFile() {
  report = null;
  $("#reportFile").value = "";
  await chrome.storage.local.remove("bhReport").catch(() => {});
  renderReportInfo();
  markDuplicates();
}

function rememberedReportName() {
  try {
    return localStorage.getItem("bhReportName") || DEFAULT_REPORT_NAME;
  } catch {
    return DEFAULT_REPORT_NAME;
  }
}

function dbRecords() {
  return Object.values(db);
}

function dbMaxNo() {
  return dbRecords().reduce((m, r) => (Number.isFinite(Number(r.no)) && r.no !== "" ? Math.max(m, Number(r.no)) : m), 0);
}

function renderReportInfo() {
  if (report) {
    const i = report.info;
    setHint(
      "#reportInfo",
      `✔ ${report.name} - '${i.sheet}' 시트 ${i.records.length.toLocaleString()}행(마지막 연번 ${i.lastNo.toLocaleString()}) 아래에 이어 씁니다. ` +
        `받을 파일: ${datedFileName(report.name)}` +
        (i.sameFormat ? "" : " ⚠ 머리글 순서가 양식(No·채널·채널명·작성일·제목·작성자·URL)과 달라요 - 새 행은 양식 순서로 씁니다."),
      i.sameFormat ? "ok" : "err",
    );
    $("#clearReport").hidden = false;
  } else {
    $("#clearReport").hidden = true;
    const n = dbRecords().length;
    setHint(
      "#reportInfo",
      n
        ? `파일을 고르지 않으면 DB 목록 ${n.toLocaleString()}행(마지막 연번 ${dbMaxNo().toLocaleString()}) + 이번 글(${(dbMaxNo() + 1).toLocaleString()}번부터)로 ` +
          `같은 양식의 파일을 만듭니다 (${datedFileName(rememberedReportName())}). 행 수와 연번이 다른 건 패스·삭제로 비운 연번 때문입니다.`
        : `파일을 고르지 않으면 같은 양식의 새 파일로 받습니다 (${datedFileName(rememberedReportName())}).`,
    );
  }
}

// 지난 보고서(없으면 DB)에 이미 있는 글 표시
function markDuplicates() {
  // 글 키 → 보고서(없으면 DB)에 적혀 있는 작성자
  const have = report ? report.info.records.map((r) => [articleKey(r.url), r.author]) : Object.entries(db).map(([k, r]) => [k, r.author]);
  for (const x of items) {
    if (x.state === "notcafe" || x.state === "deleted") continue;
    const hit = have.find(([k]) => sameArticle(k, x.key));
    x.state = hit ? "dup" : "new";
    x.knownAuthor = hit ? clean(hit[1]) : "";
  }
  renderItems();
}

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

function baseNo() {
  return report ? report.info.lastNo : dbMaxNo();
}

// 연번: 날짜순. '패스한 글도 연번 자리 남기기'면 새 글 전체에, 아니면 작성자가 있는 글에만
function assignNumbers() {
  let no = baseNo();
  const keep = $("#keepGaps").checked;
  for (const x of items) {
    x.no = "";
    if (x.state !== "new") continue;
    if (keep || clean(x.author)) x.no = ++no;
  }
}

const STATUS_TEXT = {
  ok: ["✔ 확인", "ok"],
  search: ["✔ 확인(검색 경유)", "ok"],
  manual: ["✔ 직접 입력", "ok"],
  file: ["✔ 기사목록에 있음", "ok"],
  pass: ["패스", "err"],
  run: ["확인 중…", "run"],
  error: ["오류 - 이어서 진행 때 다시 확인", "err"],
};

function renderItems() {
  assignNumbers();
  const tbody = $("#items tbody");
  tbody.innerHTML = "";
  for (const x of items) {
    const tr = document.createElement("tr");
    tr.className = { new: "", dup: "dup", deleted: "deleted" }[x.state] ?? "skip";
    tr.innerHTML =
      '<td class="nowrap"></td><td class="nowrap"></td><td></td><td class="title"><a target="_blank" rel="noopener"></a></td>' +
      '<td class="url"></td><td></td><td class="st"></td>';
    const td = tr.children;
    td[0].textContent = x.no;
    td[1].textContent = dateText(x.date);
    td[2].textContent = x.cafe;
    td[3].firstChild.textContent = x.title;
    td[3].firstChild.href = x.url;
    td[4].textContent = x.url;
    if (x.state === "new" && clean(x.author) && !x.editing) {
      // 확인된 작성자 닉네임은 글자로 보여 주고, [수정]으로 고칠 수 있게
      td[5].innerHTML = '<b class="nick"></b> <button class="small edit">수정</button>';
      td[5].firstChild.textContent = x.author;
      const edit = td[5].querySelector("button");
      edit.disabled = running;
      edit.addEventListener("click", () => {
        x.editing = true;
        renderItems();
        [...document.querySelectorAll("#items input.author")].find((el) => el.dataset.key === x.key)?.focus();
      });
    }
    if (x.state === "new" && !(clean(x.author) && !x.editing)) {
      const input = document.createElement("input");
      input.type = "text";
      input.className = "author";
      input.dataset.key = x.key;
      input.value = x.author;
      input.placeholder = x.status === "pass" ? "패스 (직접 입력 가능)" : "";
      input.disabled = running;
      input.addEventListener("change", () => {
        x.editing = false;
        x.author = clean(input.value);
        x.status = x.author ? "manual" : x.status === "manual" ? "" : x.status;
        renderItems();
        persist();
      });
      td[5].appendChild(input);
    }
    if (x.state === "new") {
      const [text, cls] = STATUS_TEXT[x.status] || ["", ""];
      td[6].textContent = text + (x.note && x.status === "pass" ? ` - ${x.note}` : "");
      td[6].className = `st ${cls}`;
    } else if (x.state === "deleted") {
      // 삭제된 게시물: 빨간 취소선으로 남겨 두고 엑셀에는 넣지 않는다
      td[6].innerHTML = '<span class="del-label">삭제된 게시물</span> <button class="small undo" title="삭제된 글이 아니면 다시 목록에 넣습니다">되돌리기</button>';
      td[6].className = "st";
      const undo = td[6].querySelector("button");
      undo.disabled = running;
      undo.addEventListener("click", () => {
        x.state = "new";
        x.note = "";
        markDuplicates();
        persist();
      });
    } else {
      if (x.state === "dup" && x.knownAuthor) {
        td[5].innerHTML = '<span class="nick known"></span>';
        td[5].firstChild.textContent = x.knownAuthor;
      }
      td[6].textContent = x.state === "dup" ? "이미 보고서에 있음" : x.note;
    }
    tbody.appendChild(tr);
  }
  $("#itemsBox").hidden = !items.length;
  updateCounts();
}

function updateCounts() {
  const fresh = items.filter((x) => x.state === "new");
  const done = fresh.filter((x) => clean(x.author));
  const passed = fresh.filter((x) => !clean(x.author) && x.status === "pass");
  const dup = items.filter((x) => x.state === "dup").length;
  const other = items.filter((x) => x.state === "notcafe").length;
  const deleted = items.filter((x) => x.state === "deleted");
  $("#itemCount").textContent =
    `전체 ${items.length}개 · 새 글 ${fresh.length}개(작성자 확인 ${done.length}` +
    (fresh.some((x) => x.status === "file") ? ` - 기사목록에 있음 ${fresh.filter((x) => x.status === "file").length}` : "") +
    ` · 패스 ${passed.length} · 남음 ${fresh.length - done.length - passed.length})` +
    (dup ? ` · 이미 보고서에 있음 ${dup}개` : "") +
    (other ? ` · 카페 글 아님 ${other}개` : "") +
    (deleted.length ? ` · 삭제된 게시물 ${deleted.length}개(엑셀에서 뺌)` : "");
  const todo = pendingItems();
  const started = fresh.some((x) => x.status && x.status !== "run");
  $("#start").disabled = running || (!todo.length && !passed.length);
  $("#start").textContent = running
    ? "작성자 확인 중…"
    : todo.length
      ? started
        ? `이어서 진행 (남은 ${todo.length}개)`
        : "작성자 확인 시작"
      : passed.length
        ? "패스한 글 다시 확인"
        : "작성자 확인 완료";
  $("#resumeBox").hidden = running || !(started && todo.length);
  $("#resumeText").textContent = `작성자 확인이 ${fresh.length - todo.length}/${fresh.length}개에서 멈춰 있습니다. 끝난 글은 건너뛰고 남은 ${todo.length}개부터 이어서 확인합니다.`;
  renderWeekCompare();
  $("#save").disabled = running || !done.length;
  $("#stop").disabled = !running;
}

// 아직 확인하지 않은 글(처음 · 중지 · 오류로 남은 글) - '이어서 진행'의 대상
function pendingItems() {
  return items.filter((x) => x.state === "new" && !clean(x.author) && x.status !== "pass");
}

// 전주 대비: 이번 주 새로 넣은 글 수 ↔ 전주에 새로 넣은 글 수의 증감
const weekOf = (t) => ymd(reportDayOfWeek(new Date(t)).monday);

// 그 시각(at) 이전, 다른 주에 받은 보고서 중 가장 최근 기록의 '새로 넣은 글' 수 (같은 주에 다시 받은 기록은 건너뜀)
function prevWeekAdded(at, list = history) {
  const week = weekOf(at);
  const h = [...list].sort((x, y) => y.at - x.at).find((x) => x.at < at && weekOf(x.at) !== week && Number.isFinite(x.added));
  return h ? h.added : null;
}

function weekCompare() {
  const added = items.filter((x) => x.state === "new" && clean(x.author));
  const addedKeys = added.map((x) => x.key);
  const notAdded = (k) => !addedKeys.some((a) => sameArticle(a, k));
  const source = report ? report.info.records : dbRecords();
  // 누적: 지난 보고서(없으면 DB) 행 + 이번 글 (엑셀을 받은 뒤에는 이번 글이 DB 에 들어가 있으므로 빼고 셈)
  const before = source.filter((r) => notAdded(articleKey(r.url))).length;
  // 전주 신규: 받은 보고서 기록에서, 없으면 이번 기사목록 첫 글 직전 7일 동안의 글 수
  let prev = prevWeekAdded(Date.now());
  if (prev === null) {
    const times = items.filter((x) => x.date && x.state !== "notcafe").map((x) => x.date.getTime());
    if (times.length) {
      const start = Math.min(...times);
      prev = source.filter((r) => {
        const d = toDate(r.date);
        return d && d.getTime() >= start - 7 * 86400e3 && d.getTime() < start && notAdded(articleKey(r.url));
      }).length;
    }
  }
  return { total: before + added.length, now: added.length, prev, diff: prev === null ? null : added.length - prev };
}

function diffHtml(diff) {
  if (diff === null || diff === undefined) return '<span class="same">전주 기록 없음</span>';
  return diff > 0
    ? `<span class="up">▲ ${diff.toLocaleString()} 건</span>`
    : diff < 0
      ? `<span class="down">▼ ${(-diff).toLocaleString()} 건</span>`
      : `<span class="same">– 0 건</span>`;
}

function compareHtml(c) {
  return (
    `이번 주 신규 <b>${c.now.toLocaleString()}건</b>` +
    (c.prev === null ? "" : ` · 전주 신규 ${c.prev.toLocaleString()}건 대비 `) +
    diffHtml(c.diff) +
    ` <span class="hint">(누적 ${c.total.toLocaleString()}건)</span>`
  );
}

function renderWeekCompare() {
  const box = $("#weekCompare");
  const c = weekCompare();
  box.hidden = !items.length || !items.some((x) => x.state === "new" || x.state === "dup");
  box.innerHTML = compareHtml(c) + (pendingItems().length ? ' <span class="hint">(작성자 확인된 글 기준 · 확인 중)</span>' : "");
}

function persist() {
  const plain = items.map((x) => ({ ...x, editing: false, date: x.date ? x.date.getTime() : null }));
  chrome.storage.local.set({ bhLast: { items: plain, listName, at: Date.now() } }).catch(() => {});
}

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function restoreLast() {
  const { bhLast, bhReport } = await chrome.storage.local.get(["bhLast", "bhReport"]).catch(() => ({}));
  // 지난번에 고른 보고서 파일도 다시 불러온다(창을 닫았다 열어도 이어서 진행할 수 있게)
  if (bhReport?.b64 && !report) {
    try {
      const bytes = fromBase64(bhReport.b64);
      report = { name: bhReport.name, bytes, info: await analyzeReport(await XlsxTemplate.Workbook.open(bytes)) };
      renderReportInfo();
      $("#reportInfo").textContent += " (지난번에 고른 파일)";
    } catch {
      report = null;
    }
  }
  if (!bhLast?.items?.length) return;
  items = bhLast.items.map((x) => ({ ...x, date: x.date ? new Date(x.date) : null, status: x.status === "run" ? "" : x.status }));
  listName = bhLast.listName || "";
  setHint("#listInfo", `지난번에 읽은 ${listName} (${new Date(bhLast.at).toLocaleString()}) - 새 파일을 고르면 바뀝니다.`);
  markDuplicates();
}

// ---------------------------------------------------------------------------
// 화면에서 읽기 (각 프레임 안에서 실행 - 혼자 동작해야 함)
// ---------------------------------------------------------------------------

// 게시글 화면: 작성자 닉네임 · 본문이 보이는지 · 막힘 안내
function readAuthorInFrame() {
  const top = window === window.top;
  let alerted = ""; // bh-alert.js 가 막아 둔 알림창 글자 (삭제된 게시물 등)
  try {
    alerted = sessionStorage.getItem("bhAlert") || "";
  } catch {
    /* 무시 */
  }
  const text = `${(document.body && document.body.innerText) || ""}\n${alerted}`;
  const blocked =
    /(카페\s*)?멤버(만|에게만)\s*(볼|읽|열람|공개)|가입\s*(후|하시면|해야)\s*.{0,10}(볼|읽|열람|이용)|등급이?\s*.{0,10}(되면|이상).{0,10}(볼|읽|열람)|열람\s*권한|권한이\s*없|비공개\s*(게시|글|처리)/.test(text);
  const deleted =
    /삭제되었거나\s*(존재하지|없는)|존재하지\s*않는\s*(게시|글)|(게시글|게시물|글)이\s*삭제(되었|됐|된)|삭제된\s*(게시글|게시물|글)(입니다)?\s*[.!]?\s*$|작성자가\s*삭제|이동되었거나\s*삭제/m.test(
      text,
    );
  const pick = (sels) => {
    for (const s of sels) {
      for (const el of document.querySelectorAll(s)) {
        const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
        if (t) return t;
      }
    }
    return "";
  };
  const nick = pick([
    ".ArticleContentBox .article_writer .nickname",
    ".ArticleContentBox .WriterInfo .nickname",
    ".ArticleContentBox .nick_box .nickname",
    ".article_header .WriterInfo .nickname",
    ".article_header .nick_box .nickname",
    ".article_header .nickname",
    ".WriterInfo .nickname",
    ".ArticleWriterProfile .nickname",
    ".article_writer .nickname",
    ".article_writer strong",
    "td.p-nick a",
    ".post_writer .nick",
    ".post_title .nick .ellip",
    ".user_wrap .nick",
  ]);
  const bodyEl = document.querySelector(
    ".ArticleContentBox .article_container, .se-main-container, .ContentRenderer, .article_viewer, #tbody, #postContent, .post_cont, #postViewArea",
  );
  const hasBody = !!bodyEl && (((bodyEl.innerText || "").trim().length > 0) || !!bodyEl.querySelector("img, video, iframe"));
  const title = pick([".ArticleContentBox .title_text", ".article_header .title_text", "h3.title_text", ".tit-box .b", ".post_title h2"]);
  const alertDeleted =
    !!alerted && /삭제되었거나|존재하지\s*않는|삭제된\s*(게시|글)|(게시글|게시물|글)이\s*삭제|이동되었거나\s*삭제/.test(alerted);
  return { href: location.href, top, nick, hasBody, blocked, deleted, alertDeleted, alerted, title, login: /nid\.naver\.com/.test(location.href) };
}

// 네이버 검색 결과: 같은 글(글번호 · 카페 주소)로 가는 링크
function findArticleLinkInFrame(articleId, slug) {
  const text = (document.body && document.body.innerText) || "";
  const noResult = /검색\s*결과가\s*없|검색결과가\s*없|일치하는\s*(검색\s*)?결과가\s*없/.test(text);
  const hits = [];
  const seen = new Set();
  for (const a of document.querySelectorAll("a[href], a[data-url]")) {
    for (const h of [a.href, a.getAttribute("data-url") || ""]) {
      if (!h || seen.has(h)) continue;
      let s = "";
      let id = "";
      let m = h.match(/^https?:\/\/(?:m\.)?cafe\.naver\.com\/([A-Za-z0-9_-]+)\/(\d+)(?:[/?#]|$)/);
      if (m && !/^(f-e|ca-fe|cafes)$/.test(m[1])) [s, id] = [m[1], m[2]];
      else if (/cafe\.naver\.com/.test(h)) {
        m = h.match(/\/articles\/(\d+)/) || h.match(/[?&]articleid=(\d+)/i);
        if (m) id = m[1];
        const k = h.match(/\/cafes\/([A-Za-z][\w-]*)\/articles/);
        if (k) s = k[1];
      }
      if (id !== String(articleId)) continue;
      if (s && slug && s.toLowerCase() !== String(slug).toLowerCase()) continue;
      seen.add(h);
      hits.push({ href: h, art: /[?&]art=/.test(h), text: (a.innerText || "").trim().slice(0, 120) });
    }
  }
  hits.sort((x, y) => y.art - x.art || y.text.length - x.text.length);
  return { hits, noResult, top: window === window.top, href: location.href };
}

// ---------------------------------------------------------------------------
// 탭 다루기
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 보이지 않게 글 열기
// 기본: 이 화면 안의 보이지 않는 틀(iframe)에 글을 연다 - 탭·창이 전혀 뜨지 않는다.
// 틀에서 화면이 열리지 않으면 최소화된 창 하나를 만들어 그 안에서 연다(작업이 끝나면 닫음).
// ---------------------------------------------------------------------------

let myTabId = null;
let bgWindow = null; // { windowId, tabId }
let readMode = "hidden"; // 이번 작업에서 틀이 안 되면 "window" 로 바뀜
const FRAME_RULE_ID = 701;

// 이 화면(탭) 안의 틀에 한해 네이버의 '틀 안에서 열지 마세요' 머리글을 뺀다
async function allowFraming() {
  if (myTabId === null) myTabId = (await chrome.tabs.getCurrent())?.id ?? -1;
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [FRAME_RULE_ID],
    addRules: [
      {
        id: FRAME_RULE_ID,
        priority: 1,
        action: {
          type: "modifyHeaders",
          responseHeaders: [
            { header: "x-frame-options", operation: "remove" },
            { header: "content-security-policy", operation: "remove" },
            { header: "content-security-policy-report-only", operation: "remove" },
          ],
        },
        condition: { tabIds: [myTabId], requestDomains: ["naver.com"], resourceTypes: ["sub_frame"] },
      },
    ],
  });
}

async function openHiddenPage(url) {
  await allowFraming();
  const frame = document.createElement("iframe");
  frame.className = "hidden-reader";
  // allow-top-navigation 을 주지 않아 글 화면이 이 화면을 다른 곳으로 보내지 못한다. 알림창도 뜨지 않는다.
  frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-popups");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  const loaded = (ms = 30000) =>
    new Promise((res) => {
      const t = setTimeout(res, ms);
      frame.addEventListener("load", () => (clearTimeout(t), res()), { once: true });
    });
  let wait = loaded();
  frame.src = url;
  document.body.appendChild(frame);
  await wait;
  await sleep(3000);
  const frames = async () =>
    ((await chrome.webNavigation.getAllFrames({ tabId: myTabId }).catch(() => [])) || []).filter(
      (f) => f.frameId !== 0 && /^https?:/.test(f.url),
    );
  return {
    async run(func, args = []) {
      const list = await frames();
      const res = await Promise.all(
        list.map((f) =>
          chrome.scripting
            .executeScript({ target: { tabId: myTabId, frameIds: [f.frameId] }, func, args })
            .then((r) => r[0]?.result)
            .catch(() => null),
        ),
      );
      return res.filter(Boolean);
    },
    // 틀 안에서 링크로 들어간다(검색 화면을 거쳐 온 것으로)
    async navigate(href) {
      const top = (await frames()).find((f) => f.parentFrameId === 0);
      wait = loaded();
      if (top)
        await chrome.scripting
          .executeScript({ target: { tabId: myTabId, frameIds: [top.frameId] }, func: (h) => (location.href = h), args: [href] })
          .catch(() => (frame.src = href));
      else frame.src = href;
      await wait;
      await sleep(3000);
    },
    close() {
      frame.remove();
    },
  };
}

async function openWindowPage(url) {
  let tabId = bgWindow ? await chrome.tabs.get(bgWindow.tabId).then((t) => t.id).catch(() => null) : null;
  if (!tabId) {
    const w = await chrome.windows.create({ url: "about:blank", state: "minimized", focused: false });
    bgWindow = { windowId: w.id, tabId: w.tabs[0].id };
    tabId = bgWindow.tabId;
  }
  const settle = async (nav) => {
    await nav;
    await sleep(3000);
  };
  const nav = waitForNavigation(tabId);
  await chrome.tabs.update(tabId, { url });
  await settle(nav);
  return {
    run: (func, args = []) => runInFrames(tabId, func, args),
    async navigate(href) {
      const n = waitForNavigation(tabId);
      await chrome.scripting
        .executeScript({ target: { tabId }, func: (h) => (location.href = h), args: [href] })
        .catch(() => chrome.tabs.update(tabId, { url: href }));
      await settle(n);
    },
    close() {},
  };
}

async function closeWindowPage() {
  if (bgWindow) await chrome.windows.remove(bgWindow.windowId).catch(() => {});
  bgWindow = null;
}

async function withPage(url, fn) {
  if (readMode === "hidden") {
    const page = await openHiddenPage(url);
    try {
      if ((await framesWithin(page, () => location.href)).length) return await fn(page);
    } finally {
      page.close();
    }
    log("  보이지 않는 틀에서 화면이 열리지 않아, 최소화된 창으로 바꿔 계속합니다");
    readMode = "window";
  }
  return fn(await openWindowPage(url));
}

async function framesWithin(page, func, args = [], ms = 8000) {
  // 화면이 멈춰도 기다리기만 하지 않도록 시간 제한
  return Promise.race([page.run(func, args), sleep(ms).then(() => [])]);
}

function waitForNavigation(tabId, ms = 30000) {
  return new Promise((resolve) => {
    let seenLoading = false;
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    function listener(id, info) {
      if (id !== tabId) return;
      if (info.status === "loading") seenLoading = true;
      if (info.status === "complete" && seenLoading) done();
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

// 열린 글 화면에서 작성자를 읽는다 → { author, hints } / { deleted } / { blocked } / { login } / {}
async function pollArticle(page) {
  let blockedSeen = 0;
  let deletedSeen = 0;
  for (let i = 0; i < 8; i++) {
    const frames = await framesWithin(page, readAuthorInFrame);
    // 삭제 알림창이 떴던 글은 바로 삭제된 게시물로
    if (frames.some((f) => f.alertDeleted)) return { deleted: true };
    const ok = frames.find((f) => f.nick && f.hasBody && !f.blocked);
    if (ok) {
      const hints = await framesWithin(page, cafeSlugHintsInFrame);
      return { author: ok.nick.replace(/\s*님$/, ""), title: ok.title, hints };
    }
    if (frames.some((f) => f.login)) return { login: true };
    // 삭제 안내는 본문·작성자가 없는 화면에서 두 번 연속 보일 때만 (본문 속 '삭제' 글자 오인 방지)
    if (frames.some((f) => f.deleted && !f.hasBody) && ++deletedSeen >= 2) return { deleted: true };
    if (frames.some((f) => f.blocked) && ++blockedSeen >= 2) return { blocked: true };
    await sleep(1500);
  }
  return {};
}

function failReason(r) {
  return r.login ? "로그인 화면이 나옴" : r.blocked ? "본문이 막혀 있음(멤버 공개 등)" : "본문이 보이지 않음";
}

async function readDirect(x) {
  return withPage(`${x.url}#bhcheck`, pollArticle); // #bhcheck: 이 화면의 알림창은 bh-alert.js 가 막고 기록
}

function searchUrlFor(q) {
  return ($("#searchUrl").value.trim() || DEFAULT_SEARCH_URL).replace("{q}", encodeURIComponent(q));
}

// 네이버 검색 카페 탭에서 제목으로 같은 글을 찾아, 그 검색 화면에서 링크로 들어가 확인한다
async function readViaSearch(x) {
  const queries = [x.title, `"${x.title}"`].filter((q, i, a) => q && a.indexOf(q) === i);
  for (let qi = 0; qi < queries.length; qi++) {
    log(`  네이버 검색(카페 탭): ${queries[qi]}`);
    const res = await withPage(searchUrlFor(queries[qi]), async (page) => {
      let link = null;
      for (let i = 0; i < 8 && !link; i++) {
        const frames = await framesWithin(page, findArticleLinkInFrame, [x.articleId, x.slug || ""]);
        link = frames.flatMap((f) => f.hits)[0] || null;
        if (!link && frames.some((f) => f.noResult)) break;
        if (!link) await sleep(1500);
      }
      if (!link) return { notFound: true };
      log(`  검색 결과의 링크로 들어갑니다`);
      await sleep(randomBetween([1000, 2500]));
      await page.navigate(link.href.replace(/#.*$/, "") + "#bhcheck");
      return { ...(await pollArticle(page)), link: link.href };
    });
    if (res.author || !res.notFound) return res;
    if (qi < queries.length - 1) await sleep(randomBetween(CAFE_PAGE_DELAY));
  }
  return { notFound: true };
}

async function findAuthor(x) {
  let first = null;
  if (!isSearchFirst(x)) {
    log(`  글 열기: ${x.url}`);
    first = await readDirect(x);
    if (first.author) return { ...first, via: "direct" };
    if (first.deleted) return { deleted: true };
    log(`  ${failReason(first)} → 네이버 검색으로 찾습니다`);
    await sleep(randomBetween(CAFE_PAGE_DELAY));
  } else {
    log(`  처음부터 검색으로 들어가는 카페입니다`);
  }
  const s = await readViaSearch(x);
  if (s.author) return { ...s, via: "search" };
  if (s.deleted) return { deleted: true };
  // 처음부터 검색으로 들어간 카페인데 검색에서 못 찾으면, 지워진 글인지 글 주소로 한 번 확인한다
  if (!first && s.notFound) {
    log(`  검색에서 못 찾아 글이 지워졌는지 글 주소로 확인합니다`);
    await sleep(randomBetween(CAFE_PAGE_DELAY));
    const d = await readDirect(x);
    if (d.deleted) return { deleted: true };
    if (d.author) return { ...d, via: "direct" };
  }
  return { reason: s.notFound ? "검색에서 같은 글을 찾지 못함" : `검색 링크로도 ${failReason(s)}` };
}

// 글을 연 화면에서 영문 카페 주소를 알게 되면 URL 을 짧은 형식으로 바꾼다
async function learnSlug(x, hints) {
  if (x.slug || !hints?.length) return;
  const slug = pickSlug(hints);
  if (!slug) return;
  x.slug = slug;
  if (x.cafeId) {
    await saveCafeSlug(x.cafeId, slug);
    cafeSlugs[x.cafeId] = slug;
  }
  x.url = shortArticleUrl(slug, x.articleId);
  x.key = articleKey(x.url);
}

// ---------------------------------------------------------------------------
// 카카오톡 '나에게 보내기' 알림 (kakao.js). 실패해도 작업은 그대로, 기록만 남긴다.
// 이 프로그램에는 자동 수집이 없으므로 직접 시작한 작성자 확인을 기준으로 알린다.
// ---------------------------------------------------------------------------

const KAKAO_HEAD = "[🧑🏻‍🔧 블루핸즈 정비 예약 🛠️]";
const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function kakaoSettings() {
  return { kakaoOn: $("#kakaoOn").checked, kakaoRestKey: $("#kakaoRestKey").value.trim(), kakaoSecret: $("#kakaoSecret").value.trim() };
}

async function saveKakaoSettings() {
  await chrome.storage.local.set(kakaoSettings()).catch(() => {});
}

// 머리말 아래 한 줄 띄우고 내용 (카카오 글자 수 200자 안)
function kakaoText(text) {
  return `${KAKAO_HEAD}\n\n${text}`;
}

async function kakaoNotify(text) {
  const s = kakaoSettings();
  if (!s.kakaoOn || !s.kakaoRestKey || typeof Kakao === "undefined") return;
  try {
    await Kakao.send(kakaoText(text), s);
  } catch (e) {
    log(`  카카오톡 알림을 보내지 못했습니다: ${e.message || e}`);
  }
}

async function renderKakaoStatus() {
  const st = typeof Kakao !== "undefined" ? await Kakao.status().catch(() => null) : null;
  const el = $("#kakaoStatus");
  if (st) {
    const until = st.refreshExp ? ymd(new Date(st.refreshExp)) : "";
    el.className = "hint ok";
    el.textContent = `✓ 연결됨${until ? ` (연결 유효 ~${until}, 알림을 보내면 자동 연장)` : ""}`;
  } else {
    el.className = "hint";
    el.textContent = "연결 안 됨";
  }
  $("#kakaoSummary").textContent = $("#kakaoOn").checked ? (st ? "켜짐 · 연결됨" : "켜짐 · 연결 안 됨") : "꺼짐";
}

async function initKakao() {
  const s = await chrome.storage.local.get(["kakaoOn", "kakaoRestKey", "kakaoSecret"]).catch(() => ({}));
  $("#kakaoOn").checked = !!s.kakaoOn;
  $("#kakaoRestKey").value = s.kakaoRestKey || "";
  $("#kakaoSecret").value = s.kakaoSecret || "";
  $("#kakaoRedirect").textContent = typeof Kakao !== "undefined" ? Kakao.redirectUri() : "";
  for (const id of ["kakaoOn", "kakaoRestKey", "kakaoSecret"])
    $(`#${id}`).addEventListener("change", async () => {
      await saveKakaoSettings();
      renderKakaoStatus();
    });
  $("#kakaoCopy").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("#kakaoRedirect").textContent).catch(() => {});
    $("#kakaoCopy").textContent = "복사됨 ✔";
    setTimeout(() => ($("#kakaoCopy").textContent = "복사"), 1500);
  });
  $("#kakaoConnect").addEventListener("click", async () => {
    await saveKakaoSettings(); // 누를 때 키를 바로 저장
    const s2 = kakaoSettings();
    $("#kakaoStatus").textContent = "카카오 로그인 창을 여는 중…";
    try {
      await Kakao.connect(s2.kakaoRestKey, s2.kakaoSecret);
      await renderKakaoStatus();
      $("#kakaoStatus").textContent += " · [📨 테스트 알림 보내기]로 확인해 보세요";
    } catch (e) {
      $("#kakaoStatus").className = "hint err";
      $("#kakaoStatus").textContent = `연결하지 못했습니다: ${e.message || e}`;
    }
  });
  $("#kakaoTest").addEventListener("click", async () => {
    await saveKakaoSettings();
    try {
      await Kakao.send(kakaoText(`📨 테스트 알림 (${hhmm()})\n작성자 확인이 시작·끝나면 이렇게 알려 드립니다.`), kakaoSettings());
      await renderKakaoStatus();
      $("#kakaoStatus").textContent += " · 테스트 알림을 보냈습니다 (카카오톡 '나와의 채팅' 확인)";
    } catch (e) {
      $("#kakaoStatus").className = "hint err";
      $("#kakaoStatus").textContent = `보내지 못했습니다: ${e.message || e}`;
    }
  });
  $("#kakaoDisconnect").addEventListener("click", async () => {
    await Kakao.disconnect();
    renderKakaoStatus();
  });
  renderKakaoStatus();
}

// ---------------------------------------------------------------------------
// [필수] 네이버 로그인 확인: 로그인이 풀려 있으면 수집을 시작하지 않고,
// 빨간 전체 화면 경고 + 긴급 사이렌으로 로그인을 먼저 하라고 알린다. 로그인되면 바로 이어서 시작.
// ---------------------------------------------------------------------------

let sirenTimer = null;
let sirenCtx = null;

// 위잉-위잉 사이렌 한 번 (소리 파일 없이 화면에서 만듦)
function sirenOnce() {
  try {
    sirenCtx = sirenCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (sirenCtx.state === "suspended") sirenCtx.resume().catch(() => {});
    const t0 = sirenCtx.currentTime;
    const osc = sirenCtx.createOscillator();
    const gain = sirenCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(650, t0);
    osc.frequency.linearRampToValueAtTime(1350, t0 + 0.45);
    osc.frequency.linearRampToValueAtTime(650, t0 + 0.9);
    osc.frequency.linearRampToValueAtTime(1350, t0 + 1.35);
    osc.frequency.linearRampToValueAtTime(650, t0 + 1.8);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.35, t0 + 0.05);
    gain.gain.setValueAtTime(0.35, t0 + 1.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.85);
    osc.connect(gain).connect(sirenCtx.destination);
    osc.start(t0);
    osc.stop(t0 + 1.9);
  } catch {
    /* 소리를 못 내도 경고 화면은 뜬다 */
  }
}

// 처음 1분은 3초마다, 그 뒤로는 20초마다 [소리 끄기] 전까지 반복
function sirenStart() {
  sirenStop();
  sirenOnce();
  let n = 0;
  const tick = () => {
    sirenOnce();
    n++;
    sirenTimer = setTimeout(tick, n < 20 ? 3000 : 20000);
  };
  sirenTimer = setTimeout(tick, 3000);
}

function sirenStop() {
  clearTimeout(sirenTimer);
  sirenTimer = null;
}

async function naverLoggedIn() {
  try {
    return !!(await chrome.cookies.get({ url: "https://www.naver.com", name: "NID_AUT" }));
  } catch {
    return false;
  }
}

// 로그인돼 있으면 바로 true. 아니면 경고를 띄우고 로그인될 때까지 기다린다(3초마다 확인). [수집 취소]면 false.
function naverLoginGate({ reason = "" } = {}) {
  return new Promise(async (resolve) => {
    if (await naverLoggedIn()) return resolve(true);
    checkLogin();
    document.getElementById("loginAlarm")?.remove();
    const box = document.createElement("div");
    box.id = "loginAlarm";
    box.className = "login-alarm";
    box.innerHTML = `
      <div class="la-card" role="alertdialog" aria-live="assertive">
        <div class="la-icon">🚨</div>
        <h2>네이버 로그인이 풀려 있습니다!</h2>
        <p class="la-main"><span class="la-reason"></span>네이버 카페 글은 로그인해야 확인됩니다. <b>먼저 네이버에 로그인해 주세요.</b><br>로그인하기 전에는 수집을 시작하지 않습니다.</p>
        <p class="la-sub">로그인하면 몇 초 안에 자동으로 확인하고 작성자 확인을 이어서 시작합니다.</p>
        <div class="la-btns">
          <button type="button" class="la-login">🔑 네이버 로그인 열기</button>
          <button type="button" class="la-check">로그인했어요 · 다시 확인</button>
          <button type="button" class="la-mute">🔇 소리 끄기</button>
          <button type="button" class="la-cancel">수집 취소</button>
        </div>
        <p class="la-status" aria-live="polite"></p>
      </div>`;
    if (reason) {
      const r = box.querySelector(".la-reason");
      r.textContent = reason;
      r.after(document.createElement("br"));
    }
    document.body.append(box);
    const status = box.querySelector(".la-status");
    sirenStart();
    let poll = null;
    const finish = (ok) => {
      clearInterval(poll);
      sirenStop();
      if (ok) {
        status.textContent = "✅ 네이버 로그인 확인! 수집을 시작합니다.";
        box.classList.add("ok");
        setTimeout(() => box.remove(), 1200);
      } else box.remove();
      checkLogin();
      resolve(ok);
    };
    const check = async (byUser) => {
      if (await naverLoggedIn()) return finish(true);
      if (byUser)
        status.textContent = `아직 로그인되지 않았습니다 (${new Date().toLocaleTimeString("ko-KR")} 확인). 로그인 창에서 로그인한 뒤 다시 눌러 주세요.`;
    };
    poll = setInterval(() => check(false), 3000);
    box.querySelector(".la-login").addEventListener("click", () =>
      chrome.tabs.create({ url: "https://nid.naver.com/nidlogin.login?url=https%3A%2F%2Fcafe.naver.com" }),
    );
    box.querySelector(".la-check").addEventListener("click", () => check(true));
    box.querySelector(".la-mute").addEventListener("click", (e) => {
      sirenStop();
      e.currentTarget.disabled = true;
      e.currentTarget.textContent = "소리 꺼짐";
    });
    box.querySelector(".la-cancel").addEventListener("click", () => {
      if (!confirm("수집을 시작하지 않고 닫을까요?")) return;
      finish(false);
    });
  });
}

// 화면을 열어 둔 동안 로그인 상태가 바뀌면 위쪽 표시를 바로 갱신
try {
  chrome.cookies.onChanged.addListener((ch) => {
    if (ch.cookie && ch.cookie.name === "NID_AUT" && /naver\.com$/.test(ch.cookie.domain)) checkLogin();
  });
} catch {
  /* 무시 */
}

async function checkLogin() {
  const box = $("#login");
  let ok = false;
  try {
    ok = !!(await chrome.cookies.get({ url: "https://www.naver.com/", name: "NID_AUT" }));
  } catch {
    ok = false;
  }
  box.className = ok ? "login ok" : "login bad";
  if (ok) box.textContent = "✔ 네이버에 로그인되어 있습니다.";
  else
    box.innerHTML =
      '카페 글을 열어 보려면 네이버 로그인이 필요합니다. <a href="https://nid.naver.com/nidlogin.login" target="_blank">여기서 로그인</a>한 뒤 이 화면으로 돌아오세요.';
  return ok;
}

// ---------------------------------------------------------------------------
// 작업 중 표시(로딩 바) · 뒤로 가기 막기
// ---------------------------------------------------------------------------

const BASE_TITLE = document.title;

function setBusy(done, total, text) {
  const box = $("#busy");
  if (total === null) {
    box.hidden = true;
    document.title = BASE_TITLE;
    chrome.action.setBadgeText({ text: "" }).catch(() => {});
    chrome.storage.local.set({ bhBadgeTick: Date.now() }).catch(() => {}); // '보고' 표시를 다시 계산
    return;
  }
  const pct = total ? Math.floor((done / total) * 100) : 0;
  box.hidden = false;
  $("#busyCount").textContent = `${done}/${total} (${pct}%)`;
  $("#busyDetail").textContent = text || "";
  $("#busyBar").style.width = `${Math.max(3, pct)}%`;
  document.title = `⏳ ${done}/${total} 작성자 확인 중 - ${BASE_TITLE}`;
  chrome.action.setBadgeText({ text: `${pct}%` }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ color: "#f39800" }).catch(() => {});
}

function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 3500);
}

function onBeforeUnload(e) {
  if (!running) return;
  e.preventDefault();
  e.returnValue = ""; // 창 닫기·새로고침·뒤로 가기 전에 '나가시겠습니까?' 확인
}

function onPopState() {
  if (!running) return;
  window.history.pushState({ bhGuard: 1 }, "", location.href); // 뒤로 가기(마우스 제스처 등)를 되돌린다
  toast("작성자 확인 중에는 뒤로 가기가 막혀 있습니다. 끝나거나 [중지]를 누른 뒤에 이동하세요.");
}

function onGuardKey(e) {
  if (!running) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") || e.target?.isContentEditable;
  const back =
    (e.key === "Backspace" && !typing) ||
    (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
    (e.metaKey && (e.key === "[" || e.key === "]" || e.key === "ArrowLeft" || e.key === "ArrowRight")) ||
    e.key === "BrowserBack" ||
    e.key === "BrowserForward" ||
    e.key === "F5" ||
    ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "r");
  if (back) {
    e.preventDefault();
    e.stopPropagation();
    toast("작성자 확인 중에는 뒤로 가기·새로고침이 막혀 있습니다.");
  }
}

function onMouseBack(e) {
  // 마우스 옆 버튼(뒤로/앞으로)
  if (running && (e.button === 3 || e.button === 4)) {
    e.preventDefault();
    toast("작성자 확인 중에는 뒤로 가기가 막혀 있습니다.");
  }
}

function guardOn() {
  window.history.pushState({ bhGuard: 1 }, "", location.href);
  window.addEventListener("beforeunload", onBeforeUnload);
  window.addEventListener("popstate", onPopState);
  window.addEventListener("keydown", onGuardKey, true);
  window.addEventListener("mouseup", onMouseBack, true);
  window.addEventListener("mousedown", onMouseBack, true);
}

function guardOff() {
  window.removeEventListener("beforeunload", onBeforeUnload);
  window.removeEventListener("popstate", onPopState);
  window.removeEventListener("keydown", onGuardKey, true);
  window.removeEventListener("mouseup", onMouseBack, true);
  window.removeEventListener("mousedown", onMouseBack, true);
}

// ---------------------------------------------------------------------------
// 끝났을 때: '엑셀 받기' 버튼 축하 효과 + '딩동댕'
// ---------------------------------------------------------------------------

function celebrate(on = true) {
  $("#save").classList.toggle("celebrate", on && !$("#save").disabled);
}

// 딩동댕: 실로폰 같은 세 음(도-미-솔)을 크롬 안에서 바로 만든다(소리 파일 없음)
function playDingDongDang() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const notes = [523.25, 659.25, 783.99]; // C5 E5 G5
    notes.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.32;
      const len = i === notes.length - 1 ? 1.4 : 0.6;
      for (const [mult, vol] of [[1, 0.32], [2, 0.08], [3, 0.04]]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq * mult;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + len + 0.05);
      }
    });
    setTimeout(() => ctx.close().catch(() => {}), 2600);
    return true;
  } catch {
    return false;
  }
}

// 남은 글(처음 · 중지 · 오류로 남은 글)부터 확인한다. 남은 글이 없으면 패스한 글을 다시 확인한다.
async function run() {
  if (running) return;
  celebrate(false);
  let targets = pendingItems();
  if (!targets.length) targets = items.filter((x) => x.state === "new" && !clean(x.author) && x.status === "pass");
  if (!targets.length) return;
  // [필수] 네이버 로그인이 풀려 있으면 시작하지 않는다 - 경고·사이렌, 로그인되면 바로 시작
  if (!(await naverLoggedIn())) {
    $("#start").disabled = true;
    kakaoNotify(`🚨 네이버 로그인이 풀려 작성자 확인을 시작하지 못했습니다 (${hhmm()})\n크롬에서 네이버에 로그인하면 바로 시작합니다.`);
    const ok = await naverLoginGate();
    updateCounts();
    if (!ok) {
      kakaoNotify(`🚨 네이버 로그인을 하지 않아 작성자 확인을 취소했습니다 (${hhmm()})`);
      return setSummary("네이버 로그인이 풀려 있어 작성자 확인을 시작하지 않았습니다. 로그인한 뒤 다시 눌러 주세요.", "err");
    }
  }
  const fresh = items.filter((x) => x.state === "new");
  const before = fresh.length - targets.length;
  running = true;
  stopRequested = false;
  readMode = $("#readMode").value === "window" ? "window" : "hidden";
  guardOn();
  chrome.storage.local.set({ bhRun: { active: true, at: Date.now() } }).catch(() => {});
  setHint("#saveInfo", "");
  if (before) log(`— 이어서 진행: 끝난 ${before}개는 건너뛰고 남은 ${targets.length}개를 확인합니다`);
  renderItems();
  let ok = 0;
  let pass = 0;
  let removed = 0;
  let errors = 0;
  const startedAt = new Date();
  kakaoNotify(
    `🚀 작성자 확인 시작\n${hhmm(startedAt)} 시작 · 새 글 ${fresh.length}개${before ? ` (이어서 · 남은 ${targets.length}개)` : ""}` +
      (listName ? `\n${listName.replace(/^[0-9a-f]{8}-/, "")}` : ""),
  );
  let crashed = null;
  try {
    for (let i = 0; i < targets.length; i++) {
      if (stopRequested) break;
      // 도중에 로그인이 풀리면 멈추고 같은 경고 - 로그인되면 이 글부터 이어서
      if (!(await naverLoggedIn())) {
        log("  네이버 로그인이 풀려 멈췄습니다 - 로그인하면 이어서 확인합니다");
        kakaoNotify(`🚨 작성자 확인 도중 네이버 로그인이 풀려 멈췄습니다 (${hhmm()})\n${before + i}/${fresh.length}개 확인 · 로그인하면 이어서 확인합니다.`);
        if (!(await naverLoginGate({ reason: "작성자 확인 도중 네이버 로그인이 풀렸습니다." }))) {
          stopRequested = true;
          break;
        }
      }
      const x = targets[i];
      x.status = "run";
      x.note = "";
      renderItems();
      setSummary(`작성자 확인 중… ${before + i + 1}/${fresh.length} - ${x.title}`);
      setBusy(before + i, fresh.length, `${x.cafe} · ${x.title}`);
      log(`[${before + i + 1}/${fresh.length}] ${x.cafe} · ${x.title}`);
      let r;
      try {
        r = await findAuthor(x);
      } catch (e) {
        r = { error: e.message || String(e) };
      }
      // 로그인 화면으로 튕겨 못 본 글은 패스하지 않고 남겨 둔다 → 다음 차례에 경고 후 다시 확인
      if (!r.author && !r.deleted && !(await naverLoggedIn())) {
        x.status = "";
        x.note = "";
        log("  네이버 로그인이 풀려 이 글을 확인하지 못했습니다 - 로그인 후 다시 확인합니다");
        i--;
        continue;
      }
      if (r.deleted) {
        x.state = "deleted";
        x.status = "";
        x.note = "삭제된 게시물";
        removed++;
        log(`  삭제된 게시물 - 엑셀에 넣지 않습니다`);
      } else if (r.author) {
        x.author = r.author;
        x.status = r.via === "search" ? "search" : "ok";
        await learnSlug(x, r.hints);
        ok++;
        log(`  ✔ 작성자: ${r.author}`);
      } else if (r.error) {
        // 오류는 패스가 아니라 '남은 글'로 둔다 → 이어서 진행 때 다시 확인
        x.status = "error";
        x.note = r.error;
        errors++;
        log(`  오류 - ${r.error} (이어서 진행 때 다시 확인합니다)`);
      } else {
        x.status = "pass";
        x.note = r.reason;
        pass++;
        log(`  패스 - ${r.reason}`);
      }
      renderItems();
      persist();
      setBusy(before + i + 1, fresh.length, `${x.cafe} · ${x.title}`);
      if (i < targets.length - 1 && !stopRequested) await sleep(randomBetween(CAFE_ARTICLE_DELAY));
    }
  } catch (e) {
    crashed = e;
    log(`오류로 멈췄습니다: ${e.message || e}`);
  } finally {
    for (const x of items) if (x.status === "run") x.status = "";
    running = false;
    guardOff();
    setBusy(0, null);
    await closeWindowPage();
    await chrome.storage.local.set({ bhRun: { active: false, at: Date.now() } }).catch(() => {});
    renderItems();
    persist();
  }
  const left = pendingItems().length;
  const mins = Math.max(1, Math.round((Date.now() - startedAt.getTime()) / 60000));
  const counts = `확인 ${ok} · 패스 ${pass} · 삭제 ${removed}` + (errors ? ` · 오류 ${errors}` : "");
  if (crashed) {
    kakaoNotify(`❌ 작성자 확인이 오류로 멈췄습니다 (${hhmm()})\n${String(crashed.message || crashed).slice(0, 100)}\n남은 ${left}개는 '이어서 진행'으로 확인`);
    setSummary(`오류로 멈췄습니다: ${crashed.message || crashed}. 남은 ${left}개는 '이어서 진행'을 누르면 거기서부터 확인합니다.`, "err");
    return;
  }
  kakaoNotify(
    stopRequested
      ? `⏹ 작성자 확인 중지됨\n${hhmm()} 중지 · ${mins}분\n${counts}\n남은 ${left}개는 '이어서 진행'으로 확인`
      : `✅ 작성자 확인 끝\n${hhmm()} 끝 · ${mins}분\n${counts}` + (left ? `\n남은 ${left}개` : "\n[엑셀 받기]를 눌러 저장하세요"),
  );
  // 중지하지 않고 끝까지 마쳤으면: 받기 버튼 축하 효과 + 딩동댕
  if (!stopRequested) {
    celebrate();
    playDingDongDang();
  }
  setSummary(
    `${stopRequested ? "중지했습니다" : "작성자 확인을 마쳤습니다"} - 확인 ${ok}개 · 패스 ${pass}개` +
      (removed ? ` · 삭제된 게시물 ${removed}개(엑셀에서 뺌)` : "") +
      (errors ? ` · 오류 ${errors}개` : "") +
      (left ? `. 남은 ${left}개는 '이어서 진행'을 누르면 거기서부터 확인합니다.` : ". '엑셀 받기'를 누르세요."),
    pass || left ? "" : "ok",
  );
}

// ---------------------------------------------------------------------------
// 3. 엑셀 받기 (지난 보고서 아래 이어 쓰기 / 파일이 없으면 DB + 이번 글로 새 파일)
// ---------------------------------------------------------------------------

async function openTemplate() {
  const resp = await fetch(chrome.runtime.getURL("report-template.xlsx"));
  return XlsxTemplate.Workbook.open(new Uint8Array(await resp.arrayBuffer()));
}

function recordValues(r) {
  const d = toDate(r.date);
  return [r.no === "" ? "" : Number(r.no), r.channel || CHANNEL, r.cafe, d ? excelSerial(d) : "", r.title, r.author, r.url];
}

function sortRecords(list) {
  return [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.no) || 0) - (Number(b.no) || 0));
}

// 머리글 1행 + 서식 견본 2행짜리 양식에 records 를 채운다
// 받는 엑셀의 시트 이름: 설정 값(비우면 원본 이름 그대로)
async function applySheetName(wb, sheet) {
  const want = $("#sheetName").value.trim();
  return want ? wb.renameSheet(sheet, want) : sheet;
}

async function buildFromTemplate(records) {
  const wb = await openTemplate();
  const sheet = await applySheetName(wb, pickReportSheet(wb));
  const values = records.map(recordValues);
  await wb.replaceRowsAfter(sheet, 1, values, 2);
  const links = {};
  values.forEach((v, i) => /^https?:\/\//.test(v[6]) && (links[`G${2 + i}`] = v[6]));
  await wb.addHyperlinks(sheet, links);
  return wb.save();
}

// ---------------------------------------------------------------------------
// 엑셀 저장 폴더: 지정하면 '내려받기'가 아니라 그 폴더에 파일을 바로 쓴다.
// (크롬 내려받기는 맥에서 파일에 '출처(다운로드 주소)' 정보를 붙이므로, 폴더에 직접 써서 남기지 않는다)
// 폴더는 크롬 IndexedDB 에 기억(폴더 '손잡이'는 chrome.storage 에 넣을 수 없음).
// ---------------------------------------------------------------------------

let saveDir = null; // FileSystemDirectoryHandle

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("bluehands", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await idb();
  await new Promise((res, rej) => {
    const tx = db.transaction("kv", "readwrite");
    if (value === undefined) tx.objectStore("kv").delete(key);
    else tx.objectStore("kv").put(value, key);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}

async function idbGet(key) {
  const db = await idb();
  const v = await new Promise((res, rej) => {
    const req = db.transaction("kv").objectStore("kv").get(key);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  db.close();
  return v;
}

async function setSaveFolder(handle) {
  saveDir = handle || null;
  await idbSet("saveDir", saveDir || undefined).catch(() => {});
  renderSaveFolder();
}

async function loadSaveFolder() {
  saveDir = (await idbGet("saveDir").catch(() => null)) || null;
  renderSaveFolder();
}

async function folderPermission(ask) {
  if (!saveDir) return false;
  const opts = { mode: "readwrite" };
  try {
    if ((await saveDir.queryPermission?.(opts)) === "granted") return true;
    return ask && (await saveDir.requestPermission?.(opts)) === "granted";
  } catch {
    return false;
  }
}

async function renderSaveFolder() {
  const box = $("#saveFolderInfo");
  $("#clearSaveFolder").hidden = !saveDir;
  if (!saveDir) {
    box.className = "hint";
    box.textContent = "지정하지 않으면 크롬 기본 다운로드 폴더로 받습니다(맥에서는 파일 정보에 '출처'가 남습니다).";
    return;
  }
  const ok = await folderPermission(false);
  box.className = ok ? "hint ok" : "hint";
  box.textContent = ok
    ? `✔ '${saveDir.name}' 폴더에 바로 저장합니다 (내려받기를 거치지 않아 '출처' 정보가 붙지 않습니다).`
    : `'${saveDir.name}' 폴더에 저장합니다. 크롬을 다시 켠 뒤 처음 저장할 때 폴더 사용을 한 번 허용해 주세요.`;
}

async function pickSaveFolder() {
  if (!window.showDirectoryPicker) {
    setHint("#saveFolderInfo", "이 크롬에서는 폴더 지정을 쓸 수 없습니다. 크롬을 최신 버전으로 업데이트해 주세요.", "err");
    return;
  }
  try {
    const handle = await window.showDirectoryPicker({ id: "bluehands-save", mode: "readwrite", startIn: "downloads" });
    await setSaveFolder(handle);
  } catch (e) {
    if (e?.name !== "AbortError") setHint("#saveFolderInfo", `폴더를 지정하지 못했습니다: ${e.message}`, "err");
  }
}

// 버튼을 누른 바로 그때 폴더 사용 허락을 받아 둔다(크롬은 누른 직후에만 허락 창을 띄울 수 있음)
async function prepareSave() {
  if (saveDir && !(await folderPermission(true))) {
    setHint("#saveFolderInfo", `'${saveDir.name}' 폴더 사용을 허용하지 않아 이번에는 다운로드 폴더로 받습니다.`, "err");
  }
}

// 같은 이름이 있으면 덮어쓰지 않고 ' (2)', ' (3)'… 를 붙인다
async function freeName(dir, name) {
  const dot = name.lastIndexOf(".");
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 1; n < 100; n++) {
    const candidate = n === 1 ? name : `${base} (${n})${ext}`;
    try {
      await dir.getFileHandle(candidate);
    } catch {
      return candidate;
    }
  }
  return `${base} (${Date.now()})${ext}`;
}

// → { name, where }  지정 폴더에 쓰거나(허락이 있을 때), 아니면 내려받기
async function saveBytes(bytes, name) {
  if (saveDir && (await folderPermission(false))) {
    const finalName = await freeName(saveDir, name);
    const fh = await saveDir.getFileHandle(finalName, { create: true });
    const w = await fh.createWritable();
    await w.write(bytes);
    await w.close();
    return { name: finalName, where: `'${saveDir.name}' 폴더에 저장` };
  }
  downloadBytes(bytes, name);
  return { name, where: "다운로드 폴더로 받음" };
}

function newRecords() {
  assignNumbers();
  return items
    .filter((x) => x.state === "new" && clean(x.author))
    .map((x) => ({ no: x.no, channel: x.channel || CHANNEL, cafe: x.cafe, date: dateText(x.date), title: x.title, author: clean(x.author), url: x.url }));
}

async function saveReport() {
  const fresh = newRecords();
  if (!fresh.length) return;
  const passed = items.filter((x) => x.state === "new" && !clean(x.author)).length;
  const removed = items.filter((x) => x.state === "deleted").length;
  const compare = weekCompare(); // DB 에 넣기 전에 센다
  try {
    let bytes;
    let all;
    if (report) {
      const wb = await XlsxTemplate.Workbook.open(report.bytes);
      const info = await analyzeReport(wb);
      const values = fresh.map(recordValues);
      await wb.replaceRowsAfter(info.sheet, info.lastRow, values, info.styleRow, { focusFirstNew: true });
      const links = {};
      values.forEach((v, i) => (links[`G${info.lastRow + 1 + i}`] = v[6]));
      await wb.addHyperlinks(info.sheet, links);
      await applySheetName(wb, info.sheet);
      bytes = await wb.save();
      all = [...info.records, ...fresh];
    } else {
      all = [...sortRecords(dbRecords()), ...fresh];
      bytes = await buildFromTemplate(all);
    }
    const saved = await saveBytes(bytes, datedFileName(report ? report.name : rememberedReportName()));
    const name = saved.name;
    await addToDb(all, name);
    const at = Date.now();
    await idbSet(`file:${at}`, bytes).catch(() => {}); // 받은 기록에서 다시 받을 수 있게 파일도 보관
    history.unshift({ at, file: name, added: fresh.length, passed, deleted: removed, total: all.length, prevAdded: compare.prev, stored: true });
    await chrome.storage.local.set({ bhHistory: history.slice(0, 200), bhLastReportDay: ymd(new Date()) }).catch(() => {});
    renderSchedule();
    renderDb();
    const nos = fresh.map((r) => r.no);
    setHint(
      "#saveInfo",
      `✔ ${name} (${saved.where}) - ${fresh.length}개 추가 (연번 ${nos[0]}~${nos[nos.length - 1]})` +
        (passed ? `, 패스 ${passed}개는 넣지 않았습니다` : "") +
        (removed ? `, 삭제된 게시물 ${removed}개는 넣지 않았습니다` : "") +
        `. 파일의 ${all.length.toLocaleString()}행을 DB 목록에 저장했습니다.`,
      "ok",
    );
    $("#saveInfo").insertAdjacentHTML("beforeend", `<div class="compare">${compareHtml(compare)}</div>`);
  } catch (e) {
    setHint("#saveInfo", `엑셀을 만들지 못했습니다: ${e.message}`, "err");
  }
}

// ---------------------------------------------------------------------------
// 4. DB 목록
// ---------------------------------------------------------------------------

async function addToDb(records, file) {
  const now = Date.now();
  for (const r of records) {
    if (!clean(r.url) && !clean(r.title)) continue;
    const key = clean(r.url) ? articleKey(r.url) : `title:${r.date}/${r.title}`;
    const old = db[key];
    db[key] = { ...old, ...r, file: file || old?.file || "", savedAt: now };
  }
  await chrome.storage.local.set({ bhDb: db }).catch(() => {});
}

function dbFiltered() {
  const q = clean($("#dbQuery").value).toLowerCase();
  const from = $("#dbFrom").value;
  const to = $("#dbTo").value;
  return sortRecords(dbRecords()).filter((r) => {
    const day = String(r.date).slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (!q) return true;
    return [r.title, r.cafe, r.author, r.url].some((v) => String(v || "").toLowerCase().includes(q));
  });
}

function renderDb() {
  const list = dbFiltered();
  const tbody = $("#dbTable tbody");
  tbody.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const r of list) {
    const tr = document.createElement("tr");
    tr.innerHTML =
      '<td class="nowrap"></td><td class="nowrap"></td><td></td><td></td><td></td><td class="url"><a target="_blank" rel="noopener"></a></td><td></td>';
    const td = tr.children;
    td[0].textContent = r.no;
    td[1].textContent = r.date;
    td[2].textContent = r.cafe;
    td[3].textContent = r.title;
    td[4].textContent = r.author;
    td[5].firstChild.textContent = r.url;
    if (/^https?:\/\//.test(r.url)) td[5].firstChild.href = r.url;
    td[6].textContent = r.file || "";
    frag.appendChild(tr);
  }
  tbody.appendChild(frag);
  const total = dbRecords().length;
  $("#dbCount").textContent = total
    ? `DB 전체 ${total.toLocaleString()}행(마지막 연번 ${dbMaxNo().toLocaleString()}) 중 ${list.length.toLocaleString()}행 표시`
    : "아직 DB 에 저장된 글이 없습니다. 보고서 엑셀을 받거나 '보고서 엑셀을 DB에 넣기'로 지난 파일을 넣어 보세요.";
  $("#dbExport").disabled = !list.length;

  const hb = $("#history tbody");
  hb.innerHTML = "";
  for (const h of history) {
    const tr = document.createElement("tr");
    tr.innerHTML = "<td class=nowrap></td><td></td><td></td><td></td><td></td><td></td><td></td><td class=\"nowrap file-btns\"></td>";
    tr.children[0].textContent = new Date(h.at).toLocaleString();
    tr.children[1].textContent = h.file;
    tr.children[2].textContent = h.added ?? "";
    tr.children[3].textContent = h.passed ?? "";
    tr.children[4].textContent = h.deleted ?? "";
    tr.children[5].textContent = h.total ?? "";
    // 전주 대비: 이 기록의 '새로 넣은 글' − 전주(다른 주에 받은 바로 앞 기록)의 '새로 넣은 글'
    const prevAdded = h.prevAdded ?? prevWeekAdded(h.at);
    tr.children[6].innerHTML = diffHtml(prevAdded === null || !Number.isFinite(h.added) ? null : h.added - prevAdded);
    if (prevAdded !== null) tr.children[6].title = `전주 새로 넣은 글 ${prevAdded}건 → 이번 ${h.added}건`;
    if (h.editedAt) tr.children[1].insertAdjacentHTML("beforeend", ` <span class="edited">수정본 · ${new Date(h.editedAt).toLocaleString()}</span>`);
    const btns = tr.children[7];
    const dl = document.createElement("button");
    dl.className = "small";
    dl.textContent = h.stored ? "⬇ 받기" : "⬇ DB로 다시 만들기";
    dl.title = h.stored
      ? "이때 받은(또는 올린 수정본) 엑셀 파일을 그대로 다시 받습니다"
      : "이 기록은 파일을 보관하기 전에 받은 것이라, DB 목록에서 이 시점의 전체 행 수만큼 같은 양식으로 다시 만들어 받습니다";
    dl.addEventListener("click", () => downloadHistoryFile(h));
    const up = document.createElement("label");
    up.className = "button small";
    up.textContent = "⬆ 수정본 올리기";
    up.title = "엑셀에서 고친 파일을 올리면 이 기록의 파일을 바꾸고, DB 목록도 수정본 내용으로 갱신합니다";
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xlsx";
    input.hidden = true;
    input.addEventListener("change", () => uploadRevision(h, input.files[0]).finally(() => (input.value = "")));
    up.appendChild(input);
    const del = document.createElement("button");
    del.className = "small danger";
    del.textContent = "🗑 삭제";
    del.addEventListener("click", () => deleteHistory(h));
    btns.append(dl, " ", up, " ", del);
    hb.appendChild(tr);
  }
  if (!report) renderReportInfo();
}

// ---------------------------------------------------------------------------
// 받은 보고서 기록: 다시 받기 · 수정본 올리기 · 삭제
// ---------------------------------------------------------------------------

async function saveHistory() {
  await chrome.storage.local.set({ bhHistory: history.slice(0, 200) }).catch(() => {});
  renderDb();
}

async function downloadHistoryFile(h) {
  await prepareSave();
  try {
    let bytes = h.stored ? await idbGet(`file:${h.at}`).catch(() => null) : null;
    let note = "";
    if (!bytes) {
      // 파일을 보관하기 전 기록: DB 목록 앞쪽(날짜순) 전체 행 수만큼으로 다시 만든다
      const rows = sortRecords(dbRecords()).slice(0, h.total || undefined);
      if (!rows.length) throw new Error("DB 목록이 비어 있어 다시 만들 수 없습니다.");
      bytes = await buildFromTemplate(rows);
      note = ` · DB로 다시 만듦 ${rows.length.toLocaleString()}행`;
    }
    const saved = await saveBytes(bytes, h.file);
    setHint("#dbInfo", `✔ ${saved.name} (${saved.where}${note})`, "ok");
  } catch (e) {
    setHint("#dbInfo", `파일을 받지 못했습니다: ${e.message}`, "err");
  }
}

async function uploadRevision(h, file) {
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const info = await analyzeReport(await XlsxTemplate.Workbook.open(bytes)); // 보고서 양식인지 확인
    if (!confirm(`'${h.file}' 기록의 파일을 올린 수정본 '${file.name}'(${info.records.length.toLocaleString()}행)으로 바꿀까요?\nDB 목록도 수정본 내용으로 갱신합니다.`)) return;
    await idbSet(`file:${h.at}`, bytes);
    await addToDb(info.records, h.file);
    Object.assign(h, { stored: true, editedAt: Date.now(), total: info.records.length });
    // 가장 최근 기록이면 다음 주 '지난 보고서'로도 이 수정본을 쓴다
    const latest = history.reduce((a, b) => (b.at > a.at ? b : a), h);
    if (latest === h) {
      report = { name: h.file, bytes, info };
      await chrome.storage.local.set({ bhReport: { name: h.file, b64: toBase64(bytes) } }).catch(() => {});
      renderReportInfo();
      markDuplicates();
    }
    await saveHistory();
    setHint(
      "#dbInfo",
      `✔ '${h.file}' 기록을 수정본(${file.name}, ${info.records.length.toLocaleString()}행)으로 바꾸고 DB 목록을 갱신했습니다` +
        (latest === h ? ". 다음 보고서는 이 수정본 아래에 이어 씁니다." : "."),
      "ok",
    );
  } catch (e) {
    setHint("#dbInfo", `수정본을 올리지 못했습니다: ${e.message}`, "err");
  }
}

async function deleteHistory(h) {
  // 삭제는 반드시 두 번 확인한다
  if (!confirm(`'${h.file}' 기록을 삭제할까요?\n(${new Date(h.at).toLocaleString()} 받은 기록과 보관된 엑셀 파일이 지워집니다. DB 목록의 글은 그대로 남습니다.)`)) return;
  if (!confirm(`정말 삭제합니다.\n'${h.file}' 기록과 보관 파일은 되돌릴 수 없습니다. 계속할까요?`)) {
    setHint("#dbInfo", "삭제를 취소했습니다.");
    return;
  }
  history = history.filter((x) => x !== h);
  await idbSet(`file:${h.at}`, undefined).catch(() => {});
  await saveHistory();
  setHint("#dbInfo", `'${h.file}' 기록을 삭제했습니다.`);
}

async function exportDb() {
  const list = dbFiltered();
  if (!list.length) return;
  try {
    const bytes = await buildFromTemplate(list);
    const filtered = list.length !== dbRecords().length;
    const saved = await saveBytes(bytes, `${today()}_정비 예약 관련 DB 목록${filtered ? "_검색결과" : ""}.xlsx`);
    setHint("#dbInfo", `✔ ${saved.name} (${saved.where}) - ${list.length.toLocaleString()}행`, "ok");
  } catch (e) {
    setHint("#dbInfo", `엑셀을 만들지 못했습니다: ${e.message}`, "err");
  }
}

async function importDb(file) {
  if (!file) return;
  try {
    const info = await analyzeReport(await XlsxTemplate.Workbook.open(new Uint8Array(await file.arrayBuffer())));
    const before = dbRecords().length;
    await addToDb(info.records, file.name);
    renderDb();
    markDuplicates();
    setHint("#dbInfo", `✔ ${file.name} - ${info.records.length.toLocaleString()}행 읽음 (새로 들어간 글 ${dbRecords().length - before}개)`, "ok");
  } catch (e) {
    setHint("#dbInfo", `파일을 읽지 못했습니다: ${e.message}`, "err");
  }
  $("#dbImport").value = "";
}

async function clearDb() {
  if (!confirm(`DB 목록 ${dbRecords().length.toLocaleString()}행과 받은 보고서 기록을 모두 지울까요? (엑셀 파일은 지워지지 않습니다)`)) return;
  db = {};
  history = [];
  await chrome.storage.local.set({ bhDb: db, bhHistory: history }).catch(() => {});
  renderDb();
  markDuplicates();
  setHint("#dbInfo", "DB 를 비웠습니다.");
}

// ---------------------------------------------------------------------------
// 시작
// ---------------------------------------------------------------------------

function showTab() {
  const tab = location.hash === "#db" ? "db" : "report";
  $("#tab-report").hidden = tab !== "report";
  $("#tab-db").hidden = tab !== "db";
  for (const a of document.querySelectorAll("nav.menu a")) a.classList.toggle("on", a.dataset.tab === tab);
  if (tab === "db") renderDb();
}

async function init() {
  await loadSettings();
  renderSchedule();
  showTab();
  window.addEventListener("hashchange", showTab);
  renderReportInfo();
  for (const id of ["searchFirst", "searchUrl", "keepGaps", "extraHolidays", "readMode", "sheetName"]) {
    $(`#${id}`).addEventListener("change", async () => {
      await saveSettings();
      if (id === "extraHolidays") renderSchedule();
      renderItems();
    });
  }
  $("#resetSettings").addEventListener("click", async () => {
    $("#searchFirst").value = DEFAULT_SEARCH_FIRST;
    $("#searchUrl").value = DEFAULT_SEARCH_URL;
    $("#keepGaps").checked = true;
    $("#readMode").value = "hidden";
    $("#sheetName").value = DEFAULT_SHEET_NAME;
    await saveSettings();
    renderItems();
  });
  $("#listFile").addEventListener("change", (e) => loadListFile(e.target.files[0]));
  $("#reportFile").addEventListener("change", (e) => loadReportFile(e.target.files[0]));
  $("#start").addEventListener("click", run);
  $("#resume").addEventListener("click", run);
  $("#clearReport").addEventListener("click", clearReportFile);
  $("#stop").addEventListener("click", () => {
    stopRequested = true;
    $("#stop").disabled = true;
    setSummary("중지하는 중… (지금 보는 글까지 마칩니다)");
  });
  $("#save").addEventListener("click", async () => {
    celebrate(false); // 받으면 효과는 멈춘다
    await prepareSave();
    saveReport();
  });
  $("#pickSaveFolder").addEventListener("click", pickSaveFolder);
  $("#clearSaveFolder").addEventListener("click", () => setSaveFolder(null));
  await loadSaveFolder();
  await initKakao();
  for (const id of ["dbQuery", "dbFrom", "dbTo"]) $(`#${id}`).addEventListener("input", renderDb);
  $("#dbExport").addEventListener("click", async () => {
    await prepareSave();
    exportDb();
  });
  $("#dbImport").addEventListener("change", (e) => importDb(e.target.files[0]));
  $("#dbClear").addEventListener("click", clearDb);
  window.addEventListener("focus", () => {
    checkLogin();
    renderSchedule();
  });
  checkLogin();
  await restoreLast();
  // 지난번 작업 중에 창이 닫혔거나 멈췄으면 알려 준다
  const { bhRun } = await chrome.storage.local.get("bhRun").catch(() => ({}));
  if (bhRun?.active && pendingItems().length) {
    await chrome.storage.local.set({ bhRun: { active: false, at: Date.now() } }).catch(() => {});
    $("#resumeText").textContent = `지난 작성자 확인이 중간에 끊겼습니다. ` + $("#resumeText").textContent;
  }
}

init();
