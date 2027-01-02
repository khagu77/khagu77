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
      out.push({ name: nv ? nv.getAttribute("name") || "" : "", x, y, w, h, crop: { l: c("l"), t: c("t"), r: c("r"), b: c("b") } });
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

  global.PptRead = { read, slideImages };
})(window);
