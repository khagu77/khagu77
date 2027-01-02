// 웹에서 만든 파일 저장 위치 (담당자 요청 2027-01-02: 저장 위치 따로 설정)
//  크롬·엣지: 폴더를 한 번 골라 두면 그 폴더에 바로 저장 (이 브라우저에만 기억 · 같은 이름이 있으면 (1), (2) … 로 덮어쓰지 않음)
//  폴더를 안 골랐거나 다른 브라우저면 다운로드 폴더로 받음
const DB = "hd-web", ST = "kv", KEY = "saveDir";
const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, fn) => { const db = await idb(); return new Promise((ok) => { const tx = db.transaction(ST, mode); const q = fn(tx.objectStore(ST)); tx.oncomplete = () => { ok(q && q.result); db.close(); }; tx.onerror = () => { ok(null); db.close(); }; }); };
export const canPick = () => typeof window.showDirectoryPicker === "function";
let cur = null; // 고른 폴더 (버튼 누른 그 순간에 바로 허락을 물을 수 있게 미리 읽어 둠)
export const getDir = () => kv("readonly", (s) => s.get(KEY)).catch(() => null).then((h) => (cur = h || null));
export async function pickDir() {
  const h = await window.showDirectoryPicker({ id: "hd-report", mode: "readwrite" });
  await kv("readwrite", (s) => s.put(h, KEY));
  cur = h;
  return h;
}
export const clearDir = () => { cur = null; return kv("readwrite", (s) => s.delete(KEY)); };
const download = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); };
async function freeName(dir, name) {
  const m = name.match(/^(.*?)(\.[^.]+)?$/);
  for (let i = 0; i < 100; i++) {
    const n = i ? `${m[1]} (${i})${m[2] || ""}` : name;
    try { await dir.getFileHandle(n); } catch { return n; }
  }
  return name;
}
// 버튼을 누른 바로 그때 폴더 쓰기 허락 받기 (만들기가 오래 걸리면 그 뒤엔 물을 수 없어서 · 확장 saveDirIfAllowed 와 같게)
export function askPermission() {
  if (!cur || !canPick()) return;
  try { cur.requestPermission({ mode: "readwrite" }).catch(() => {}); } catch {} // 이미 허락했으면 묻지 않고 바로 끝남
}
// → 저장한 곳 글자 ("폴더이름/파일이름" 또는 "다운로드 폴더")
export async function saveBlob(blob, name) {
  const dir = canPick() ? cur || (await getDir()) : null;
  if (dir) {
    try {
      if ((await dir.queryPermission({ mode: "readwrite" })) === "granted") {
        const n = await freeName(dir, name);
        const w = await (await dir.getFileHandle(n, { create: true })).createWritable();
        await w.write(blob);
        await w.close();
        return `${dir.name}/${n}`;
      }
    } catch (e) { console.warn("저장 폴더에 못 씀 → 다운로드", e); }
  }
  download(blob, name);
  return "다운로드 폴더";
}
