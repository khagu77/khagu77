// 점검(읽기 전용): 16:22 카톡 알림 때 웹 푸시 발송 기록 · 등록 기기 목록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const runs = (await getState("runs")).items || [];
for (const r of runs) { const L = (r.log || []).filter((l) => /알림|푸시|카톡/.test(l)); if (L.length) console.log(" R", k(r.at), "|", L.join(" || ").slice(0, 400)); }
const subs = await db.collection("pushSubs").get();
console.log(" R 등록 기기", subs.size);
for (const d of subs.docs) { const x = d.data(); console.log(" R 기기", String(x.uid).slice(0, 6), k(x.at), new URL(x.sub.endpoint).hostname, "|", String(x.ua).slice(0, 90)); }
