// 완성된 보고서 PPT 읽기: 담당자가 고친 PPT 에서 상세 슬라이드·2페이지 요약표의 값을 꺼낸다 (자동 학습용)
// 상세 슬라이드 표: (0,1) 차종 (0,3) 제원 (0,5) 유형(주의/경고/심각 중 색칠된 것이 불만 구분) (0,7) 경과
//                  (1,1) 매체 (1,3) 게시글 위치 (3,1) 본문 요약 + 댓글 반응, 제목 상자 "■ …", "No.N"
// 2페이지 요약표 행: No / 차종 / 유형 / 내용 요약 / 댓글수 / 신규·중복 / 입고·운행지역 / 집중관리고객
(function (global) {
  const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
  const LEVEL_BY_COLOR = { "00B050": "주의", "0563C1": "경고", C00000: "심각" };
  const dec = new TextDecoder();

  const all = (n, ns, name) => [...n.getElementsByTagNameNS(ns, name)];
  const kids = (n, ns, name) => [...n.childNodes].filter((c) => c.namespaceURI === ns && c.localName === name);
  const paraText = (p) => all(p, A, "t").map((t) => t.textContent).join("");
  const cellParas = (tc) => all(tc, A, "p").map(paraText).map((s) => s.trim());
  const cellText = (tc) => cellParas(tc).filter(Boolean).join(" ").trim();

  function levelOf(tc) {
    for (const r of all(tc, A, "r")) {
      const t = all(r, A, "t").map((x) => x.textContent).join("").trim();
      const clr = all(r, A, "srgbClr")[0];
      if (clr && /^(주의|경고|심각)$/.test(t)) return t;
      if (clr && LEVEL_BY_COLOR[clr.getAttribute("val")] && /주의|경고|심각/.test(t)) return t.match(/주의|경고|심각/)[0];
    }
    return "";
  }

  // 슬라이드의 그림: { name, x, y, w, h (슬라이드 기준 EMU, 그룹을 옮기거나 크기 바꾼 것 반영), crop: {l,t,r,b} (0~1) }
  // (담당자 요청 2026-12-30: 수정한 PPT 의 이미지 트림·위치 조정도 학습)
  function readPics(doc) {
    const num = (el, a) => Number(el && el.getAttribute(a)) || 0;
    const xfOf = (el) => {
      const spPr = kids(el, P, el.localName === "grpSp" ? "grpSpPr" : "spPr")[0];
      const xf = spPr && kids(spPr, A, "xfrm")[0];
      if (!xf) return null;
      const off = kids(xf, A, "off")[0], ext = kids(xf, A, "ext")[0], chOff = kids(xf, A, "chOff")[0], chExt = kids(xf, A, "chExt")[0];
      return { x: num(off, "x"), y: num(off, "y"), w: num(ext, "cx"), h: num(ext, "cy"), cx: num(chOff, "x"), cy: num(chOff, "y"), cw: num(chExt, "cx"), ch: num(chExt, "cy") };
    };
    const out = [];
    for (const pic of all(doc, P, "pic")) {
      const nv = all(pic, P, "cNvPr")[0];
      const f = xfOf(pic);
      if (!f) continue;
      let { x, y, w, h } = f;
      // 바깥 그룹으로 올라가며 그룹 좌표 → 슬라이드 좌표
      for (let g = pic.parentNode; g && g.localName === "grpSp"; g = g.parentNode) {
        const t = xfOf(g);
        if (!t || !t.cw || !t.ch) continue;
        const sx = t.w / t.cw, sy = t.h / t.ch;
        x = t.x + (x - t.cx) * sx;
        y = t.y + (y - t.cy) * sy;
        w *= sx;
        h *= sy;
      }
      const sr = all(pic, A, "srcRect")[0];
      const c = (a) => (sr ? num(sr, a) / 100000 : 0);
      const blip = all(pic, A, "blip")[0]; // 웹 사본: 그림 파일을 찾으려고 연결 id 도 둠
      out.push({ name: nv ? nv.getAttribute("name") || "" : "", x, y, w, h, crop: { l: c("l"), t: c("t"), r: c("r"), b: c("b") }, embed: blip ? blip.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") || "" : "" });
    }
    return out;
  }

  async function read(bytes) {
    const files = await Zip.read(bytes);
    const names = [...files.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
    const details = [];
    const summary = new Map();
    let maxNo = 0; // 2페이지 요약표의 칸 수 (나눠 쓴 PPT 는 상세 슬라이드가 이보다 적음)
    for (const n of names) {
      const doc = new DOMParser().parseFromString(dec.decode(files.get(n)), "application/xml");
      const tbls = all(doc, A, "tbl");
      const shapes = all(doc, P, "sp").map((sp) => all(sp, A, "p").map(paraText).join("").trim());
      const title = shapes.find((t) => t.startsWith("■"));
      const noText = shapes.find((t) => /^No\.\s*\d+$/i.test(t));
      if (title && tbls.length) {
        const rows = kids(tbls[0], A, "tr").map((tr) => kids(tr, A, "tc"));
        const c = (r, k) => (rows[r] && rows[r][k]) || null;
        const urlCell = c(1, 3) ? cellText(c(1, 3)) : "";
        const kindCell = c(0, 5) ? cellText(c(0, 5)) : "";
        const bodyParas = c(3, 1) ? cellParas(c(3, 1)).filter(Boolean) : [];
        const reactLine = bodyParas.find((s) => /^댓글 반응/.test(s)) || "";
        details.push({
          slide: n, // 웹 사본: 캡처 그림을 꺼내 보이려고 슬라이드 파일 이름도 둠
          pics: readPics(doc),
          no: noText ? +noText.replace(/\D/g, "") : null,
          title: title.replace(/^■\s*/, ""),
          code: c(0, 1) ? cellText(c(0, 1)) : "",
          spec: c(0, 3) ? cellText(c(0, 3)) : "",
          kind: (kindCell.match(/^(품질|응대|결품|제도)/) || [])[1] || "",
          level: c(0, 5) ? levelOf(c(0, 5)) : "",
          progress: c(0, 7) ? cellText(c(0, 7)) : "",
          views: c(2, 5) ? cellText(c(2, 5)) : "",
          commentCount: c(2, 6) ? cellText(c(2, 6)) : "",
          cafe: c(1, 1) ? cellText(c(1, 1)).replace(/^동호회\s*/, "") : "",
          url: (urlCell.match(/https?:\/\/\S+/) || [""])[0],
          body: bodyParas.filter((s) => !/^댓글 반응/.test(s)).join(" "),
          reaction: reactLine === "댓글 반응 없음" ? "" : reactLine.replace(/^댓글 반응\s*:\s*/, ""),
        });
      } else if (tbls.length) {
        // 2페이지 요약표 (머리글에 '내용 요약'이 있는 표)
        const rows = kids(tbls[0], A, "tr").map((tr) => kids(tr, A, "tc").map(cellText));
        if (!rows.length || !rows[0].some((h) => /내용\s*요약/.test(h))) continue;
        for (const r of rows.slice(1)) {
          const no = +String(r[0] || "").replace(/\D/g, "");
          if (no) maxNo = Math.max(maxNo, no);
          if (!no || !r[3]) continue;
          summary.set(no, { code: r[1], kind: r[2], short: r[3], duplicate: r[5], region: r[6], focus: r[7] });
        }
      }
    }
    for (const d of details) Object.assign(d, summary.get(d.no) ? { short: summary.get(d.no).short, duplicate: summary.get(d.no).duplicate, region: summary.get(d.no).region, focus: summary.get(d.no).focus } : {});
    details.maxNo = maxNo;
    details.partial = maxNo > 0 && details.filter((d) => d.no).length < maxNo;
    return details;
  }

  // 웹 사본: 슬라이드에 든 그림(캡처)들 → [{name, bytes, type}] (위→아래, 왼→오른 순)
  async function slideImages(files, slide) {
    const relsPath = slide.replace(/slides\/(slide\d+\.xml)$/, "slides/_rels/$1.rels");
    if (!files.has(relsPath)) return [];
    const rels = new DOMParser().parseFromString(dec.decode(files.get(relsPath)), "application/xml");
    const byId = new Map([...rels.getElementsByTagName("Relationship")].map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
    const doc = new DOMParser().parseFromString(dec.decode(files.get(slide)), "application/xml");
    const out = [];
    for (const pic of all(doc, P, "pic")) {
      const blip = all(pic, A, "blip")[0];
      const id = blip && blip.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed");
      const t = id && byId.get(id);
      if (!t) continue;
      const path = t.startsWith("/") ? t.slice(1) : `ppt/${t.replace(/^\.\.\//, "")}`;
      const bytes = files.get(path);
      if (!bytes) continue;
      const nv = all(pic, P, "cNvPr")[0];
      const off = all(pic, A, "off")[0];
      out.push({ name: nv ? nv.getAttribute("name") || "" : "", bytes, type: /\.png$/i.test(path) ? "image/png" : /\.gif$/i.test(path) ? "image/gif" : "image/jpeg", y: off ? +off.getAttribute("y") : 0, x: off ? +off.getAttribute("x") : 0 });
    }
    return out.sort((a, b) => a.x - b.x || a.y - b.y);
  }

  // 웹 사본: 슬라이드를 화면에 그대로 그리려고 꺼냄 (담당자 요청 2027-01-02: 미리보기는 실제 PPT 에 앉혀지는 모양 그대로 — 자리·크기·글꼴·굵기·자간·셀 색·선)
  //  마스터·레이아웃의 로고·선도 함께 · 테마 색(accent5 75% 등)을 실제 색으로
  //  { W, H, items: [{t:"text"|"pic"|"line"|"cell", x,y,w,h, ...}] } (그리는 순서대로)
  const RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const xml = (files, path) => (files.has(path) ? new DOMParser().parseFromString(dec.decode(files.get(path)), "application/xml") : null);
  const relsOf = (files, path) => {
    const rp = path.replace(/([^/]+)$/, "_rels/$1.rels");
    const m = new Map();
    const d = xml(files, rp);
    if (d) for (const r of d.getElementsByTagName("Relationship")) m.set(r.getAttribute("Id"), { target: r.getAttribute("Target"), type: r.getAttribute("Type") || "" });
    return m;
  };
  const resolve = (base, t) => { if (t.startsWith("/")) return t.slice(1); const parts = base.split("/"); parts.pop(); for (const seg of t.split("/")) { if (seg === "..") parts.pop(); else if (seg !== ".") parts.push(seg); } return parts.join("/"); };
  function hsl(hex) { const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
  function rgb(h, s, l) { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; let r, g, b; if (!s) r = g = b = l; else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); } return [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join(""); }
  function colorOf(el, theme) {
    if (!el) return "";
    const c = [...el.children].find((k) => /^(srgbClr|schemeClr|sysClr|prstClr)$/.test(k.localName));
    if (!c) return "";
    let hex = "";
    if (c.localName === "srgbClr") hex = c.getAttribute("val");
    else if (c.localName === "sysClr") hex = c.getAttribute("lastClr") || "000000";
    else if (c.localName === "prstClr") hex = { black: "000000", white: "FFFFFF", red: "FF0000" }[c.getAttribute("val")] || "000000";
    else { const map = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" }; const v = c.getAttribute("val"); hex = theme[map[v] || v] || "000000"; }
    let [h, s, l] = hsl(hex);
    for (const m of c.children) {
      const v = Number(m.getAttribute("val")) / 100000;
      if (m.localName === "lumMod") l *= v; else if (m.localName === "lumOff") l += v;
      else if (m.localName === "tint") l = l + (1 - l) * (1 - v); else if (m.localName === "shade") l *= v;
    }
    return `#${rgb(h, s, Math.min(1, Math.max(0, l)))}`;
  }
  async function slideView(files, slide) {
    let W = 9906000, H = 6858000;
    const pres = xml(files, "ppt/presentation.xml");
    if (pres) { const sz = all(pres, P, "sldSz")[0]; if (sz) { W = +sz.getAttribute("cx") || W; H = +sz.getAttribute("cy") || H; } }
    // 슬라이드 → 레이아웃 → 마스터 → 테마
    const chain = [slide];
    let rel = relsOf(files, slide);
    const lay = [...rel.values()].find((r) => /slideLayout$/.test(r.type));
    let master = null;
    if (lay) { const lp = resolve(slide, lay.target); chain.unshift(lp); const mr = [...relsOf(files, lp).values()].find((r) => /slideMaster$/.test(r.type)); if (mr) { master = resolve(lp, mr.target); chain.unshift(master); } }
    const theme = {};
    const tr = master && [...relsOf(files, master).values()].find((r) => /theme$/.test(r.type));
    const td = tr ? xml(files, resolve(master, tr.target)) : xml(files, "ppt/theme/theme1.xml");
    if (td) { const cs = all(td, A, "clrScheme")[0]; if (cs) for (const k of cs.children) { const c = k.children[0]; if (c) theme[k.localName] = c.getAttribute("val") === "windowText" || c.getAttribute("val") === "window" ? c.getAttribute("lastClr") : c.getAttribute("val"); } }
    const fontOf = (rp) => { const la = rp && kids(rp, A, "latin")[0], ea = rp && kids(rp, A, "ea")[0], sy = rp && kids(rp, A, "sym")[0], cs = rp && kids(rp, A, "cs")[0]; const out = [ea && ea.getAttribute("typeface"), la && la.getAttribute("typeface")].filter((f) => f && !f.startsWith("+")); out.sym = [sy && sy.getAttribute("typeface"), cs && cs.getAttribute("typeface")].filter(Boolean).join(" "); return out; };
    const num = (el, a, d = 0) => (el && el.hasAttribute(a) ? Number(el.getAttribute(a)) : d);
    const box = (xf) => { const off = xf && kids(xf, A, "off")[0], ext = xf && kids(xf, A, "ext")[0]; return { x: num(off, "x"), y: num(off, "y"), w: num(ext, "cx"), h: num(ext, "cy") }; };
    const fillOf = (pr) => { if (!pr) return ""; const f = kids(pr, A, "solidFill")[0]; return f ? colorOf(f, theme) : ""; };
    const lineOf = (ln) => { if (!ln || kids(ln, A, "noFill")[0]) return null; const f = kids(ln, A, "solidFill")[0]; return f ? { color: colorOf(f, theme), w: num(ln, "w", 12700) } : null; };
    const paras = (tb, defSz) => all(tb, A, "p").map((p) => {
      const pPr = kids(p, A, "pPr")[0];
      const runs = [];
      for (const r of p.children) {
        if (r.localName === "br") { runs.push({ br: true }); continue; }
        if (r.localName !== "r" && r.localName !== "fld") continue;
        const rp = kids(r, A, "rPr")[0];
        const f = rp && kids(rp, A, "solidFill")[0];
        const link = rp && kids(rp, A, "hlinkClick")[0];
        runs.push({ link: !!link, t: all(r, A, "t").map((t) => t.textContent).join(""), b: rp ? rp.getAttribute("b") === "1" : false, i: rp ? rp.getAttribute("i") === "1" : false, u: rp ? (rp.getAttribute("u") || "none") !== "none" : false, sz: rp && rp.hasAttribute("sz") ? num(rp, "sz") / 100 : defSz, spc: rp ? num(rp, "spc") / 100 : 0, color: f ? colorOf(f, theme) : link ? `#${theme.hlink || "0563C1"}` : "", font: fontOf(rp), sym: fontOf(rp).sym });
        if (link) runs[runs.length - 1].u = true;
      }
      const end = kids(p, A, "endParaRPr")[0];
      // 글머리표 (buChar) · 들여쓰기 (marL · indent)
      const bu = pPr && kids(pPr, A, "buChar")[0];
      const ls = pPr && kids(pPr, A, "lnSpc")[0], sb = pPr && kids(pPr, A, "spcBef")[0];
      const sp = (el) => { if (!el) return null; const a = kids(el, A, "spcPts")[0], b = kids(el, A, "spcPct")[0]; return a ? { pt: num(a, "val") / 100 } : b ? { pct: num(b, "val") / 100000 } : null; };
      return { lnSpc: sp(ls), spcBef: sp(sb), bullet: bu ? bu.getAttribute("char") || "•" : "", marL: num(pPr, "marL"), indent: num(pPr, "indent"), algn: pPr ? pPr.getAttribute("algn") || "" : "", runs, endSz: end && end.hasAttribute("sz") ? num(end, "sz") / 100 : defSz };
    });
    const bodyOf = (tb) => { const bp = tb && kids(tb, A, "bodyPr")[0]; return { anchor: bp ? bp.getAttribute("anchor") || "t" : "t", l: num(bp, "lIns", 91440), r: num(bp, "rIns", 91440), t: num(bp, "tIns", 45720), b: num(bp, "bIns", 45720) }; };
    const items = [];
    for (const path of chain) {
      const doc = xml(files, path);
      if (!doc) continue;
      const rels = relsOf(files, path);
      const isSlide = path === slide;
      const tree = all(doc, P, "spTree")[0];
      if (!tree) continue;
      // 그룹: 안쪽 좌표(chOff·chExt)를 그룹 자리(off·ext)로 옮김
      const walk = (node, tf = (b) => b) => {
        const push0 = items.push.bind(items);
        const pushT = (o) => push0({ ...o, ...tf(o) });
        for (const el of node.children) {
          const ln = el.localName;
          const items_push = pushT;
          if (ln === "grpSp") {
            const gp = kids(el, P, "grpSpPr")[0];
            const xf = gp && kids(gp, A, "xfrm")[0];
            const o = xf && kids(xf, A, "off")[0], e = xf && kids(xf, A, "ext")[0], co = xf && kids(xf, A, "chOff")[0], ce = xf && kids(xf, A, "chExt")[0];
            if (!xf) { walk(el, tf); continue; }
            const sx = num(ce, "cx") ? num(e, "cx") / num(ce, "cx") : 1, sy = num(ce, "cy") ? num(e, "cy") / num(ce, "cy") : 1;
            const inner = (b) => ({ x: num(o, "x") + (b.x - num(co, "x")) * sx, y: num(o, "y") + (b.y - num(co, "y")) * sy, w: b.w * sx, h: b.h * sy });
            walk(el, (b) => tf(inner(b)));
            continue;
          }
          if (ln === "sp" || ln === "cxnSp") {
            if (!isSlide && all(el, P, "ph").length) continue; // 마스터·레이아웃의 빈 자리표시자는 안 보임
            const spPr = kids(el, P, "spPr")[0];
            const xf = spPr && kids(spPr, A, "xfrm")[0];
            if (!xf) continue;
            const b = box(xf);
            const geom = spPr && kids(spPr, A, "prstGeom")[0];
            const line = lineOf(spPr && kids(spPr, A, "ln")[0]);
            if (ln === "cxnSp" || (geom && /line/i.test(geom.getAttribute("prst") || ""))) { if (line) items_push({ t: "line", ...b, ...line }); continue; }
            const tb = kids(el, P, "txBody")[0];
            items_push({ t: "text", ...b, fill: fillOf(spPr), line, paras: tb ? paras(tb, 18) : [], body: bodyOf(tb) });
            continue;
          }
          if (ln === "pic") {
            const blip = all(el, A, "blip")[0];
            const r = blip && rels.get(blip.getAttributeNS(RNS, "embed"));
            const spPr = kids(el, P, "spPr")[0];
            const xf = spPr && kids(spPr, A, "xfrm")[0];
            if (!r || !xf) continue;
            const fp = resolve(path, r.target);
            const bytes = files.get(fp);
            if (!bytes) continue;
            const src = all(el, A, "srcRect")[0];
            const c = (k) => num(src, k) / 100000;
            const nv = all(el, P, "cNvPr")[0];
            items_push({ t: "pic", ...box(xf), crop: { l: c("l"), t: c("t"), r: c("r"), b: c("b") }, bytes, type: /\.png$/i.test(fp) ? "image/png" : /\.svg$/i.test(fp) ? "image/svg+xml" : "image/jpeg", name: nv ? nv.getAttribute("name") || "" : "", master: !isSlide });
            continue;
          }
          if (ln === "graphicFrame") {
            const tbl = all(el, A, "tbl")[0];
            if (!tbl) continue;
            const b = box(kids(el, P, "xfrm")[0]);
            const cols = all(tbl, A, "gridCol").map((g) => num(g, "w"));
            const trs = kids(tbl, A, "tr");
            const rowsH = trs.map((r) => num(r, "h"));
            // 칸마다 제자리·제크기 (합친 칸 포함)
            const cx = cols.reduce((a, w) => (a.push(a[a.length - 1] + w), a), [0]);
            const ry = rowsH.reduce((a, h) => (a.push(a[a.length - 1] + h), a), [0]);
            trs.forEach((tr, ri) => kids(tr, A, "tc").forEach((tc, ci) => {
              if (tc.getAttribute("hMerge") === "1" || tc.getAttribute("vMerge") === "1") return;
              const gs = num(tc, "gridSpan", 1), rs = num(tc, "rowSpan", 1);
              const pr = kids(tc, A, "tcPr")[0];
              const bd = {};
              for (const [k, n] of [["l", "lnL"], ["r", "lnR"], ["t", "lnT"], ["b", "lnB"]]) bd[k] = lineOf(pr && kids(pr, A, n)[0]);
              items_push({ t: "cell", ri, ci, label: ci > 0 ? all(kids(tr, A, "tc")[ci - 1], A, "t").map((t) => t.textContent).join("").replace(/\s+/g, "") : "", x: b.x + cx[ci], y: b.y + ry[ri], w: cx[Math.min(cols.length, ci + gs)] - cx[ci], h: ry[Math.min(trs.length, ri + rs)] - ry[ri], fill: fillOf(pr), bd, paras: paras(tc, 18), body: { anchor: pr ? pr.getAttribute("anchor") || "t" : "t", l: num(pr, "marL", 91440), r: num(pr, "marR", 91440), t: num(pr, "marT", 45720), b: num(pr, "marB", 45720) } });
            }));
          }
        }
      };
      walk(tree);
    }
    // 예전 모양 호환: 슬라이드 그림만 따로
    const pics = items.filter((x) => x.t === "pic" && !x.master);
    return { W, H, items, pics, texts: [], tables: [] };
  }

  global.PptRead = { read, slideImages, slideView };
})(window);
