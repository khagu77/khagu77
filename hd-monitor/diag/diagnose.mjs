// 점검(읽기 전용): 인스타그램 수집 기록의 오류 빈도
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const tms = (r) => r.at?.toMillis?.() || +new Date(r.at || 0);
const items = (await getState("runs")).items || [];
const ts = items.map(tms).sort((a, b) => a - b);
console.log(" R 기록 범위", kst(ts[0]), "~", kst(ts.at(-1)), "| 실행", items.length);
let tagRuns = 0;
const m = new Map();
for (const r of items) {
  const ig = (r.log || []).filter((l) => /인스타그램/.test(l));
  if (ig.some((l) => /#/.test(l))) tagRuns++;
  for (const l of ig) { const k = String(l).replace(/\d+/g, "#").slice(0, 120); const e = m.get(k) || { n: 0, last: 0, l }; e.n++; e.last = Math.max(e.last, tms(r)); m.set(k, e); }
}
for (const e of [...m.values()].sort((a, b) => b.n - a.n)) console.log(" R", e.n, "회 | 마지막", kst(e.last), "|", String(e.l).slice(0, 150));
const st = await getState("instagram");
console.log(" R 해시태그 id", JSON.stringify(st.ids || {}).slice(0, 400), "| pauseUntil", st.pauseUntil ? kst(st.pauseUntil) : "-");
console.log(" R 급발진 seen", (st.seen?.["급발진"] || []).length);
