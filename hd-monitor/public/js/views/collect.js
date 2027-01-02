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
  root.innerHTML = `<div id="clBody"><div class="card"><p class="hint">수집 기록을 읽는 중…</p></div></div>`;
  const body = root.querySelector("#clBody");
  let idx = null, run = null, runId = null;
  const f = { cat: "", report: false, yellow: false, safety: false, q: "" };

  async function load(id) {
    try {
      idx = idx || (await cachedIndex(store.be, (v) => { idx = v; }));
      const runs = idx.runs || [];
      if (!runs.length) { body.innerHTML = `<div class="card"><p class="hint">아직 웹 보관함에 올라온 수집 기록이 없어요.</p></div>`; return; }
      runId = id || runId || runs[0].id;
      const want = runId;
      run = await cachedRun(store.be, runId, (v) => { if (runId === want && !busyEdit) { run = v; draw(); } }, runId === runs[0].id);
     
      draw();
    } catch (e) { body.innerHTML = `<div class="card"><p class="hint">수집 기록을 읽지 못했어요: ${esc(e.message)}</p></div>`; }
  }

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
      <div class="card cl-note">🧩 지금은 <b>일일동향 확장 프로그램</b>이 수집한 결과를 그대로 보여 줘요. 웹에서 바로 수집 시작 · 진행 보기는 수집 PC 연결 단계에서 열려요.
        <span class="hint">이 기록: ${dtm(meta.finishedAt)} 수집 · ${meta.startedAt ? dur(meta.finishedAt - meta.startedAt) : "-"} · AI 비용 ${meta.costUsd ? `$${meta.costUsd.toFixed(2)}` : "-"}${meta.auto ? " · 자동" : ""}${meta.solo ? " · 1인용" : ""}${meta.workdayReport ? " · 근무일 합본" : ""}</span></div>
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
          <div class="card"><h3>보고서 만들기</h3><p class="hint">이번 결과로 바로</p>
            <button class="btn primary cl-wide" id="clXlsx">📗 엑셀 받기</button>
            <a class="btn cl-wide" href="#/daily">🗄 보고서 파일 모음</a></div>
          <div class="card"><h3>보고 필요</h3><p class="hint">지금 <b id="clRepN">${fmtNum(n((r) => r.report))}</b>건 · 표에서 눌러 고르기</p>
            <button class="btn cl-wide" data-only="report">🎯 보고 필요만</button></div>
          <div class="card"><h3>최근 기록</h3>${(idx.runs || []).slice(0, 5).map((e) => `<a href="#" class="cl-hist ${e.id === runId ? "on" : ""}" data-run="${esc(e.id)}">${md(e.finishedAt)} ${pad(new Date(e.finishedAt).getHours())}:${pad(new Date(e.finishedAt).getMinutes())} · ${fmtNum(e.count || 0)}건${e.auto ? " · 자동" : ""}</a>`).join("")}
            <a class="cl-more" href="#/daily">데일리 DB 전체 ›</a></div>
        </div>
      </div>`;
    table();
  }

  function table() {
    const q = f.q.trim().toLowerCase();
    const all = run.rows || [];
    const list = all.map((r, i) => [r, i]).filter(([r]) => (!f.cat || r.category === f.cat) && (!f.report || r.report) && (!f.yellow || r.highlight) && (!f.safety || isSafetyRow(r))
      && (!q || `${r.car} ${r.summary} ${r.title} ${r.community}`.toLowerCase().includes(q)));
    const hot = (r) => (r.views || 0) >= 1000 || (r.ccount || 0) >= 20;
    const ed = store.isEditor();
    const el = body.querySelector("#clTable");
    // 한 페이지에 모두 (담당자 요청 2027-01-02)
    el.innerHTML = list.length ? `<p class="hint" style="margin:0 0 6px">${fmtNum(list.length)}건</p><div class="dd-wrap"><table class="tbl dd-tbl cl-tbl"><thead><tr><th>커뮤니티명</th><th>차종</th><th>확인 연식</th><th>게시일</th><th>구분</th><th>주요 내용 · URL</th><th>조회·댓글</th><th>노란색</th><th>보고</th></tr></thead><tbody>
      ${list.map(([r, i]) => { const c = CAT[r.category];
        return `<tr data-i="${i}" class="${isSafetyRow(r) ? "cl-safe" : isLeakRow(r) ? "cl-leak" : ""} ${r.highlight ? "cl-yel" : ""} ${r.report ? "cl-repr" : ""}" title="${esc(r.title)}">
        <td><span class="cl-comm">${chOf(r) ? chIcon(chOf(r), true) : ""}<span>${esc(r.community)}</span></span></td><td><b>${esc(r.car || "-")}</b></td><td class="cl-year">${esc(r.year || "-")}</td><td><span class="dd-nw">${r.date ? md(r.date) : "-"}</span></td>
        <td>${c ? `<span class="cl-cat ${c[1]}">${c[0]} ${esc(r.category)}</span>` : esc(r.category || "-")}</td>
        <td class="cl-sum">${esc(r.summary || r.title)}<a href="${esc(r.url)}" target="_blank" rel="noopener" class="cl-url">${esc(short(r.url))} ↗</a></td>
        <td><span class="cl-vc ${hot(r) ? "hot" : ""}">👁 ${fmtNum(r.views ?? 0)}<br>💬 ${fmtNum(r.ccount ?? 0)}${hot(r) ? " 🔥" : ""}</span></td>
        <td><button class="cl-tg cl-hl ${r.highlight ? "on" : ""}" data-t="highlight" ${ed ? "" : "disabled"} title="${ed ? "눌러서 노란색 표시/해제" : "편집 권한이 있는 분만 고칠 수 있어요"}">${r.highlight ? "🟡" : "○"}</button></td>
        <td><button class="cl-tg cl-rp ${r.report ? "on" : ""}" data-t="report" ${ed ? "" : "disabled"} title="${ed ? "눌러서 보고 필요 표시/해제" : "편집 권한이 있는 분만 고칠 수 있어요"}">${r.report ? "보고 필요" : "☐"}</button></td></tr>`; }).join("")}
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

  body.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#clReload")) { idx = null; forget(); busy(t.closest("#clReload"), () => load()); return; }
    const cat = t.closest("[data-cat]");
    if (cat) { f.cat = cat.dataset.cat; for (const b of body.querySelectorAll("[data-cat]")) b.classList.toggle("on", b === cat); table(); return; }
    const tg = t.closest(".cl-tg");
    if (tg && !tg.disabled) { toggle(tg); return; }
    const h = t.closest("[data-run]");
    if (h) { e.preventDefault(); load(h.dataset.run); return; }
    if (t.closest("[data-only=report]")) { f.report = true; body.querySelector("[data-f=report]").checked = true; table(); body.querySelector("#clTable").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    const x = t.closest("#clXlsx");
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
}
