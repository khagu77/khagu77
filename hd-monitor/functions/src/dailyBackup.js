// 일일동향 확장의 데일리 DB를 웹 저장소(비공개 버킷)에 그대로 모아 두기 (담당자 요청 2027-01-02)
//  확장이 기록을 저장할 때마다 바뀐 것만 올림: 수집 기록(dailyDb)·PPT 최종본·엑셀·RAW·주간·월간 보고 자료·학습 규칙
//  올리는 길: 확장 → [begin] 이 함수가 그 파일 전용 업로드 주소를 만들어 줌 → 확장이 저장소로 바로 올림 (큰 PPT 도 나눠서)
//  같은 내용(지문 sha 같음)이면 다시 올리지 않음 · 나중에 웹 일일동향 화면이 이 저장소를 읽음
import { getStorage } from "firebase-admin/storage";

export const DAILY_BUCKET = "linesquare--monitor-daily";
const MAX_SIZE = 500 * 1024 * 1024;

// 올릴 자리: local/… (크롬 저장소) · idb/… (PPT·엑셀 파일 저장소) — 다른 곳·상위 폴더(..)는 안 됨
export function safePath(p) {
  const s = String(p || "");
  if (s.length > 400 || !/^(local|idb)\/[^\\\s]+$/.test(s)) return null;
  if (s.split("/").some((x) => x === "" || x === "." || x === "..")) return null;
  return s;
}

const bucket = () => getStorage().bucket(DAILY_BUCKET);
const RESTORE_PART = 6 * 1024 * 1024;

export async function dailyBackup(req = {}, client = "") {
  if (req.op === "begin") {
    const path = safePath(req.path);
    if (!path) throw new Error("올릴 자리가 올바르지 않습니다");
    const size = Number(req.size);
    if (!Number.isFinite(size) || size < 0 || size > MAX_SIZE) throw new Error("파일 크기가 올바르지 않습니다 (500MB 까지)");
    const sha = String(req.sha || "").replace(/[^0-9a-f]/gi, "").slice(0, 64);
    const f = bucket().file(path);
    const [meta] = await f.getMetadata().catch(() => [null]);
    if (meta && sha && meta.metadata?.sha === sha && Number(meta.size) === size) return { same: true };
    const [uri] = await f.createResumableUpload({
      metadata: {
        contentType: /^[\w.+-]+\/[\w.+-]+$/.test(req.type || "") ? req.type : "application/octet-stream",
        metadata: { sha, client: String(client || "").slice(0, 40), at: String(Date.now()) },
      },
    });
    return { uri };
  }
  if (req.op === "status") return backupStatus();
  // 확장 데일리 DB 에서 지운 수집 기록 → 웹 보관함에서도 (1.10.194~) · 수집 기록 파일 자리만, 웹에서 고친 것도 같이
  if (req.op === "dropRun") {
    const path = safePath(req.path);
    const m = path && path.match(/^local\/dailyDb\/([^/]+)\.json$/);
    if (!m) throw new Error("지울 기록 자리가 올바르지 않습니다");
    await bucket().file(path).delete().catch(() => {});
    let id = ""; try { id = decodeURIComponent(m[1]); } catch { /* 이상한 이름이면 고친 것 파일은 그대로 */ }
    if (id) await bucket().file(editPath(id)).delete().catch(() => {});
    runCache.delete(path);
    return { ok: true };
  }
  if (req.op === "edits") return { edits: await listEdits() };
  if (req.op === "editsDone") return { left: await ackEdits(req.id, req.done) };
  if (/^webSave/.test(req.op || "")) return webSavesForExt(req);
  if (["cmd", "cmdDone", "live", "liveRun", "actDone"].includes(req.op)) return collectForExt(req, client);
  if (["settingsEdit", "settingsEditDone"].includes(req.op)) return settingsForExt(req);
  // 새 PC 로 옮기기 (담당자 요청 2027-01-02: 일일동향 수집을 윈도우 PC 로): 웹 보관함 전체 목록 → 파일을 6MB 씩 받아 그 PC 크롬에 되살림
  // 서버 프롬프트 묶음 (배포 때 확장 가지 코드에서 뽑아 둔 것): 가진 것과 같으면 same
  if (req.op === "promptPack") {
    const pk = await readJson("ext/prompt-pack.json");
    if (!pk) return {};
    return Number(req.have) === pk.at ? { same: true } : { pack: pk };
  }
  if (req.op === "restoreList") {
    const out = [];
    for (const prefix of ["local/", "idb/"]) {
      const [files] = await bucket().getFiles({ prefix });
      for (const f of files) out.push({ path: f.name, size: Number(f.metadata.size) || 0 });
    }
    return { files: out };
  }
  if (req.op === "restoreFile") {
    const path = safePath(req.path);
    if (!path) throw new Error("파일 자리가 올바르지 않습니다");
    const off = Math.max(0, Math.floor(Number(req.off) || 0));
    const f = bucket().file(path);
    const [meta] = await f.getMetadata();
    const size = Number(meta.size) || 0;
    if (off >= size) return { b64: "", size };
    const end = Math.min(size, off + RESTORE_PART) - 1;
    const [buf] = await f.download({ start: off, end });
    return { b64: buf.toString("base64"), size };
  }
  throw new Error("알 수 없는 요청");
}

// 보관 현황: 파일 수 · 전체 크기 · 마지막으로 올라온 때 · 수집 기록 수
export async function backupStatus() {
  const [all] = await bucket().getFiles({ autoPaginate: true });
  const files = all.filter((f) => !f.name.startsWith("web/"));
  let size = 0, last = 0, runs = 0, ppts = 0;
  for (const f of files) {
    size += Number(f.metadata.size || 0);
    last = Math.max(last, Date.parse(f.metadata.updated || 0) || 0);
    if (f.name.startsWith("local/dailyDb/")) runs++;
    if (f.name.startsWith("idb/dailyPpt:")) ppts++;
  }
  return { files: files.length, size, last, runs, ppts };
}

// ── 웹 데일리 DB 화면이 읽는 부분 (담당자 요청 2027-01-02: 데일리 DB 화면 만들기) ──
// 확장과 같은 키 이름 규칙 (hdbackup.js keyPath 와 같게)
export const keyPath = (k) => encodeURIComponent(k).replace(/%3A/gi, ":");

async function readJson(path) {
  const [buf] = await bucket().file(path).download().catch(() => [null]);
  if (!buf) return null;
  try { return JSON.parse(buf.toString("utf8")); } catch { return null; }
}

// 수집 기록 한 개 → 목록에 보일 요약 (행은 빼고)
export function runSummary(e) {
  const rows = Array.isArray(e.rows) ? e.rows : [];
  return {
    id: String(e.id), startedAt: e.startedAt || 0, finishedAt: e.finishedAt || 0,
    range: e.range || null, count: e.count ?? rows.length, report: rows.filter((r) => r && r.report).length,
    costUsd: e.costUsd || 0, model: e.model || "", base: e.base || "", stopped: !!e.stopped, blocked: e.blocked || "",
    auto: !!e.auto, solo: !!e.solo, workdayReport: !!e.workdayReport, recovered: !!e.recoveredAt,
  };
}

// 수집 기록 요약은 파일이 바뀌지 않으면 다시 읽지 않음 (함수 인스턴스 안에서 기억)
const runCache = new Map(); // 파일 이름 → { updated, sum }
const RUN_INDEX = "web/runIndex.json"; // 수집 기록 요약 모음 (처음 열 때 91개 파일을 다 읽지 않게) · 파일 받기(idb/…)로는 못 받음
export async function dailyDbIndex() {
  const [files] = await bucket().getFiles({ autoPaginate: true });
  if (!runCache.size) { const saved = await readJson(RUN_INDEX); if (saved && typeof saved === "object") for (const [k, v] of Object.entries(saved)) runCache.set(k, v); }
  const has = new Set(files.map((f) => f.name));
  const runs = [];
  const todo = [];
  for (const f of files) {
    if (!f.name.startsWith("local/dailyDb/")) continue;
    if (f.name === RUN_INDEX) continue;
    const c = runCache.get(f.name);
    if (c && c.updated === f.metadata.updated) runs.push(c.sum);
    else todo.push(f);
  }
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(todo.slice(i, i + 8).map(async (f) => {
      const e = await readJson(f.name);
      if (!e) return;
      const sum = { ...runSummary(e), path: f.name };
      runCache.set(f.name, { updated: f.metadata.updated, sum });
      runs.push(sum);
    }));
  }
  runs.sort((a, b) => b.finishedAt - a.finishedAt);
  if (todo.length) await bucket().file(RUN_INDEX).save(JSON.stringify(Object.fromEntries(runCache)), { contentType: "application/json", resumable: false }).catch(() => {});
  const [ppts, raws, dts, weeks, months] = await Promise.all(["idb/dailyPpts.json", "idb/rawHistory.json", "idb/dtHistory.json", "idb/weeklyHistory.json", "idb/moHistory.json"].map(readJson));
  // 목록 안에 파일 내용(base64)이 들어 있는 것(주간 보고서 담당자 수정본 final 등)은 빼고 '목록#번호.final' 으로 받게
  const withFile = (list, prefix, src) => (Array.isArray(list) ? list : []).map((x, i) => {
    if (!x) return null;
    const { bytes, final, ...meta } = x;
    const file = x.file || (x.id != null ? `idb/${keyPath(`${prefix}:${x.id}`)}` : "");
    const out = { ...meta, file: has.has(file) ? file : bytes && bytes.$u8 ? `${src}#${i}` : "" };
    if (final && typeof final === "object") { const { bytes: fb, ...fm } = final; out.final = { ...fm, file: fb && fb.$u8 ? `${src}#${i}.final` : "" }; }
    return out;
  }).filter(Boolean);
  // 비용(섹션별·월간) 계산용: AI 비용 기록 · 근무 요일·휴일 · 월간 보고일 바꾼 달 (확장과 같은 계산을 웹에서)
  const [costLog, settings, safety, weeklyName, weeklyAuto] = await Promise.all(["local/aiCostLog.json", "local/settings.json", "local/webSafety.json", "local/weeklyFileName.json", "local/weeklyAuto.json"].map(readJson));
  const moOverride = {};
  await Promise.all(files.filter((f) => /^idb\/moDateOverride:\d{4}-\d{2}\.json$/.test(f.name)).map(async (f) => { const v = await readJson(f.name); if (typeof v === "string") moOverride[f.name.slice(19, 26)] = v; }));
  const st = settings || {};
  const safetyDays = Array.isArray(safety?.days) ? safety.days.map((d) => ({ dayKey: d.dayKey, solo: !!d.solo, count: (d.rows || []).length, text: (d.rows || []).map((r) => `${r.car || ""} ${r.summary || ""}`.trim()).join(" · ") })) : null;
  let size = 0, last = 0;
  for (const f of files) { if (f.name.startsWith("web/")) continue; size += Number(f.metadata.size || 0); last = Math.max(last, Date.parse(f.metadata.updated || 0) || 0); }
  return {
    runs,
    ppts: withFile(ppts, "dailyPpt", "idb/dailyPpts.json"), raws: withFile(raws, "rawFile", "idb/rawHistory.json"), dts: withFile(dts, "dtFile", "idb/dtHistory.json"),
    weeks: withFile(weeks, "weekly", "idb/weeklyHistory.json"), months: withFile(months, "moFile", "idb/moHistory.json"),
    files: files.filter((f) => !f.name.startsWith("web/")).length, size, last,
    costLog: costLog && typeof costLog === "object" ? costLog : {},
    cal: { workdays: st.workdays || "1,2,3,4,5", holidays: st.holidays || "", fileName: st.fileName || "", soloPrefix: st.soloPrefix || "", collectMode: st.collectMode || "", priorityCars: st.priorityCars || "", autoRun: !!st.autoRun, autoRunTime: String(st.autoRunTime || "").slice(0, 5), rangeStartTime: String(st.rangeStartTime || "").slice(0, 5), cutoffTime: String(st.cutoffTime || "").slice(0, 5), workdayReport: !!st.workdayReport, collectOnHolidays: !!st.collectOnHolidays, weeklyName: typeof weeklyName === "string" ? weeklyName : "", weeklyAuto: weeklyAuto && typeof weeklyAuto === "object" ? { on: !!weeklyAuto.on, time: String(weeklyAuto.time || "16:00").slice(0, 5) } : { on: false, time: "16:00" } },
    moOverride, safety: safetyDays, safetyAt: safety?.at || 0,
  };
}

// 수집 기록 한 개의 결과 행 (결과 보기)
export async function dailyDbRun(id, full = false) {
  const e = await readJson(`local/dailyDb/${keyPath(String(id || ""))}.json`);
  if (!e) throw new Error("그 수집 기록을 찾지 못했습니다");
  const edits = await readEdits(id);
  if (full) return { ...runSummary(e), rows: applyEdits((Array.isArray(e.rows) ? e.rows : []).filter(Boolean), edits) }; // 엑셀 받기: 확장과 같은 행 그대로 (+ 웹에서 고친 것)
  const rows = applyEdits((Array.isArray(e.rows) ? e.rows : []).filter(Boolean), edits).map((r) => ({
    url: r.url || "", title: r.title || "", community: r.community || "", date: r.date || r.ts || null, car: r.car || "", year: r.year || "",
    category: r.category || "", kind: r.kind || "", summary: r.summary || "", views: r.views ?? null, ccount: r.ccount ?? null,
    safety: typeof r.safety === "boolean" ? r.safety : null, leak: typeof r.leak === "boolean" ? r.leak : null, excerpt: String(r.excerpt || "").slice(0, 600),
    report: !!r.report, highlight: r.highlight && !r.highlightOff ? (typeof r.highlight === "string" ? r.highlight : "안전") : "", webEdited: !!r.webEdited,
    communityKind: r.kind === "community",
  }));
  return { ...runSummary(e), rows };
}

// 파일 받기: 웹 보관함의 파일을 그대로 흘려보냄 (로그인한 사용자만 · 이 보관함 안의 파일만)
export async function streamFile(path, res, name) {
  const [pp, ref] = String(path || "").split("#");
  const p = safePath(pp);
  // 확장이 배운 배치(자르기·크기)는 웹 미리보기도 같게 그리려고 읽기 허용
  if (!p || !(p.startsWith("idb/") || /^local\/(layoutPrefs|pptSnapshots|pptLearned|pptExamples|layoutSamples|pptRules|captureExcludes|learned|pptPickLearned|templateB64|ppi|countAll|countTotal|countMine|countPart|fileName|rawName)\.json$/.test(p))) { res.status(400).json({ error: "파일 자리가 올바르지 않습니다" }); return; }
  const fname0 = String(name || p.split("/").pop()).replace(/[\r\n"]/g, "_").slice(0, 200);
  if (ref != null) {
    // 목록 파일 안에 든 파일: '번호' 또는 '번호.final'
    const m = /^(\d{1,5})(\.final)?$/.exec(ref);
    const list = m && p.endsWith(".json") ? await readJson(p) : null;
    const item = Array.isArray(list) ? list[+m[1]] : null;
    const b = item && (m[2] ? item.final && item.final.bytes : item.bytes);
    if (!b || !b.$u8) { res.status(404).json({ error: "파일이 없습니다" }); return; }
    const buf = Buffer.from(b.$u8, "base64");
    res.set("Content-Type", /\.pptx$/i.test(fname0) ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : /\.xlsx$/i.test(fname0) ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/octet-stream");
    res.set("Content-Disposition", `attachment; filename="file"; filename*=UTF-8''${encodeURIComponent(fname0)}`);
    res.set("Cache-Control", "private, no-store");
    res.end(buf);
    return;
  }
  const f = bucket().file(p);
  const [meta] = await f.getMetadata().catch(() => [null]);
  if (!meta) { res.status(404).json({ error: "파일이 없습니다" }); return; }
  const fname = String(name || p.split("/").pop()).replace(/[\r\n"]/g, "_").slice(0, 200);
  res.set("Content-Type", meta.contentType || "application/octet-stream");
  res.set("Content-Length", String(meta.size));
  res.set("Content-Disposition", `attachment; filename="file"; filename*=UTF-8''${encodeURIComponent(fname)}`);
  res.set("Cache-Control", "private, no-store");
  await new Promise((resolve, reject) => f.createReadStream().on("error", reject).on("end", resolve).pipe(res));
}

// 안전 우려 게시글 모음: 날짜 하나 또는 전체의 행 (엑셀 받기) · 확장이 계산해 올린 그대로
export async function dailyDbSafety(dayKey) {
  const s = await readJson("local/webSafety.json");
  const days = Array.isArray(s?.days) ? s.days : [];
  return { days: dayKey ? days.filter((d) => d.dayKey === dayKey) : days };
}

// ── 웹에서 고친 노란색 · 보고 필요 (담당자 요청 2027-01-02) ──
//  web/edits/<수집 기록 id>.json = { [글 주소]: { highlight?: {v, at, by}, report?: {v, at, by} } }
//  확장 프로그램(1.10.169~)이 1분마다 가져가 결과 표·데일리 DB 에 넣고 'editsDone' 으로 알려 주면 그만큼 지움
//  그 사이 웹 화면은 보관된 기록 위에 이 고친 값을 얹어서 보여 줌
const EDIT_FIELDS = ["highlight", "report", "del"]; // del: 웹에서 그 글을 결과에서 빼기 (확장 1.10.195~)
const editPath = (id) => `web/edits/${keyPath(String(id || ""))}.json`;
export async function readEdits(id) { return (await readJson(editPath(id))) || {}; }
export function applyEdits(rows, edits) {
  if (!edits || !Object.keys(edits).length) return rows;
  return rows.filter((r) => !(r && edits[r.url] && edits[r.url].del && edits[r.url].del.v)).map((r) => {
    const e = edits[r.url];
    if (!e) return r;
    const o = { ...r };
    if (e.highlight) { o.highlight = e.highlight.v ? (typeof r.highlight === "string" && r.highlight ? r.highlight : true) : false; if (!e.highlight.v) o.highlightOff = true; else delete o.highlightOff; }
    if (e.report) o.report = !!e.report.v;
    o.webEdited = true;
    return o;
  });
}
export async function dailyDbEdit({ id, url, field, value } = {}, by = "") {
  if (!EDIT_FIELDS.includes(field)) throw new Error("고칠 수 없는 칸입니다");
  url = String(url || "");
  if (!/^https?:\/\//.test(url) || url.length > 1000) throw new Error("글 주소가 올바르지 않습니다");
  const e = await readJson(`local/dailyDb/${keyPath(String(id || ""))}.json`);
  if (!e) throw new Error("그 수집 기록을 찾지 못했습니다");
  if (!(Array.isArray(e.rows) ? e.rows : []).some((r) => r && r.url === url)) throw new Error("그 기록에 없는 글입니다");
  const edits = await readEdits(id);
  edits[url] = { ...(edits[url] || {}), [field]: { v: !!value, at: Date.now(), by: String(by || "").slice(0, 40) } };
  await bucket().file(editPath(id)).save(JSON.stringify(edits), { contentType: "application/json", resumable: false });
  return { ok: true };
}
async function listEdits() {
  const [files] = await bucket().getFiles({ prefix: "web/edits/" });
  const out = [];
  for (const f of files) {
    const [b] = await f.download().catch(() => [null]);
    if (!b) continue;
    let edits; try { edits = JSON.parse(b.toString()); } catch { continue; }
    if (!edits || !Object.keys(edits).length) continue;
    out.push({ id: decodeURIComponent(f.name.slice("web/edits/".length).replace(/\.json$/, "")), edits });
  }
  return out;
}
// done = { [주소]: { highlight: at, report: at } } → 그 시각 이하로 고친 것만 지움 (그 사이 웹에서 또 고친 건 남김)
async function ackEdits(id, done = {}) {
  const edits = await readEdits(id);
  for (const [url, d] of Object.entries(done || {})) {
    const e = edits[url];
    if (!e) continue;
    for (const k of EDIT_FIELDS) if (e[k] && d && Number(d[k]) >= e[k].at) delete e[k];
    if (!Object.keys(e).length) delete edits[url];
  }
  const f = bucket().file(editPath(id));
  if (Object.keys(edits).length) await f.save(JSON.stringify(edits), { contentType: "application/json", resumable: false });
  else await f.delete().catch(() => {});
  return Object.keys(edits).length;
}

// ── 웹에서 만든 PPT·RAW 저장 (담당자 요청 2027-01-02: 저장하는 단계) ──
//  확장이 기록의 주인이라 웹이 보관함에 바로 쓰면 확장이 다음에 올릴 때 덮어씀 → 최종본이 갈라짐
//  그래서 웹 → web/saves/<id>/ 에 맡겨 두고 → 확장(1.10.177~)이 1분마다 가져가 자기 저장소에 넣음(같은 날 시스템 작성본은 새것으로)
//  → 확장이 평소처럼 보관함에 올림 → 'webSaveDone' 으로 알려 주면 지움
//  파일은 3MB 씩 나눠 받고 나눠 줌 (한 번에 주고받을 수 있는 크기 제한 때문)
const SAVE_PART = 3 * 1024 * 1024;
const SAVE_FILES = ["ppt", "raw", "edit", "dt", "wkfinal", "wktpl"]; // wkfinal = 주간 보고서 담당자 수정본 · wktpl = 주간 보고서 양식 (확장 1.10.201~) // dt = 일일동향 엑셀 (웹에서 PPT 를 다시 만들면 같이 · 확장 1.10.200~)
const saveId = (s) => (/^w\d{13}[a-z0-9]{4}$/.test(String(s || "")) ? String(s) : null);
const clip = (v, n) => String(v ?? "").slice(0, n);
export async function dailyWebSave(req = {}, by = "") {
  if (req.op === "begin") {
    const id = `w${Date.now()}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`;
    return { id, part: SAVE_PART };
  }
  const id = saveId(req.id);
  if (!id) throw new Error("저장 번호가 올바르지 않습니다");
  const dir = `web/saves/${id}`;
  if (req.op === "part") {
    if (!SAVE_FILES.includes(req.file)) throw new Error("파일 종류가 올바르지 않습니다");
    const n = Number(req.n);
    if (!Number.isInteger(n) || n < 0 || n > 60) throw new Error("조각 번호가 올바르지 않습니다");
    const b = Buffer.from(String(req.b64 || ""), "base64");
    if (!b.length || b.length > SAVE_PART) throw new Error("조각 크기가 올바르지 않습니다");
    await bucket().file(`${dir}/${req.file}.${n}`).save(b, { contentType: "application/octet-stream", resumable: false });
    return { ok: true };
  }
  if (req.op === "commit") {
    const m = req.meta || {};
    const date = /^\d{4}-\d{2}-\d{2}$/.test(m.date || "") ? m.date : null;
    if (!date) throw new Error("보고 날짜가 올바르지 않습니다");
    const meta = { id, at: Date.now(), by: clip(by, 40), date };
    for (const f of SAVE_FILES) {
      const x = m[f];
      if (!x) continue;
      const [parts] = await bucket().getFiles({ prefix: `${dir}/${f}.` });
      const size = parts.reduce((a, p) => a + Number(p.metadata.size || 0), 0);
      if (!parts.length || size !== Number(x.size)) throw new Error(`${{ ppt: "PPT", dt: "일일동향 엑셀", wkfinal: "주간 보고서", wktpl: "주간 양식" }[f] || "RAW"} 파일이 다 올라오지 않았습니다`);
      const name = clip(x.name, 200).replace(/[<>:"/\\|?*]/g, "_");
      if (!(f === "raw" || f === "dt" ? /\.xlsx$/i : /\.pptx$/i).test(name)) throw new Error("파일 이름이 올바르지 않습니다");
      const arr = (v, n) => (Array.isArray(v) ? v.filter((o) => o && typeof o === "object" && typeof o.key === "string").slice(0, n) : []);
      meta[f] = f === "edit"
        ? { name, size, parts: parts.length, count: Number(x.count) || 0, partial: !!x.partial, learned: arr(x.learned, 150), examples: arr(x.examples, 60), samples: arr(x.samples, 200) }
        : f === "wkfinal"
        ? (() => { const D = /^\d{4}-\d{2}-\d{2}$/; if (!D.test(x.start || "") || !D.test(x.end || "")) throw new Error("주간 보고서의 주가 올바르지 않습니다"); return { name, size, parts: parts.length, start: x.start, end: x.end, count: Number(x.count) || 0 }; })()
        : f === "wktpl"
        ? { name, size, parts: parts.length }
        : f === "dt"
        ? { name, size, parts: parts.length, added: Number(x.added) || 0, skipped: Number(x.skipped) || 0 }
        : f === "ppt"
        ? { name, size, parts: parts.length, count: Number(x.count) || 0, partial: !!x.partial, snapshot: x.snapshot && typeof x.snapshot === "object" ? x.snapshot : null }
        : { name, size, parts: parts.length, detail: clip(x.detail, 300), rows: Number(x.rows) || 0, recent: Array.isArray(x.recent) ? x.recent : null };
    }
    // 주간 보고서 설정 (파일 없이): 자동 작성 켜기·시각 · 파일 이름 규칙
    if (m.wkset && typeof m.wkset === "object") {
      const w = {};
      if (m.wkset.auto && typeof m.wkset.auto === "object") w.auto = { on: !!m.wkset.auto.on, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(m.wkset.auto.time || "") ? m.wkset.auto.time : "16:00" };
      if (typeof m.wkset.name === "string") { const n = clip(m.wkset.name.trim(), 80).replace(/[<>:"/\\|?*]/g, "_"); if (n) w.name = n; }
      if (w.auto || w.name) meta.wkset = w;
    }
    // 명령 프롬프트 (확장 1.10.204~): 담당자 규칙·캡처 제외 문구 추가 · 규칙·학습 메모 지우기
    if (m.rules && typeof m.rules === "object") {
      const KIND = ["rule", "exclude", "learned", "pptLearned", "pptPick"];
      const add = (Array.isArray(m.rules.add) ? m.rules.add : []).slice(0, 20).filter((x) => x && (x.kind === "rule" || x.kind === "exclude") && String(x.text || "").trim()).map((x) => ({ kind: x.kind, text: clip(String(x.text).trim(), 1000) }));
      const del = (Array.isArray(m.rules.del) ? m.rules.del : []).slice(0, 100).filter((x) => x && KIND.includes(x.kind) && Number(x.at) > 0).map((x) => ({ kind: x.kind, at: Number(x.at), text: clip(x.text, 200) }));
      const clear = !!m.rules.clearLearned;
      if (add.length || del.length || clear) meta.rules = { add, del, clearLearned: clear };
    }
    if (!SAVE_FILES.some((f) => meta[f]) && !meta.wkset && !meta.rules) throw new Error("저장할 파일이 없습니다");
    await bucket().file(`${dir}/meta.json`).save(JSON.stringify(meta), { contentType: "application/json", resumable: false });
    return { ok: true, id };
  }
  throw new Error("알 수 없는 요청");
}
// 아직 확장이 가져가지 않은 웹 저장 (웹 화면 표시용: 파일 내용·행 없이)
export async function webSavesPending() {
  const [files] = await bucket().getFiles({ prefix: "web/saves/", matchGlob: "web/saves/*/meta.json" });
  const out = [];
  for (const f of files) {
    const m = await f.download().then(([b]) => JSON.parse(b.toString())).catch(() => null);
    if (m) out.push({ id: m.id, at: m.at, by: m.by, date: m.date, ppt: m.ppt ? { name: m.ppt.name, count: m.ppt.count } : null, raw: m.raw ? { name: m.raw.name, rows: m.raw.rows } : null, edit: m.edit ? { name: m.edit.name, count: m.edit.count } : null, dt: m.dt ? { name: m.dt.name, added: m.dt.added } : null, wkfinal: m.wkfinal ? { name: m.wkfinal.name, start: m.wkfinal.start } : null, wktpl: m.wktpl ? { name: m.wktpl.name } : null, wkset: m.wkset || null, rules: m.rules ? { add: m.rules.add.length, del: m.rules.del.length, clear: m.rules.clearLearned } : null });
  }
  return out.sort((a, b) => a.at - b.at);
}
// 확장이 부르는 것: 목록(메타 전부) · 파일 조각 · 다 가져감
export async function webSavesForExt(req) {
  if (req.op === "webSaves") {
    const [files] = await bucket().getFiles({ prefix: "web/saves/", matchGlob: "web/saves/*/meta.json" });
    const out = [];
    for (const f of files) { const m = await f.download().then(([b]) => JSON.parse(b.toString())).catch(() => null); if (m) out.push(m); }
    return { saves: out.sort((a, b) => a.at - b.at) };
  }
  const id = saveId(req.id);
  if (!id) throw new Error("저장 번호가 올바르지 않습니다");
  if (req.op === "webSaveFile") {
    if (!SAVE_FILES.includes(req.file) || !Number.isInteger(req.n)) throw new Error("파일 조각이 올바르지 않습니다");
    const [b] = await bucket().file(`web/saves/${id}/${req.file}.${req.n}`).download();
    return { b64: b.toString("base64") };
  }
  if (req.op === "webSaveDone") {
    const [files] = await bucket().getFiles({ prefix: `web/saves/${id}/` });
    await Promise.all(files.map((f) => f.delete().catch(() => {})));
    return { ok: true };
  }
  throw new Error("알 수 없는 요청");
}

// ── 웹에서 수집 시작·중지 · 진행 보기 (담당자 요청 2027-01-02: 수집 부분부터 웹으로) ──
//  네이버 읽기는 로그인된 수집용 PC 크롬(확장)만 할 수 있어서, 웹은 요청만 남기고 확장(1.10.187~)이 1분마다 가져가 실행
//   web/cmd.json  = 기다리는 요청 하나 { id, op: start|stop, start, end, at, by }
//   web/pc.json   = 수집 PC 가 마지막으로 가져가러 온 때 · 버전 · 수집 중인지
//   web/live.json = 수집 중 진행 (20초마다: 마지막 기록 한 줄 · 모은 건수 · 기간)
const CMD = "web/cmd.json", PC = "web/pc.json", LIVE = "web/live.json";
const putJson = (p, v) => bucket().file(p).save(JSON.stringify(v), { contentType: "application/json", resumable: false });
// 웹 수집 화면을 누가 보고 있으면(2분 안) 수집 PC 가 요청을 몇 초마다 빨리 확인 · 평소엔 1분마다 (서버 창구가 붐비지 않게)
const WATCH = "web/watch.json";
let watchWrote = 0;
export async function collectStatus() {
  if (Date.now() - watchWrote > 30e3) { watchWrote = Date.now(); putJson(WATCH, { at: Date.now() }).catch(() => {}); }
  const [pc, live, cmd, last] = await Promise.all([readJson(PC), readJson(LIVE), readJson(CMD), readJson("web/cmdLast.json")]);
  return { pc, live, cmd, last, now: Date.now() };
}
export async function collectCmd(req = {}, by = "") {
  if (req.op === "stop") {
    const cmd = { id: `c${Date.now()}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`, op: "stop", at: Date.now(), by: clip(by, 40) };
    await putJson(CMD, cmd);
    return { ok: true, cmd };
  }
  if (req.op === "act") {
    // 보고 필요 다시 고르기 · 글 주소로 추가 (수집 PC 확장이 AI·네이버로 함, 1.10.195~)
    const kind = req.kind === "pick" ? "pick" : req.kind === "add" ? "addUrl" : req.kind === "ppt" ? "ppt" : req.kind === "weekly" ? "weekly" : req.kind === "monthly" ? "monthly" : "";
    if (!kind) throw new Error("알 수 없는 요청");
    const noRun = kind === "weekly" || kind === "monthly";
    const runId = noRun ? "" : String(req.runId || "");
    if (!noRun && (!/^[\w.:-]{1,60}$/.test(runId) || !(await readJson(`local/dailyDb/${keyPath(runId)}.json`)))) throw new Error("그 수집 기록을 찾지 못했어요");
    // 주간 보고서 (확장 1.10.199~): 그 주 기준일 · 고른 글(날짜#번호) · 뺀 날
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    const week = kind === "weekly" ? String(req.week || "") : "";
    const keys = kind === "weekly" ? (Array.isArray(req.keys) ? req.keys : []).map(String).filter((k) => /^\d{4}-\d{2}-\d{2}#\d{1,3}$/.test(k)).slice(0, 30) : [];
    const off = kind === "weekly" ? (Array.isArray(req.off) ? req.off : []).map(String).filter((k) => DAY.test(k)).slice(0, 7) : [];
    if (kind === "weekly" && (!DAY.test(week) || !keys.length)) throw new Error("주와 고른 게시글을 확인해 주세요");
    // 월간 실적 보고 (확장 1.10.202~): 보고 월 · 웹에서 고친 숫자·개요·이슈 · AI 로 쓰기 · 사이트 수치 새로 읽기
    let mo = null;
    if (kind === "monthly") {
      const ym = String(req.ym || "");
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) throw new Error("보고 월을 확인해 주세요");
      const d = req.draft && typeof req.draft === "object" ? req.draft : {};
      const draft = {};
      for (const k of ["online", "fire", "collect", "cafes", "youtube", "extraCount"]) if (d[k] != null && /^\d{0,9}$/.test(String(d[k]))) draft[k] = String(d[k]);
      for (const k of ["ov1", "ov2", "issues", "fireNotes", "aiNote"]) if (typeof d[k] === "string") draft[k] = clip(d[k], 4000);
      if (Array.isArray(d.extras)) draft.extras = d.extras.slice(0, 30).filter((x) => x && typeof x === "object").map((x) => ({ title: clip(x.title, 200), date: clip(x.date, 40), count: /^\d{0,6}$/.test(String(x.count ?? "")) ? String(x.count ?? "") : "", countAuto: !!x.countAuto }));
      mo = { ym, draft: Object.keys(draft).length ? draft : null, ai: !!req.ai, sites: !!req.sites, only: req.only === "hd" || req.only === "yt" ? req.only : "" }; // only: 🔄 그 칸 수치만 새로 읽기 (만들지 않음)
    }
    const url = String(req.url || "").trim();
    if (kind === "addUrl" && (!/^https?:\/\/\S+$/.test(url) || url.length > 500)) throw new Error("글 주소(https://…)를 넣어 주세요");
    const [pc, live, old] = await Promise.all([readJson(PC), readJson(LIVE), readJson(CMD)]);
    if (live && live.running && Date.now() - live.at < 10 * 60e3) throw new Error("지금 수집 중이에요. 끝난 뒤에 해 주세요");
    if (old && Date.now() - old.at < 10 * 60e3) throw new Error("앞서 보낸 요청을 수집 PC 가 아직 처리 중이에요");
    if (await pptRunning()) throw new Error("수집 PC 가 지금 보고서를 작성 중이에요");
    if (!pc || Date.now() - pc.at > 5 * 60e3) throw new Error("수집 PC 가 연결돼 있지 않아요");
    const cmd = { id: `c${Date.now()}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`, op: kind, runId, url: kind === "addUrl" ? url : "", ...(kind === "weekly" ? { week, keys, off } : {}), ...(mo || {}), at: Date.now(), by: clip(by, 40) };
    await putJson(CMD, cmd);
    return { ok: true, cmd };
  }
  if (req.op !== "start") throw new Error("알 수 없는 요청");
  const start = Number(req.start), end = Number(req.end), now = Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error("수집 기간이 올바르지 않습니다");
  if (end > now + 5 * 60e3) throw new Error("끝 시각이 지금보다 늦어요");
  if (end - start > 10 * 86400e3) throw new Error("수집 기간은 10일까지예요");
  const [pc, live] = await Promise.all([readJson(PC), readJson(LIVE)]);
  if (live && live.running && now - live.at < 10 * 60e3) throw new Error("수집 PC 가 지금 수집 중이에요");
  if (await pptRunning()) throw new Error("수집 PC 가 지금 보고서를 작성 중이에요");
  // 이어서 작성할 데일리 DB 기록 · AI 판정 켜기/끄기 (확장 수집 화면과 같게 · 담당자 요청 2027-01-02)
  const base = String(req.base || "");
  if (base && (!/^[\w.:-]{1,60}$/.test(base) || !(await readJson(`local/dailyDb/${keyPath(base)}.json`)))) throw new Error("이어서 작성할 기록을 찾지 못했어요");
  const cmd = { id: `c${now}${Math.random().toString(36).slice(2, 6).padEnd(4, "0")}`, op: "start", start, end, base, ai: req.ai !== false, at: now, by: clip(by, 40) };
  await putJson(CMD, cmd);
  return { ok: true, cmd, pcSeen: pc ? pc.at : 0 };
}
// 확장이 부르는 것
let pcWrote = 0, pcBusy = null;
export async function collectForExt(req = {}, client = "") {
  if (req.op === "cmd") {
    const [cmd, watch] = await Promise.all([readJson(CMD), readJson(WATCH), Date.now() - pcWrote > 25e3 || pcBusy !== !!req.busy ? putJson(PC, { at: (pcWrote = Date.now()), client: clip(client, 40), busy: (pcBusy = !!req.busy) }) : null]);
    const fast = !!(watch && Date.now() - watch.at < 120e3);
    // 10분 넘게 못 가져간 시작 요청은 버림 (PC 가 꺼져 있다 켜졌을 때 엉뚱한 때 수집하지 않게)
    if (cmd && cmd.op !== "stop" && Date.now() - cmd.at > 10 * 60e3) { await bucket().file(CMD).delete().catch(() => {}); return { cmd: null, fast }; }
    return { cmd: cmd || null, fast };
  }
  if (req.op === "cmdDone") {
    const cmd = await readJson(CMD);
    if (cmd && cmd.id === req.id) { await bucket().file(CMD).delete().catch(() => {}); await putJson("web/cmdLast.json", { ...cmd, done: Date.now(), result: clip(req.result, 80) }); }
    return { ok: true };
  }
  if (req.op === "live") {
    const l = req.live || {};
    await putJson(LIVE, { running: !!l.running, at: Number(l.at) || Date.now(), msg: clip(l.msg, 160), n: Number(l.n) || 0, done: Number(l.done) || 0, total: Number(l.total) || 0, range: l.range && Number.isFinite(+l.range.start) ? { start: +l.range.start, end: +l.range.end } : null });
    return { ok: true };
  }
  if (req.op === "actDone") {
    const last = await readJson("web/cmdLast.json");
    if (last && last.id === req.id) await putJson("web/cmdLast.json", { ...last, result: clip(req.result, 80), done: Date.now(), final: true });
    return { ok: true };
  }
  if (req.op === "liveRun") {
    await putJson(LIVE_RUN, cleanLiveRun(req.run));
    return { ok: true };
  }
  throw new Error("알 수 없는 요청");
}

// 수집 중 동호회별 진행·모은 글 (확장 1.10.193~ · 웹 수집 화면이 실시간으로 그림) — 칸·길이를 정해 두고 그 밖은 버림
export const LIVE_RUN = "web/liveRun.json";
export function cleanLiveRun(r = {}) {
  const str = (v, n) => clip(v == null ? "" : String(v), n);
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  return {
    id: str(r.id, 40), kind: ["ppt", "weekly", "monthly"].includes(r.kind) ? r.kind : "collect", msg: str(r.msg, 160), at: num(r.at) || Date.now(), running: !!r.running, done: num(r.done), total: num(r.total),
    // PPT 작성 진행 (웹 'PPT·RAW 작성 시작', 확장 1.10.197~): 글마다 번호·제목·상태
    items: (Array.isArray(r.items) ? r.items : []).slice(0, 60).map((x) => ({ no: num(x && x.no), title: str(x && x.title, 120), cafe: str(x && x.cafe, 40), car: str(x && x.car, 40), url: /^https?:\/\//.test(String((x && x.url) || "")) ? str(x.url, 300) : "", status: str(x && x.status, 60), cls: ["ok", "err"].includes(x && x.cls) ? x.cls : "" })),
    range: r.range && Number.isFinite(+r.range.start) ? { start: +r.range.start, end: +r.range.end } : null,
    sources: (Array.isArray(r.sources) ? r.sources : []).slice(0, 200).map((x) => ({ name: str(x && x.name, 40), listed: str(x && x.listed, 8), cand: str(x && x.cand, 8), read: str(x && x.read, 8), issues: str(x && x.issues, 8), status: str(x && x.status, 40) })),
    rows: (Array.isArray(r.rows) ? r.rows : []).slice(0, 600).map((x) => ({
      community: str(x && x.community, 40), car: str(x && x.car, 40), category: str(x && x.category, 20), summary: str(x && x.summary, 200), title: str(x && x.title, 160),
      url: /^https?:\/\//.test(String((x && x.url) || "")) ? str(x.url, 300) : "", date: Number.isFinite(+(x && x.date)) && x.date ? +x.date : null,
      highlight: !!(x && x.highlight), report: !!(x && x.report), safety: !!(x && x.safety), leak: !!(x && x.leak),
      views: x && x.views != null && Number.isFinite(+x.views) ? +x.views : null, ccount: x && x.ccount != null && Number.isFinite(+x.ccount) ? +x.ccount : null, year: str(x && x.year, 10),
    })),
  };
}
async function pptRunning() {
  const r = await readJson(LIVE_RUN);
  return !!(r && (r.kind === "ppt" || r.kind === "weekly" || r.kind === "monthly") && r.running && Date.now() - r.at < 2 * 60e3);
}
export async function liveRunGet() {
  return (await readJson(LIVE_RUN)) || null;
}

// ── 웹 일일동향 설정 (담당자 요청 2027-01-02: 확장 설정을 웹에서 보고 고치기) ──
//  보기: 확장이 올려 둔 local/settings.json (키·비밀값은 확장이 빼고 올림) · 고치기: web/settings-edit.json 에 바꾼 칸만 모아 두면
//  수집 PC 확장(1.10.191~)이 1분마다 가져가 자기 설정에 넣고 알림 → 지움 (키·카카오 키·저장 폴더는 웹에서 못 바꿈)
export const SETTINGS_FIELDS = ["model", "autoRun", "autoRunTime", "rangeStartTime", "cutoffTime", "workdayReport", "collectOnHolidays", "workdays", "holidays", "speed",
  "cafes", "communities", "highlights", "keywords", "terms", "carCodes", "priorityCars", "fileName", "customPrompt", "kakaoOn", "kakaoManual"];
const SET_EDIT = "web/settings-edit.json";
const SECRET = ["apiKey", "kakaoRestKey", "kakaoSecret"];
function cleanPatch(p = {}) {
  const out = {};
  for (const k of SETTINGS_FIELDS) {
    if (!(k in p)) continue;
    const v = p[k];
    if (["autoRun", "workdayReport", "collectOnHolidays", "kakaoOn", "kakaoManual"].includes(k)) out[k] = !!v;
    else if (["autoRunTime", "rangeStartTime", "cutoffTime"].includes(k)) { if (/^\d{2}:\d{2}$/.test(v)) out[k] = v; }
    else if (k === "workdays") { if (/^[0-6](,[0-6])*$/.test(v)) out[k] = v; }
    else if (k === "speed") { if (["normal", "slow"].includes(v)) out[k] = v; }
    else if (k === "model") { if (/^claude-[a-z0-9-]{3,40}$/.test(v)) out[k] = v; }
    else if (k === "cafes") { if (Array.isArray(v) && v.length <= 300) out[k] = v.map((c) => ({ name: clip(c.name, 80), id: clip(c.id, 60).replace(/[^\w.-]/g, ""), car: clip(c.car, 80), on: c.on !== false, viaSearch: !!c.viaSearch, boards: clip(c.boards, 300) })).filter((c) => c.id); }
    else if (k === "communities") { if (Array.isArray(v) && v.length <= 50) out[k] = v.map((c) => ({ name: clip(c.name, 60), url: clip(c.url, 400), on: c.on !== false })).filter((c) => /^https?:\/\//.test(c.url)); }
    else if (k === "highlights") { if (Array.isArray(v) && v.length <= 60) out[k] = v.map((h) => ({ car: clip(h.car, 40), topic: clip(h.topic, 2000) })).filter((h) => h.car || h.topic); }
    else if (typeof v === "string") out[k] = v.slice(0, 200000);
  }
  return out;
}
export async function settingsGet() {
  const [s, edit, pc, last] = await Promise.all([readJson("local/settings.json"), readJson(SET_EDIT), readJson("web/pc.json"), readJson("web/settings-last.json")]);
  const settings = s || null;
  if (settings) for (const k of SECRET) delete settings[k];
  return { settings, edit, pc, last };
}
export async function settingsSave(patch, by = "") {
  const p = cleanPatch(patch);
  if (!Object.keys(p).length) throw new Error("바꾼 칸이 없어요");
  const prev = await readJson(SET_EDIT);
  const edit = { at: Date.now(), by: clip(by, 40), patch: { ...(prev && prev.patch), ...p } };
  await putJson(SET_EDIT, edit);
  return { ok: true, edit };
}
export async function settingsForExt(req = {}) {
  if (req.op === "settingsEdit") return { edit: await readJson(SET_EDIT) };
  if (req.op === "settingsEditDone") {
    const e = await readJson(SET_EDIT);
    if (e && e.at === Number(req.at)) await bucket().file(SET_EDIT).delete().catch(() => {});
    await putJson("web/settings-last.json", { at: Date.now(), editAt: Number(req.at) || 0, keys: (Array.isArray(req.keys) ? req.keys : []).slice(0, 40).map((x) => clip(x, 30)) });
    return { ok: true };
  }
  throw new Error("알 수 없는 요청");
}
