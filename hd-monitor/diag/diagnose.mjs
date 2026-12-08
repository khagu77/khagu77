// 복구(승인됨): 12/7 통계의 성향 칸(sent · sentIssue)만 그날 게시물로 다시 계산해서 채움
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { statsDelta } = await import("./src/store.js");
const day = "2026-12-07";
const start = new Date(Date.parse(`${day}T00:00:00+09:00`));
const snap = await db.collection("posts").where("collectedAt", ">=", start).where("collectedAt", "<", new Date(start.getTime() + 86400e3))
  .select("channel", "sentiment", "isIssue", "must", "excluded", "collectedAt").get();
const keep = snap.docs.map((d) => d.data()).filter((p) => !p.excluded);
const d = statsDelta(keep);
console.log(" R 글", snap.size, "· 통계 대상", keep.length, "· total", d.total, "issue", d.issue);
console.log(" R sent", JSON.stringify(d.sent), "sentIssue", JSON.stringify(d.sentIssue));
await db.doc(`stats/${day}`).update({ sent: d.sent, sentIssue: d.sentIssue });
const s = (await db.doc(`stats/${day}`).get()).data();
console.log(" R 저장 후", JSON.stringify({ total: s.total, issue: s.issue, sent: s.sent, sentIssue: s.sentIssue }));
