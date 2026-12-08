// 점검(읽기 전용): 12/7 날짜별 성향 막대가 비는 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
for (const day of ["2026-12-06", "2026-12-07", "2026-12-08"]) {
  const s = (await db.doc(`stats/${day}`).get()).data() || {};
  console.log(" R", day, JSON.stringify({ total: s.total, issue: s.issue, sent: s.sent, sentIssue: s.sentIssue, rebuiltAt: s.rebuiltAt?.toDate?.(), keys: Object.keys(s).length }));
}
