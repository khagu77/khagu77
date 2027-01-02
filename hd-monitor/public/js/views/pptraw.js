// 온라인 오전 일일동향 · PPT · RAW 작성 (담당자 요청 2027-01-02: 확장 'PPT·RAW 작성' 화면을 웹으로)
//  지금은 확장이 만든 그날 최종본 PPT 를 웹에서 바로 열어 글마다 내용·캡처를 보여 줌 · 받기
//  캡처·요약·PPT 만들기는 업무를 웹으로 옮길 때 붙임 (캡처는 네이버 로그인된 수집용 PC 크롬이 해야 하고, 두 곳에서 따로 만들면 최종본이 갈라짐)
import { esc, toast, busy, fmtNum } from "../ui.js";
import { pad, cachedIndex, cachedFile, runXlsxBytes } from "../daily/common.js";
import { slideHtml as slideHtmlBase } from "../daily/slidehtml.js";

const WD = "일월화수목금토";
const wd = (date) => { const d = new Date(`${date}T00:00:00`); return isNaN(d) ? "" : WD[d.getDay()]; };
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const PPT_KIND = { full: "전체 PPT(첨부)", edited: "담당자 수정본", system: "시스템 작성본" };
const rank = (e) => (e.partial ? 0 : 4) + (e.kind === "system" ? 0 : 2);
const LV = { 주의: "lv-a", 경고: "lv-b", 심각: "lv-c" };
// 확장 ppt/app.js FIELD_DEFS · ai.js 글자 수 그대로 (본문 요약 60~72자 · 댓글 반응 60자)
const BODY_MIN = 60, BODY_MAX = 72, REACTION_MAX = 60;
const FIELD_DEFS = [
  ["title", "페이지 제목", "text", "■ 뒤에 들어갈 '차명(모델명) 증상'"],
  ["url", "게시글 위치", "text", "https://cafe.naver.com/카페주소/글번호"],
  ["code", "차종", "text"], ["spec", "제원", "text"],
  ["level", "불만 구분", "select", ["주의", "경고", "심각"]], ["progress", "경과", "select", ["초기", "진행", "타결"]],
  ["views", "조회수", "text"], ["commentCount", "댓글수", "text"],
  ["body", "본문 요약", "textarea", `첫 줄을 꽉 채우게 (${BODY_MIN}~${BODY_MAX}자)`, BODY_MAX],
  ["reaction", "댓글 반응", "textarea", `한 줄 (최대 ${REACTION_MAX}자). 비우면 '댓글 반응 없음'(댓글이 없을 때) 또는 확인 필요`, REACTION_MAX],
  ["short", "요약표 내용", "text"], ["duplicate", "신규/중복", "text", "예: 신규, 중복 2건"],
  ["region", "입고/운행지역", "text", "본문에 명시된 경우만 (예: 부산 사상구)"], ["focus", "집중관리고객", "text", "예: 수원!I사돈오른 1건 (닉네임 + 이 건으로 게재한 글 수)"],
];
let toolsReady = null;
const loadTools = () => toolsReady || (toolsReady = (async () => {
  for (const src of ["/js/daily/zip.js", "/js/daily/pptread.js", "/js/daily/imageproc.js", "/js/daily/layout.js", "/js/daily/pptx.js", "/js/daily/raw.js", "/js/daily/excel.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("PPT 읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
  return { Zip: window.Zip, PptRead: window.PptRead, ImageProc: window.ImageProc, Layout: window.Layout, Pptx: window.Pptx, Raw: window.Raw, Excel: window.Excel };
})());
const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };

// 확장 보관 JSON 풀기 ({$blob} → Blob · {$u8} → 바이트)
function unpack(v) {
  if (Array.isArray(v)) return v.map(unpack);
  if (v && typeof v === "object") {
    if (typeof v.$blob === "string") { const b = Uint8Array.from(atob(v.$blob), (c) => c.charCodeAt(0)); return new Blob([b], { type: v.type || "image/png" }); }
    if (typeof v.$u8 === "string") return Uint8Array.from(atob(v.$u8), (c) => c.charCodeAt(0));
    if (typeof v.$date === "number") return new Date(v.$date);
    const o = {}; for (const k of Object.keys(v)) o[k] = unpack(v[k]); return o;
  }
  return v;
}
const normUrl = (u) => String(u || "").replace(/^https?:\/\/(m\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, "").toLowerCase();
import { normUrl as extNormUrl } from "../daily/learn.js";
import * as SaveDir from "../daily/savedir.js";
import { processCaptures, selectedVisuals as selVis, placementsOf, picturesOf, buildRawFrom } from "../daily/build.js";

export async function render(root, store) {
  root.innerHTML = `<div id="prRun"></div><div id="prBody"><div class="card"><p class="hint">보관된 PPT 를 읽는 중…</p></div></div>`;
  const body = root.querySelector("#prBody");
  const runBox = root.querySelector("#prRun");
  // ── 수집 PC 에서 PPT·RAW 작성 (웹 요청 · 확장 1.10.197~): 수집 기록의 보고 필요(G열 +) 글만 캡처·AI 요약 → PPT·RAW 저장, 진행은 실시간
  let runSel = "", live = null, wait = null, pollT = 0, gone = false;
  try { const w = JSON.parse(sessionStorage.getItem("prWait") || "null"); if (w && Date.now() - w.at < 3 * 3600e3) wait = w; } catch { /* 없음 */ }
  const pptOn = () => !!(live && live.running && Date.now() - live.at < 120e3);
  function runDraw() {
    if (!idx || gone) return;
    const runs = (idx.runs || []).filter((r) => !r.solo && r.report > 0 && r.range).slice(0, 12);
    if (!runSel || !runs.some((r) => r.id === runSel)) runSel = (runs[0] || {}).id || "";
    const on = pptOn();
    const label = (r) => `${dtm(r.range.start)} ~ ${dtm(r.range.end)} · 수집 ${fmtNum(r.count || 0)}건 · 보고 필요 ${fmtNum(r.report || 0)}건`;
    const canSave = store.isEditor();
    const its = (live && live.items) || [];
    const okN = its.filter((x) => x.cls === "ok").length;
    const pct = live && live.total ? Math.min(100, Math.round((live.done / live.total) * 100)) : 0;
    runBox.innerHTML = `<div class="card pr-run"><div class="pr-bar" style="margin:0"><h3 style="white-space:nowrap">🖥 수집 PC 에서 PPT·RAW 작성</h3>
        <div class="actions">${on ? (canSave ? `<button class="btn" id="prRunStop">■ 중지</button>` : "") : runs.length ? `<select class="input" id="prRunSel" ${wait ? "disabled" : ""}>${runs.map((r) => `<option value="${esc(r.id)}" ${r.id === runSel ? "selected" : ""}>${esc(label(r))}</option>`).join("")}</select>${canSave ? `<button class="btn primary cl-xbig cl-pptgo" id="prRunGo" ${wait ? "disabled" : ""}>💰 PPT 보고서 작성 시작</button>` : ""}` : `<span class="hint">보고 필요 글이 있는 수집 기록이 없어요</span>`}</div></div>
      ${on ? `<div class="cl-livebar" style="margin-top:10px"><div class="cl-prog${live.total ? "" : " ind"}"><i style="width:${live.total ? pct : 100}%"></i></div><span class="cl-spin"></span><b>PPT 작성 중 · ${live.total ? `${fmtNum(live.done)} / ${fmtNum(live.total)}건` : "준비 중"}${okN ? ` · 완료 ${okN}건` : ""}</b><small>수집 PC: ${esc(live.msg || "")}</small></div>`
        : wait ? `<div class="cl-livebar wait" style="margin-top:10px"><span class="cl-spin"></span><b>작성 요청을 보냈어요</b> · 수집 PC 가 곧 시작해요</div>` : ""}
      ${its.length && (on || wait) ? `<div class="tbl-wrap" style="margin-top:10px"><table class="tbl pr-runtbl"><thead><tr><th>No</th><th>차종 · 카페</th><th>제목</th><th>상태</th></tr></thead><tbody>${its.map((x) => `<tr class="${x.cls === "ok" ? "cl-done" : ""}"><td>${x.no ? `No.${x.no}` : "-"}</td><td>${esc(x.car)} · ${esc(x.cafe)}</td><td>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}</td><td><span class="st-badge ${x.cls === "ok" ? "st-done" : x.cls === "err" ? "st-fail" : /중|읽|캡처|요약/.test(x.status) ? "st-run" : ""}">${esc(x.status)}</span></td></tr>`).join("")}</tbody></table></div>` : ""}
      ${on || wait ? "" : `<p class="hint" style="margin:8px 0 0">고른 수집 기록의 보고 필요(G열 +) 글만 캡처·AI 요약 → 끝나면 PPT·RAW·일일동향 엑셀까지 저장. RAW·일일동향 엑셀은 지난 파일에 이어 그날 날짜 파일로 (RAW 는 연번을 이어 '현대자동차'·'제네시스' 시트로 나눔). 끝나면 이 화면이 새 PPT 로 바뀌어요.</p>`}</div>`;
  }
  async function poll() {
    clearTimeout(pollT);
    if (gone) return;
    const [st, lr] = await Promise.all([store.be.dailyCollect({ op: "status" }).catch(() => null), store.be.dailyCollect({ op: "liveRun" }).then((r) => r.run).catch(() => null)]);
    live = lr && lr.kind === "ppt" ? lr : null;
    if (wait && st) {
      const last = st.last;
      if (last && last.id === wait.id && last.final) {
        toast(`수집 PC: ${last.result || "끝"}`, /못 함|못함/.test(last.result || "") ? "err" : "ok");
        wait = null; sessionStorage.removeItem("prWait");
        const reload = () => { if (!gone) { idx = null; load(); } };
        reload(); setTimeout(reload, 60e3); // 새 PPT 가 보관함에 올라오는 데 1분쯤
      } else if (Date.now() - wait.at > 3 * 3600e3) { wait = null; sessionStorage.removeItem("prWait"); }
    }
    runDraw();
    if (pptOn() || wait) pollT = setTimeout(poll, pptOn() ? 5000 : 3000);
  }
  runBox.addEventListener("change", (e) => { if (e.target.id === "prRunSel") runSel = e.target.value; });
  runBox.addEventListener("click", (e) => {
    const go = e.target.closest("#prRunGo"), stop = e.target.closest("#prRunStop");
    if (go) {
      const r = (idx.runs || []).find((x) => x.id === runSel);
      if (!r || !confirm(`이 수집 기록의 보고 필요 ${r.report}건으로 PPT·RAW 를 작성할까요?\n(수집 PC 에서 캡처·AI 요약 · AI 비용이 들어요)`)) return;
      busy(go, async () => {
        try {
          const res = await store.be.dailyCollect({ op: "act", kind: "ppt", runId: runSel });
          wait = { id: res.cmd.id, at: Date.now() }; sessionStorage.setItem("prWait", JSON.stringify(wait));
          toast("수집 PC 에 PPT 작성을 보냈어요 — 곧 시작해요", "ok"); poll();
        } catch (err) { toast(err.message, "err"); }
      });
    }
    if (stop) busy(stop, async () => { try { await store.be.dailyCollect({ op: "stop" }); toast("중지를 보냈어요 — 지금 글까지만 끝내고 멈춰요", "ok"); poll(); } catch (err) { toast(err.message, "err"); } });
  });
  let idx = null, days = [], day = null, details = [], files = null, urls = [], err = "", tools = null;
  const shut = new Set(); // 접은 카드 (기본은 모두 펼침 · 담당자 요청 2027-01-02)

  async function load(date) {
    try {
      idx = idx || (await cachedIndex(store.be, (v) => { idx = v; }));
      const byDate = new Map();
      for (const e of idx.ppts || []) { if (!e.file) continue; if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date).push(e); }
      days = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, es]) => { es.sort((a, b) => rank(b) - rank(a) || b.at - a.at); return { date: d, es, f: es[0] }; });
      runDraw();
      if (!days.length) { body.innerHTML = `<div class="card"><p class="hint">아직 웹 보관함에 올라온 PPT 가 없어요.</p></div>`; return; }
      day = days.find((x) => x.date === date) || days[0];
      for (const u of urls) URL.revokeObjectURL(u);
      urls = []; details = []; files = null; err = ""; shut.clear();
      drawHead(true);
      const [T, blob, prog, prefs] = await Promise.all([loadTools(), cachedFile(store.be, day.f.file, day.f.name),
        store.be.dailyDbFile("idb/pptProgress.json", "pptProgress.json").then((b) => b.text()).then((t) => unpack(JSON.parse(t))).catch(() => null),
        store.be.dailyDbFile("local/layoutPrefs.json", "layoutPrefs.json").then((b) => b.text()).then((t) => JSON.parse(t)).catch(() => null)]);
      window.LayoutPrefs = prefs && typeof prefs === "object" && !Array.isArray(prefs) ? prefs : {};
      tools = T;
      try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        files = await T.Zip.read(bytes);
        details = (await T.PptRead.read(bytes)).filter((x) => x.no);
        const toUrl = (im) => { const u = URL.createObjectURL(new Blob([im.bytes], { type: im.type })); urls.push(u); return u; };
        for (const x of details) {
          x.view = await T.PptRead.slideView(files, x.slide);
          for (const pc of x.view.items) if (pc.t === "pic") pc.url = toUrl(pc);
          x.imgs = [...x.view.pics].sort((a, b) => a.x - b.x || a.y - b.y);
        }
        // 확장이 작성할 때 찍어 둔 캡처 전부 (제목·본문·댓글·첨부 이미지) 가 있으면 확장처럼 골라 보기
        // 작성 기록 주소는 짧은 주소(naver.me)일 수 있어 글 주소·카페 주소 모두로 맞춤
        const byUrl = new Map();
        for (const p of ((prog && prog.items) || [])) if (p && p.cap) for (const u of [p.url, p.fields && p.fields.url, p.cap.info && p.cap.info.canonicalUrl, p.info && p.info.canonicalUrl]) if (u) byUrl.set(normUrl(u), p);
        for (const x of details) {
          const p = byUrl.get(normUrl(x.url));
          if (!p) continue;
          try {
            x.vis = await processCaptures(T.ImageProc, p.cap);
            for (const v of [x.vis.header, x.vis.body, ...x.vis.comments, ...x.vis.images]) if (v) urls.push(v.url);
            x.info = p.cap.info || p.info || {};
            x.fields = p.fields ? { ...p.fields } : null; x.noReaction = !!p.noReaction; x.pno = p.no;
            x.sel = p.sel ? { header: p.sel.header !== false, body: p.sel.body !== false, comments: new Set(p.sel.comments || []), images: new Set(p.sel.images || []) } : { header: true, body: true, comments: new Set(), images: new Set() };
          } catch (e) { console.warn("캡처 읽기 실패", e); }
        }
      } catch { err = "PPT 를 읽지 못했어요 (받기로 열어 보세요)"; }
      drawHead(false);
      requestAnimationFrame(() => paint(body));
      if (store.isEditor()) loadPending();
    } catch (e) { body.innerHTML = `<div class="card"><p class="hint">읽지 못했어요: ${esc(e.message)}</p></div>`; }
  }

  function drawHead(loading) {
    if (runBox.parentNode !== root) root.insertBefore(runBox, body); // 다시 그릴 때 지워지지 않게 잠깐 밖으로
    queueMicrotask(() => { const h = body.querySelector(".page-head"); if (h) h.after(runBox); }); // 제목 바로 아래 (담당자 요청 2027-01-02)
    const canSave = store.isEditor();
    const raw = [...(idx.raws || [])].filter((r) => r.date === day.date && r.file).sort((a, b) => b.at - a.at)[0];
    const run = (idx.runs || []).find((e) => { if (!e.range) return false; const d = new Date(e.range.end); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === day.date; });
    const cost = (idx.costLog || {})[`ppt|${day.date}`];
    body.innerHTML = `
      <div class="page-head"><div><h1><span class="pr-ico"></span>PPT · RAW 작성 <span class="cl-day">· ${esc(day.date)} (${wd(day.date)}) 보고</span></h1>
        <p>그날 최종본 PPT 를 열어 글마다 내용과 캡처를 보여 줘요. 최종본 = 전체 PPT 첨부 > 담당자 수정본 > 시스템 작성본.</p></div>
        <div class="actions"><select class="input" id="prDay" title="다른 보고 날짜">${days.slice(0, 60).map((x) => `<option value="${x.date}" ${x === day ? "selected" : ""}>${x.date} (${wd(x.date)}) · ${fmtNum(x.f.count || 0)}건</option>`).join("")}</select></div></div>
      <div class="card cl-note">🧩 캡처·AI 요약은 수집 PC 의 일일동향 확장이 해요. 여기서 만든 PPT·RAW 는 그날 보관함에 저장되고 확장에도 1분 안에 들어가요.</div>
      <div class="pr-top">
        <div class="card"><h3>📦 오늘 보고용 PPT · RAW 엑셀 파일</h3>
          <div class="pr-file"><span class="badge ${day.f.kind === "system" ? "b-neu" : "b-daily"}">${PPT_KIND[day.f.kind] || esc(day.f.kind)}</span>${day.f.partial ? ` <span class="badge b-neu">일부</span>` : ""} <b>${esc(day.f.name)}</b> <span class="hint">${fmtNum(day.f.count || 0)}건 · ${dtm(day.f.at)}</span></div>
          <div class="dd-acts" style="margin-top:10px">${canSave ? `${details.some((x) => x.fields) ? `<button class="btn primary" data-save="ppt"><span class="nav-ppt pr-bi"></span>PPT 만들기</button>` : `<button class="btn primary" data-file="${esc(day.f.file)}" data-name="${esc(day.f.name)}" title="작성 기록이 없어 새로 만들 수 없는 날 · 보관된 최종본을 받아요"><span class="nav-ppt pr-bi"></span>PPT 받기</button>`}<button class="btn primary" data-save="raw"><span class="nav-xls pr-bi"></span>RAW 만들기</button>` : `${details.some((x) => x.fields) ? `<button class="btn" id="prTestPpt"><span class="nav-ppt pr-bi"></span>PPT 만들기</button>` : `<button class="btn" data-file="${esc(day.f.file)}" data-name="${esc(day.f.name)}"><span class="nav-ppt pr-bi"></span>PPT 받기</button>`}<button class="btn" id="prTestRaw"><span class="nav-xls pr-bi"></span>RAW 만들기</button>`}</div>
          ${canSave ? `<div class="pr-warn">⚠ 아래 미리보기에서 수정 후 누르면 <b>새로 만들어 받고, 그날 파일을 바꿔요</b> (같은 이름에 덮어씀 · 폴더의 파일도 바뀜)</div>` : ""}
          ${details.some((x) => x.fields) ? "" : `<p class="hint" style="margin:6px 0 0">이 날은 작성 기록(캡처·요약)이 없어 PPT 는 새로 만들 수 없어요 — PPT 받기는 보관된 최종본을 받아요.</p>`}
          <div class="pr-dir" id="prDir" style="margin:6px 0 0">${dirHtml()}</div>
          <p class="hint dd-red" id="prPending" style="margin:4px 0 0">${pendingHtml()}</p></div>
        <div class="card"><h3>📊 작성 정보</h3>
          <div class="pr-kv"><span>보고 필요</span><b class="dd-red">${fmtNum(day.f.count || 0)}건</b><span>수집</span><b>${run ? `${fmtNum(run.count || 0)}건 · ${dtm(run.finishedAt)}` : "-"}</b><span>소요</span><b>${cost && cost.ms ? `${Math.round(cost.ms / 1000)}초` : "-"}</b><span>AI 비용</span><b>${cost && cost.usd ? `$${cost.usd.toFixed(2)} · AI 호출 ${cost.calls}회` : "-"}</b></div></div>
      </div>
      <div class="card" id="prLearn"><div class="pr-bar" style="margin:0"><h3>🎓 수정본 PPT 학습 <span class="sub">고친 글자·이미지 배치를 익혀 다음 작성부터 같은 수정이 안 나오게</span></h3>
        <div class="actions"><label class="btn sm primary">📤 수정본 PPT 올려 보기<input type="file" id="prLearnFile" accept=".pptx" hidden></label></div></div>
        <div id="prLearnOut">${learnHtml()}</div></div>
      <div class="pr-bar"><h3>PPT 미리보기 <span class="sub">${loading ? "읽는 중…" : `${details.length}장${details.some((x) => x.vis) ? ` · 캡처 골라 보기 가능: ${details.filter((x) => x.vis).map((x) => `No.${x.no}`).join(", ")}` : " · 캡처 보관 없음"}`}</span></h3><span class="hint">글마다 카드 한 장 = 슬라이드 한 장</span>
        <div class="actions"><button class="btn sm" id="prOpenAll">모두 펼치기</button><button class="btn sm ghost" id="prCloseAll">▴ 모두 접기</button></div></div>
      ${err ? `<div class="card"><p class="hint">${esc(err)}</p></div>` : ""}
      <div id="prCards">${loading ? `<div class="card"><p class="hint">PPT 를 여는 중…</p></div>` : details.map(card).join("")}</div>`;
  }

  // 수정본 PPT 학습 (확장 learnFromPpt · learnLayout 그대로 · 전환 전에는 결과만 보여 주고 저장 안 함 — 실제 학습은 확장 '수정한 PPT 올리기')
  let learnRes = null, learnMem = null, learnBusy = "";
  const loadMem = async () => learnMem || (learnMem = Object.fromEntries(await Promise.all(["pptSnapshots", "pptLearned", "pptExamples", "layoutSamples", "pptRules"].map((k) => store.be.dailyDbFile(`local/${k}.json`, `${k}.json`).then((b) => b.text()).then((t) => [k, JSON.parse(t)]).catch(() => [k, []])))));
  function learnHtml() {
    const lp = window.LayoutPrefs || {};
    const now = [];
    if (lp.stackComments) now.push("댓글 2개는 여유 있으면 위아래");
    if (lp.textScale) now.push(`글자 캡처 크기 ${Math.round(lp.textScale * 100)}%`);
    if (lp.headerScale) now.push(`제목 캡처 크기 ${Math.round(lp.headerScale * 100)}%`);
    for (const [k, c] of Object.entries(lp.crop || {})) now.push(`${k === "header" ? "제목 캡처" : "첨부 사진"} 자르기(위 ${Math.round(c.t * 100)}%·아래 ${Math.round(c.b * 100)}%·왼 ${Math.round(c.l * 100)}%·오른 ${Math.round(c.r * 100)}%)`);
    const m = learnMem;
    let out = `<p class="hint" style="margin:8px 0 0">지금 적용 중인 배치 규칙: ${now.length ? `<b>${now.map(esc).join(" · ")}</b>` : "없음 (같은 방향으로 3번 넘게 고치면 생겨요)"}${m ? ` · 학습 메모 ${fmtNum((m.pptLearned || []).length)}건 · 확정 예시 ${fmtNum((m.pptExamples || []).length)}건 · 배치 견본 ${fmtNum((m.layoutSamples || []).length)}건 · 담당자 규칙 ${fmtNum((m.pptRules || []).length)}개` : ""}</p>
      <p class="hint" style="margin:4px 0 0">올리면 배울 내용을 먼저 보여 줘요. 맞으면 💾 학습 저장 → 그날 <b>담당자 수정본(최종본)</b>으로 보관되고 확장에도 1분 안에 들어가요.</p>`;
    if (learnBusy) out += `<p class="hint" style="margin-top:8px">${esc(learnBusy)}</p>`;
    const r = learnRes;
    if (r) {
      const F = r.FIELDS;
      out += `<div class="pr-learn"><p style="margin:10px 0 6px"><b>${esc(r.name)}</b> · ${r.items.length}장 · 원본과 비교해 고친 글 <b>${r.diffs}</b>건${r.examples ? ` · 원본이 없어 확정 예시로 ${r.examples}건` : ""}</p>
        <table class="tbl dd-tbl"><thead><tr><th>No</th><th>페이지 제목</th><th>고친 글자 (시스템 → 담당자)</th><th>이미지 배치</th></tr></thead><tbody>${r.items.map((i) => `<tr><td>${i.no}</td><td>${esc(i.title || "")}</td><td>${Object.keys(i.ch).length ? Object.entries(i.ch).map(([k, [a, b]]) => `<div><b>${esc(F[k] || k)}</b> <span class="pr-old">${esc(a || "(빈칸)")}</span> → <span class="pr-new">${esc(b)}</span></div>`).join("") : i.example ? `<span class="hint">원본 없음 → 확정 예시</span>` : `<span class="hint">그대로</span>`}</td><td>${i.layout.length ? esc(i.layout.join(", ")) : `<span class="hint">${i.orig ? "그대로" : "-"}</span>`}</td></tr>`).join("")}</tbody></table>
        <p class="hint" style="margin-top:8px">→ ${r.applied.length ? `이 파일까지 배우면 다음 PPT 부터 적용: <b>${esc(r.applied.join(" · "))}</b>` : "이미지 배치는 기록만 (같은 방향으로 여러 번 고치면 적용)"}</p>
        ${store.isEditor() ? `<div class="dd-acts" style="margin-top:8px">${r.saved ? `<span class="hint ok">✅ 저장했어요 — 확장이 가져가면 다음 PPT 작성부터 반영돼요</span>` : `<button class="btn sm primary" id="prLearnSave">💾 학습 저장 · ${esc(r.date)} 담당자 수정본으로 보관</button>`}</div>` : ""}</div>`;
    }
    return out;
  }
  const redrawLearn = () => { const el = body.querySelector("#prLearnOut"); if (el) el.innerHTML = learnHtml(); };
  async function onLearnFile(file) {
    learnBusy = "수정본을 읽고 원본과 비교하는 중…"; learnRes = null; redrawLearn();
    try {
      await loadTools();
      const [{ learnFromPpt, PPT_LEARN_FIELDS }, mem] = await Promise.all([import("../daily/learn.js"), loadMem()]);
      const edited = await window.PptRead.read(new Uint8Array(await file.arrayBuffer()));
      if (!edited.length) throw new Error("이 파일에서 상세 슬라이드를 찾지 못했어요");
      const bytes = new Uint8Array(await file.arrayBuffer());
      learnRes = { ...learnFromPpt(edited, mem), name: file.name, FIELDS: PPT_LEARN_FIELDS, bytes, partial: !!edited.partial, count: edited.length, date: dateFromName(file.name) || day.date };
      learnBusy = "";
    } catch (e) { learnBusy = `읽지 못했어요: ${e.message}`; }
    redrawLearn();
  }
  loadMem().then(redrawLearn).catch(() => {});
  // 확장 DailyPpt.dateFromName 그대로: 파일 이름에서 보고 날짜 ("261231", "2026-12-31", "20261231")
  function dateFromName(name) {
    const t = String(name || "");
    let m = t.match(/(20\d{2})[-._]?(\d{2})[-._]?(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = t.match(/(?:^|[^\d])(2\d)(\d{2})(\d{2})(?:[^\d]|$)/);
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `20${m[1]}-${m[2]}-${m[3]}`;
    return "";
  }
  // 💾 학습 저장: 수정본 파일 + 이번에 새로 배운 것만 서버에 맡김 → 확장이 가져가 자기 학습 기록에 합치고 그날 담당자 수정본으로 보관
  async function saveLearn(btn) {
    const r = learnRes;
    if (!r || !r.bytes) return;
    const note = (t) => { if (btn) btn.textContent = t; };
    const { id, part } = await store.be.dailyWebSave({ op: "begin" });
    await upload(id, part, "edit", r.bytes, note);
    note("마무리 중…");
    await store.be.dailyWebSave({ op: "commit", id, meta: { date: r.date, edit: { name: r.name, size: r.bytes.length, count: r.count, partial: r.partial, learned: r.delta.learned, examples: r.delta.examples, samples: r.delta.samples } } });
    r.saved = true;
    redrawLearn();
    toast(`학습 저장: 고친 글 ${r.diffs}건${r.examples ? ` · 확정 예시 ${r.examples}건` : ""} · ${r.date} 담당자 수정본 — 확장이 1분 안에 가져가요`, "ok");
    await loadPending();
  }

  // 작성 칸 고치기 (확장 카드와 같은 칸·글자 수) · 고치면 오른쪽 미리보기를 실제 PPT 만들기로 다시 그림
  const cnt = (v, max) => { const n = [...String(v || "")].length; return `<small class="pr-cnt ${n > max ? "err" : ""}">${n}/${max}</small>`; };
  function editFields(x, i) {
    return FIELD_DEFS.map(([k, label, type, extra, max]) => {
      const v = x.fields[k] ?? "";
      const inp = type === "select" ? `<select class="input" data-f="${k}" data-i="${i}">${extra.map((o) => `<option${o === v ? " selected" : ""}>${o}</option>`).join("")}</select>`
        : type === "textarea" ? `<textarea class="input" rows="2" data-f="${k}" data-i="${i}" placeholder="${esc(extra || "")}">${esc(v)}</textarea>`
        : `<input class="input" data-f="${k}" data-i="${i}" value="${esc(v)}" placeholder="${esc(extra || "")}">`;
      return `<div class="pr-f ${type === "textarea" || k === "title" || k === "url" ? "w" : ""} pr-e"><span>${label} ${max ? `<i data-cnt="${k}">${cnt(v, max)}</i>` : ""}${k === "level" ? ` <b class="${LV[v] || ""}">●</b>` : ""}</span><div>${inp}</div></div>`;
    }).join("");
  }
  let template = null;
  const getTemplate = async () => template || (template = await store.be.dailyDbFile("local/templateB64.json", "templateB64.json").then((b) => b.text()).then((t) => { const v = JSON.parse(t); if (!v) throw new Error("보고서 템플릿 PPT 가 보관돼 있지 않아요"); return Uint8Array.from(atob(v), (c) => c.charCodeAt(0)); }));
  const setting = (k) => store.be.dailyDbFile(`local/${k}.json`, `${k}.json`).then((b) => b.text()).then((t) => JSON.parse(t)).catch(() => null);
  const dateText = () => day.date.replace(/-/g, ".");
  // 고친 칸으로 이 글의 슬라이드를 실제 PPT 만들기(Pptx.build)로 다시 만들어 그대로 미리보기
  const viewTimers = new Map();
  function rebuildView(i) {
    clearTimeout(viewTimers.get(i));
    viewTimers.set(i, setTimeout(async () => {
      const x = details[i];
      try {
        const bytes = await tools.Pptx.build(await getTemplate(), { dateText: dateText(), items: [{ ...x.fields, no: x.no, noReaction: x.noReaction, pictures: [] }], startNo: x.no, totalRows: 1 });
        const f = await tools.Zip.read(bytes);
        const d = (await tools.PptRead.read(bytes)).find((y) => y.no);
        const view = await tools.PptRead.slideView(f, d.slide);
        for (const pc of view.items) if (pc.t === "pic") { pc.url = URL.createObjectURL(new Blob([pc.bytes], { type: pc.type })); urls.push(pc.url); }
        x.view = view;
        const side = body.querySelector(`.pr-card[data-i="${i}"] .pr-slidebtn`);
        if (side) { side.innerHTML = slideHtml(x.view, x); requestAnimationFrame(() => paint(side)); }
      } catch (e) { console.warn("미리보기 다시 만들기 실패", e); }
    }, 500));
  }
  const pictures = (x, ppi) => picturesOf(tools, x, ppi);
  const ymd6 = () => day.date.slice(2).replace(/-/g, "");
  // 🧪 시험으로 PPT 만들기 (확장 buildPptWork 와 같은 입력·규칙 · 보관함에는 저장 안 함)
  // PPT 만들기 (확장 buildPptWork 그대로) → { bytes, list, ready, name, partial }
  async function makePpt() {
    const ready = details.filter((x) => x.fields);
    if (!ready.length) throw new Error("작성 기록(캡처·요약)이 있는 글이 없어요");
    const [tpl, ppi, all, total, part, fname] = await Promise.all([getTemplate(), setting("ppi"), setting("countAll"), setting("countTotal"), setting("countPart"), setting("fileName")]);
    const list = [];
    for (const x of ready) list.push({ ...x.fields, no: x.no, noReaction: x.noReaction, pictures: await pictures(x, Number(ppi) || 150) });
    // 나눠 쓰기(1인용)였으면 그 범위 그대로: 작성 기록 번호가 1부터가 아니면 나눠 쓴 것
    const minNo = Math.min(...ready.map((x) => x.no));
    const split = minNo > 1 || all === false;
    // 나눠 쓴 날의 전체 칸 수: 그날 전체가 든 PPT(전체 첨부·수정본) 건수가 있으면 그것 (12/31 = 8건) · 없으면 설정 값
    const fullPpt = (day.es || []).find((e) => !e.partial && e.count);
    const t = fullPpt ? fullPpt.count : Math.min(16, Math.max(1, Number(total) || 1));
    const startNo = split ? (part === "front" ? 1 : minNo) : 1;
    const totalRows = split ? Math.max(t, minNo + list.length - 1) : list.length;
    const bytes = await tools.Pptx.build(tpl, { dateText: dateText(), items: list, startNo, totalRows });
    const name = `${String(fname || "{날짜}_현대차 온라인 이슈 보고서").replace("{날짜}", ymd6()).replace(/[<>:"/\\|?*]/g, "_")}.pptx`;
    return { bytes, list, ready, name, partial: split };
  }
  // RAW 만들기 (확장 buildRawWork 그대로: 그날 전의 RAW 에 그날 수집 엑셀 모든 행 이어 붙이기)
  async function makeRaw() {
    // 그날(수집 끝 날짜) 수집 기록의 엑셀 전체로 (담당자 요청 2027-01-02) · 기록이 없을 때만 확장에 마지막으로 넣은 엑셀
    const dayRun = dayRunOf();
    let lx = null;
    if (dayRun) lx = { bytes: await runXlsxBytes(store.be, dayRun.id), name: `수집 기록 ${dtm(dayRun.finishedAt)}` };
    else lx = await store.be.dailyDbFile("idb/lastExcel.json", "lastExcel.json").then((b) => b.text()).then((t) => unpack(JSON.parse(t))).catch(() => null);
    if (!lx || !lx.bytes) throw new Error("그날 수집 기록도, 첨부한 수집 엑셀도 없어요");
    const base = [...(idx.raws || [])].filter((r) => r.file && r.date < day.date).sort((a, b) => (a.date < b.date ? 1 : -1) || b.at - a.at)[0];
    if (!base) throw new Error(`${day.date} 전의 RAW 파일이 보관함에 없어요`);
    const res = await buildRawFrom(tools, new Uint8Array(await (await cachedFile(store.be, base.file, base.name)).arrayBuffer()), lx.bytes, day.date);
    const rname = await setting("rawName");
    const name = `${String(rname || "{날짜}_차종별 온라인 동향 raw data").replace("{날짜}", ymd6()).replace(/[<>:"/\\|?*]/g, "_")}.xlsx`;
    const detail = res.sheets.map((s) => (s.count ? `${s.name} ${s.count}행 (연번 ${s.from}~${s.to})` : `${s.name} 0행`)).join(" · ");
    return { res, name, base, lx, detail: detail + (res.skipped ? ` · 이미 있던 글 ${res.skipped}건 뺌` : ""), sheetDetail: detail };
  }
  // 일일동향 엑셀 (확장 dtrend loadDay·build 그대로): 그날 PPT 게시글을 그 전 날짜의 일일동향 파일에 이어 붙여 그날 날짜 이름으로
  //  웹에서 PPT 를 다시 만들면 같이 다시 만듦 (담당자 요청 2027-01-02) · 게시일은 그날 수집 기록에서, 없으면 보고일 하루 전
  async function makeDt(pptBytes) {
    if (!window.DailyTrend) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "/js/daily/dtrendxlsx.js"; sc.onload = ok; sc.onerror = () => no(new Error("일일동향 도구를 불러오지 못했어요")); document.head.append(sc); });
    const DT = window.DailyTrend;
    const base = [...(idx.dts || [])].filter((x) => x && x.file && x.date && x.date < day.date).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at))[0];
    if (!base) throw new Error(`${day.date} 전의 일일동향 엑셀이 보관함에 없어요`);
    const details = (await tools.PptRead.read(pptBytes)).filter((d) => d.title).sort((a, b) => (a.no || 0) - (b.no || 0));
    const serialOf = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 864e5);
    const toSerial = (v) => { if (v == null || v === "") return 0; let n; if (typeof v === "number" || /^\s*\d+(\.\d+)?\s*$/.test(String(v))) { n = Number(v); n = n > 1e11 ? serialOf(new Date(n)) : Math.floor(n); } else { const d = new Date(String(v).replace(/\./g, "-").trim()); n = isNaN(d) ? 0 : serialOf(d); } return n >= 40179 && n <= 51136 ? n : 0; };
    const dates = new Map();
    const dr = dayRunOf();
    if (dr) { const r = await store.be.dailyDbRun(dr.id, true).catch(() => null); for (const x of (r && r.rows) || []) { const k = DT.urlKey(x.url), sv = toSerial(x.date); if (k && sv && !dates.has(k)) dates.set(k, sv); } }
    const fallback = serialOf(new Date(`${day.date}T00:00`)) - 1;
    const rows = details.map((d) => {
      const naver = /cafe\.naver\.com|naver\.me/i.test(d.url || "");
      const reaction = String(d.reaction || "").trim();
      return { no: d.no, code: d.code || "-", spec: d.spec || "-", kind: d.kind || "품질", level: d.level || "주의", media: naver ? "동호회" : "커뮤니티", cafe: String(d.cafe || "").replace(/^(동호회|커뮤니티)\s*/, "").trim(),
        serial: dates.get(DT.urlKey(d.url)) || fallback, url: d.url || "", content: `${String(d.body || "").trim()}\n${reaction ? `댓글 반응 :${reaction}` : "댓글 반응 없음"}`, duplicate: d.duplicate || "신규", region: d.region || "-" };
    });
    if (!rows.length) throw new Error("PPT 에 게시글이 없어요");
    const res = await DT.append(new Uint8Array(await (await cachedFile(store.be, base.file, base.name)).arrayBuffer()), rows);
    const name = /^\d{6}/.test(base.name) ? base.name.replace(/^\d{6}/, ymd6()) : `${ymd6()}_${base.name}`;
    return { bytes: res.bytes, name, added: res.added, skipped: res.skipped, base };
  }
  function dayRunOf() {
    return (idx.runs || []).filter((e) => { if (!e.range || e.solo || e.stopped) return false; const d = new Date(e.range.end); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === day.date; }).sort((a, b) => b.finishedAt - a.finishedAt)[0];
  }
  const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation", XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  // 🧪 시험으로 만들어 받기만 (저장 안 함)
  async function testPpt() {
    const r = await makePpt();
    const name = r.name.replace(/\.pptx$/, "_웹 시험.pptx");
    const where = await SaveDir.save("ppt", name, new Blob([r.bytes], { type: PPTX }), { overwrite: true });
    toast(`${name} → ${where} (${r.list.length}건 · ${(r.bytes.length / 1048576).toFixed(1)}MB · 보관함에는 저장 안 함)`, "ok");
  }
  async function testRaw() {
    const r = await makeRaw();
    const name = r.name.replace(/\.xlsx$/, "_웹 시험.xlsx");
    const where = await SaveDir.save("ppt", name, new Blob([r.res.bytes], { type: XLSX }));
    toast(`${name} → ${where} — ${r.base.name} 에 ${r.lx.name} ${r.res.rows}행 이어 붙임 · ${r.detail}`, "ok");
  }
  // 💾 저장: 웹 → 서버에 맡김 → 확장이 1분 안에 가져가 자기 보관함에 넣음 (확장 buildPptWork·buildRawWork 가 저장하는 것과 똑같이)
  //  확장이 기록의 주인이라 이렇게 해야 최종본이 갈라지지 않음 · 같은 날 시스템 작성본·RAW 는 새것으로 바뀜
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  async function upload(id, part, file, bytes, note) {
    const n = Math.ceil(bytes.length / part);
    for (let k = 0; k < n; k++) {
      note(`${file === "ppt" ? "PPT" : "RAW"} 올리는 중 ${k + 1}/${n}`);
      await store.be.dailyWebSave({ op: "part", id, file, n: k, b64: b64(bytes.subarray(k * part, (k + 1) * part)) });
    }
  }
  async function saveWeb(which, btn) {
    const note = (t) => { if (btn) btn.textContent = t; };
    const meta = { date: day.date }, files = {};
    if (which.includes("ppt")) {
      note("PPT 만드는 중…");
      const r = await makePpt();
      files.ppt = r.bytes;
      // 자동 학습용 원본 기억 (확장 pptSnapshots 와 같은 모양)
      const snapshot = { at: Date.now(), fileName: r.name, items: r.ready.map((x) => ({ key: extNormUrl(x.fields.url || x.url), no: x.no, cafe: x.cafe || "", car: x.code || "", title: String(x.title || "").slice(0, 80), fields: { ...x.fields }, pics: ((r.list.find((l) => l.no === x.no) || {}).pictures || []).map((p) => ({ kind: p.kind, k: p.k, x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.w), h: Math.round(p.h) })) })) };
      meta.ppt = { name: r.name, size: r.bytes.length, count: r.list.length, partial: r.partial, snapshot };
      // 확장과 같게: 저장 폴더에 PPT + '_시스템 작성본' 사본 (같은 이름이 있으면 둘 다 같은 번호로)
      const tg = await SaveDir.target("ppt", r.name, { overwrite: true }); // 본 보고서는 같은 이름에 계속 덮어씀 (시스템 작성본이 원본 역할)
      const blob = new Blob([r.bytes], { type: PPTX });
      meta.ppt.name = tg.name;
      snapshot.fileName = tg.name;
      meta.ppt.where = await SaveDir.write(tg, tg.name, blob);
      await SaveDir.write(tg, tg.name.replace(/\.pptx$/i, "_시스템 작성본.pptx"), blob).catch(() => {});
      // 일일동향 엑셀도 고친 PPT 로 다시 (확장 1.10.200~ 이 받아 넣음) · 못 만들면 PPT 는 그대로 저장하고 알려 줌
      try {
        note("일일동향 엑셀 만드는 중…");
        const dt = await makeDt(r.bytes);
        files.dt = dt.bytes;
        meta.dt = { name: dt.name, size: dt.bytes.length, added: dt.added, skipped: dt.skipped };
        meta.dt.where = await SaveDir.save("dtrend", dt.name, new Blob([dt.bytes], { type: XLSX }), { overwrite: true });
      } catch (e) { toast(`일일동향 엑셀은 못 만들었어요: ${e.message}`, "err"); }
    }
    if (which.includes("raw")) {
      note("RAW 만드는 중…");
      const r = await makeRaw();
      files.raw = r.res.bytes;
      const [y, m, d] = day.date.split("-").map(Number);
      const recent = await tools.Raw.readRows(r.res.bytes, tools.Raw.toSerial(y, m, d) - 40).catch(() => null);
      meta.raw = { name: r.name, size: r.res.bytes.length, detail: r.sheetDetail, rows: r.res.sheets.reduce((n, s) => n + (s.count || 0), 0), recent };
      const tg = await SaveDir.target("ppt", r.name, { overwrite: true }); // RAW 도 같은 이름에 덮어씀 (담당자 요청 2027-01-02)
      meta.raw.name = tg.name;
      meta.raw.where = await SaveDir.write(tg, tg.name, new Blob([r.res.bytes], { type: XLSX }));
    }
    const { id, part } = await store.be.dailyWebSave({ op: "begin" });
    for (const f of Object.keys(files)) await upload(id, part, f, files[f], note);
    note("마무리 중…");
    await store.be.dailyWebSave({ op: "commit", id, meta });
    toast(`저장했어요: ${[meta.ppt && `${meta.ppt.name} (${meta.ppt.count}건)`, meta.raw && `${meta.raw.name} (${meta.raw.detail})`, meta.dt && `${meta.dt.name} (${meta.dt.added}건 더함)`].filter(Boolean).join(" · ")} — ${(meta.ppt || meta.raw).where} 에 저장했고, 확장이 1분 안에 가져가 보관함에 넣어요`, "ok");
    await loadPending();
  }
  let dirName = null;
  const dirHtml = () => (SaveDir.canPick()
    ? `<span class="hint">📁 저장 위치: <b>${dirName ? esc(dirName) : "처음 만들 때 한 번 골라요"}</b></span>${dirName ? ` <button class="btn sm ghost" id="prDirPick">📁 바꾸기</button>` : ""}`
    : `<span class="hint">📁 저장 위치: 다운로드 폴더 (폴더에 바로 저장은 크롬·엣지에서만 돼요)</span>`);
  const drawDir = () => { const el = body.querySelector("#prDir"); if (el) el.innerHTML = dirHtml(); };
  SaveDir.where("ppt").then((n) => { dirName = n; drawDir(); }).catch(() => {});
  // 버튼 누른 그 순간: 폴더 허락 확인 · 처음이면 폴더 고르기 (확장에서 쓰던 저장 폴더를 고르면 됨)
  const prep = () => { const first = !dirName && SaveDir.canPick(); if (first) toast("처음 한 번만: 확장 프로그램에서 쓰던 저장 폴더를 골라 주세요 (다음부터는 자동)"); const dt = SaveDir.hasDir("dtrend") ? SaveDir.prepare("dtrend") : null; return Promise.all([SaveDir.prepare("ppt").then((h) => { if (h) { dirName = h.name; drawDir(); } }), dt]); }; // 일일동향 폴더 허락도 같이 (PPT 를 다시 만들면 일일동향 엑셀도 만듦)
  let pending = [], pendTimer = 0;
  async function loadPending() {
    pending = await store.be.dailyWebSave({ op: "pending" }).then((r) => r.saves || []).catch(() => []);
    const el = body.querySelector("#prPending");
    if (el) el.innerHTML = pendingHtml();
    // 확장이 가져갈 때까지 20초마다 다시 확인 (다 가져가면 표시가 사라짐 · 이 화면을 떠나면 멈춤)
    clearTimeout(pendTimer);
    if (pending.length && el && el.isConnected) pendTimer = setTimeout(() => { if (el.isConnected) loadPending(); }, 20000);
  }
  const pendingHtml = () => (pending.length ? `⏳ 확장이 아직 가져가지 않은 웹 저장 ${pending.length}건: ${pending.map((p) => `${esc(p.date)} ${[p.ppt && "PPT", p.raw && "RAW", p.edit && "수정본 학습"].filter(Boolean).join("·")} (${dtm(p.at)}${p.by ? ` · ${esc(p.by)}` : ""})`).join(" / ")} — 수집용 PC 크롬이 켜져 있으면 1분 안에 가져가요` : "");

  const f2 = (label, v, cls = "") => `<div class="pr-f ${cls}"><span>${label}</span><div>${v || `<span class="hint">-</span>`}</div></div>`;
  function card(x, i) {
    const on = !shut.has(i);
    const lv = x.level ? `<b class="${LV[x.level] || ""}">${esc(x.level)}</b>` : "";
    return `<div class="card pr-card ${on ? "on" : ""}" data-i="${i}">
      <div class="pr-ch" data-tg="${i}"><b class="pr-no">No.${x.no}</b><b>${esc(x.code)} · ${esc(x.cafe)}</b>${on ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" class="cl-url">${esc(x.url.replace(/^https?:\/\//, ""))} ↗</a>` : `<span class="pr-sum1">${esc(x.short || x.title)}</span>`}<span class="pr-tg">${on ? "접기 ▴" : "펼치기 ▾"}</span></div>
      ${on ? `<div class="pr-grid"><div class="pr-fields">
        ${x.fields ? editFields(x, i) : `${f2("페이지 제목", esc(x.title), "w")}${f2("게시글 위치", x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a>` : "", "w")}
        ${f2("차종", esc(x.code))}${f2("제원", esc(x.spec))}${f2("불만 구분", `${esc(x.kind)} ${lv}`)}${f2("경과", esc(x.progress))}
        ${f2("조회수", esc(x.views))}${f2("댓글수", esc(x.commentCount))}
        ${f2(`본문 요약 <small>${[...(x.body || "")].length}자</small>`, esc(x.body), "w")}${f2(`댓글 반응 <small>${[...(x.reaction || "")].length}자</small>`, esc(x.reaction), "w")}
        ${f2("요약표 내용", esc(x.short))}${f2("신규/중복", esc(x.duplicate))}${f2("입고/운행지역", esc(x.region))}${f2("집중관리고객", esc(x.focus))}`}
        ${x.vis ? shots(x, i) : `<div class="pr-f w"><span>캡처 <small>${(x.imgs || []).length}장</small></span><div class="pr-thumbs"><p class="hint" style="width:100%;margin:0 0 4px">이 글은 작성할 때 찍은 캡처(댓글 전부)가 보관돼 있지 않아, PPT 에 들어간 그림만 보여요.</p>${x.imgs && x.imgs.length ? x.imgs.map((im, k) => `<button class="pr-th" data-zoom="img" data-i="${i}" data-k="${k}" title="눌러서 크게 · ${esc(im.name)}"><img src="${im.url}" alt="" loading="lazy"></button>`).join("") : `<span class="hint">캡처 그림 없음</span>`}</div></div>`}
      </div><div class="pr-side"><button class="pr-slidebtn" data-zoom="slide" data-i="${i}" title="눌러서 크게 보기">${slideHtml(x.view, x)}</button><p class="hint">${x.vis ? "고른 캡처로 실제 PPT 배치 규칙대로 · 누르면 크게" : "실제 PPT 에 앉혀진 모양 · 누르면 크게"}</p></div></div>` : ""}
    </div>`;
  }
  // 확장 카드와 같은 캡처 고르기: 제목·본문 / 댓글(추천 2개 체크) / 첨부 이미지 · 바꾸면 오른쪽 미리보기에 바로
  function shots(x, i) {
    const v = x.vis;
    const shot = (kind, k, it, label, on) => it ? `<div class="pr-shot ${on ? "" : "off"}"><label><input type="checkbox" data-pick="${kind}" data-i="${i}" data-k="${k}" ${on ? "checked" : ""}> ${esc(label)}</label><button class="pr-th" data-zoom="cap" data-i="${i}" data-kind="${kind}" data-k="${k}" title="눌러서 크게"><img src="${it.url}" alt=""></button></div>` : "";
    const cm = (x.info.comments || []).map((c, n) => (v.comments[n] ? shot("comment", c.index, v.comments[n], `${c.hasSticker ? "[이모티콘] " : ""}${String(c.text || "").slice(0, 40)}`, x.sel.comments.has(c.index)) : "")).join("");
    const im = v.images.map((it, n) => shot("image", n, it, `이미지 ${n + 1}`, x.sel.images.has(n))).join("");
    const hb = shot("header", 0, v.header, "제목", x.sel.header) + shot("body", 0, v.body, "본문", x.sel.body);
    return `<div class="pr-f w pr-shots">
      ${hb ? `<h4>제목·본문 캡처</h4><div class="pr-shotrow">${hb}</div>` : ""}
      ${cm ? `<h4>댓글 캡처 <small>(대댓글·작성자 댓글 제외 · 추천 2개 체크됨 · ${x.sel.comments.size}개 고름)</small></h4><div class="pr-shotrow">${cm}</div>` : ""}
      ${im ? `<h4>본문 첨부 이미지 <small>(${x.sel.images.size}장 고름)</small></h4><div class="pr-shotrow">${im}</div>` : ""}
    </div>`;
  }
  const placements = (x) => placementsOf(tools, x);
  // 그림 칸(canvas)에 실제로 그리기 (미리보기·크게 보기 둘 다)
  function paint(el) {
    for (const cv of el.querySelectorAll("canvas[data-pl]")) {
      const [i, k] = cv.dataset.pl.split(":").map(Number);
      const p = (details[i] && details[i].pl || [])[k];
      if (!p) continue;
      const r = cv.getBoundingClientRect();
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
      const g = cv.getContext("2d"); g.imageSmoothingQuality = "high";
      g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      g.drawImage(p.src, p.sx, p.sy, p.sw, p.sh, 0, 0, cv.width, cv.height);
    }
  }
  // 슬라이드 한 장을 PPT 에 앉혀진 그대로 (위치·크기는 슬라이드 비율, 글자 크기는 슬라이드 폭 기준)
  function slideHtml(v, x) {
    if (x && x.vis && tools) { x.pl = placements(x); return slideHtmlBase(v, { placements: x.pl, id: details.indexOf(x) }); }
    return slideHtmlBase(v);
  }
  // 크게 보기 (떠 있는 창 · 바깥을 누르거나 Esc 로 닫기 · 좌우 화살표로 넘기기)
  function zoom(kind, i, k) {
    const x = details[i];
    if (!x) return;
    let imgs = x.imgs || [];
    if (kind === "cap") {
      const v = x.vis;
      imgs = [v.header, v.body, ...v.comments, ...v.images].filter(Boolean);
      const want = k; const kd = arguments[3];
      const it = kd === "header" ? v.header : kd === "body" ? v.body : kd === "image" ? v.images[want] : v.comments[(x.info.comments || []).findIndex((c) => c.index === want)];
      k = Math.max(0, imgs.indexOf(it)); kind = "img";
    }
    const box = document.createElement("div");
    box.className = "pr-zoom";
    const show = () => {
      box.innerHTML = `<div class="pr-zin ${kind}"><button class="pr-zx" title="닫기 (Esc)">✕</button>${kind === "slide" ? `<div class="pr-zslide">${slideHtml(x.view, x)}</div><p class="pr-zcap">No.${x.no} · ${esc(x.title)}</p>` : `<img src="${imgs[k].url}" alt=""><p class="pr-zcap">No.${x.no} 캡처 ${k + 1} / ${imgs.length}${imgs.length > 1 ? " · ← → 로 넘기기" : ""}</p>`}</div>`;
    };
    show();
    requestAnimationFrame(() => paint(box));
    const close = () => { box.remove(); removeEventListener("keydown", key); };
    const key = (e) => { if (e.key === "Escape") close(); if (kind === "img" && imgs.length > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { k = (k + (e.key === "ArrowRight" ? 1 : imgs.length - 1)) % imgs.length; show(); } };
    box.addEventListener("click", (e) => { if (e.target === box || e.target.closest(".pr-zx")) close(); });
    addEventListener("keydown", key);
    document.body.append(box);
  }
  const redraw = () => { const el = body.querySelector("#prCards"); if (el) { el.innerHTML = details.map(card).join(""); requestAnimationFrame(() => paint(el)); } };
  // 카드 한 장만 다시 (고르기를 바꿨을 때)
  const redrawCard = (i) => { const el = body.querySelector(`.pr-card[data-i="${i}"]`); if (!el) return; const y = scrollY; el.outerHTML = card(details[i], i); const n = body.querySelector(`.pr-card[data-i="${i}"]`); requestAnimationFrame(() => { paint(n); scrollTo(0, y); }); };

  body.addEventListener("click", (e) => {
    const t = e.target;
    const z = t.closest("[data-zoom]");
    if (z) { zoom(z.dataset.zoom, +z.dataset.i, +(z.dataset.k || 0), z.dataset.kind); return; }
    const tg = t.closest("[data-tg]");
    if (tg && !t.closest("a")) { const i = +tg.dataset.tg; shut.has(i) ? shut.delete(i) : shut.add(i); redraw(); return; }
    if (t.closest("#prOpenAll")) { shut.clear(); redraw(); return; }
    if (t.closest("#prCloseAll")) { details.forEach((_, i) => shut.add(i)); redraw(); return; }
    if (t.closest("#prDirPick")) { SaveDir.pick("ppt").then((h) => { dirName = h.name; drawDir(); toast(`저장 위치: ${h.name}`, "ok"); }).catch((err) => { if (err && err.name !== "AbortError") toast(`폴더를 고르지 못했어요: ${err.message}`, "err"); }); return; }
    const ls = t.closest("#prLearnSave");
    if (ls) {
      if (!confirm(`${learnRes.name} 로 배운 것을 저장하고, 이 파일을 ${learnRes.date} 담당자 수정본(최종본)으로 보관할까요?`)) return;
      busy(ls, async () => { try { await saveLearn(ls); } catch (err) { toast(`저장하지 못했어요: ${err.message}`, "err"); redrawLearn(); } });
      return;
    }
    const sv = t.closest("[data-save]");
    if (sv) {
      const isPpt = sv.dataset.save === "ppt";
      const ready = prep();
      ready.then(() => {
      if (!confirm(`${day.date} ${isPpt ? "PPT" : "RAW"} 를 지금 미리보기 내용으로 새로 만들어 받을까요?\n그날 ${isPpt ? "PPT(시스템 작성본)" : "RAW"} 파일이 이걸로 바뀌어요 (같은 이름에 덮어씀).`)) return;
      const label = sv.textContent;
      busy(sv, async () => { try { await saveWeb([sv.dataset.save], sv); } catch (err) { toast(`저장하지 못했어요: ${err.message}`, "err"); } finally { sv.textContent = label; } });
      });
      return;
    }
    const tb = t.closest("#prTestPpt, #prTestRaw");
    if (tb) { const ready = prep(); busy(tb, async () => { await ready; try { await (tb.id === "prTestPpt" ? testPpt() : testRaw()); } catch (err) { toast(`만들지 못했어요: ${err.message}`, "err"); } }); return; }
    const g = t.closest("[data-file]");
    if (g) { const saving = SaveDir.saveStored(() => cachedFile(store.be, g.dataset.file, g.dataset.name), g.dataset.file, g.dataset.name, g.dataset.folder || ""); saving.catch(() => {}); busy(g, async () => { try { toast(`받음 → ${await saving}`, "ok"); } catch (err) { toast(err.message, "err"); } }); }
  });
  body.addEventListener("input", (e) => {
    const f = e.target.closest("[data-f]");
    if (!f) return;
    const i = +f.dataset.i, x = details[i], k = f.dataset.f;
    x.fields[k] = f.value.replace(/\n/g, " ");
    const def = FIELD_DEFS.find((d) => d[0] === k);
    const c = body.querySelector(`.pr-card[data-i="${i}"] [data-cnt="${k}"]`);
    if (c && def[4]) c.innerHTML = cnt(x.fields[k], def[4]);
    rebuildView(i);
  });
  body.addEventListener("change", (e) => {
    if (e.target.closest("select[data-f]")) { const i = +e.target.dataset.i; redrawCard(i); rebuildView(i); return; }
    if (e.target.id === "prLearnFile") { const f = e.target.files[0]; e.target.value = ""; if (f) onLearnFile(f); return; }
    if (e.target.id === "prDay") { load(e.target.value); return; }
    const pk = e.target.closest("[data-pick]");
    if (pk) {
      const x = details[+pk.dataset.i]; const kind = pk.dataset.pick, k = +pk.dataset.k;
      if (kind === "header" || kind === "body") x.sel[kind] = pk.checked;
      else { const set = kind === "comment" ? x.sel.comments : x.sel.images; pk.checked ? set.add(k) : set.delete(k); }
      redrawCard(+pk.dataset.i);
    }
  });
  await load();
  poll();
  return { cleanup: () => { gone = true; clearTimeout(pollT); for (const u of urls) URL.revokeObjectURL(u); } };
}
