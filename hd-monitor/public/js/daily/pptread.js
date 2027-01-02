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

  // 웹 사본: 슬라이드를 화면에 그대로 그리려고 꺼냄 (담당자 요청 2027-01-02: 미리보기는 실제 PPT 에 앉혀지는 모양으로)
  //  { W, H, texts: [{x,y,w,h,paras:[{runs:[{t,b,sz,color}], algn}]}], tables: [{x,y,w,h,cols:[w], rows:[{h, cells:[{paras, fill, span, rowSpan, skip}]}]}], pics: [{x,y,w,h,crop,bytes,type}] }
  async function slideView(files, slide) {
    const pres = files.get("ppt/presentation.xml");
    let W = 9906000, H = 6858000;
    if (pres) { const d = new DOMParser().parseFromString(dec.decode(pres), "application/xml"); const sz = all(d, P, "sldSz")[0]; if (sz) { W = +sz.getAttribute("cx") || W; H = +sz.getAttribute("cy") || H; } }
    const doc = new DOMParser().parseFromString(dec.decode(files.get(slide)), "application/xml");
    const relsPath = slide.replace(/slides\/(slide\d+\.xml)$/, "slides/_rels/$1.rels");
    const byId = new Map();
    if (files.has(relsPath)) for (const r of new DOMParser().parseFromString(dec.decode(files.get(relsPath)), "application/xml").getElementsByTagName("Relationship")) byId.set(r.getAttribute("Id"), r.getAttribute("Target"));
    const num = (el, a) => Number(el && el.getAttribute(a)) || 0;
    const box = (xf) => { const off = xf && kids(xf, A, "off")[0], ext = xf && kids(xf, A, "ext")[0]; return { x: num(off, "x"), y: num(off, "y"), w: num(ext, "cx"), h: num(ext, "cy") }; };
    const color = (el) => { const c = el && all(el, A, "srgbClr")[0]; return c ? `#${c.getAttribute("val")}` : ""; };
    const paras = (el) => all(el, A, "p").map((p) => {
      const pPr = kids(p, A, "pPr")[0];
      return { algn: pPr ? pPr.getAttribute("algn") || "" : "", runs: kids(p, A, "r").map((r) => { const rp = kids(r, A, "rPr")[0]; const fill = rp && kids(rp, A, "solidFill")[0]; return { t: all(r, A, "t").map((t) => t.textContent).join(""), b: rp && rp.getAttribute("b") === "1", sz: rp ? num(rp, "sz") / 100 : 0, color: color(fill) }; }) };
    });
    const texts = [];
    for (const sp of all(doc, P, "sp")) {
      const spPr = kids(sp, P, "spPr")[0];
      const xf = spPr && kids(spPr, A, "xfrm")[0];
      const tb = kids(sp, P, "txBody")[0];
      if (!xf) continue;
      const fill = spPr && kids(spPr, A, "solidFill")[0];
      const ln = spPr && kids(spPr, A, "ln")[0];
      texts.push({ ...box(xf), paras: tb ? paras(tb) : [], fill: color(fill), line: ln ? color(kids(ln, A, "solidFill")[0]) : "" });
    }
    const tables = [];
    for (const gf of all(doc, P, "graphicFrame")) {
      const tbl = all(gf, A, "tbl")[0];
      if (!tbl) continue;
      const b = box(kids(gf, P, "xfrm")[0]);
      const cols = all(tbl, A, "gridCol").map((g) => num(g, "w"));
      const rows = kids(tbl, A, "tr").map((tr) => ({ h: num(tr, "h"), cells: kids(tr, A, "tc").map((tc) => { const pr = kids(tc, A, "tcPr")[0]; const f = pr && kids(pr, A, "solidFill")[0]; return { paras: paras(tc), fill: color(f), span: +tc.getAttribute("gridSpan") || 1, rowSpan: +tc.getAttribute("rowSpan") || 1, skip: tc.getAttribute("hMerge") === "1" || tc.getAttribute("vMerge") === "1" }; }) }));
      tables.push({ ...b, cols, rows });
    }
    const pics = [];
    for (const p of readPics(doc)) {
      const t = p.embed && byId.get(p.embed);
      if (!t) continue;
      const path = t.startsWith("/") ? t.slice(1) : `ppt/${t.replace(/^\.\.\//, "")}`;
      const bytes = files.get(path);
      if (bytes) pics.push({ ...p, bytes, type: /\.png$/i.test(path) ? "image/png" : "image/jpeg" });
    }
    return { W, H, texts, tables, pics };
  }

  global.PptRead = { read, slideImages, slideView };
})(window);
