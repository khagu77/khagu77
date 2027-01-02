// 온라인 오전 일일동향 · PPT · RAW 작성 (담당자 요청 2027-01-02: 확장 'PPT·RAW 작성' 화면을 웹으로)
//  지금은 확장이 만든 그날 최종본 PPT 를 웹에서 바로 열어 글마다 내용·캡처를 보여 줌 · 받기
//  캡처·요약·PPT 만들기는 업무를 웹으로 옮길 때 붙임 (캡처는 네이버 로그인된 수집용 PC 크롬이 해야 하고, 두 곳에서 따로 만들면 최종본이 갈라짐)
import { esc, toast, busy, fmtNum } from "../ui.js";
import { pad, cachedIndex, cachedFile } from "../daily/common.js";

const WD = "일월화수목금토";
const wd = (date) => { const d = new Date(`${date}T00:00:00`); return isNaN(d) ? "" : WD[d.getDay()]; };
const dtm = (t) => { if (!t) return "-"; const d = new Date(t); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const PPT_KIND = { full: "전체 PPT(첨부)", edited: "담당자 수정본", system: "시스템 작성본" };
const rank = (e) => (e.partial ? 0 : 4) + (e.kind === "system" ? 0 : 2);
const LV = { 주의: "lv-a", 경고: "lv-b", 심각: "lv-c" };
let toolsReady = null;
const loadTools = () => toolsReady || (toolsReady = (async () => {
  for (const src of ["/js/daily/zip.js", "/js/daily/pptread.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("PPT 읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
  return { Zip: window.Zip, PptRead: window.PptRead };
})());
const save = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };

export async function render(root, store) {
  root.innerHTML = `<div id="prBody"><div class="card"><p class="hint">보관된 PPT 를 읽는 중…</p></div></div>`;
  const body = root.querySelector("#prBody");
  let idx = null, days = [], day = null, details = [], files = null, urls = [], err = "";
  const open = new Set([0]);

  async function load(date) {
    try {
      idx = idx || (await cachedIndex(store.be, (v) => { idx = v; }));
      const byDate = new Map();
      for (const e of idx.ppts || []) { if (!e.file) continue; if (!byDate.has(e.date)) byDate.set(e.date, []); byDate.get(e.date).push(e); }
      days = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, es]) => { es.sort((a, b) => rank(b) - rank(a) || b.at - a.at); return { date: d, es, f: es[0] }; });
      if (!days.length) { body.innerHTML = `<div class="card"><p class="hint">아직 웹 보관함에 올라온 PPT 가 없어요.</p></div>`; return; }
      day = days.find((x) => x.date === date) || days[0];
      for (const u of urls) URL.revokeObjectURL(u);
      urls = []; details = []; files = null; err = ""; open.clear(); open.add(0);
      drawHead(true);
      const [T, blob] = await Promise.all([loadTools(), cachedFile(store.be, day.f.file, day.f.name)]);
      try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        files = await T.Zip.read(bytes);
        details = (await T.PptRead.read(bytes)).filter((x) => x.no);
        const toUrl = (im) => { const u = URL.createObjectURL(new Blob([im.bytes], { type: im.type })); urls.push(u); return u; };
        for (const x of details) {
          x.view = await T.PptRead.slideView(files, x.slide);
          for (const pc of x.view.pics) pc.url = toUrl(pc);
          x.imgs = [...x.view.pics].sort((a, b) => a.x - b.x || a.y - b.y);
        }
      } catch { err = "PPT 를 읽지 못했어요 (받기로 열어 보세요)"; }
      drawHead(false);
    } catch (e) { body.innerHTML = `<div class="card"><p class="hint">읽지 못했어요: ${esc(e.message)}</p></div>`; }
  }

  function drawHead(loading) {
    const raw = [...(idx.raws || [])].filter((r) => r.date === day.date && r.file).sort((a, b) => b.at - a.at)[0];
    const run = (idx.runs || []).find((e) => { if (!e.range) return false; const d = new Date(e.range.end); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === day.date; });
    const cost = (idx.costLog || {})[`ppt|${day.date}`];
    body.innerHTML = `
      <div class="page-head"><div><h1><span class="pr-ico"></span>PPT · RAW 작성 <span class="cl-day">· ${esc(day.date)} (${wd(day.date)}) 보고</span></h1>
        <p>그날 최종본 PPT 를 열어 글마다 내용과 캡처를 보여 줘요. 최종본 = 전체 PPT 첨부 > 담당자 수정본 > 시스템 작성본.</p></div>
        <div class="actions"><select class="input" id="prDay" title="다른 보고 날짜">${days.slice(0, 60).map((x) => `<option value="${x.date}" ${x === day ? "selected" : ""}>${x.date} (${wd(x.date)}) · ${fmtNum(x.f.count || 0)}건</option>`).join("")}</select></div></div>
      <div class="card cl-note">🧩 지금은 <b>일일동향 확장 프로그램</b>이 만든 PPT 를 그대로 읽어 보여 줘요. 캡처·요약·PPT 만들기는 업무를 웹으로 옮길 때 열려요 (캡처는 네이버 로그인된 수집용 PC 크롬이 하고, 두 곳에서 따로 만들면 최종본이 갈라져서).</div>
      <div class="pr-top">
        <div class="card"><h3>📦 그날 파일</h3>
          <div class="pr-file"><span class="badge ${day.f.kind === "system" ? "b-neu" : "b-daily"}">${PPT_KIND[day.f.kind] || esc(day.f.kind)}</span>${day.f.partial ? ` <span class="badge b-neu">일부</span>` : ""} <b>${esc(day.f.name)}</b> <span class="hint">${fmtNum(day.f.count || 0)}건 · ${dtm(day.f.at)}</span></div>
          <div class="dd-acts" style="margin-top:10px"><button class="btn primary" data-file="${esc(day.f.file)}" data-name="${esc(day.f.name)}">⬇ 최종본 PPT 받기</button>${raw ? `<button class="btn" data-file="${esc(raw.file)}" data-name="${esc(raw.name)}">⬇ RAW data 엑셀 받기</button>` : ""}${day.es.slice(1).map((e) => `<button class="btn ghost sm" data-file="${esc(e.file)}" data-name="${esc(e.name)}">⬇ ${PPT_KIND[e.kind] || "받기"}</button>`).join("")}</div></div>
        <div class="card"><h3>📊 작성 정보</h3>
          <div class="pr-kv"><span>보고 필요</span><b class="dd-red">${fmtNum(day.f.count || 0)}건</b><span>수집</span><b>${run ? `${fmtNum(run.count || 0)}건 · ${dtm(run.finishedAt)}` : "-"}</b><span>소요</span><b>${cost && cost.ms ? `${Math.round(cost.ms / 1000)}초` : "-"}</b><span>AI 비용</span><b>${cost && cost.usd ? `$${cost.usd.toFixed(2)} · AI 호출 ${cost.calls}회` : "-"}</b></div></div>
      </div>
      <div class="pr-bar"><h3>PPT 미리보기 <span class="sub">${loading ? "읽는 중…" : `${details.length}장`}</span></h3><span class="hint">글마다 카드 한 장 = 슬라이드 한 장</span>
        <div class="actions"><button class="btn sm" id="prOpenAll">모두 펼치기</button><button class="btn sm ghost" id="prCloseAll">모두 접기</button></div></div>
      ${err ? `<div class="card"><p class="hint">${esc(err)}</p></div>` : ""}
      <div id="prCards">${loading ? `<div class="card"><p class="hint">PPT 를 여는 중…</p></div>` : details.map(card).join("")}</div>`;
  }

  const f2 = (label, v, cls = "") => `<div class="pr-f ${cls}"><span>${label}</span><div>${v || `<span class="hint">-</span>`}</div></div>`;
  function card(x, i) {
    const on = open.has(i);
    const lv = x.level ? `<b class="${LV[x.level] || ""}">${esc(x.level)}</b>` : "";
    return `<div class="card pr-card ${on ? "on" : ""}" data-i="${i}">
      <div class="pr-ch" data-tg="${i}"><b class="pr-no">No.${x.no}</b><b>${esc(x.code)} · ${esc(x.cafe)}</b>${on ? `<a href="${esc(x.url)}" target="_blank" rel="noopener" class="cl-url">${esc(x.url.replace(/^https?:\/\//, ""))} ↗</a>` : `<span class="pr-sum1">${esc(x.short || x.title)}</span>`}<span class="pr-tg">${on ? "접기 ▴" : "펼치기 ▾"}</span></div>
      ${on ? `<div class="pr-grid"><div class="pr-fields">
        ${f2("페이지 제목", esc(x.title), "w")}${f2("게시글 위치", x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url)}</a>` : "", "w")}
        ${f2("차종", esc(x.code))}${f2("제원", esc(x.spec))}${f2("불만 구분", `${esc(x.kind)} ${lv}`)}${f2("경과", esc(x.progress))}
        ${f2("조회수", esc(x.views))}${f2("댓글수", esc(x.commentCount))}
        ${f2(`본문 요약 <small>${[...(x.body || "")].length}자</small>`, esc(x.body), "w")}${f2(`댓글 반응 <small>${[...(x.reaction || "")].length}자</small>`, esc(x.reaction), "w")}
        ${f2("요약표 내용", esc(x.short))}${f2("신규/중복", esc(x.duplicate))}${f2("입고/운행지역", esc(x.region))}${f2("집중관리고객", esc(x.focus))}
        <div class="pr-f w"><span>캡처 <small>${(x.imgs || []).length}장</small></span><div class="pr-thumbs">${x.imgs && x.imgs.length ? x.imgs.map((im, k) => `<button class="pr-th" data-zoom="img" data-i="${i}" data-k="${k}" title="눌러서 크게 · ${esc(im.name)}"><img src="${im.url}" alt="" loading="lazy"></button>`).join("") : `<span class="hint">캡처 그림 없음</span>`}</div></div>
      </div><div class="pr-side"><button class="pr-slidebtn" data-zoom="slide" data-i="${i}" title="눌러서 크게 보기">${slideHtml(x.view)}</button><p class="hint">실제 PPT 에 앉혀진 모양 · 누르면 크게</p></div></div>` : ""}
    </div>`;
  }
  // 슬라이드 한 장을 PPT 에 앉혀진 그대로 (위치·크기는 슬라이드 비율, 글자 크기는 슬라이드 폭 기준)
  function slideHtml(v) {
    if (!v) return "";
    const X = (n) => `${(n / v.W) * 100}%`, Y = (n) => `${(n / v.H) * 100}%`;
    const fs = (pt) => `${((pt || 10) / (v.W / 12700)) * 100}cqw`;
    const para = (p) => `<div style="text-align:${p.algn === "ctr" ? "center" : p.algn === "r" ? "right" : "left"}">${p.runs.map((r) => `<span style="font-size:${fs(r.sz)};${r.b ? "font-weight:700;" : ""}${r.color ? `color:${r.color};` : ""}">${esc(r.t)}</span>`).join("") || "&nbsp;"}</div>`;
    const texts = v.texts.map((t) => `<div class="sl-t" style="left:${X(t.x)};top:${Y(t.y)};width:${X(t.w)};height:${Y(t.h)};${t.fill ? `background:${t.fill};` : ""}${t.line ? `border:1px solid ${t.line};` : ""}">${t.paras.map(para).join("")}</div>`).join("");
    const tables = v.tables.map((tb) => { const tot = tb.cols.reduce((a, b) => a + b, 0) || 1;
      return `<table class="sl-tb" style="left:${X(tb.x)};top:${Y(tb.y)};width:${X(tb.w)}"><colgroup>${tb.cols.map((c) => `<col style="width:${(c / tot) * 100}%">`).join("")}</colgroup>${tb.rows.map((r) => `<tr style="height:${((r.h / v.W) * 100).toFixed(3)}cqw">${r.cells.filter((c) => !c.skip).map((c) => `<td${c.span > 1 ? ` colspan="${c.span}"` : ""}${c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : ""} style="${c.fill ? `background:${c.fill};` : ""}">${c.paras.map(para).join("")}</td>`).join("")}</tr>`).join("")}</table>`; }).join("");
    const pics = v.pics.map((p) => { const cw = 1 - p.crop.l - p.crop.r, ch = 1 - p.crop.t - p.crop.b;
      return `<div class="sl-p" style="left:${X(p.x)};top:${Y(p.y)};width:${X(p.w)};height:${Y(p.h)}"><img src="${p.url}" alt="" style="width:${(100 / (cw || 1)).toFixed(2)}%;height:${(100 / (ch || 1)).toFixed(2)}%;left:${(-p.crop.l / (cw || 1) * 100).toFixed(2)}%;top:${(-p.crop.t / (ch || 1) * 100).toFixed(2)}%"></div>`; }).join("");
    return `<div class="sl" style="aspect-ratio:${v.W}/${v.H}">${texts}${tables}${pics}</div>`;
  }
  // 크게 보기 (떠 있는 창 · 바깥을 누르거나 Esc 로 닫기 · 좌우 화살표로 넘기기)
  function zoom(kind, i, k) {
    const x = details[i];
    if (!x) return;
    const imgs = x.imgs || [];
    const box = document.createElement("div");
    box.className = "pr-zoom";
    const show = () => {
      box.innerHTML = `<div class="pr-zin ${kind}"><button class="pr-zx" title="닫기 (Esc)">✕</button>${kind === "slide" ? `<div class="pr-zslide">${slideHtml(x.view)}</div><p class="pr-zcap">No.${x.no} · ${esc(x.title)}</p>` : `<img src="${imgs[k].url}" alt=""><p class="pr-zcap">No.${x.no} 캡처 ${k + 1} / ${imgs.length}${imgs.length > 1 ? " · ← → 로 넘기기" : ""}</p>`}</div>`;
    };
    show();
    const close = () => { box.remove(); removeEventListener("keydown", key); };
    const key = (e) => { if (e.key === "Escape") close(); if (kind === "img" && imgs.length > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { k = (k + (e.key === "ArrowRight" ? 1 : imgs.length - 1)) % imgs.length; show(); } };
    box.addEventListener("click", (e) => { if (e.target === box || e.target.closest(".pr-zx")) close(); });
    addEventListener("keydown", key);
    document.body.append(box);
  }
  const redraw = () => { const el = body.querySelector("#prCards"); if (el) el.innerHTML = details.map(card).join(""); };

  body.addEventListener("click", (e) => {
    const t = e.target;
    const z = t.closest("[data-zoom]");
    if (z) { zoom(z.dataset.zoom, +z.dataset.i, +(z.dataset.k || 0)); return; }
    const tg = t.closest("[data-tg]");
    if (tg && !t.closest("a")) { const i = +tg.dataset.tg; open.has(i) ? open.delete(i) : open.add(i); redraw(); return; }
    if (t.closest("#prOpenAll")) { details.forEach((_, i) => open.add(i)); redraw(); return; }
    if (t.closest("#prCloseAll")) { open.clear(); redraw(); return; }
    const g = t.closest("[data-file]");
    if (g) busy(g, async () => { try { save(await cachedFile(store.be, g.dataset.file, g.dataset.name), g.dataset.name); } catch (err) { toast(err.message, "err"); } });
  });
  body.addEventListener("change", (e) => { if (e.target.id === "prDay") load(e.target.value); });
  await load();
  return { cleanup: () => { for (const u of urls) URL.revokeObjectURL(u); } };
}
