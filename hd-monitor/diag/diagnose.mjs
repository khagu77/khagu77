// 웹 PPT·RAW 만들기를 실제 12/31 자료로 돌려 확장 파일과 비교 (읽기만 · 저장 없음 · 기록에는 내용 없이 같음/다름·칸 이름·수치만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
import { execSync } from "child_process"; import { createRequire } from "module"; import fs from "fs"; import path from "path";
execSync("npm i --no-save --prefix /tmp/pw playwright-core@1.49 >/dev/null 2>&1");
const { chromium } = createRequire("/tmp/pw/")("playwright-core");
const b = getStorage().bucket("linesquare--monitor-daily");
const kp = (k) => encodeURIComponent(k).replace(/%3A/gi, ":");
const get = async (n) => (await b.file(n).download())[0];
const J = async (n) => JSON.parse((await get(n)).toString());
const DATE = "2026-12-31";
const ppts = (await J("idb/dailyPpts.json")).filter((e) => e && e.date === DATE);
console.log(" R 12/31 PPT", ppts.map((e) => `${e.kind}${e.partial ? "(일부)" : ""} ${e.count}건`).join(" | "));
const pptFile = async (e) => get(`idb/${kp(`dailyPpt:${e.id}`)}`);
const raws = (await J("idb/rawHistory.json")).filter(Boolean);
const rawOf = async (h) => get(`idb/${kp(`rawFile:${h.id}`)}`);
const extRaw = raws.filter((h) => h.date === DATE).sort((a, c) => c.at - a.at)[0];
const baseRaw = raws.filter((h) => h.date < DATE).sort((a, c) => (a.date < c.date ? 1 : -1) || c.at - a.at)[0];
const lx = await J("idb/lastExcel.json");
console.log(" R RAW 확장", extRaw ? extRaw.date : "없음", "| 바탕", baseRaw ? baseRaw.date : "없음", "| 수집 엑셀 첨부", new Date(lx.at).toISOString());
const sysE = ppts.find((e) => e.kind === "system"), edE = ppts.find((e) => e.kind !== "system");
const files = {
  prog: (await get("idb/pptProgress.json")).toString("base64"), tpl: JSON.parse((await get("local/templateB64.json")).toString()),
  prefs: (await get("local/layoutPrefs.json").catch(() => Buffer.from("{}"))).toString(), ppi: (await get("local/ppi.json").catch(() => Buffer.from('"150"'))).toString(),
  sys: sysE ? (await pptFile(sysE)).toString("base64") : "", ed: edE ? (await pptFile(edE)).toString("base64") : "",
  extRaw: extRaw ? (await rawOf(extRaw)).toString("base64") : "", baseRaw: baseRaw ? (await rawOf(baseRaw)).toString("base64") : "",
  lx: lx.bytes && lx.bytes.$u8 ? lx.bytes.$u8 : "",
};
const PUB = path.resolve("../public");
const br = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const page = await br.newPage();
page.on("pageerror", (e) => console.log(" R 화면 오류", String(e.message).slice(0, 160), String(e.stack || "").split("\n")[1] || ""));
await page.route("http://w.local/**", (r) => { const u = new URL(r.request().url()); if (u.pathname === "/") return r.fulfill({ body: "<html><head><meta charset=\"utf-8\"></head><body></body></html>", contentType: "text/html; charset=utf-8" }); const p = path.join(PUB, u.pathname); r.fulfill({ body: fs.readFileSync(p), contentType: p.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/octet-stream" }); });
await page.exposeFunction("getF", (k) => files[k]);
await page.goto("http://w.local/");
const out = await page.evaluate(async () => {
  const u8 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  for (const s of ["zip.js", "pptread.js", "imageproc.js", "layout.js", "pptx.js", "raw.js", "excel.js"]) await new Promise((ok, no) => { const e = document.createElement("script"); e.src = `/js/daily/${s}`; e.onload = ok; e.onerror = no; document.head.append(e); });
  const B = await import("/js/daily/build.js");
  const tools = { Zip, PptRead, ImageProc, Layout, Pptx, Raw, Excel };
  window.LayoutPrefs = JSON.parse(await getF("prefs")) || {};
  const unpack = (v) => { if (Array.isArray(v)) return v.map(unpack); if (v && typeof v === "object") { if (typeof v.$blob === "string") return new Blob([u8(v.$blob)], { type: v.type || "image/png" }); if (typeof v.$u8 === "string") return u8(v.$u8); if (typeof v.$date === "number") return new Date(v.$date); const o = {}; for (const k of Object.keys(v)) o[k] = unpack(v[k]); return o; } return v; };
  const prog = unpack(JSON.parse(new TextDecoder().decode(u8(await getF("prog")))));
  const R = { at: prog.at, n: prog.items.length };
  const items = [];
  for (const p of prog.items) {
    if (!p || !p.ready || p.deleted || !p.no || !p.cap || !p.fields) continue;
    const x = { no: p.no, fields: p.fields, noReaction: !!p.noReaction, info: p.cap.info || p.info || {}, sel: { header: p.sel.header !== false, body: p.sel.body !== false, comments: new Set(p.sel.comments || []), images: new Set(p.sel.images || []) } };
    x.vis = await B.processCaptures(ImageProc, p.cap);
    items.push(x);
  }
  items.sort((a, c) => a.no - c.no);
  const ppi = Number(JSON.parse(await getF("ppi"))) || 150;
  const list = [];
  for (const x of items) list.push({ ...x.fields, no: x.no, noReaction: x.noReaction, pictures: await B.picturesOf(tools, x, ppi) });
  const minNo = Math.min(...items.map((x) => x.no));
  const web = await Pptx.build(u8(await getF("tpl")), { dateText: "2026.12.31", items: list, startNo: minNo, totalRows: Math.max(minNo + list.length - 1, list.length) });
  const fp = async (bytes) => (await PptRead.read(bytes)).filter((d) => d.no).map((d) => ({ no: d.no, t: { 제목: d.title, 차종: d.code, 제원: d.spec, 구분: d.kind, 단계: d.level, 경과: d.progress, 조회: d.views, 댓글수: d.commentCount, 본문요약: d.body, 댓글반응: d.reaction, 요약표: d.short, 중복: d.duplicate, 지역: d.region, 집중: d.focus }, pics: (d.pics || []).filter((q) => /rpt-/.test(q.name)).map((q) => ({ n: q.name.replace(/^그림 /, "").replace(/ \d+$/, ""), x: Math.round(q.x / 3600) / 100, y: Math.round(q.y / 3600) / 100, w: Math.round(q.w / 3600) / 100, h: Math.round(q.h / 3600) / 100 })) }));
  R.web = await fp(web); R.webSize = web.length;
  const sys = await getF("sys"); if (sys) R.sys = await fp(u8(sys));
  const ed = await getF("ed"); if (ed) R.ed = await fp(u8(ed));
  const lx = await getF("lx"), base = await getF("baseRaw"), ext = await getF("extRaw");
  if (lx && base) {
    const res = await B.buildRawFrom(tools, u8(base), u8(lx), "2026-12-31");
    R.rawSheets = res.sheets.map((s) => ({ n: s.count, from: s.from, to: s.to })); R.rawSkipped = res.skipped; R.rawRows = res.rows;
    const rows = async (bytes) => Raw.readRows(bytes, Raw.toSerial(2026, 12, 31) - 10);
    const a = await rows(res.bytes), c = ext ? await rows(u8(ext)) : [];
    const key = (r) => JSON.stringify(r);
    const sa = new Set(a.map(key)), sc = new Set(c.map(key));
    const ow = a.filter((r) => !sc.has(key(r))), oc = c.filter((r) => !sa.has(key(r)));
    R.raw = { web: a.length, ext: c.length, onlyWeb: ow.length, onlyExt: oc.length, cols: ow.slice(0, 5).map((r, i) => (oc[i] ? Object.keys(r).filter((k) => JSON.stringify(r[k]) !== JSON.stringify(oc[i][k])) : ["짝 없음"])) };
    R.sameBytesRaw = ext ? res.bytes.length === u8(ext).length : null;
  }
  return R;
});
console.log(" R 작성 기록", new Date(out.at).toISOString(), out.n, "건 · 웹 PPT", (out.webSize / 1048576).toFixed(2), "MB", out.web.length, "장");
const by = (l) => new Map((l || []).map((d) => [d.no, d]));
const S = by(out.sys), E = by(out.ed);
for (const w of out.web) {
  const td = (o) => (o ? Object.keys(w.t).filter((k) => String(w.t[k] ?? "") !== String(o.t[k] ?? "")).join(",") || "같음" : "비교할 장 없음");
  const pd = (o) => { if (!o) return "-"; const m = new Map(o.pics.map((q) => [q.n, q])); const r = []; for (const q of w.pics) { const z = m.get(q.n); if (!z) { r.push(`${q.n} 웹에만`); continue; } const dd = ["x", "y", "w", "h"].filter((k) => Math.abs(q[k] - z[k]) > 0.05).map((k) => `${k} ${q[k]}/${z[k]}cm`); if (dd.length) r.push(`${q.n} ${dd.join(" ")}`); m.delete(q.n); } for (const k of m.keys()) r.push(`${k} 확장에만`); return r.join(" · ") || "같음"; };
  console.log(` R No.${w.no} [시스템본] 글자 ${td(S.get(w.no))} | 그림 ${pd(S.get(w.no))}`);
  console.log(` R No.${w.no} [수정본] 글자 ${td(E.get(w.no))} | 그림 ${pd(E.get(w.no))}`);
}
console.log(" R RAW 웹 시트", JSON.stringify(out.rawSheets), "뺀 글", out.rawSkipped, "엑셀 행", out.rawRows, "| 비교", JSON.stringify(out.raw), "| 파일 크기 같음", out.sameBytesRaw);
await br.close();
