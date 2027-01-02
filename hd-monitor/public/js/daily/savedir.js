// 웹에서 만든 파일 저장 위치 — 확장 프로그램과 똑같이 (담당자 요청 2027-01-02: 따로 설정 안 해도 되게)
//  확장 규칙 그대로:
//   · PPT·RAW 작성: 저장 폴더(saveDir, 없으면 수집 엑셀 폴더) 바로 안에 · PPT 는 본 보고서와 '_시스템 작성본'을 같은 이름에 계속 덮어씀 (담당자 요청 2027-01-02)
//     RAW 는 같은 이름이 있으면 '(1)', '(2)' …
//   · 수집 엑셀 받기: 수집 엑셀 폴더(확장 설정 '엑셀 저장 폴더') 바로 안에 같은 이름으로 계속 덮어씀
//   · 일일동향: 일일동향 폴더(dtSaveDir) → 없으면 저장 폴더
//   · 주간 보고서: 주간 폴더(weeklySaveDir) → 저장 폴더 · 그 안에 보고 마지막 날(예: 20261231) 폴더
//   · 월간 실적: 월간 폴더(moSaveDir) → 저장 폴더 · 그 안에 보고일(예: 20261225) 폴더 · 같은 이름은 덮어씀
//  브라우저는 보안상 웹 사이트가 확장의 폴더를 그대로 쓸 수 없어서, 처음 저장할 때 한 번만 같은 폴더를 고르면 (이 브라우저에 기억) 그다음부터는 자동
//  폴더 고르기가 안 되는 브라우저·고르지 않으면 다운로드 폴더로 받음
const DB = "hd-web", ST = "kv";
const KEYS = { ppt: "saveDir", dtrend: "dtSaveDir", weekly: "weeklySaveDir", monthly: "moSaveDir", collect: "collectSaveDir" };
const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, fn) => { const db = await idb(); return new Promise((ok) => { const tx = db.transaction(ST, mode); const q = fn(tx.objectStore(ST)); tx.oncomplete = () => { ok(q && q.result); db.close(); }; tx.onerror = () => { ok(null); db.close(); }; }); };
export const canPick = () => typeof window.showDirectoryPicker === "function";
// 버튼을 누른 그 순간에 바로 묻거나 고를 수 있게 미리 읽어 둠
const cache = {};
const loaded = Promise.all(Object.values(KEYS).map((k) => kv("readonly", (s) => s.get(k)).then((h) => (cache[k] = h || null)).catch(() => null)));
const handleOf = (kind) => (kind === "collect" ? cache.collectSaveDir : cache[KEYS[kind]] || cache.saveDir || cache.collectSaveDir) || null;
export const hasDir = (kind = "ppt") => !!handleOf(kind);
export async function where(kind = "ppt") { await loaded; const h = handleOf(kind); return h ? h.name : null; }
export async function pick(kind = "ppt") {
  const h = await window.showDirectoryPicker({ id: "report-out", mode: "readwrite", startIn: "desktop" });
  const key = kind === "ppt" ? "saveDir" : KEYS[kind];
  await kv("readwrite", (s) => s.put(h, key));
  cache[key] = h;
  return h;
}
export async function clear(kind = "ppt") { const key = kind === "ppt" ? "saveDir" : KEYS[kind]; cache[key] = null; await kv("readwrite", (s) => s.delete(key)); }
// 만들기 버튼을 누르자마자 부름 (오래 걸리는 만들기 뒤에는 브라우저가 묻지 못하게 막아서)
//  폴더가 있으면 쓰기 허락 확인 · 아직 없으면 처음 한 번 폴더 고르기 (확장에서 쓰던 그 폴더를 고르면 됨) · 취소하면 다운로드 폴더
export function prepare(kind = "ppt") {
  if (!canPick()) return Promise.resolve(null);
  const h = handleOf(kind);
  if (h) return h.requestPermission({ mode: "readwrite" }).then(() => h).catch(() => null);
  return pick(kind).catch(() => null);
}
async function exists(dir, n) { try { await dir.getFileHandle(n); return true; } catch { return false; } }
// 확장 freeName 그대로: 같은 이름(짝 파일 포함)이 있으면 '이름 (1).확장자'
async function freeName(dir, fileName, pair = []) {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName, ext = dot > 0 ? fileName.slice(dot) : "";
  for (let i = 0; i < 100; i++) {
    const b = i ? `${base} (${i})` : base;
    let taken = false;
    for (const n of [`${b}${ext}`, ...pair.map((s) => `${b}${s}${ext}`)]) if (await exists(dir, n)) taken = true;
    if (!taken) return `${b}${ext}`;
  }
  return `${base} (${Date.now()})${ext}`;
}
const download = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };
// 저장할 곳 정하기 → { dir, name, label } (dir 없으면 다운로드)
export async function target(kind, fileName, { folder = "", pair = [], overwrite = false } = {}) {
  await loaded;
  const h = canPick() ? handleOf(kind) : null;
  if (h) {
    try {
      if ((await h.queryPermission({ mode: "readwrite" })) === "granted") {
        const dir = folder ? await h.getDirectoryHandle(folder, { create: true }) : h;
        const name = overwrite ? fileName : await freeName(dir, fileName, pair);
        return { dir, name, label: `📁 ${h.name}/${folder ? `${folder}/` : ""}` };
      }
    } catch (e) { console.warn("저장 폴더를 못 씀 → 다운로드 폴더", e); }
  }
  return { dir: null, name: fileName, label: "다운로드 폴더/" };
}
// 파일 쓰기 → 저장한 곳 글자
export async function write(t, name, blob) {
  if (t.dir) {
    try {
      const w = await (await t.dir.getFileHandle(name, { create: true })).createWritable();
      await w.write(blob);
      await w.close();
      return `${t.label}${name}`;
    } catch (e) { console.warn("저장 폴더에 못 씀 → 다운로드 폴더", e); }
  }
  download(blob, name);
  return `다운로드 폴더/${name}`;
}
export async function save(kind, fileName, blob, opt) { const t = await target(kind, fileName, opt); return write(t, t.name, blob); }
// 보관 파일 받기 (데일리 DB·PPT·주간·월간 화면의 ⬇ 받기): 파일 종류에 맞는 '이 PC(맥) 저장 폴더'에 같은 이름으로 덮어씀
//  처음 한 번만 폴더를 고르면 이 브라우저가 기억 · 고르지 않거나 폴더 고르기가 안 되는 브라우저(사파리 등)는 다운로드 폴더 (담당자 요청 2027-01-02)
export function kindOfFile(file = "", name = "") {
  const s = `${file} ${name}`;
  if (/dtFile|dtHistory|일일동향/.test(s)) return "dtrend";
  if (/weekly|주간/i.test(s)) return "weekly";
  if (/moFile|moHistory|월간/.test(s)) return "monthly";
  if (/rawFile|rawHistory|raw data|\.pptx\b|dailyPpt/i.test(s)) return "ppt";
  return "collect";
}
export const KIND_LABEL = { ppt: "PPT·RAW", dtrend: "일일동향 엑셀", weekly: "주간 보고서", monthly: "월간 실적", collect: "수집 엑셀" };
// 버튼을 누른 그 순간(클릭 처리 안)에서 부를 것: 폴더 허락은 클릭 바로 그때만 물을 수 있음
//  주간·월간은 확장처럼 저장 폴더 안에 날짜 폴더(주간: 보고 마지막 날 · 월간: 보고일, 예 20261231)를 만들어 그 안에
export function saveStored(getBlob, file, name, folder = "") {
  const kind = kindOfFile(file, name);
  const ready = prepare(kind);
  const sub = (kind === "weekly" || kind === "monthly") && /^\d{8}$/.test(folder) ? folder : "";
  return (async () => { await ready; return save(kind, name || "file", await getBlob(), { overwrite: true, folder: sub }); })();
}
