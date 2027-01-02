// 온라인 오전 일일동향 · 데일리 DB (담당자 요청 2027-01-02)
//  일일동향 확장 프로그램이 저장할 때마다 웹 보관함으로 올린 기록을 보고 받는 화면 (확장의 '데일리 DB' 탭과 같은 구성)
//  수집 기록 · 일일 보고서 PPT 최종본 · RAW data · 일일동향 엑셀 리스트 · 주간 보고서 · 월간 실적 보고
import { esc, toast, busy, modal, fmtNum } from "../ui.js";

const pad = (n) => String(n).padStart(2, "0");
const dt = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}시간 ${m}분` : m ? `${m}분 ${s % 60}초` : `${s}초`; };
const mb = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(2)}GB` : n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round((n || 0) / 1024))}KB`);
const wd = (date) => { const d = new Date(`${date}T00:00:00`); return isNaN(d) ? "" : "일월화수목금토"[d.getDay()]; };
const PPT_KIND = { full: "전체 PPT(첨부)", edited: "담당자 수정본", system: "시스템 작성본" };
// 그날 최종본: 전체가 다 든 PPT > 일부 · 담당자가 올린 것 > 시스템 작성본 · 그 안에서 가장 나중 (확장 dailyppt.js 와 같게)
const rank = (e) => (e.partial ? 0 : 4) + (e.kind === "system" ? 0 : 2);
const PER = 15;

export async function render(root, store) {
  root.innerHTML = `
    <div class="page-head"><div><h1>🗄 데일리 DB <span class="dd-total" id="ddTotal"></span></h1>
      <p>일일동향 확장 프로그램이 저장할 때마다 웹 보관함에 같이 올라온 기록이에요. 여기서 지난 기록을 보고 파일을 다시 받을 수 있어요.</p></div>
      <div class="actions"><button class="btn" id="ddReload">↻ 다시 읽기</button></div></div>
    <div id="ddBody"><div class="card"><p class="hint">웹 보관함을 읽는 중…</p></div></div>`;
  const body = root.querySelector("#ddBody");
  const pages = {};
  let data = null;

  async function load() {
    try { data = await store.be.dailyDbIndex(); } catch (e) { body.innerHTML = `<div class="card"><p class="hint">웹 보관함을 읽지 못했어요: ${esc(e.message)}</p></div>`; return; }
    root.querySelector("#ddTotal").textContent = `· 파일 ${fmtNum(data.files)}개 · ${mb(data.size)} · 마지막으로 올라온 때 ${dt(data.last)}`;
    draw();
  }
  root.querySelector("#ddReload").onclick = (e) => busy(e.currentTarget, load);

  // 표 하나 (쪽 넘기기 포함)
  const section = (key, title, hint, head, items, rowHtml, empty) => {
    const p = Math.min(pages[key] || 0, Math.max(0, Math.ceil(items.length / PER) - 1));
    const slice = items.slice(p * PER, p * PER + PER);
    const n = Math.ceil(items.length / PER);
    const pager = n > 1 ? `<div class="dd-pager" data-key="${key}">${Array.from({ length: n }, (_, i) => `<button class="btn sm ${i === p ? "primary" : "ghost"}" data-p="${i}">${i + 1}</button>`).join("")}</div>` : "";
    return `<div class="card dd-sec" style="margin-top:14px"><h3>${title} <span class="sub">${items.length ? `${fmtNum(items.length)}개` : ""}</span></h3><p class="hint">${hint}</p>
      ${items.length ? `<div style="overflow:auto"><table class="tbl dd-tbl"><thead><tr>${head.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${slice.map(rowHtml).join("")}</tbody></table></div>${pager}` : `<p class="hint">${empty}</p>`}</div>`;
  };
  const getBtn = (file, name, label = "받기", cls = "primary") => file ? `<button class="btn sm ${cls}" data-file="${esc(file)}" data-name="${esc(name || "")}">⬇ ${label}</button>` : `<span class="hint">파일 없음</span>`;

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
      <td><button class="btn sm primary" data-run="${esc(e.id)}">결과 보기</button></td></tr>`;
    let html = section("runs", "수집 기록", "수집할 때마다 저장된 결과예요. [결과 보기]로 그때 모은 부정 이슈 글을 볼 수 있어요.",
      ["수집 일시", "수집 기간", "건수", "보고 필요", "소요", "AI 비용", "비고", ""], runs, runRow, "아직 올라온 수집 기록이 없어요.");
    if (runs.length) html = html.replace("<tbody>", `<tbody><tr class="dd-sum"><td><b>합계 (${runs.length}회)</b></td><td></td><td><b class="dd-red">${fmtNum(tot.n)}건</b></td><td>${fmtNum(tot.r)}건</td><td>${dur(tot.t)}</td><td><b>$${tot.c.toFixed(2)}</b></td><td class="hint">합본에 들어간 기록도 따로 셈</td><td></td></tr>`);

    // ── 일일 보고서 PPT 최종본 (날짜별) ──
    const byDate = new Map();
    for (const e of d.ppts || []) { if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date).push(e); }
    const days = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, es]) => { es.sort((a, b) => rank(b) - rank(a) || b.at - a.at); return { date, es, f: es[0] }; });
    html += section("ppts", "일일 보고서 PPT 최종본", "날짜별 그날의 최종 PPT 예요 (주간 보고서의 바탕). 최종본 = 전체 PPT 첨부 &gt; 담당자 수정본 &gt; 시스템 작성본.",
      ["보고 날짜", "최종본", "파일 이름", "건수", "올린 일시", "보관된 파일", ""], days, (x) => `<tr><td><b>${esc(x.date)} (${wd(x.date)})</b></td>
        <td><span class="badge ${x.f.kind === "system" ? "b-neu" : "b-daily"}">${PPT_KIND[x.f.kind] || esc(x.f.kind)}</span>${x.f.partial ? ` <span class="badge b-neu">일부</span>` : ""}</td>
        <td>${esc(x.f.name)}</td><td><b class="dd-red">${fmtNum(x.f.count)}건</b></td><td>${dt(x.f.at)}</td><td class="hint">${x.es.map((e) => `${PPT_KIND[e.kind] || e.kind}${e.size ? ` ${mb(e.size)}` : ""}`).join(" · ")}</td>
        <td class="dd-acts">${getBtn(x.f.file, x.f.name, "최종본 받기")}${x.es.slice(1).map((e) => getBtn(e.file, e.name, PPT_KIND[e.kind] || "받기", "ghost")).join("")}</td></tr>`, "아직 보관된 PPT 가 없어요.");

    // ── RAW data ──
    const raws = [...(d.raws || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
    html += section("raws", "RAW data 파일", "PPT·RAW 작성에서 만든 'YYMMDD_차종별 온라인 동향 raw data.xlsx' 예요 (보고 날짜 최근 순).",
      ["보고 날짜", "만든·올린 일시", "파일 이름", "시트별", "크기", ""], raws, (x) => `<tr><td><b>${esc(x.date || "-")}</b></td><td>${dt(x.at)}</td><td>${esc(x.name)}${x.edited || x.uploaded ? ` <span class="badge b-daily">담당자 수정본</span>` : ""}</td><td class="hint">${esc(x.detail || "")}</td><td class="hint">${x.size ? mb(x.size) : ""}</td><td>${getBtn(x.file, x.name)}</td></tr>`, "아직 만든 RAW data 파일이 없어요.");

    // ── 일일동향 엑셀 리스트 ──
    const dts = [...(d.dts || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
    html += section("dts", "일일동향 엑셀 리스트", "일일동향 엑셀 리스트에서 만든 파일과 넣은 기준 파일이에요 (보고 날짜 최근 순).",
      ["보고 날짜", "파일 이름", "더한 글", "만든·넣은 일시", ""], dts, (x) => `<tr><td><b>${esc(x.date || "-")}</b></td><td>${esc(x.name)}${x.uploaded ? ` <span class="badge b-neu">넣은 파일</span>` : x.attached ? ` <span class="badge b-neu">첨부</span>` : ""}</td><td>${x.added != null ? `<b class="dd-red">${fmtNum(x.added)}건</b>` : x.rows != null ? `${fmtNum(x.rows)}행` : "-"}</td><td>${dt(x.at)}</td><td>${getBtn(x.file, x.name)}</td></tr>`, "아직 만든 일일동향 엑셀이 없어요.");

    // ── 주간 보고서 ──
    const weeks = [...(d.weeks || [])].sort((a, b) => (b.end || "").localeCompare(a.end || "") || b.at - a.at);
    html += section("weeks", "주간 보고서", "주간 보고서에서 만든 보고서와 올린 수정본(최종본)이에요. 최종본 = 담당자 수정본 &gt; 시스템 작성본.",
      ["주", "최종본", "파일 이름", "건수", "만든·올린 일시", ""], weeks, (x) => { const f = x.final; return `<tr><td><b>${esc(x.start || "")} ~ ${esc(x.end || "")}</b></td>
        <td>${f ? `<span class="badge b-daily">담당자 수정본</span>` : x.uploaded ? `<span class="badge b-daily">올린 파일</span>` : "시스템 작성본"}</td><td>${esc(f ? f.name : x.name)}</td>
        <td><b class="dd-red">${fmtNum(f ? f.count : x.count)}건</b></td><td>${dt(f ? f.at : x.at)}</td>
        <td class="dd-acts">${f ? getBtn(f.file, f.name, "최종본 받기") + (x.uploaded ? "" : getBtn(x.file, x.name, "시스템본 받기", "ghost")) : getBtn(x.file, x.name)}</td></tr>`; }, "아직 보관된 주간 보고서가 없어요.");

    // ── 월간 실적 보고 ──
    const months = [...(d.months || [])].sort((a, b) => (b.ym || "").localeCompare(a.ym || "") || b.at - a.at);
    html += section("months", "월간 실적 보고", "월간 실적 보고에서 만든 보고서와 넣은 지난 보고서예요 (보고 월 최근 순).",
      ["보고 월", "보고일", "파일 이름", "만든·넣은 일시", ""], months, (x) => `<tr><td><b>${esc(x.ym || "-")}</b></td><td>${esc(x.date || "-")}</td><td>${esc(x.name)}${x.uploaded ? ` <span class="badge b-neu">넣은 파일</span>` : ""}</td><td>${dt(x.at)}</td><td>${getBtn(x.file, x.name)}</td></tr>`, "아직 보관된 월간 실적 보고가 없어요.");

    body.innerHTML = html;
  }

  // 결과 보기 · 파일 받기 · 쪽 넘기기
  body.addEventListener("click", async (e) => {
    const pg = e.target.closest("[data-p]");
    if (pg) { pages[pg.closest(".dd-pager").dataset.key] = +pg.dataset.p; draw(); return; }
    const fb = e.target.closest("[data-file]");
    if (fb) {
      busy(fb, async () => {
        try {
          const blob = await store.be.dailyDbFile(fb.dataset.file, fb.dataset.name);
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = fb.dataset.name || "file";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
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
        const shown = modal(`수집 결과 · ${dt(r.finishedAt)} · ${fmtNum(rows.length)}건 (보고 필요 ${fmtNum(r.report)}건)`,
          `<p class="hint">수집 기간 ${r.range ? `${dt(r.range.start)} ~ ${dt(r.range.end)}` : "-"}${r.base ? ` · 합본(${esc(r.base)})` : ""}</p>
          <div style="max-height:62vh;overflow:auto"><table class="tbl dd-tbl"><thead><tr><th>보고</th><th>구분</th><th>차종</th><th>동호회·커뮤니티</th><th>게시일</th><th>요약</th><th>조회</th><th>댓글</th></tr></thead><tbody>
          ${rows.map((x) => `<tr${x.highlight ? ` class="dd-safe" title="안전 우려 글"` : ""}><td>${x.report ? `<span class="badge b-daily">보고</span>` : ""}</td><td>${esc(x.category)}${x.kind ? `<span class="hint">(${esc(x.kind)})</span>` : ""}</td><td><b>${esc(x.car)}</b></td><td>${esc(x.community)}</td><td class="hint">${x.date ? dt(x.date) : "-"}</td>
            <td><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.summary || x.title)}</a></td><td>${x.views != null ? fmtNum(x.views) : "-"}</td><td>${x.ccount != null ? fmtNum(x.ccount) : "-"}</td></tr>`).join("")}
          </tbody></table></div>`, { ok: "닫기", cancel: null, wide: true });
        const m = [...document.querySelectorAll(".modal-back .modal")].pop();
        if (m) m.style.maxWidth = "1240px";
        await shown;
      }
    }
  });

  await load();
}
