// 자동 점검(읽기 전용): 오류 반복 감시 기록 · 최근 3시간 수집 기록 오류 · 자가 점검 경고 — 매시간 자동 점검 예약 작업이 읽음
//  실행: Diagnose hd-monitor 워크플로를 script=errors.mjs 로 수동 실행 (커밋 없이)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const now = Date.now();
const kst = (t) => (t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-");
const ew = await getState("errwatch");
console.log(" R 오류감시 마지막", kst(ew.lastCheck));
for (const x of ew.items || []) console.log(" R 오류", x.fixedAt ? "고침" : "열림", "| 처음", kst(x.first), "| 마지막", kst(x.last), "| 횟수", x.n, "| 알림", kst(x.alertedAt), "|", x.sample);
const tms = (r) => r.at?.toMillis?.() || +new Date(r.at || 0);
for (const [k, nm] of [["runs", "서버"], ["ext_runs", "도우미"]]) {
  const m = new Map();
  for (const r of (await getState(k)).items || []) if (now - tms(r) < 3 * 3600e3) for (const l of r.log || []) if (/오류|실패|rror|INVALID|막힘|denied|undefined|Cannot /.test(l)) { const key = String(l).replace(/\d+/g, "#").slice(0, 90); const e = m.get(key) || { n: 0, l, at: tms(r) }; e.n++; m.set(key, e); }
  for (const e of m.values()) console.log(" R 기록", nm, "| 횟수", e.n, "| 마지막", kst(e.at), "|", String(e.l).slice(0, 200));
}
const sc = (await db.doc("status/main").get()).data()?.selfCheck || {};
for (const x of (sc.items || []).filter((x) => x.level !== "ok")) console.log(" R 자가점검", x.level, x.key, "|", String(x.msg || x.text || JSON.stringify(x)).slice(0, 200));
console.log(" R 끝");
