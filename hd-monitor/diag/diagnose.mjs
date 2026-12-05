// 점검(읽기 전용): 하루 이슈 글 수 (AI 판정 대상 규모)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const base = new Date(Date.now() + 9 * 3600e3); base.setUTCHours(0, 0, 0, 0);
for (let d = 7; d >= 0; d--) {
  const a = new Date(base.getTime() - d * 86400e3 - 9 * 3600e3), b = new Date(a.getTime() + 86400e3);
  const q = db.collection("posts").where("collectedAt", ">=", a).where("collectedAt", "<", b);
  const all = (await q.count().get()).data().count;
  const iss = (await q.where("isIssue", "==", true).count().get().catch(() => ({ data: () => ({ count: "?" }) }))).data().count;
  console.log("일별", new Date(a.getTime() + 9 * 3600e3).toISOString().slice(5, 10), "전체", all, "이슈", iss);
}
