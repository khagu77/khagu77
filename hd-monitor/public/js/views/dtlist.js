// 온라인 오전 일일동향 · 일일동향 엑셀 리스트 (담당자 요청 2027-01-02: 확장 '일일동향 엑셀 리스트' 화면을 웹으로)
//  지금은 확장이 만든 누적 파일(웹 보관함)을 웹에서 바로 읽어 보여 줌 · 이어 쓰기(새 파일 만들기)는 웹으로 옮길 때 붙임 (두 곳에서 따로 만들면 파일이 갈라짐)
import { esc, toast, busy, fmtNum } from "../ui.js";
import { pad, cachedIndex, cachedFile, forget } from "../daily/common.js";
import * as SaveDir from "../daily/savedir.js";

const PER = 50;
const LV = { 주의: "lv-a", 경고: "lv-b", 심각: "lv-c" };
const serialDay = (n) => { const d = new Date(Date.UTC(1899, 11, 30) + n * 864e5); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
let toolsReady = null;
const loadTools = () => toolsReady || (toolsReady = (async () => {
  for (const src of ["/js/daily/zip.js", "/js/daily/dtrendxlsx.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("엑셀 읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
  return window.DailyTrend;
})());
const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };

export async function render(root, store) {
  let dirName = null; // 일일동향 엑셀 저장 폴더 이름
  root.innerHTML = `<div id="dtBody"><div class="card"><p class="hint">누적 일일동향 엑셀을 읽는 중…</p></div></div>`;
  const body = root.querySelector("#dtBody");
  let idx = null, rows = [], latest = null, err = "";
  const f = { q: "", kind: "", page: 0 };

  async function load() {
    err = "";
    try {
      idx = await cachedIndex(store.be, (v) => { const a = (idx.dts || []).map((x) => x.file).join(), b = (v.dts || []).map((x) => x.file).join(); idx = v; if (a !== b) load(); });
      const dts = [...(idx.dts || [])].filter((x) => x.file).sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
      latest = dts[0] || null;
      rows = [];
      if (latest) {
        const [DT, blob] = await Promise.all([loadTools(), cachedFile(store.be, latest.file, latest.name)]);
        try { rows = (await DT.readRows(new Uint8Array(await blob.arrayBuffer()))).reverse(); } catch { err = "파일을 읽지 못했어요 (받기로 열어 보세요)"; }
      }
    } catch (e) { body.innerHTML = `<div class="card"><p class="hint">읽지 못했어요: ${esc(e.message)}</p></div>`; return; }
    draw();
  }

  function draw() {
    const dts = [...(idx.dts || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.at - a.at);
    const last = rows.length ? serialDay(Math.max(...rows.map((r) => r.serial))) : "-";
    const kinds = ["품질", "응대", "결품"].map((k) => [k, rows.filter((r) => r.kind === k).length]);
    body.innerHTML = `
      <div class="page-head"><div><h1><span class="dt-ico"></span>일일동향 엑셀 리스트 <span class="cl-day">· 누적 ${fmtNum(rows.length)}건</span></h1>
        <p>보고 날짜의 최종 PPT 내용을 누적 일일동향 엑셀에 이어 쓴 파일이에요. 확장 프로그램이 만들 때마다 웹 보관함에 같이 올라와요.</p></div>
        <div class="actions">${latest ? `<button class="btn primary" id="dtGet">📗 최신 파일 받기</button><span class="hint">${esc(latest.name)}</span>` : ""}<button class="btn" id="dtReload">↻ 다시 읽기</button></div></div>
      ${SaveDir.canPick() ? `<p class="hint" style="margin:-4px 0 12px">📁 저장 위치: <b id="dtDirName">${esc(dirName || "처음 받을 때 한 번 골라요")}</b> <button class="btn sm ghost" id="dtDirPick">📁 폴더 바꾸기</button> · 같은 이름이면 덮어써요</p>` : ""}
      <div class="card cl-note">🧩 <b>PPT 보고서 작성이 끝나면</b> 수집 PC 확장이 그날 PPT 내용으로 지난 파일에 이어 <b>그날 날짜 파일로 자동 저장</b>해요 (확장 1.10.199~). 여기서는 받기만 하면 돼요.</div>
      <div class="cl-stats">
        <div class="card cl-stat"><span>누적 건수</span><b>${fmtNum(rows.length)}건</b></div>
        <div class="card cl-stat"><span>마지막 게시일</span><b style="font-size:19px">${last}</b></div>
        ${kinds.map(([k, n]) => `<div class="card cl-stat"><span>${k}</span><b>${fmtNum(n)}건</b></div>`).join("")}
        <div class="card cl-stat"><span>기준 파일 만든 때</span><b style="font-size:15px">${latest ? dtm(latest.at) : "-"}</b></div>
      </div>
      ${addedHtml()}
      <div class="card"><h3>📅 만든 기록 <span class="sub">${fmtNum(dts.length)}개</span></h3><p class="hint">날마다 만든 파일이에요. 다음 날은 이 파일 뒤에 이어 써요.</p>
        <div class="dd-wrap"><table class="tbl dd-tbl"><thead><tr><th>보고 날짜</th><th>파일 이름</th><th>더한 글</th><th>만든·넣은 일시</th><th></th></tr></thead><tbody>
        ${dts.slice(0, 7).map((x) => `<tr><td><b class="dd-nw">${esc(x.date || "-")}</b></td><td>${esc(x.name)}${x.uploaded ? ` <span class="badge b-neu">넣은 기준 파일</span>` : ""}${x.attached ? ` <span class="badge b-neu">첨부(1인용)</span>` : ""}</td><td><b class="dd-red">${x.added != null ? `${fmtNum(x.added)}건` : "-"}</b></td><td><span class="dd-nw">${dtm(x.at)}</span></td><td>${x.file ? `<button class="btn sm primary" data-file="${esc(x.file)}" data-name="${esc(x.name)}">⬇ 받기</button>` : ""}</td></tr>`).join("")}
        </tbody></table></div>${dts.length > 7 ? `<a class="cl-more" href="#/daily">지난 기록은 데일리 DB에서 ›</a>` : ""}</div>
      <div class="card" style="margin-top:14px"><h3>📚 누적 일일동향 (최근 순) <span class="sub">${fmtNum(rows.length)}건</span></h3>
        <div class="cl-filter" style="margin-top:8px">
          <div class="cl-seg">${[["", `전체 ${rows.length}`], ...kinds.map(([k, n]) => [k, `${k} ${n}`])].map(([v, t]) => `<button class="${f.kind === v ? "on" : ""}" data-kind="${v}">${t}</button>`).join("")}</div>
          <input class="input cl-q" id="dtQ" placeholder="🔍 차종·내용·동호회·지역 찾기" value="${esc(f.q)}">
        </div>${err ? `<p class="hint">${esc(err)}</p>` : ""}<div id="dtTable"></div></div>`;
    table();
    for (const t of body.querySelectorAll(".dt-added .dd-tbl")) { const hs = [...t.querySelectorAll("thead th")].map((x) => x.textContent.trim()); for (const tr of t.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => td.setAttribute("data-l", hs[i] || "")); }
  }

  const rowHtml = (r) => `<tr><td><span class="dd-nw">${serialDay(r.serial)}</span></td><td><b class="dd-nw">${esc(r.code)}</b></td><td>${esc(r.spec || "-")}</td>
        <td><span class="dd-nw">${esc(r.kind)}${r.level ? `<span class="${LV[(r.level.match(/주의|경고|심각/) || [])[0]] || ""}">(${esc(r.level)})</span>` : ""}</span></td><td>${esc(r.media)}</td><td>${esc(r.cafe)}</td>
        <td>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.content)}</a>` : esc(r.content)}</td><td>${/중복/.test(r.duplicate) ? `<span class="cl-rep">${esc(r.duplicate)}</span>` : esc(r.duplicate || "")}</td><td>${esc(r.region || "")}</td></tr>`;
  // 그날 만든 파일에 새로 더한 글 (확장 일일동향 '더할 게시글' 미리보기처럼 · 담당자 요청 2027-01-02)
  function addedHtml() {
    if (!latest || !latest.added || !rows.length || latest.uploaded || latest.attached) return "";
    const list = rows.slice(0, latest.added).reverse();
    return `<div class="card dt-added"><h3>🆕 ${esc(latest.date || "")} 작성본 · 더한 글 <span class="dd-red">${fmtNum(list.length)}건</span> <span class="sub">${esc(latest.name)}</span></h3>
      <div class="dd-wrap"><table class="tbl dd-tbl dt-tbl"><thead><tr><th>게시일</th><th>차종</th><th>제원</th><th>불만구분</th><th>매체</th><th>동호회명</th><th>내용</th><th>중복</th><th>지역</th></tr></thead><tbody>${list.map(rowHtml).join("")}</tbody></table></div></div>`;
  }
  function table() {
    const q = f.q.trim().toLowerCase();
    const list = rows.filter((r) => (!f.kind || r.kind === f.kind) && (!q || `${r.code} ${r.spec} ${r.content} ${r.cafe} ${r.region} ${r.media}`.toLowerCase().includes(q)));
    const pages = Math.max(1, Math.ceil(list.length / PER));
    f.page = Math.min(f.page, pages - 1);
    const el = body.querySelector("#dtTable");
    el.innerHTML = list.length ? `<div class="dd-wrap"><table class="tbl dd-tbl dt-tbl"><thead><tr><th>게시일</th><th>차종</th><th>제원</th><th>불만구분</th><th>매체</th><th>동호회명</th><th>내용</th><th>중복</th><th>지역</th></tr></thead><tbody>
      ${list.slice(f.page * PER, f.page * PER + PER).map(rowHtml).join("")}
      </tbody></table></div>${pages > 1 ? `<div class="dd-pager">${pageBtns(pages)}</div>` : ""}` : `<p class="hint" style="padding:16px 4px">${rows.length ? "조건에 맞는 글이 없어요." : "아직 읽을 누적 파일이 없어요."}</p>`;
    for (const t of el.querySelectorAll(".dd-tbl")) { const hs = [...t.querySelectorAll("thead th")].map((x) => x.textContent.trim()); for (const tr of t.querySelectorAll("tbody tr")) [...tr.children].forEach((td, i) => td.setAttribute("data-l", hs[i] || "")); }
  }
  // 쪽 수가 많아(누적 수천 건) 앞뒤 몇 쪽만
  const pageBtns = (n) => { const p = f.page, set = new Set([0, n - 1]); for (let i = p - 3; i <= p + 3; i++) if (i >= 0 && i < n) set.add(i); let prev = -1, out = ""; for (const i of [...set].sort((a, b) => a - b)) { if (i - prev > 1) out += `<span class="hint">…</span>`; out += `<button class="btn sm ${i === p ? "primary" : "ghost"}" data-pg="${i}">${i + 1}</button>`; prev = i; } return out; };

  SaveDir.where("dtrend").then((n) => { dirName = n; const el = body.querySelector("#dtDirName"); if (el && n) el.textContent = n; }).catch(() => {});
  body.addEventListener("click", (e) => {
    if (e.target.closest("#dtDirPick")) { SaveDir.pick("dtrend").then((h) => { dirName = h.name; const el = body.querySelector("#dtDirName"); if (el) el.textContent = h.name; toast(`저장 위치: ${h.name}`, "ok"); }).catch((err) => { if (err && err.name !== "AbortError") toast(`폴더를 고르지 못했어요: ${err.message}`, "err"); }); return; }
    const t = e.target;
    if (t.closest("#dtReload")) { forget(); busy(t.closest("#dtReload"), load); return; }
    const k = t.closest("[data-kind]");
    if (k) { f.kind = k.dataset.kind; f.page = 0; for (const b of body.querySelectorAll("[data-kind]")) b.classList.toggle("on", b === k); table(); return; }
    const pg = t.closest("[data-pg]");
    if (pg) { f.page = +pg.dataset.pg; table(); body.querySelector("#dtTable").scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    const g = t.closest("#dtGet,[data-file]");
    if (g) {
      // 확장 일일동향 '저장 폴더'처럼: 처음 한 번 폴더를 고르면 다음부터 그 폴더에 같은 이름으로 덮어씀 (폴더를 안 고르면 다운로드 폴더)
      const file = g.dataset.file || latest.file, name = g.dataset.name || latest.name;
      if (SaveDir.canPick() && !SaveDir.hasDir("dtrend")) toast("처음 한 번만: 일일동향 엑셀을 저장할 폴더를 골라 주세요 (확장 일일동향 저장 폴더와 같은 곳)");
      const ready = SaveDir.prepare("dtrend");
      busy(g, async () => { try { await ready; toast(`일일동향 엑셀 → ${await SaveDir.save("dtrend", name, await cachedFile(store.be, file, name), { overwrite: true })}`, "ok"); } catch (err) { toast(err.message, "err"); } });
    }
  });
  let qt = 0;
  body.addEventListener("input", (e) => { if (e.target.id !== "dtQ") return; clearTimeout(qt); qt = setTimeout(() => { f.q = e.target.value; f.page = 0; table(); }, 200); });
  await load();
}
