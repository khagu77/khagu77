// 점검(읽기 전용): 16:00~16:40 수집 도우미·자가 점검 쪽 알림·웹 푸시 기록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
for (const key of ["ext_runs", "runs"]) {
  const runs = (await getState(key)).items || [];
  for (const r of runs) { const t = k(r.at); if (t < "12-09 16:00" || t > "12-09 16:45") continue; const L = (r.log || []).filter((l) => /알림|푸시|카톡/.test(l)); if (L.length) console.log(" R", key, t, "|", L.join(" || ").slice(0, 500)); }
}
const kk = (await db.doc("status/kakao").get()).data() || {};
for (const x of (kk.items || kk.recent || []).slice(0, 8)) console.log(" R 카톡", k(x.at), String(x.title || "").slice(0, 40), JSON.stringify(x.to || x.names || "").slice(0, 60));
const sc = (await db.doc("status/selfcheck").get()).data() || {};
console.log(" R 자가점검", k(sc.at), JSON.stringify(sc).slice(0, 200));
