// 점검(읽기 전용) — 웹 푸시 등록 기기 목록 (같은 사람 · 같은 브라우저 중복 등록 확인)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const q = await db.collection("pushSubs").get();
const rows = q.docs.map((d) => { const x = d.data(); return { id: d.id, uid: String(x.uid).slice(0, 6), host: new URL(x.sub.endpoint).host, ua: String(x.ua || "").replace(/Mozilla\/5\.0 /, "").slice(0, 110), at: x.at?.toDate?.().toISOString().slice(0, 16) }; }).sort((a, b) => (a.uid + a.at).localeCompare(b.uid + b.at));
for (const r of rows) console.log(" R", r.uid, "|", r.at, "|", r.host, "|", r.id, "|", r.ua);
