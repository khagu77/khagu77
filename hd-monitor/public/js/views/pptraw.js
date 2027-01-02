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
  for (const src of ["/js/daily/zip.js", "/js/daily/pptread.js", "/js/daily/imageproc.js", "/js/daily/layout.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { toolsReady = null; no(new Error("PPT 읽기 도구를 불러오지 못했어요")); }; document.head.append(sc); });
  return { Zip: window.Zip, PptRead: window.PptRead, ImageProc: window.ImageProc, Layout: window.Layout };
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
// 확장 ppt/app.js processCaptures 그대로 (제목은 줄 간격 그대로 · 길게 나눠 찍은 본문은 이어 붙임 · 영상은 테두리 잘라냄)
async function processCaptures(IP, cap) {
  const v = { header: null, body: null, comments: [], images: [] };
  const dpr = cap.dpr;
  if (cap.header) v.header = IP.compactText(await IP.toBitmap(cap.header), dpr, { collapse: false });
  if (cap.body) {
    let bodyBlob = cap.body;
    if (Array.isArray(cap.body)) {
      const parts = [];
      for (const b of cap.body) if (b) parts.push(await IP.toBitmap(b));
      const W = Math.max(...parts.map((p) => p.width)), H = parts.reduce((s, p) => s + p.height, 0);
      const c = new OffscreenCanvas(W, H); const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
      let y = 0; for (const p of parts) { g.drawImage(p, 0, y); y += p.height; }
      bodyBlob = await c.convertToBlob({ type: "image/png" });
    }
    v.body = IP.compactText(await IP.toBitmap(bodyBlob), dpr);
  }
  for (const b of cap.comments || []) v.comments.push(b ? IP.compactText(await IP.toBitmap(b), dpr) : null);
  for (const [i, b] of (cap.images || []).entries()) {
    if (!b) { v.images.push(null); continue; }
    const im = IP.photo(await IP.toBitmap(b), dpr, !!(cap.imagesOriginal || [])[i]);
    v.images.push(cap.info && cap.info.images && cap.info.images[i] && cap.info.images[i].video ? IP.trimBorders(im) : im);
  }
  for (const x of [v.header, v.body, ...v.comments, ...v.images]) if (x) x.url = await IP.previewUrl(x.canvas);
  return v;
}

export async function render(root, store) {
  root.innerHTML = `<div id="prBody"><div class="card"><p class="hint">보관된 PPT 를 읽는 중…</p></div></div>`;
  const body = root.querySelector("#prBody");
  let idx = null, days = [], day = null, details = [], files = null, urls = [], err = "", tools = null;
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
            x.sel = p.sel ? { header: p.sel.header !== false, body: p.sel.body !== false, comments: new Set(p.sel.comments || []), images: new Set(p.sel.images || []) } : { header: true, body: true, comments: new Set(), images: new Set() };
          } catch (e) { console.warn("캡처 읽기 실패", e); }
        }
      } catch { err = "PPT 를 읽지 못했어요 (받기로 열어 보세요)"; }
      drawHead(false);
      requestAnimationFrame(() => paint(body));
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
      <div class="pr-bar"><h3>PPT 미리보기 <span class="sub">${loading ? "읽는 중…" : `${details.length}장${details.some((x) => x.vis) ? ` · 캡처 골라 보기 가능: ${details.filter((x) => x.vis).map((x) => `No.${x.no}`).join(", ")}` : " · 캡처 보관 없음"}`}</span></h3><span class="hint">글마다 카드 한 장 = 슬라이드 한 장</span>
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
  // 확장 selectedVisuals 그대로
  const selectedVisuals = (x) => {
    const v = x.vis;
    const ci = (x.info.comments || []).map((c, n) => [c.index, n]).filter(([c]) => x.sel.comments.has(c)).map(([, n]) => n);
    return { header: x.sel.header ? v.header : null, body: x.sel.body ? v.body : null, comments: ci.map((n) => v.comments[n]).filter(Boolean), images: [...x.sel.images].sort((a, b) => a - b).map((n) => v.images[n]).filter(Boolean) };
  };
  // 확장 pictures() 와 같은 자리·크기·자르기 (배운 자르기 LayoutPrefs.crop 포함)
  function placements(x) {
    const { placements: pl } = tools.Layout.layout(selectedVisuals(x));
    return pl.map((p) => {
      let sy = 0, sh = p.item.canvas.height, sw = p.item.canvas.width, sx = 0, px = p.x, py = p.y, w = p.w, h = p.h;
      if (p.region) { sy = p.region.y0; sh = p.region.y1 - p.region.y0; sw = p.region.w; h = (p.w * sh) / sw; }
      else if (p.crop && p.crop < 1) { sh = Math.floor(sh * p.crop); h = (p.w * sh) / sw; }
      const cr = ((window.LayoutPrefs || {}).crop || {})[p.kind];
      if (cr && (p.kind === "header" || p.kind === "image") && cr.l + cr.r < 0.6 && cr.t + cr.b < 0.6) {
        const nsx = sx + sw * cr.l, nsy = sy + sh * cr.t, nsw = sw * (1 - cr.l - cr.r), nsh = sh * (1 - cr.t - cr.b);
        if (nsw > 10 && nsh > 10) { px += w * cr.l; py += h * cr.t; w *= 1 - cr.l - cr.r; h *= 1 - cr.t - cr.b; sx = nsx; sy = nsy; sw = nsw; sh = nsh; }
      }
      return { kind: p.kind, src: p.item.canvas, sx, sy, sw, sh, x: px, y: py, w, h };
    });
  }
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
  // 글꼴: PPT 글꼴 이름 그대로 먼저 (PC 에 깔려 있으면 PPT 와 같게) · 없으면 비슷한 글꼴
  const FONT_ALIAS = { "현대산스 Text": "'현대산스 Text','Hyundai Sans Text','HyundaiSansText'", "현대산스 Head": "'현대산스 Head','Hyundai Sans Head'", "현대하모니 M": "'현대하모니 M','Hyundai Harmony M','HyundaiHarmonyM'", "현대하모니 L": "'현대하모니 L','Hyundai Harmony L'", "현대하모니 B": "'현대하모니 B','Hyundai Harmony B'" };
  const fam = (fs) => [...(fs || []).map((f) => FONT_ALIAS[f] || `'${f.replace(/'/g, "")}'`), "Pretendard", "'Malgun Gothic'", "sans-serif"].join(",");
  function slideHtml(v, x) {
    if (!v) return "";
    const edit = x && x.vis && tools;
    if (edit) x.pl = placements(x);
    const i = x ? details.indexOf(x) : -1;
    // 모든 크기는 슬라이드 폭 기준 비율 (cqw) → 작은 미리보기·크게 보기 모두 같은 모양
    const U = (n) => `${((n / v.W) * 100).toFixed(4)}cqw`;
    const pt = (n) => `${(((n == null || isNaN(n) ? 18 : n) * 12700) / v.W * 100).toFixed(4)}cqw`;
    // 굵기: 이 양식은 b 대신 글꼴로 굵기를 냄 (현대하모니 M = 중간 굵기 · Modern H Bold = 굵게) → 글꼴이 없는 PC 에서도 같은 굵기로
    const weight = (r) => (r.b ? 800 : /Bold/i.test(r.sym || "") || (r.font || []).some((f) => /Bold|\bB$|Head(?! Medium)/i.test(f)) ? 700 : /Medium/i.test(r.sym || "") || (r.font || []).some((f) => /하모니 M|Medium|\bM$/i.test(f)) ? 600 : 400);
    const runH = (r) => r.br ? "<br>" : `<span style="font-size:${pt(r.sz || 18)};font-family:${fam(r.font)};font-weight:${weight(r)};${r.i ? "font-style:italic;" : ""}${r.u ? "text-decoration:underline;" : ""}${r.spc ? `letter-spacing:${pt(r.spc)};` : ""}${r.color ? `color:${r.color};` : ""}">${esc(r.t)}</span>`;
    const para = (p) => { const r0 = p.runs.find((r) => !r.br) || {};
      const bu = p.bullet ? `<span style="position:absolute;left:${U(Math.max(0, (p.marL || 0) + (p.indent || 0)))};font-size:${pt(r0.sz || p.endSz)};font-family:${fam(r0.font)};font-weight:${weight(r0)};">${esc(p.bullet)}</span>` : "";
      const sz0 = r0.sz || p.endSz || 18;
      const lh = p.lnSpc ? (p.lnSpc.pt ? `line-height:${pt(p.lnSpc.pt)};` : `line-height:${(1.2 * p.lnSpc.pct).toFixed(3)};`) : "";
      const mt = p.spcBef && (p.spcBef.pt || p.spcBef.pct) ? `margin-top:${p.spcBef.pt != null ? pt(p.spcBef.pt) : pt(sz0 * p.spcBef.pct * 1.2)};` : "";
      return `<div style="position:relative;font-size:${pt(sz0)};${lh || "line-height:1.2;"}${mt}padding-left:${U(p.marL || 0)};text-align:${p.algn === "ctr" ? "center" : p.algn === "r" ? "right" : p.algn === "just" ? "justify" : "left"};${p.runs.length ? "" : `font-size:${pt(p.endSz)};`}">${bu}${p.runs.map(runH).join("") || "&nbsp;"}</div>`; };
    const txt = (o) => `<div class="sl-in" style="padding:${U(o.body.t)} ${U(o.body.r)} ${U(o.body.b)} ${U(o.body.l)};justify-content:${o.body.anchor === "ctr" ? "center" : o.body.anchor === "b" ? "flex-end" : "flex-start"}">${o.paras.map(para).join("")}</div>`;
    const pos = (o) => `left:${U(o.x)};top:${U(o.y)};width:${U(o.w)};height:${U(o.h)}`;
    const bd = (l) => (l ? `${Math.max(0.5, (l.w / 12700) * 0.75).toFixed(2)}px solid ${l.color}` : "none");
    const picH = (p) => { const cw = 1 - p.crop.l - p.crop.r || 1, ch = 1 - p.crop.t - p.crop.b || 1;
      return `<div class="sl-p" style="${pos(p)}"><img src="${p.url}" alt="" style="width:${(100 / cw).toFixed(3)}%;height:${(100 / ch).toFixed(3)}%;left:${((-p.crop.l / cw) * 100).toFixed(3)}%;top:${((-p.crop.t / ch) * 100).toFixed(3)}%"></div>`; };
    let out = "";
    for (const o of v.items) {
      // 차종 값은 가운데 (담당자 지정 2027-01-02)
      if (o.t === "cell" && o.label === "차종") for (const q of o.paras) q.algn = "ctr";
      if (o.t === "cell") out += `<div class="sl-c" style="${pos(o)};${o.fill ? `background:${o.fill};` : ""}border-left:${bd(o.bd.l)};border-right:${bd(o.bd.r)};border-top:${bd(o.bd.t)};border-bottom:${bd(o.bd.b)}">${txt(o)}</div>`;
      else if (o.t === "text") out += `<div class="sl-t" style="${pos(o)};${o.fill ? `background:${o.fill};` : ""}${o.line ? `border:${bd(o.line)};` : ""}">${txt(o)}</div>`;
      else if (o.t === "line") out += `<div class="sl-l" style="left:${U(o.x)};top:${U(o.y)};width:${U(Math.max(o.w, 1))};height:${U(Math.max(o.h, 1))};${o.h <= o.w ? `border-top:${bd(o)}` : `border-left:${bd(o)}`}"></div>`;
      else if (o.t === "pic" && (o.master || !edit)) out += picH(o);
    }
    if (edit) out += x.pl.map((p, k) => `<div class="sl-p" style="${pos(p)}"><canvas data-pl="${i}:${k}" style="width:100%;height:100%;display:block"></canvas></div>`).join("");
    return `<div class="sl" style="aspect-ratio:${v.W}/${v.H}">${out}</div>`;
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
    if (tg && !t.closest("a")) { const i = +tg.dataset.tg; open.has(i) ? open.delete(i) : open.add(i); redraw(); return; }
    if (t.closest("#prOpenAll")) { details.forEach((_, i) => open.add(i)); redraw(); return; }
    if (t.closest("#prCloseAll")) { open.clear(); redraw(); return; }
    const g = t.closest("[data-file]");
    if (g) busy(g, async () => { try { save(await cachedFile(store.be, g.dataset.file, g.dataset.name), g.dataset.name); } catch (err) { toast(err.message, "err"); } });
  });
  body.addEventListener("change", (e) => {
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
  return { cleanup: () => { for (const u of urls) URL.revokeObjectURL(u); } };
}
