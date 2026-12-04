// 점검(읽기 전용): 일별 통계 total / issue / garbage 관계
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("stats").orderBy("day", "desc").limit(6).get();
for (const d of qs.docs) { const s = d.data(); const hs = Object.values(s.hour || {}).reduce((a, b) => a + b, 0); console.log("통계", s.day, "total", s.total, "issue", s.issue, "garbage", s.garbage, "issue+garbage", (s.issue || 0) + (s.garbage || 0), "hour합", hs); }
