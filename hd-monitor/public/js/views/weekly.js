// 온라인 오전 일일동향 · 주간 보고서 (담당자 요청 2027-01-02: 확장 '주간 보고서' 화면을 웹으로)
//  확장 ppt/weekly.js 규칙 그대로: 그 주(월 ~ 마지막 근무일)의 일일 PPT 최종본에서 게시글을 모아 추천 10건
//   (하루 2건 · 근무일이 적으면 건수 많은 날 3건 · 경고·심각은 반드시 · 그다음 신차·조회수 순 · 같은 글은 처음 보고한 날만)
//  담당자가 이 주에 고른 선택(weeklyPicks)이 있으면 그대로 (일일 보고서가 바뀌었으면 다시 추천)
//  만들기(조회수·댓글 새로 읽기 → 양식 표 채우기)는 업무를 웹으로 옮길 때 붙임 (두 곳에서 따로 만들면 최종본이 갈라짐)
import { esc, toast, busy, fmtNum } from "../ui.js";
import * as SaveDir from "../daily/savedir.js";
import { pad, cachedIndex, cachedFile } from "../daily/common.js";

const TOTAL = 10, PER_DAY = 2;
const COMMUNITY_RE = /bobaedream|clien\.net|ppomppu|보배드림|클리앙|뽐뿌/i;
const LEVEL_RANK = { 심각: 3, 경고: 2, 주의: 1 };
const LV = { 주의: "lv-a", 경고: "lv-b", 심각: "lv-c" };
const PPT_KIND = { full: "전체 PPT(첨부)", edited: "담당자 수정본", system: "시스템 작성본" };
const rank = (e) => (e.partial ? 0 : 4) + (e.kind === "system" ? 0 : 2);
const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = (k) => { const [, m, d] = k.split("-").map(Number); return `${m}/${d}`; };
const dow = (k) => "일월화수목금토"[new Date(`${k}T00:00`).getDay()];
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// 확장 defaults.js holidayMap · isWorkday 그대로
const holidayMap = (text) => { const out = new Map(); for (const line of String(text || "").split("\n")) { const m = line.trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\s*(.*)$/); if (m) out.set(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, m[4] || "휴일"); } return out; };
const numOf = (v) => { const t = String(v ?? "").replace(/[\s,건]/g, ""); const m = t.match(/^(\d+(?:\.\d+)?)([만천])$/); if (m) return Math.round(Number(m[1]) * (m[2] === "만" ? 10000 : 1000)); return Number(t.replace(/[^\d]/g, "")) || 0; };
const countLabel = (v) => { const t = String(v ?? "").replace(/[\s건]/g, ""); return /^\d[\d.,]*[만천]$/.test(t) ? t : numOf(v).toLocaleString("en-US"); };
let toolsReady = null;
const loadTools = () => toolsReady || (toolsReady = (async () => {
  for (const src of ["/js/daily/zip.js", "/js/daily/pptread.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("PPT 읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
  return window.PptRead;
})());
const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };

export async function render(root, store) {
  root.innerHTML = `<div id="wkBody"><div class="card"><p class="hint">주간 보고 자료를 읽는 중…</p></div></div>`;
  const body = root.querySelector("#wkBody");
  let idx = null, week = null, cands = [], basis = [], chips = [], picks = null, tpl = null, info = "", base = null, histPage = 0;
  const excluded = new Set();
  const details = new Map(); // 날짜 → 그날 최종본 상세 (다시 그릴 때 또 읽지 않게)
  // 웹 '주간 보고서 만들기' (수집 PC 확장 1.10.199~): 진행은 실시간 · 끝나면 보관함 다시 읽기
  const job = { on: false, live: null, wait: null, t: 0, gone: false };
  try { const w = JSON.parse(sessionStorage.getItem("wkWait") || "null"); if (w && Date.now() - w.at < 3600e3) job.wait = w; } catch { /* 없음 */ }
  function jobHtml() {
    const l = job.live;
    if (!job.on && !job.wait) return "";
    const its = (l && l.items) || [];
    const pct = l && l.total ? Math.min(100, Math.round((l.done / l.total) * 100)) : 0;
    return (job.on ? `<div class="cl-livebar" style="margin-top:10px"><div class="cl-prog${l.total ? "" : " ind"}"><i style="width:${l.total ? pct : 100}%"></i></div><span class="cl-spin"></span><b>주간 보고서 작성 중 · ${l.total ? `${fmtNum(l.done)} / ${fmtNum(l.total)}건` : "준비 중"}</b><small>수집 PC: ${esc(l.msg || "")}</small>${store.isEditor() ? `<button class="btn sm" id="wkStop">■ 중지</button>` : ""}</div>`
      : `<div class="cl-livebar wait" style="margin-top:10px"><span class="cl-spin"></span><b>만들기 요청을 보냈어요</b> · 수집 PC 가 곧 시작해요</div>`)
      + (its.length && job.on ? `<div class="tbl-wrap" style="margin-top:10px"><table class="tbl pr-runtbl"><thead><tr><th>No</th><th>차종</th><th>이슈</th><th>상태</th></tr></thead><tbody>${its.map((x) => `<tr><td>${x.no}</td><td>${esc(x.car)}</td><td>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}</td><td><span class="st-badge ${x.cls === "ok" ? "st-done" : /읽는/.test(x.status) ? "st-run" : ""}">${esc(x.status)}</span></td></tr>`).join("")}</tbody></table></div>` : "");
  }
  const jobDraw = () => { const el = body.querySelector("#wkJob"); if (el) el.innerHTML = jobHtml(); const b = body.querySelector("#wkBuild"); if (b) b.disabled = !cands.some((c) => c.picked) || !!job.wait || job.on; };
  async function jobPoll() {
    clearTimeout(job.t);
    if (job.gone) return;
    const [st, lr] = await Promise.all([store.be.dailyCollect({ op: "status" }).catch(() => null), store.be.dailyCollect({ op: "liveRun" }).then((r) => r.run).catch(() => null)]);
    job.live = lr && lr.kind === "weekly" ? lr : null;
    job.on = !!(job.live && job.live.running && Date.now() - job.live.at < 120e3);
    if (job.wait && st && st.last && st.last.id === job.wait.id && st.last.final) {
      toast(`수집 PC: ${st.last.result || "끝"}`, /못 함|못함/.test(st.last.result || "") ? "err" : "ok");
      job.wait = null; sessionStorage.removeItem("wkWait");
      const reload = () => { if (!job.gone) { idx = null; load(); } };
      setTimeout(reload, 20e3); setTimeout(reload, 80e3); // 새 주간 보고서가 보관함에 올라오는 데 1분쯤
    } else if (job.wait && Date.now() - job.wait.at > 3600e3) { job.wait = null; sessionStorage.removeItem("wkWait"); }
    jobDraw();
    if (job.on || job.wait) job.t = setTimeout(jobPoll, job.on ? 5000 : 3000);
  }

  const isWorkday = (d) => { const cal = idx.cal || {}; const days = String(cal.workdays || "1,2,3,4,5").split(",").map((x) => +x); return days.includes(d.getDay()) && !holidayMap(cal.holidays).has(dk(d)); };
  const isNewCar = (code) => { const list = String((idx.cal || {}).priorityCars || "").split(",").map((x) => x.trim()).filter(Boolean); const c = String(code || "").trim(); return list.some((p) => c === p || c.startsWith(`${p} `)); };
  function weekOf(d) {
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const days = []; for (let i = 0; i < 7; i++) days.push(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
    const work = days.filter(isWorkday);
    const end = work.length ? work[work.length - 1] : days[4];
    return { start: mon, end, days: days.map(dk), workdays: work.map(dk) };
  }
  const finals = () => {
    const by = new Map();
    for (const e of idx.ppts || []) { if (!e.file) continue; if (!by.has(e.date)) by.set(e.date, []); by.get(e.date).push(e); }
    for (const es of by.values()) es.sort((a, b) => rank(b) - rank(a) || b.at - a.at);
    return by;
  };

  // 확장 recommend() 그대로
  const score = (c) => [LEVEL_RANK[c.level] || 1, c.isNew ? 1 : 0, c.views];
  const byScore = (a, b) => { const x = score(a), y = score(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return a.no - b.no; };
  function recommend() {
    const byDay = new Map();
    for (const c of cands) { if (!byDay.has(c.date)) byDay.set(c.date, []); byDay.get(c.date).push(c); }
    const days = [...byDay.keys()].sort();
    const quota = new Map(days.map((d) => [d, Math.min(PER_DAY, byDay.get(d).length)]));
    let rem = TOTAL - [...quota.values()].reduce((s, q) => s + q, 0);
    while (rem > 0) { const more = days.filter((d) => byDay.get(d).length > quota.get(d)).sort((a, b) => quota.get(a) - quota.get(b) || byDay.get(b).length - byDay.get(a).length); if (!more.length) break; quota.set(more[0], quota.get(more[0]) + 1); rem--; }
    const seen = new Set();
    const urlKey = (c) => String(c.url || c.key).replace(/[?#].*$/, "").toLowerCase();
    for (const c of [...cands].sort((a, b) => (a.date < b.date ? -1 : 1))) { c.dup = seen.has(urlKey(c)); seen.add(urlKey(c)); c.picked = !c.dup && (c.level === "경고" || c.level === "심각"); }
    for (const d of days) { const list = byDay.get(d).sort(byScore); let n = list.filter((c) => c.picked).length; for (const c of list) { if (n >= quota.get(d)) break; if (!c.picked && !c.dup) { c.picked = true; n++; } } }
    let total = cands.filter((c) => c.picked).length;
    for (const c of cands.filter((x) => !x.picked && !x.dup).sort(byScore)) { if (total >= TOTAL) break; c.picked = true; total++; }
  }
  // 확장 pickBasisChanged() 그대로
  function basisChanged(saved) {
    if (Array.isArray(saved.basis)) { const sig = (b) => b.map((x) => `${x.day}:${x.id}`).sort().join("|"); return sig(saved.basis) !== sig(basis); }
    return basis.some((x) => x.at > (saved.at || 0));
  }

  async function loadWeek(dateStr) {
    base = dateStr ? new Date(`${dateStr}T00:00`) : base || new Date();
    week = weekOf(base);
    const by = finals();
    cands = []; basis = []; chips = []; info = "";
    drawAll(true);
    const PR = await loadTools();
    for (const k of week.days) {
      const es = by.get(k);
      const isWork = week.workdays.includes(k);
      if (!es) { if (isWork) chips.push(`<span class="wk-day none">${md(k)}(${dow(k)}) PPT 없음</span>`); continue; }
      const f = es[0];
      let ds = details.get(`${k}|${f.file}`);
      if (!ds) { try { ds = (await PR.read(new Uint8Array(await (await cachedFile(store.be, f.file, f.name)).arrayBuffer()))).filter((x) => x.no); } catch { ds = []; } details.set(`${k}|${f.file}`, ds); }
      const off = excluded.has(k);
      chips.push(`<button type="button" class="wk-day ${off ? "off" : f.partial ? "warn" : "ok"}" data-day="${k}" title="${off ? "눌러서 다시 넣기" : "눌러서 이 날 보고서를 이번 주 작성에서 빼기"}">${off ? "✕ " : "✓ "}${md(k)}(${dow(k)}) ${esc(PPT_KIND[f.kind] || f.kind)} ${ds.length}건${off ? " · 뺌" : f.partial ? " · ⚠ 일부만 있는 PPT" : ""}</button>`);
      if (off) continue;
      basis.push({ day: k, id: f.id, at: f.at || 0 });
      for (const x of ds) {
        if (!x.title) continue;
        const issue = x.title.replace(/^.*?\([^)]*\)\s*/, "").trim() || x.short || x.title;
        cands.push({ key: `${k}#${x.no}`, date: k, no: x.no, code: x.code, issue, body: x.body, level: x.level || "주의", views: numOf(x.views), viewsText: countLabel(x.views), comments: numOf(x.commentCount), duplicate: (x.duplicate || "신규").replace(/\s+/g, " ").trim(), url: x.url, cafe: x.cafe, community: COMMUNITY_RE.test(`${x.url} ${x.cafe}`), isNew: isNewCar(x.code) });
      }
    }
    recommend();
    const saved = picks && picks[dk(week.start)];
    if (saved && basisChanged(saved)) info = "일일 보고서가 바뀌어 전체 날짜 기준으로 다시 추천했어요 (확장에서 고른 선택은 이전 기준)";
    else if (saved) { const set = new Set(saved.keys || []); for (const c of cands) c.picked = set.has(c.key); info = `담당자가 확장에서 고른 선택 그대로 (${dtm(saved.at)} 저장)`; }
    drawAll(false);
  }

  async function load() {
    try {
      idx = await cachedIndex(store.be, (v) => { idx = v; });
      const [p, t] = await Promise.all([
        store.be.dailyDbFile("idb/weeklyPicks.json", "weeklyPicks.json").then((b) => b.text()).then((x) => JSON.parse(x)).catch(() => null),
        store.be.dailyDbFile("idb/weeklyTemplate.json", "weeklyTemplate.json").then((b) => b.text()).then((x) => { const v = JSON.parse(x); return v && v.name ? { name: v.name, at: v.at } : null; }).catch(() => null),
      ]);
      picks = p && typeof p === "object" ? p : {};
      tpl = t;
      // 처음: 오늘이 든 주 · 그 주에 PPT 가 하나도 없으면 PPT 가 있는 가장 최근 주
      const by = finals();
      const today = new Date();
      const has = (d) => weekOf(d).days.some((k) => by.has(k));
      if (!has(today)) { const last = [...by.keys()].sort().pop(); if (last) base = new Date(`${last}T00:00`); }
      await loadWeek();
    } catch (e) { body.innerHTML = `<div class="card"><p class="hint">읽지 못했어요: ${esc(e.message)}</p></div>`; }
  }

  function drawAll(loading) {
    const n = cands.filter((c) => c.picked).length;
    const wk = week ? `${dk(week.start)}(월) ~ ${dk(week.end)}(${dow(dk(week.end))}) · 근무일 ${week.workdays.length}일${loading ? "" : ` · 게시글 ${cands.length}건`}` : "";
    const weeks = (idx.weeks || []).filter(Boolean);
    const per = 10, pages = Math.max(1, Math.ceil(weeks.length / per));
    histPage = Math.min(histPage, pages - 1);
    body.innerHTML = `
      <div class="page-head"><div><h1><span class="wk-ico">📅</span>주간 보고서</h1>
        <p>그 주(월 ~ 마지막 근무일) 일일 PPT 최종본에서 게시글을 모아 추천 10건을 골라 줘요. 확장 프로그램과 같은 규칙이에요.</p></div></div>
      <div class="card cl-note">🧩 지금은 <b>일일동향 확장 프로그램</b>이 만든 자료를 그대로 보여 줘요. 여기서 체크를 고친 뒤 ④ 만들기를 누르면 수집 PC 가 그 체크 그대로 만들어요 (두 곳에서 따로 만들면 최종본이 갈라져서).</div>
      <div class="pr-top wk-top">
        <div class="card"><h3>① 주간 보고서 양식</h3><p class="hint" style="margin-top:8px">${tpl ? `📎 <b>${esc(tpl.name || "양식")}</b> · ${dtm(tpl.at)} 넣음 · 이 표 모양 그대로 채워요` : "양식이 아직 보관돼 있지 않아요 (확장에서 지난주 주간 보고서 PPT 를 넣어 두면 올라와요)"}</p></div>
        <div class="card"><h3>② 주간 기간과 일일 보고서</h3>
          <div class="wk-when"><input type="date" class="input" id="wkDate" value="${week ? dk(base) : ""}"><button class="btn sm" id="wkPrev">◀ 지난주</button><button class="btn sm" id="wkNext">다음 주 ▶</button><button class="btn sm ghost" id="wkToday">이번 주</button></div>
          <p class="hint" style="margin:8px 0 6px">${esc(wk)}</p>
          <div class="wk-days">${loading ? `<span class="hint">일일 PPT 를 읽는 중…</span>` : chips.join("") || `<span class="hint">이 주에 보관된 일일 PPT 가 없어요.</span>`}</div>
          <p class="hint" style="margin-top:6px">날짜를 누르면 그날 보고서를 이번 주 작성에서 빼거나 다시 넣어요.</p></div>
      </div>
      <div class="card"><div class="pr-bar" style="margin:0 0 8px"><h3>③ 주간 보고 게시글 고르기 <span class="sub">${loading ? "" : `${n}건 선택${n !== TOTAL && cands.length ? ` (보통 ${TOTAL}건)` : ""}`}</span></h3>
        <span class="hint">추천 10건(하루 2건, 근무일이 적으면 건수 많은 날 3건 · 경고·심각은 반드시 · 그다음 신차·조회수 순)</span>
        <div class="actions"><button class="btn sm" id="wkRe" ${loading ? "disabled" : ""}>추천대로 다시 체크</button><button class="btn sm ghost" id="wkClear" ${loading ? "disabled" : ""}>모두 빼기</button></div></div>
        ${info ? `<p class="hint" style="margin:0 0 8px">${esc(info)}</p>` : ""}
        <div id="wkCands">${loading ? `<p class="hint">읽는 중…</p>` : candTable()}</div></div>
      <div class="card"><h3>④ 주간 보고서 만들기</h3><p class="hint" style="margin-top:8px">파일 이름 <b>${esc(String(((idx.cal || {}).weeklyName) || "{날짜}_주간 모니터링 보고서").replace("{날짜}", week ? dk(week.end).slice(2).replace(/-/g, "") : "YYMMDD"))}.pptx</b> · 고른 글의 지금 조회수·댓글을 다시 읽어 양식 표에 채워요.</p>
        ${store.isEditor() ? `<button class="btn primary" id="wkBuild" ${loading || !n || job.wait || job.on ? "disabled" : ""}>📄 주간 보고서 만들기 (수집 PC · 조회수·댓글 새로 읽기)</button>` : ""}
        <div id="wkJob">${jobHtml()}</div></div>
      <div class="card"><h3>주간 보고서 보관함 (주간 DB) <span class="sub">${fmtNum(weeks.length)}주</span></h3>
        ${weeks.length ? `<div class="dd-wrap"><table class="tbl dd-tbl"><thead><tr><th>만든 일시</th><th>주간 기간</th><th>최종본</th><th>파일 이름</th><th>건수</th><th></th></tr></thead><tbody>
          ${weeks.slice(histPage * per, histPage * per + per).map((h) => { const fin = h.final && h.final.file ? h.final : null; const f = fin || h; return `<tr><td>${dtm(h.at)}</td><td>${esc(md(h.start || ""))} ~ ${esc(md(h.end || ""))}</td><td>${fin ? `<span class="badge b-daily">담당자 수정본</span>` : `<span class="badge b-neu">시스템 작성본</span>`}</td><td>${esc(f.name || h.name || "")}</td><td>${fmtNum(h.count || 0)}</td><td>${f.file ? `<button class="btn sm" data-folder="${esc(String(h.end || "").replace(/-/g, ""))}" data-file="${esc(f.file)}" data-name="${esc(f.name || h.name)}">⬇ 받기</button>` : ""}${fin && h.file ? ` <button class="btn sm ghost" data-folder="${esc(String(h.end || "").replace(/-/g, ""))}" data-file="${esc(h.file)}" data-name="${esc(h.name)}">시스템본</button>` : ""}</td></tr>`; }).join("")}
        </tbody></table></div>${pages > 1 ? `<div class="wk-pg">${[...Array(pages)].map((_, i) => `<button class="btn sm ${i === histPage ? "primary" : "ghost"}" data-hp="${i}">${i * per + 1}~${Math.min(weeks.length, i * per + per)}주</button>`).join("")}</div>` : ""}` : `<p class="hint">아직 만든 주간 보고서가 없어요.</p>`}</div>`;
  }
  function candTable() {
    if (!cands.length) return `<p class="hint">이 주에 보관된 일일 PPT 가 없어요.</p>`;
    let last = "", rows = "";
    for (const c of [...cands].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.no - b.no))) {
      // 하루 보고 = 둥근 상자 하나 (담당자 요청 2027-01-02)
      if (c.date !== last) { if (last) rows += `</tbody><tbody class="wk-grp">`; last = c.date; rows += `<tr class="wk-sep"><td colspan="9">${md(c.date)}(${dow(c.date)}) 보고</td></tr>`; }
      rows += `<tr class="${c.picked ? "wk-on" : ""}${c.dup ? " wk-dup" : ""}"><td><input type="checkbox" data-key="${esc(c.key)}" ${c.picked ? "checked" : ""}></td><td>${md(c.date)}</td><td>${c.no}</td><td>${c.community ? "커뮤니티" : "동호회"}</td><td><b>${esc(c.code)}</b>${c.isNew ? " 🆕" : ""}</td><td>${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.issue)}</a>` : esc(c.issue)}${c.dup ? ` <span class="hint">(앞서 보고한 글)</span>` : ""}</td><td class="${LV[c.level] || ""}"><b>${esc(c.level)}</b></td><td>${esc(c.viewsText || fmtNum(c.views))} / ${fmtNum(c.comments)}</td><td>${esc(c.duplicate)}</td></tr>`;
    }
    return `<div class="dd-wrap"><table class="tbl dd-tbl cl-tbl wk-tbl"><thead><tr><th></th><th>보고일</th><th>No</th><th>구분</th><th>차종</th><th>현상</th><th>단계</th><th>조회 / 댓글 (일일 보고 때)</th><th>신규/중복</th></tr></thead><tbody class="wk-grp">${rows}</tbody></table></div>`;
  }
  const redrawCands = () => { const el = body.querySelector("#wkCands"); if (el) el.innerHTML = candTable(); const n = cands.filter((c) => c.picked).length; const sub = body.querySelector(".card .pr-bar .sub"); if (sub) sub.textContent = `${n}건 선택${n !== TOTAL ? ` (보통 ${TOTAL}건)` : ""}`; jobDraw(); };
  const shift = (days) => { const d = new Date(week.start); d.setDate(d.getDate() + days); base = d; loadWeek(); };

  body.addEventListener("click", (e) => {
    const t = e.target;
    const day = t.closest("[data-day]");
    if (day) { const k = day.dataset.day; excluded.has(k) ? excluded.delete(k) : excluded.add(k); loadWeek(); return; }
    if (t.closest("#wkPrev")) return shift(-7);
    if (t.closest("#wkNext")) return shift(7);
    if (t.closest("#wkToday")) { base = new Date(); excluded.clear(); return loadWeek(); }
    const wb = t.closest("#wkBuild");
    if (wb) {
      const keys = cands.filter((c) => c.picked).map((c) => c.key);
      if (!keys.length || !week) return;
      if (!confirm(`${dk(week.start)} 주 주간 보고서를 고른 ${keys.length}건으로 만들까요?\n(수집 PC 가 네이버에서 조회수·댓글을 새로 읽어 만들어요 · 주간 보고서 저장 폴더에 저장)`)) return;
      busy(wb, async () => {
        try {
          const r = await store.be.dailyCollect({ op: "act", kind: "weekly", week: dk(week.start), keys, off: [...excluded] });
          job.wait = { id: r.cmd.id, at: Date.now() }; sessionStorage.setItem("wkWait", JSON.stringify(job.wait));
          toast("수집 PC 에 주간 보고서 만들기를 보냈어요 — 곧 시작해요", "ok"); jobPoll();
        } catch (err) { toast(err.message, "err"); }
      });
      return;
    }
    const ws = t.closest("#wkStop");
    if (ws) { busy(ws, async () => { try { await store.be.dailyCollect({ op: "stop" }); toast("중지를 보냈어요", "ok"); } catch (err) { toast(err.message, "err"); } }); return; }
    if (t.closest("#wkRe")) { recommend(); info = "추천대로 다시 체크했어요"; redrawCands(); return; }
    if (t.closest("#wkClear")) { for (const c of cands) c.picked = false; redrawCands(); return; }
    const hp = t.closest("[data-hp]");
    if (hp) { histPage = +hp.dataset.hp; drawAll(false); return; }
    const g = t.closest("[data-file]");
    if (g) { const saving = SaveDir.saveStored(() => cachedFile(store.be, g.dataset.file, g.dataset.name), g.dataset.file, g.dataset.name, g.dataset.folder || ""); saving.catch(() => {}); busy(g, async () => { try { toast(`받음 → ${await saving}`, "ok"); } catch (err) { toast(err.message, "err"); } }); }
  });
  body.addEventListener("change", (e) => {
    if (e.target.id === "wkDate" && e.target.value) { excluded.clear(); loadWeek(e.target.value); return; }
    const cb = e.target.closest("input[data-key]");
    if (cb) { const c = cands.find((x) => x.key === cb.dataset.key); if (c) c.picked = cb.checked; redrawCands(); jobDraw(); }
  });
  await load();
  jobPoll();
  return { cleanup: () => { job.gone = true; clearTimeout(job.t); } };
}
