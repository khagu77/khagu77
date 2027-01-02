// 온라인 오전 일일동향 · 수집·결과 (담당자 요청 2027-01-02: 확장 '수집' 화면을 웹으로)
//  지금은 확장 프로그램이 수집한 결과(웹 보관함의 데일리 DB)를 보여 줌 · 웹에서 바로 수집하는 것은 수집 PC 연결 단계에서 붙임
import { esc, toast, busy, fmtNum, chIcon } from "../ui.js";
import * as SaveDir from "../daily/savedir.js";
import { pad, isSafetyRow, isLeakRow, isCafeRow, resultStats, downloadRunXlsx, cachedIndex, cachedRun, forget } from "../daily/common.js";

const WD = "일월화수목금토";
const md = (t) => { const d = new Date(t); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}시간 ${m}분` : m ? `${m}분 ${s % 60}초` : `${s}초`; };
const CAT = { 품질: ["🔧", "c-q"], 응대: ["🎧", "c-s"], 결품: ["📦", "c-p"] };
// 출처 아이콘: 네이버 동호회는 카페 아이콘, 자동차 커뮤니티는 그 사이트 아이콘 (담당자 요청 2027-01-02)
const chOf = (r) => { const u = String(r.url || ""); return /bobaedream\./.test(u) ? "bobae" : /clien\.net/.test(u) ? "clien" : /ppomppu\./.test(u) ? "ppomppu" : isCafeRow(r) ? "cafe" : ""; };
const short = (u) => String(u || "").replace(/^https?:\/\/(www\.|m\.)?/, "").replace(/^cafe\.naver\.com\//, "").replace(/[?#].*$/, "").slice(0, 40);

export async function render(root, store) {
  root.innerHTML = `<div id="clLiveBar"></div><div id="clBody"><div class="card"><p class="hint">수집 기록을 읽는 중…</p></div></div>`;
  const body = root.querySelector("#clBody");
  let idx = null, run = null, runId = null;
  // 수집 중에는 지난 기록 대신 지금 모으는 글을 동호회별로 실시간 (확장 1.10.193~ 이 15~20초마다 올림)
  let liveMode = false, liveRun = null, savedRun = null;
  const f = { cat: "", report: false, yellow: false, safety: false, q: "" };

  async function load(id) {
    try {
      idx = idx || (await cachedIndex(store.be, (v) => { idx = v; }));
      const runs = idx.runs || [];
      if (!runs.length) { body.innerHTML = `<div id="clAuto">${autoHtml()}</div><div class="card"><p class="hint">아직 웹 보관함에 올라온 수집 기록이 없어요.</p></div>`; return; }
      runId = id || runId || runs[0].id;
      const want = runId;
      run = await cachedRun(store.be, runId, (v) => { if (runId === want && !busyEdit && !liveMode) { run = v; draw(); } }, runId === runs[0].id);
      if (liveMode) return;
     
      draw();
    } catch (e) { body.innerHTML = `<div class="card"><p class="hint">수집 기록을 읽지 못했어요: ${esc(e.message)}</p></div>`; }
  }

  // ── 🖥 수집 PC: 상태 · 진행 · 시작/중지 (확장이 1분마다 요청을 가져감) ──
  let pc = null, pcTimer = 0, wasRunning = false;
  const pcOpt = { base: "", ai: true }; // 이어서 작성 · AI 판정 (카드를 다시 그려도 고른 값 유지)
  const toLocal = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}초 전` : s < 3600 ? `${Math.round(s / 60)}분 전` : `${Math.round(s / 3600)}시간 전`; };
  // 기본 수집 기간: 확장 수집 화면과 같게 (전일 기준 시각 ~ 금일 기준 시각 · 근무일 보고서 모드면 오늘이 근무일일 때 직전 근무일부터)
  //  설정(기준 시각·근무 요일·휴일)은 수집 PC 확장이 올린 것 · 끝이 아직 안 왔으면 지금까지
  let dset = null;
  store.be.dailySettings?.({ op: "get" }).then((r) => { dset = (r && r.settings) || null; drawAuto(); const el = body.querySelector("#clPc"); if (el && !(document.activeElement && /clPc[SEB]/.test(document.activeElement.id))) el.innerHTML = pcHtml(); }).catch(() => {});
  function defRange() {
    const s = dset || {};
    const hm = (v) => { const m = String(v || "07:30").match(/^(\d{1,2}):(\d{2})/); return m ? [+m[1], +m[2]] : [7, 30]; };
    const [h, mi] = hm(s.cutoffTime), [sh, sm] = hm(s.rangeStartTime || s.cutoffTime);
    const hol = new Set(String(s.holidays || "").split("\n").map((l) => l.trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)).filter(Boolean).map((m) => `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`));
    const days = String(s.workdays || "1,2,3,4,5").split(",").map(Number);
    const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const work = (d) => days.includes(d.getDay()) && !hol.has(ymd(d));
    const now = new Date(); now.setSeconds(0, 0);
    let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, mi, 0);
    let start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, sh, sm, 0);
    if (s.workdayReport !== false && work(now)) for (let i = 0; i < 7 && !work(start); i++) start = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, sh, sm, 0);
    if (end > now) end = now;
    return { start, end };
  }
  // 자동 수집 상태 줄 (담당자 요청 2027-01-02: 자동 수집 중인지 · 몇 시에 · 어떤 조건인지 · 아니면 직접 수집하라고 눈에 띄게)
  function autoHtml() {
    const cal = (idx && idx.cal) || {};
    const st = { ...cal, ...(dset || {}) };
    const now = pc && pc.now ? pc.now : Date.now();
    const online = !!(pc && pc.pc && now - pc.pc.at < 3 * 60e3);
    const live = pc && pc.live && pc.live.running && now - pc.live.at < 10 * 60e3 ? pc.live : null;
    if (live) return `<div class="cl-auto run"><b>⏳ 지금 수집 중</b><span>${fmtNum(live.n || 0)}건 모음${live.range ? ` · ${dtm(live.range.start)} ~ ${dtm(live.range.end)}` : ""} · ${esc(live.msg || "")}</span></div>`;
    if (!pc && !dset && !idx) return "";
    const time = st.autoRunTime || "";
    const cond = [`수집 기간 전일 ${esc(st.rangeStartTime || "-")} ~ 금일 ${esc(st.cutoffTime || "-")}`, st.workdayReport ? "주말·휴일 것은 다음 근무일 보고에 합침" : ""].filter(Boolean).join(" · ");
    const setLink = `<a class="btn sm ghost" href="#/dset">⚙ 설정 바꾸기</a>`;
    if (!st.autoRun || !/^\d{2}:\d{2}$/.test(time)) return `<div class="cl-auto off"><b>⚠ 자동 수집 꺼짐 · 수동 수집</b><span>매일 자동으로 모으지 않아요 — 오른쪽 🖥 수집 PC 에서 <b>▶ 수집 시작</b>으로 직접 수집해 주세요</span>${setLink}</div>`;
    // 다음 자동 수집 때: 휴일에 쉬면 다음 근무일 시각으로
    const wd = String(st.workdays || "1,2,3,4,5").split(",").map((x) => +x);
    const hol = new Set(String(st.holidays || "").split(/\n/).map((l) => (l.match(/\d{4}-\d{2}-\d{2}/) || [])[0]).filter(Boolean));
    const work = (d) => wd.includes(d.getDay()) && !hol.has(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
    const [hh, mm] = time.split(":").map(Number);
    let next = null;
    for (let i = 0; i < 20 && !next; i++) { const d = new Date(now); d.setDate(d.getDate() + i); d.setHours(hh, mm, 0, 0); if (d.getTime() > now && (st.collectOnHolidays || work(d))) next = d; }
    const WDs = ["일", "월", "화", "수", "목", "금", "토"];
    const ko = (t) => { const [h, m] = t.split(":").map(Number); return `${h < 12 ? "오전" : "오후"} ${pad(h % 12 || 12)}:${pad(m)}`; };
    const when = `${st.collectOnHolidays ? "주말·휴일 포함" : "근무일 기준"} 매일 ${ko(time)} 자동 수집 중…`;
    const nextTxt = next ? `${next.getMonth() + 1}/${next.getDate()}(${WDs[next.getDay()]}) ${ko(time)}` : "-";
    if (!online) return `<div class="cl-auto warn"><b>⚠ ${when} · 수집 PC 연결 안 됨</b><span>${cond} — PC·크롬이 꺼져 있으면 돌지 않아요 · 다음 예정 ${nextTxt}</span>${setLink}</div>`;
    return `<div class="cl-auto on"><b>✅ ${when}</b><span>${cond} · <b>다음 자동 수집 ${nextTxt}</b></span>${setLink}</div>`;
  }
  const drawAuto = () => { const el = body.querySelector("#clAuto"); if (el) el.innerHTML = autoHtml(); };
  function pcHtml() {
    if (!pc) return `<h3>🖥 수집 PC</h3><p class="hint">상태 읽는 중…</p>`;
    const now = pc.now || Date.now();
    const online = pc.pc && now - pc.pc.at < 3 * 60e3;
    const live = pc.live && pc.live.running && now - pc.live.at < 10 * 60e3 ? pc.live : null;
    const ed = store.isEditor();
    const r = defRange();
    let h = `<h3>🖥 수집 PC <span class="badge ${online ? "b-daily" : "b-neu"}">${online ? "연결됨" : "연결 안 됨"}</span></h3>
      <p class="hint">${pc.pc ? `마지막 신호 ${ago(pc.pc.at)} · ${esc(pc.pc.client || "")}` : "아직 신호 없음 — 수집용 PC 의 일일동향 확장(1.10.188 이상) 설정에서 '이 PC 에서 웹 수집 요청 받기'를 켜 주세요"}</p>`;
    if (live) {
      h += `<div class="cl-live"><b>⏳ 수집 중 · ${fmtNum(live.n || 0)}건</b>${live.range ? `<small>${dtm(live.range.start)} ~ ${dtm(live.range.end)}</small>` : ""}<p class="hint">${esc(live.msg || "")} (${ago(live.at)})</p></div>`;
      if (ed) h += `<button class="btn cl-wide" id="clPcStop" ${pc.cmd && pc.cmd.op === "stop" ? "disabled" : ""}>⏹ 중지 (모은 데까지 정리)</button>`;
    } else if (pc.cmd && pc.cmd.op === "start") {
      h += `<p class="hint">▶ 시작 요청 보냄 (${ago(pc.cmd.at)}) — 수집 PC 가 1분 안에 가져가요</p>`;
    } else if (ed) {
      h += `<label class="cl-rng">시작 <input class="input" type="datetime-local" id="clPcS" value="${toLocal(r.start)}"></label>
        <label class="cl-rng">끝 <input class="input" type="datetime-local" id="clPcE" value="${toLocal(r.end)}"></label>
        <label class="cl-rng">이어서 작성 <select class="input" id="clPcB" title="고른 기록 뒤에 이어서 작성해요 (같은 게시물은 기존 것만 남김) · 시작은 그 기록이 끝난 때로 맞춰요">
          <option value="">자동 (주말·공휴일 기록은 알아서 이어서)</option>${((idx && idx.runs) || []).slice(0, 30).map((e) => `<option value="${esc(e.id)}" ${pcOpt.base === e.id ? "selected" : ""}>${dtm(e.finishedAt)} 수집 · ${fmtNum(e.count || 0)}건</option>`).join("")}</select></label>
        <label class="cl-ai"><input type="checkbox" id="clPcAi" ${pcOpt.ai ? "checked" : ""}> AI(Claude)로 판정·요약 <span class="hint">끄면 키워드로만 고르고 '주요 내용'에 제목이 들어가요 (무료)</span></label>
        <button class="btn primary cl-wide" id="clPcStart" ${online ? "" : "disabled"}>${pcOpt.ai ? "💰 " : ""}▶ 수집 시작</button>
        <button class="btn sm cl-wide" id="clPc3h" type="button">⏱ 최근 3시간 (시험용)</button>
        <p class="hint">기본은 확장과 같게 전일 ${esc((dset && (dset.rangeStartTime || dset.cutoffTime)) || "07:30")} ~ 금일 ${esc((dset && dset.cutoffTime) || "07:30")} · 수집할 곳은 확장에 저장된 선택 그대로${online ? "" : " · 수집 PC 가 연결돼야 시작할 수 있어요"}</p>`;
    }
    if (pc.last && pc.last.done) h += `<p class="hint">지난 요청: ${({ start: "시작", stop: "중지", pick: "보고 필요 다시 고르기", addUrl: "글 추가" })[pc.last.op] || pc.last.op} · ${esc(pc.last.result || "")} (${ago(pc.last.done)}${pc.last.by ? ` · ${esc(pc.last.by)}` : ""})</p>`;
    return h;
  }
  async function pollPc() {
    clearTimeout(pcTimer);
    if (!root.isConnected) return;
    try { pc = await store.be.dailyCollect({ op: "status" }); } catch { /* 잠깐 못 읽으면 다음에 */ }
    const el = body.querySelector("#clPc");
    const focus = document.activeElement && el && el.contains(document.activeElement) && /clPc[SEB]/.test(document.activeElement.id);
    if (el && !focus) el.innerHTML = pcHtml();
    drawAuto();
    const running = !!(pc && pc.live && pc.live.running && (pc.now || Date.now()) - pc.live.at < 10 * 60e3);
    const bar = root.querySelector("#clLiveBar");
    if (bar) {
      const l = running ? pc.live : null, c = pc && pc.cmd;
      const pct = l && l.total ? Math.min(100, Math.round((l.done / l.total) * 100)) : 0;
      bar.innerHTML = l ? `<div class="cl-livebar"><div class="cl-prog${l.total ? "" : " ind"}"><i style="width:${l.total ? pct : 100}%"></i></div><span class="cl-spin"></span><b>부정 이슈 수집 중 · ${l.total ? `${fmtNum(l.done)} / ${fmtNum(l.total)}곳` : "준비 중"} · 지금까지 ${fmtNum(l.n || 0)}건</b>${l.range ? `<span class="hint">${dtm(l.range.start)} ~ ${dtm(l.range.end)}</span>` : ""}<small>수집 PC: ${esc(l.msg || "")} (${ago(l.at)})</small></div>`
        : c && c.op === "start" ? `<div class="cl-livebar wait"><span class="cl-spin"></span><b>시작 요청을 보냈어요</b> · 수집 PC 가 곧 시작해요 (${ago(c.at)})</div>` : "";
    }
    if (running) {
      try { const lr = (await store.be.dailyCollect({ op: "liveRun" })).run; if (lr && lr.rows && (lr.running || lr.at >= pc.live.at - 60e3)) { liveRun = lr; if (!liveMode) { savedRun = run; liveMode = true; } liveDraw(); } } catch { /* 다음에 */ }
    } else if (liveMode) { liveMode = false; liveRun = null; run = savedRun; }
    if (actWait && pc && pc.last && pc.last.id === actWait.id && pc.last.final) {
      const w = actWait; actWait = null;
      toast(`수집 PC: ${pc.last.result}`, /하지 못|없음|않음/.test(pc.last.result) ? "err" : "ok");
      idx = null; forget(); load(w.runId);
    }
    if (wasRunning && !running) { idx = null; forget(); toast("수집이 끝났어요 — 새 기록을 불러와요", "ok"); runId = null; load(null); }
    wasRunning = running;
    pcTimer = setTimeout(pollPc, (pc && pc.cmd) || actWait ? 3000 : running ? 5000 : 20000); // 요청을 보낸 뒤엔 3초 · 수집 중엔 5초
  }

  function liveDraw() {
    const lr = liveRun;
    if (!lr) return;
    run = { rows: (lr.rows || []).map((r) => ({ ...r, date: r.date ? new Date(r.date) : null })), range: lr.range };
    const rows = run.rows;
    const n = (fn) => rows.filter(fn).length;
    const card = (label, v, cls = "") => `<div class="card cl-stat ${cls}"><span>${label}</span><b>${v}</b></div>`;
    const cats = ["품질", "응대", "결품"].map((c) => [c, n((r) => r.category === c)]);
    const stc = (t) => (/^실패/.test(t) ? "fail" : /^본문 확인/.test(t) ? "reading" : /^판정/.test(t) ? "judging" : /^(글 목록|후보)/.test(t) ? "listing" : /^완료/.test(t) ? "done" : /^(건너뜀|중지)/.test(t) ? "skip" : "wait");
    const src = lr.sources || [];
    const active = src.filter((x) => /^(본문|판정|글 목록|후보)/.test(x.status));
    // 지금 읽는 곳 → 끝난 곳(최근 순) 먼저, 아직 차례가 안 온 곳은 한 줄로 (55곳이 다 펼쳐져 글이 밀리지 않게)
    const isWait = (x) => !x.status || /^대기/.test(x.status);
    const waiting = src.filter(isWait);
    const srcSorted = [...active, ...src.filter((x) => !isWait(x) && !active.includes(x)).reverse()];
    const scrollY = window.scrollY, pcFocus = document.activeElement && /clPc[SEB]/.test(document.activeElement.id || "");
    if (pcFocus) return; // 수집 PC 칸을 고치는 중엔 그리지 않음
    const wasOpen = body.querySelector("#clSrc")?.open;
    body.innerHTML = `
      <div class="page-head"><div><h1>⏳ 지금 수집 중 <span class="cl-day">· 실시간</span></h1>
        <p>수집 기간 ${lr.range ? `${dtm(lr.range.start)} ~ ${dtm(lr.range.end)}` : "-"} · 모인 글이 동호회별로 바로 보여요 (${ago(lr.at)} 기준 · 몇 초마다 새로) · 노란색·보고 필요 고치기는 수집이 끝난 뒤에</p></div></div>
      <div class="cl-stats">${card("지금까지 부정 이슈", `${fmtNum(rows.length)}건`, "red")}${card("보고 필요", `${fmtNum(n((r) => r.report))}건`, "amber")}${cats.map(([c, k]) => card(`${CAT[c][0]} ${c}`, `${fmtNum(k)}건`)).join("")}${card("🟪 안전 우려", `${fmtNum(n(isSafetyRow))}건`, "violet")}${card("🟨 노란색", `${fmtNum(n((r) => r.highlight))}건`, "yellow")}</div>
      <div class="cl-grid">
        <div class="card cl-main">
          <details class="cl-src" id="clSrc" ${wasOpen === false ? "" : "open"}><summary><b>동호회별 진행</b> · ${fmtNum(lr.done || 0)} / ${fmtNum(lr.total || src.length)}곳 끝${active.length ? ` · 지금 ${active.map((x) => esc(x.name)).join(", ")}` : ""}</summary>
            <div class="dd-wrap"><table class="tbl cl-srct"><thead><tr><th>수집할 곳</th><th>목록</th><th>후보</th><th>본문 확인</th><th>부정 이슈</th><th>상태</th></tr></thead><tbody>
            ${srcSorted.map((x) => `<tr class="${/^(본문|판정|글 목록|후보)/.test(x.status) ? "on" : ""}"><td>${esc(x.name)}</td><td>${esc(x.listed)}</td><td>${esc(x.cand)}</td><td>${esc(x.read)}</td><td><b>${esc(x.issues)}</b></td><td><span class="st-badge st-${stc(x.status)}">${esc(x.status || "대기")}</span></td></tr>`).join("")}
            ${waiting.length ? `<tr class="cl-wait"><td colspan="6">⏸ 차례를 기다리는 곳 ${fmtNum(waiting.length)}곳 · <span class="hint">${waiting.slice(0, 12).map((x) => esc(x.name)).join(", ")}${waiting.length > 12 ? " …" : ""}</span></td></tr>` : ""}
            </tbody></table></div></details>
          <div id="clTable"></div>
        </div>
        <div class="cl-side"><div class="card" id="clPc">${pcHtml()}</div></div>
      </div>`;
    table();
    window.scrollTo(0, scrollY);
  }

  // 오른쪽 칸: 화면에 다 들어가면 위에 붙고, 길면 아래 끝이 보이는 자리에서 붙게
  const sideFit = () => { const el = body.querySelector(".cl-side"); if (!el || innerWidth < 1101) return; el.style.top = `${Math.min(86, innerHeight - el.offsetHeight - 16)}px`; };
  const sideRO = typeof ResizeObserver === "function" ? new ResizeObserver(sideFit) : null;
  addEventListener("resize", sideFit);
  new MutationObserver(() => { const el = body.querySelector(".cl-side"); if (el && sideRO && !el.dataset.ro) { el.dataset.ro = 1; sideRO.observe(el); } sideFit(); }).observe(body, { childList: true });
  function draw() {
    const rows = run.rows || [];
    const end = new Date(run.range ? run.range.end : run.finishedAt);
    const meta = (idx.runs || []).find((e) => e.id === runId) || {};
    const n = (fn) => rows.filter(fn).length;
    const st = resultStats(rows);
    const rest = (list) => (list.length > 1 ? list.slice(1, 3).map(([k, c]) => `${k} ${c}`).join(" · ") : "");
    const tile = (label, main, sub, tip) => `<div class="cl-tile" title="${esc(tip)}"><span>${label}</span><b>${esc(main)}</b><small>${esc(sub)}</small></div>`;
    const card = (label, v, cls = "") => `<div class="card cl-stat ${cls}"><span>${label}</span><b>${v}</b></div>`;
    const cats = ["품질", "응대", "결품"].map((c) => [c, n((r) => r.category === c)]);
    const opts = (idx.runs || []).slice(0, 40).map((e) => `<option value="${esc(e.id)}" ${e.id === runId ? "selected" : ""}>${dtm(e.finishedAt)} · ${fmtNum(e.count || 0)}건${e.auto ? " · 자동" : ""}${e.solo ? " · 1인용" : ""}</option>`).join("");
    body.innerHTML = `
      <div class="page-head"><div><h1>📋 온라인 오전 일일동향 <span class="cl-day">· ${md(end)} (${WD[end.getDay()]})</span></h1>
        <p>관심 동호회 · 자동차 커뮤니티의 현대차·제네시스 부정 이슈(품질·응대·결품) · 수집 기간 ${run.range ? `${dtm(run.range.start)} ~ ${dtm(run.range.end)}` : "-"}</p></div>
        <div class="actions"><select class="input" id="clRun" title="다른 수집 기록 보기">${opts}</select><button class="btn" id="clReload">↻ 다시 읽기</button></div></div>
      <div id="clAuto">${autoHtml()}</div>
      <div class="card cl-note cl-note2"><div>🧩 수집(네이버 읽기)은 로그인된 <b>수집용 PC 크롬의 일일동향 확장</b>이 해요. 오른쪽 🖥 수집 PC 에서 시작·중지하고 진행을 볼 수 있어요.
        <span class="hint">이 기록: ${dtm(meta.finishedAt)} 수집 · ${meta.startedAt ? dur(meta.finishedAt - meta.startedAt) : "-"} · AI 비용 ${meta.costUsd ? `$${meta.costUsd.toFixed(2)}` : "-"}${meta.auto ? " · 자동" : ""}${meta.solo ? " · 1인용" : ""}${meta.workdayReport ? " · 근무일 합본" : ""}</span></div>${store.isEditor() && !meta.solo && n((r) => r.report) ? `<button class="btn primary cl-xbig cl-pptgo" id="clPpt" title="이 기록의 보고 필요(G열 +) 글로 수집 PC 가 캡처·AI 요약 → PPT·RAW 저장">📄 보고 필요 ${fmtNum(n((r) => r.report))}건 PPT 보고서 작성 시작</button>` : ""}</div>
      <div class="cl-stats">${card("부정 이슈", `${fmtNum(rows.length)}건`, "red")}${card("보고 필요", `${fmtNum(n((r) => r.report))}건`, "amber")}${cats.map(([c, k]) => card(`${CAT[c][0]} ${c}`, `${fmtNum(k)}건`)).join("")}${card("🟪 안전 우려", `${fmtNum(n(isSafetyRow))}건`, "violet")}${card("🟨 노란색", `${fmtNum(n((r) => r.highlight))}건`, "yellow")}</div>
      <div class="cl-grid">
        <div class="card cl-main">
          <div class="cl-tiles">${tile("최다 차종", st.cars.length ? `${st.cars[0][0]} ${st.cars[0][1]}건` : "-", rest(st.cars), "차종 칸 값 그대로 센 건수")}${tile("최다 유사 이슈", st.issue ? `${st.issue.label} ${st.issue.n}건` : "-", st.issue ? st.issue.cars.join(" · ") : "", "주요 내용의 핵심 단어가 2개 이상 겹치는 글끼리 묶은 수")}${tile("최다 동호회", st.clubs.length ? `${st.clubs[0][0]} ${st.clubs[0][1]}건` : "-", rest(st.clubs), "네이버 카페 동호회별 건수")}</div>
          <div class="cl-filter">
            <div class="cl-seg">${[["", `전체 ${rows.length}`], ...cats.map(([c, k]) => [c, `${c} ${k}`])].map(([v, t]) => `<button class="${f.cat === v ? "on" : ""}" data-cat="${v}">${t}</button>`).join("")}</div>
            <label><input type="checkbox" data-f="report" ${f.report ? "checked" : ""}> 보고 필요만</label>
            <label><input type="checkbox" data-f="yellow" ${f.yellow ? "checked" : ""}> 노란색만</label>
            <label><input type="checkbox" data-f="safety" ${f.safety ? "checked" : ""}> 안전사고 우려만</label>
            <input class="input cl-q" id="clQ" placeholder="🔍 차종·내용·동호회 찾기" value="${esc(f.q)}">
          </div>
          <div id="clTable"></div>
          <p class="hint cl-legend"><span class="sw v"></span>안전사고 우려(연보라) <span class="sw y"></span>노란색: LX3 · 싼타페 · GV80 · 아이오닉9 의 2·3열 전동시트 끼임 불만 <span class="sw m"></span>신차 이미지 유출(민트) · 🔥 조회·댓글 많은 글 · ${store.isEditor() ? "노란색·보고 칸을 눌러 표시/해제 → 확장 프로그램에도 1분 안에 반영" : "표시/해제는 편집 권한이 있는 분만"}</p>
        </div>
        <div class="cl-side">
          <div class="card" id="clPc">${pcHtml()}</div>
          <div class="card"><h3>보고 필요</h3><p class="hint">지금 <b id="clRepN">${fmtNum(n((r) => r.report))}</b>건 · 표에서 눌러 고르기</p>
            <button class="btn cl-wide" data-only="report">🎯 보고 필요만</button>
            ${store.isEditor() ? `<button class="btn cl-wide" id="clPick" title="이 기록의 네이버 카페 글 중에서 보고 필요를 AI 로 다시 골라요 (수집 PC 가 함 · 개수는 확장에 정한 대로)">💰 보고 필요 다시 고르기</button>` : ""}</div>
          ${store.isEditor() ? `<div class="card"><h3>글 추가</h3><p class="hint">수집에서 빠진 글을 주소로 한 건 · 수집 PC 가 읽어 AI 로 판정해 이 기록에 넣어요</p>
            <input class="input cl-wide" id="clAddUrl" placeholder="https://cafe.naver.com/카페주소/글번호">
            <button class="btn cl-wide" id="clAdd">💰 ＋ 추가</button></div>` : ""}
          <div class="card"><h3>최근 기록</h3>${(idx.runs || []).slice(0, 5).map((e) => `<a href="#" class="cl-hist ${e.id === runId ? "on" : ""}" data-run="${esc(e.id)}">${md(e.finishedAt)} ${pad(new Date(e.finishedAt).getHours())}:${pad(new Date(e.finishedAt).getMinutes())} · ${fmtNum(e.count || 0)}건${e.auto ? " · 자동" : ""}</a>`).join("")}
            <a class="cl-more" href="#/daily">데일리 DB 전체 ›</a></div>
        </div>
      </div>`;
    table();
  }

  function table() {
    const q = liveMode ? "" : f.q.trim().toLowerCase();
    const all = run.rows || [];
    const list = liveMode ? all.map((r, i) => [r, i]) : all.map((r, i) => [r, i]).filter(([r]) => (!f.cat || r.category === f.cat) && (!f.report || r.report) && (!f.yellow || r.highlight) && (!f.safety || isSafetyRow(r))
      && (!q || `${r.car} ${r.summary} ${r.title} ${r.community}`.toLowerCase().includes(q)));
    const hot = (r) => (r.views || 0) >= 1000 || (r.ccount || 0) >= 20;
    const ed = store.isEditor() && !liveMode;
    const el = body.querySelector("#clTable");
    // 한 페이지에 모두 (담당자 요청 2027-01-02)
    el.innerHTML = list.length ? `<p class="hint" style="margin:0 0 6px">${fmtNum(list.length)}건</p><div class="dd-wrap"><table class="tbl dd-tbl cl-tbl"><thead><tr><th>커뮤니티명</th><th>차종</th><th>확인 연식</th><th>게시일</th><th>구분</th><th>주요 내용 · URL</th><th>조회·댓글</th><th>노란색</th><th>보고</th>${ed ? "<th>빼기</th>" : ""}</tr></thead><tbody>
      ${list.map(([r, i]) => { const c = CAT[r.category];
        return `<tr data-i="${i}" class="${isSafetyRow(r) ? "cl-safe" : isLeakRow(r) ? "cl-leak" : ""} ${r.highlight ? "cl-yel" : ""} ${r.report ? "cl-repr" : ""}" title="${esc(r.title)}">
        <td><span class="cl-comm">${chOf(r) ? chIcon(chOf(r), true) : ""}<span>${esc(r.community)}</span></span></td><td><b>${esc(r.car || "-")}</b></td><td class="cl-year">${esc(r.year || "-")}</td><td><span class="dd-nw">${r.date ? md(r.date) : "-"}</span></td>
        <td>${c ? `<span class="cl-cat ${c[1]}">${c[0]} ${esc(r.category)}</span>` : esc(r.category || "-")}</td>
        <td class="cl-sum">${esc(r.summary || r.title)}<a href="${esc(r.url)}" target="_blank" rel="noopener" class="cl-url">${esc(short(r.url))} ↗</a></td>
        <td><span class="cl-vc ${hot(r) ? "hot" : ""}">👁 ${fmtNum(r.views ?? 0)}<br>💬 ${fmtNum(r.ccount ?? 0)}${hot(r) ? " 🔥" : ""}</span></td>
        <td><button class="cl-tg cl-hl ${r.highlight ? "on" : ""}" data-t="highlight" ${ed ? "" : "disabled"} title="${ed ? "눌러서 노란색 표시/해제" : "편집 권한이 있는 분만 고칠 수 있어요"}">${r.highlight ? "🟡" : "○"}</button></td>
        <td><button class="cl-tg cl-rp ${r.report ? "on" : ""}" data-t="report" ${ed ? "" : "disabled"} title="${ed ? "눌러서 보고 필요 표시/해제" : "편집 권한이 있는 분만 고칠 수 있어요"}">${r.report ? "보고 필요" : "☐"}</button></td>${ed ? `<td><button class="cl-del" title="이 글을 결과에서 빼기 (확장 데일리 DB·학습 메모에도 반영)">🗑</button></td>` : ""}</tr>`; }).join("")}
      </tbody></table></div>`
      : `<p class="hint" style="padding:20px 4px">조건에 맞는 글이 없어요.</p>`;
    for (const t of el.querySelectorAll(".dd-tbl")) { const hs = [...t.querySelectorAll("thead th")].map((x) => x.textContent.trim()); for (const tr of t.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => td.setAttribute("data-l", hs[i] || "")); }
  }

  // 노란색 · 보고 필요 표시/해제 → 서버에 적어 두면 확장 프로그램이 가져가 반영
  let busyEdit = false;
  // 고친 뒤엔 기억해 둔 그 기록을 지금 값으로 (다음에 들어와도 고친 대로 바로 보이게)
  const forgetRun = () => { try { const k = `hdDaily:${/[?&]demo\b/.test(location.search) ? "demo:" : ""}run:${runId}`; if (localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ v: run, at: Date.now() })); } catch {} };
  async function toggle(btn) {
    const tr = btn.closest("tr");
    const r = run.rows[+tr.dataset.i];
    const field = btn.dataset.t;
    const v = !r[field];
    const old = r[field];
    r[field] = v;
    paint(tr, r);
    btn.disabled = true;
    busyEdit = true;
    try { await store.be.dailyDbEdit(runId, r.url, field, v); toast(`${field === "report" ? "보고 필요" : "노란색"} ${v ? "표시" : "해제"} · 확장 프로그램에도 곧 반영돼요`); }
    catch (e) { r[field] = old; paint(tr, r); toast(e.message, "err"); }
    finally { btn.disabled = false; busyEdit = false; forgetRun(); }
  }
  async function delRow(btn) {
    const tr = btn.closest("tr");
    const i = +tr.dataset.i, r = run.rows[i];
    if (!r || !confirm(`이 글을 결과에서 뺄까요?\n[${r.community}] ${r.summary || r.title}\n(확장 데일리 DB 에서도 빠지고, 학습 메모에 '이런 글은 넣지 않는다'로 남아요)`)) return;
    btn.disabled = true;
    busyEdit = true;
    try {
      await store.be.dailyDbEdit(runId, r.url, "del", true);
      run.rows.splice(i, 1);
      toast("뺐어요 · 확장 프로그램에도 곧 반영돼요");
      forgetRun();
      draw();
    } catch (e) { toast(e.message, "err"); btn.disabled = false; }
    finally { busyEdit = false; }
  }
  // 보고 필요 다시 고르기 · 글 추가: 수집 PC 에 요청 → 끝나면 그 기록을 다시 읽음
  let actWait = null;
  async function act(o) {
    try {
      const r = await store.be.dailyCollect({ op: "act", runId, ...o });
      actWait = { id: r.cmd.id, runId };
      toast(o.kind === "pick" ? "수집 PC 에 보고 필요 다시 고르기를 보냈어요 — 1~2분 걸려요" : "수집 PC 에 글 추가를 보냈어요 — 1분쯤 걸려요", "ok");
      pollPc();
    } catch (e) { toast(e.message, "err"); }
  }
  function paint(tr, r) {
    const h = tr.querySelector(".cl-hl"), p = tr.querySelector(".cl-rp");
    h.classList.toggle("on", !!r.highlight); h.textContent = r.highlight ? "🟡" : "○";
    p.classList.toggle("on", !!r.report); p.textContent = r.report ? "보고 필요" : "☐";
    tr.classList.toggle("cl-yel", !!r.highlight);
    tr.classList.toggle("cl-repr", !!r.report);
    const rows = run.rows || [];
    const set = (sel, v) => { const e = body.querySelector(sel); if (e) e.textContent = v; };
    set("#clRepN", fmtNum(rows.filter((x) => x.report).length));
    set(".cl-stat.amber b", `${fmtNum(rows.filter((x) => x.report).length)}건`);
    set(".cl-stat.yellow b", `${fmtNum(rows.filter((x) => x.highlight).length)}건`);
  }

  body.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "clPcAi") { pcOpt.ai = t.checked; const b = body.querySelector("#clPcStart"); if (b) b.textContent = `${pcOpt.ai ? "💰 " : ""}▶ 수집 시작`; }
    if (t.id === "clPcB") {
      pcOpt.base = t.value;
      // 확장과 같게: 시작을 그 기록이 끝난 때로
      const bRun = ((idx && idx.runs) || []).find((x) => x.id === t.value);
      const end = bRun && bRun.range ? bRun.range.end : bRun ? bRun.finishedAt : 0;
      if (end) { const s = body.querySelector("#clPcS"), en = body.querySelector("#clPcE"); s.value = toLocal(end); if (!(new Date(en.value) > new Date(end))) { const n = new Date(); n.setSeconds(0, 0); en.value = toLocal(n); } }
      t.blur();
    }
  });
  body.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#clReload")) { idx = null; forget(); busy(t.closest("#clReload"), () => load()); return; }
    const cat = t.closest("[data-cat]");
    if (cat) { f.cat = cat.dataset.cat; for (const b of body.querySelectorAll("[data-cat]")) b.classList.toggle("on", b === cat); table(); return; }
    const tg = t.closest(".cl-tg");
    if (tg && !tg.disabled) { toggle(tg); return; }
    const dl = t.closest(".cl-del");
    if (dl && !dl.disabled) { delRow(dl); return; }
    const pg = t.closest("#clPpt");
    if (pg) {
      const k = (run.rows || []).filter((r) => r.report).length;
      if (!confirm(`이 기록의 보고 필요 ${k}건으로 PPT·RAW 를 작성할까요?\n(수집 PC 에서 캡처·AI 요약 · AI 비용이 들어요 · PPT·RAW 작성 화면에서 진행을 볼 수 있어요)`)) return;
      busy(pg, async () => {
        try {
          const r = await store.be.dailyCollect({ op: "act", kind: "ppt", runId });
          sessionStorage.setItem("prWait", JSON.stringify({ id: r.cmd.id, at: Date.now() }));
          toast("수집 PC 에 PPT 작성을 보냈어요 — PPT·RAW 작성 화면으로 가요", "ok");
          location.hash = "#/pptraw";
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    const pk = t.closest("#clPick");
    if (pk) {
      if (!confirm("이 기록의 보고 필요를 수집 PC 가 AI 로 다시 골라요 (지금 표시는 바뀌어요 · AI 비용 조금). 할까요?")) return;
      busy(pk, () => act({ kind: "pick" }));
      return;
    }
    const ad = t.closest("#clAdd");
    if (ad) {
      const url = body.querySelector("#clAddUrl").value.trim();
      if (!/^https?:\/\//.test(url)) { toast("글 주소(https://…)를 넣어 주세요", "err"); return; }
      busy(ad, () => act({ kind: "add", url }));
      return;
    }
    const h = t.closest("[data-run]");
    if (h) { e.preventDefault(); load(h.dataset.run); return; }
    if (t.closest("[data-only=report]")) { f.report = true; body.querySelector("[data-f=report]").checked = true; table(); body.querySelector("#clTable").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    if (t.closest("#clPc3h")) {
      const en = new Date(); en.setSeconds(0, 0);
      body.querySelector("#clPcS").value = toLocal(en - 3 * 3600e3);
      body.querySelector("#clPcE").value = toLocal(en);
      return;
    }
    const ps = t.closest("#clPcStart");
    if (ps) {
      const st = new Date(body.querySelector("#clPcS").value), en = new Date(body.querySelector("#clPcE").value);
      if (!(st < en)) { toast("시작이 끝보다 앞서야 해요", "err"); return; }
      const bRun = pcOpt.base ? ((idx && idx.runs) || []).find((e) => e.id === pcOpt.base) : null;
      if (!confirm(`수집 PC 에서 ${dtm(st)} ~ ${dtm(en)} 수집을 시작할까요?${bRun ? `\n이어서 작성: ${dtm(bRun.finishedAt)} 수집 ${fmtNum(bRun.count || 0)}건 뒤에` : ""}\n${pcOpt.ai ? "AI 판정·요약 (AI 비용이 들어요)" : "키워드로만 (무료)"} · 수집할 곳은 확장에 저장된 선택 그대로`)) return;
      busy(ps, async () => { try { await store.be.dailyCollect({ op: "start", start: +st, end: +en, base: pcOpt.base, ai: pcOpt.ai }); toast("시작 요청을 보냈어요 — 수집 PC 가 곧 시작해요 (이 화면을 1분 넘게 열어 두면 몇 초 안에)", "ok"); pollPc(); } catch (err) { toast(err.message, "err"); } });
      return;
    }
    const pst = t.closest("#clPcStop");
    if (pst) {
      if (!confirm("수집을 중지할까요? 지금까지 모은 결과로 정리해요.")) return;
      busy(pst, async () => { try { await store.be.dailyCollect({ op: "stop" }); toast("중지 요청을 보냈어요 — 곧 멈춰요", "ok"); pollPc(); } catch (err) { toast(err.message, "err"); } });
      return;
    }
    const x = t.closest("#clXlsx, #clXlsx2");
    if (x) { if (SaveDir.canPick() && !SaveDir.hasDir("collect")) toast("처음 한 번만: 확장 설정의 '엑셀 저장 폴더'와 같은 폴더를 골라 주세요 (다음부터는 그 파일에 바로 덮어씀)"); const ready = SaveDir.prepare("collect"); busy(x, async () => { try { await ready; toast(`엑셀 → ${await downloadRunXlsx(store.be, runId, idx.cal || {})}`, "ok"); } catch (err) { toast(err.message, "err"); } }); }
  });
  body.addEventListener("change", (e) => {
    if (e.target.id === "clRun") { load(e.target.value); return; }
    const k = e.target.dataset.f;
    if (k) { f[k] = e.target.checked; table(); }
  });
  let qt = 0;
  body.addEventListener("input", (e) => { if (e.target.id !== "clQ") return; clearTimeout(qt); qt = setTimeout(() => { f.q = e.target.value; table(); }, 200); });
  await load();
  pollPc();
}
