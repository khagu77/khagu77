// PPT·RAW 만들기 (확장 ppt/app.js 그대로 · 화면과 서버 점검이 같은 코드를 씀)
//  tools = { Zip, PptRead, ImageProc, Layout, Pptx, Raw, Excel } (브라우저 전역)
// 확장 ppt/app.js processCaptures 그대로 (제목은 줄 간격 그대로 · 길게 나눠 찍은 본문은 이어 붙임 · 영상은 테두리 잘라냄)
export async function processCaptures(IP, cap) {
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


// 확장 selectedVisuals 그대로
export const selectedVisuals = (x) => {
  const v = x.vis;
  const ci = (x.info.comments || []).map((c, n) => [c.index, n]).filter(([c]) => x.sel.comments.has(c)).map(([, n]) => n);
  return { header: x.sel.header ? v.header : null, body: x.sel.body ? v.body : null, comments: ci.map((n) => v.comments[n]).filter(Boolean), images: [...x.sel.images].sort((a, b) => a - b).map((n) => v.images[n]).filter(Boolean) };
};
// 확장 pictures() 와 같은 자리·크기·자르기 (배운 자르기 LayoutPrefs.crop 포함)
export function placementsOf(tools, x) {
  const { placements: pl } = tools.Layout.layout(selectedVisuals(x));
  return pl.map((p) => {
    let sy = 0, sh = p.item.canvas.height, sw = p.item.canvas.width, sx = 0, px = p.x, py = p.y, w = p.w, h = p.h;
    if (p.region) { sy = p.region.y0; sh = p.region.y1 - p.region.y0; sw = p.region.w; h = (p.w * sh) / sw; }
    else if (p.crop && p.crop < 1) { sh = Math.floor(sh * p.crop); h = (p.w * sh) / sw; }
    const cr = ((globalThis.LayoutPrefs || {}).crop || {})[p.kind];
    if (cr && (p.kind === "header" || p.kind === "image") && cr.l + cr.r < 0.6 && cr.t + cr.b < 0.6) {
      const nsx = sx + sw * cr.l, nsy = sy + sh * cr.t, nsw = sw * (1 - cr.l - cr.r), nsh = sh * (1 - cr.t - cr.b);
      if (nsw > 10 && nsh > 10) { px += w * cr.l; py += h * cr.t; w *= 1 - cr.l - cr.r; h *= 1 - cr.t - cr.b; sx = nsx; sy = nsy; sw = nsw; sh = nsh; }
    }
    return { kind: p.kind, src: p.item.canvas, sx, sy, sw, sh, x: px, y: py, w, h };
  });
}
// 확장 pictures() 그대로: 놓일 크기 기준 ppi 로 줄여 PNG(사진은 JPEG) · 본문은 최대 400ppi · 이름표 rpt-종류-번호
export async function picturesOf(tools, x, ppi) {
  const out = [], nth = {};
  for (const p of placementsOf(tools, x)) {
    const k = (nth[p.kind] = (nth[p.kind] ?? -1) + 1);
    const c = new OffscreenCanvas(Math.max(1, Math.round(p.sw)), Math.max(1, Math.round(p.sh)));
    c.getContext("2d").drawImage(p.src, p.sx, p.sy, p.sw, p.sh, 0, 0, c.width, c.height);
    const isPhoto = p.kind === "image";
    let pp = ppi;
    if (p.kind === "body") pp = Math.min(400, Math.max(pp, c.width / (p.w / tools.Layout.CM / 2.54)));
    const enc = await tools.ImageProc.encodeAtPpi(c, p.w / tools.Layout.CM, p.h / tools.Layout.CM, { ppi: pp, type: isPhoto ? "image/jpeg" : "image/png" });
    out.push({ blob: enc.blob, ext: isPhoto ? "jpeg" : "png", x: p.x, y: p.y, w: p.w, h: p.h, kind: p.kind, k, name: `그림 rpt-${p.kind}-${k}` });
  }
  return out;
}
// 확장 buildRawWork 그대로: RAW 에 그날 수집 엑셀의 모든 행 이어 붙이기 (게시일 빈 행은 가장 많은 게시일, 없으면 보고일 하루 전)
export async function buildRawFrom(tools, baseBytes, excelBytes, date) {
  const rows = await tools.Excel.readAllRows(excelBytes);
  const counts = {};
  for (const r of rows) { const k = tools.Raw.dateSerial(r.date); if (k) counts[k] = (counts[k] || 0) + 1; }
  const common = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const [y, m, d] = date.split("-").map(Number);
  const res = await tools.Raw.append(baseBytes, rows, { fallbackSerial: common ? Number(common) : tools.Raw.toSerial(y, m, d) - 1 });
  return { ...res, rows: rows.length };
}
