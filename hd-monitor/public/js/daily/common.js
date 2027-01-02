// 일일동향 웹 화면 공용 (확장 app.js · common.js 규칙을 그대로 옮김)
export const pad = (n) => String(n).padStart(2, "0");
const SAFETY_RE = /사고\s?(가\s?)?날\s?뻔|큰일\s?날\s?뻔|죽을\s?뻔|다칠\s?뻔|아찔|위험(했|하|합|해|천만|한)|사고\s?위험|안전\s?(사고|위협|우려)|조심(하세요|하시길|하십시오|들 하)|주의(하세요|하시길)|급발진|급가속|차량\s?밀림|밀림\s?(현상|사고)|끼임|미끄러/;
const SAFETY_STRONG_RE = /페달[^,.·]{0,8}(간섭|걸림|걸리|끼)|(발|신발)[^,.·]{0,6}(걸림|걸리|끼임)|발\s?걸림|브레이크[^,.·]{0,6}(발걸림|걸림|밀림|안\s?(듣|밟)|불가|미작동|먹통)|제동[^,.·]{0,4}(불가|안\s?됨|이상|미작동)|(주행|운행|고속|언덕|오르막|정차)[^,.·]{0,8}시동\s?(이\s?)?꺼|(주행|고속)[^,.·]{0,6}(가속|출력)\s?(불가|안\s?됨|저하)|조향[^,.·]{0,4}(불가|이상|무거|잠김)|핸들[^,.·]{0,4}(잠김|무거|안\s?돌)|급발진|급가속|추돌|화재|연기\s?(발생|나)/;
const LEAK_RE = /(이미지|사진|실물|실내|외관|디자인|렌더링|카탈로그|광고)\s*(이|가|컷)?\s*유출|유출\s*(된|됐|되었|사진|이미지|샷|컷)|광고\s*촬영\s*(중|현장)/;
export function isSafetyRow(r) {
  const head = `${r.title || ""}\n${r.summary || ""}`;
  if (r.safety === true || SAFETY_STRONG_RE.test(head)) return true;
  if (typeof r.safety === "boolean") return false;
  return SAFETY_RE.test(`${head}\n${r.excerpt || ""}`);
}
export const isLeakRow = (r) => (typeof r.leak === "boolean" ? r.leak : LEAK_RE.test(`${r.title || ""}\n${r.summary || ""}`));
export const isCafeRow = (r) => (r.kind ? r.kind === "cafe" : /cafe\.naver\.com|naver\.me/.test(r.url || ""));
const ISSUE_STOP = new Set("발생 불만 문의 관련 차량 증상 현상 문제 내용 경우 이후 이상 오류 불량 및 등 후 중 글 게재 공유 질문 호소 요청 확인 방법 원인 조치 지연 반복".split(" "));
const ISSUE_JOSA_RE = /(으로|에서|에게|까지|부터|이랑|하고|은|는|이|가|을|를|에|도|만|과|와|의|로)$/;
function issueTokens(s) {
  const out = new Set();
  for (let w of String(s || "").toLowerCase().split(/[^0-9a-z가-힣]+/)) {
    if (w.length > 2) { const m = w.match(ISSUE_JOSA_RE); if (m && w.length - m[1].length >= 2) w = w.slice(0, -m[1].length); }
    if (w.length >= 2 && !ISSUE_STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
  }
  return [...out];
}
// 결과 머리줄 요약: 최다 차종 · 최다 유사 이슈 · 최다 동호회 (확장 resultStats 와 같게)
export function resultStats(rows) {
  const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const cars = new Map();
  for (const r of rows) { const c = String(r.car || "").trim(); if (c && c !== "-") cars.set(c, (cars.get(c) || 0) + 1); }
  const clubs = new Map();
  for (const r of rows.filter(isCafeRow)) if (r.community) clubs.set(r.community, (clubs.get(r.community) || 0) + 1);
  const toks = rows.map((r) => issueTokens(r.summary));
  const same = (a, b) => {
    if (!a.length || !b.length) return false;
    const hit = a.filter((x) => b.some((y) => x === y || (Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x))))).length;
    return hit >= Math.min(2, a.length, b.length);
  };
  let best = null;
  rows.forEach((r, i) => {
    if (!toks[i].length) return;
    const members = rows.map((_, j) => j).filter((j) => j === i || same(toks[i], toks[j]));
    if (!best || members.length > best.members.length) best = { i, members };
  });
  let issue = null;
  if (best && best.members.length >= 2) {
    const freq = new Map();
    for (const j of best.members) { const s = String(rows[j].summary || "").trim(); if (s) freq.set(s, (freq.get(s) || 0) + 1); }
    const label = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
    const carsIn = top(best.members.map((j) => String(rows[j].car || "").trim()).filter((c) => c && c !== "-").reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map()));
    issue = { label, n: best.members.length, cars: carsIn.slice(0, 3).map((x) => x[0]) };
  }
  return { cars: top(cars), issue, clubs: top(clubs) };
}
// 확장의 보고서 엑셀 만들기(report-xlsx.js)를 그대로 씀
let xlsxReady = null;
export const loadXlsx = () => xlsxReady || (xlsxReady = (async () => {
  for (const src of ["/js/daily/report-template.js", "/js/daily/report-xlsx.js"]) await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = () => { xlsxReady = null; no(new Error("엑셀 도구를 불러오지 못했어요")); }; document.head.append(sc); });
  return window.ReportXlsx;
})());
export const toRows = (rows) => rows.map((r) => ({ ...r, date: r.date ? new Date(r.date) : null }));
export const saveBytes = (bytes, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };
// 수집 기록 한 개를 확장과 같은 보고서 엑셀로 (파일 이름도 확장 설정 그대로)
// 수집 기록 → 보고서 엑셀 바이트 (RAW 만들기가 그날 수집 기록으로 이어 붙일 때)
export async function runXlsxBytes(be, id) {
  const [X, r] = await Promise.all([loadXlsx(), be.dailyDbRun(id, true)]);
  return X.build(toRows(r.rows));
}
export async function downloadRunXlsx(be, id, cal = {}) {
  const [X, r] = await Promise.all([loadXlsx(), be.dailyDbRun(id, true)]);
  const end = new Date(r.range ? r.range.end : r.finishedAt);
  const ymd = `${String(end.getFullYear()).slice(2)}${pad(end.getMonth() + 1)}${pad(end.getDate())}`;
  const bad = /[\\/:*?"<>|]/g;
  const prefix = cal.collectMode === "solo" && cal.soloPrefix ? `${String(cal.soloPrefix).replace(bad, "_")}_` : "";
  const name = (cal.fileName || "{날짜}_차종별 온라인 동향_통합").replace(/\{날짜\}/g, ymd).replace(bad, "_").replace(/\.xlsx$/i, "").trim();
  // 확장과 같게: 수집 엑셀 폴더에 같은 이름으로 계속 덮어씀 (폴더를 안 골랐으면 다운로드 폴더)
  const SD = await import("./savedir.js");
  return SD.save("collect", `${prefix}${name || ymd}.xlsx`, new Blob([X.build(toRows(r.rows))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), { overwrite: true });
}

// ── 빨리 보이기 (담당자 요청 2027-01-02: 메뉴 들어갈 때 '읽는 중' 없이) ──
//  목록·수집 기록: 전에 읽은 것을 브라우저에 기억해 두고 바로 보여 준 뒤, 뒤에서 새로 읽어 바뀐 게 있으면 다시 그림
//  PPT·엑셀 파일: 한 번 받은 파일은 브라우저 저장소(Cache)에 두고 다시 받지 않음 (보관 파일은 한 번 올라가면 안 바뀜)
const DEMO = typeof location !== "undefined" && /[?&]demo\b/.test(location.search);
const LS = (k) => `hdDaily:${DEMO ? "demo:" : ""}${k}`;
const mem = new Map();
const lsGet = (k) => { try { const s = localStorage.getItem(LS(k)); return s ? JSON.parse(s) : null; } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(LS(k), JSON.stringify(v)); } catch { /* 저장 공간이 차면 기억만 못 함 */ } };
async function swr(key, fetcher, onUpdate, persist) {
  const hit = mem.get(key) || (persist ? lsGet(key) : null);
  const fresh = fetcher().then((v) => {
    const same = hit && JSON.stringify(hit.v) === JSON.stringify(v);
    const rec = { v, at: Date.now() };
    mem.set(key, rec);
    if (persist) lsSet(key, rec);
    if (hit && !same && onUpdate) onUpdate(v);
    return v;
  });
  if (hit) { fresh.catch(() => {}); return hit.v; }
  return fresh;
}
export const cachedIndex = (be, onUpdate) => swr("index", () => be.dailyDbIndex(), onUpdate, true);
// 수집 기록 한 개 (최근 것은 브라우저에도 · 나머지는 이번 화면 동안만)
export const cachedRun = (be, id, onUpdate, persist = false) => swr(`run:${id}`, () => be.dailyDbRun(id), onUpdate, persist);
export const forget = () => { mem.clear(); try { for (const k of Object.keys(localStorage)) if (k.startsWith(LS(""))) localStorage.removeItem(k); } catch {} };
export async function cachedFile(be, path, name) {
  const key = `https://daily-file.local/${encodeURIComponent(path)}`;
  let c = null;
  try { c = await caches.open(DEMO ? "hd-daily-demo" : "hd-daily"); const r = await c.match(key); if (r) return await r.blob(); } catch { c = null; }
  const blob = await be.dailyDbFile(path, name);
  if (c && blob && blob.size > 64) c.put(key, new Response(blob)).catch(() => {});
  return blob;
}
