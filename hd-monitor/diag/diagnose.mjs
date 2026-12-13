// 되돌림(승인된 재분류의 오분류 3건): 방금 '당첨'으로 부정 처리한 글 중 새 규칙상 진짜 당첨(분양·가점·사연 당첨)이면 원래 성향으로
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { isDefectJackpot } = await import("./src/sentiment.js");
const { applySentiment } = await import("./src/sentimentApply.js");
const P = "결함 '당첨' 표현 · ";
const snap = await db.collection("posts").where("sentimentReason", ">=", P).where("sentimentReason", "<", P + "")
  .select("title", "desc", "channel", "sentiment", "sentimentBy", "sentimentReason", "collectedAt", "isIssue", "must").get();
const before = [["한신더휴", "neu"], ["재당첨 제한", "pos"], ["싼타모", "neu"]];
const known = new Map(); const ups = [];
for (const d of snap.docs) {
  const p = d.data(); const j = isDefectJackpot(p);
  console.log(` R ${j ? "유지" : "되돌림"} ${p.sentiment}(${p.sentimentBy}) ${String(p.title).slice(0, 50)}`);
  if (j) continue;
  const o = before.find(([k]) => String(p.title).includes(k));
  if (!o) { console.log(" R  (원래 성향 모름 — 그대로 둠)"); continue; }
  known.set(d.id, p);
  ups.push({ id: d.id, sentiment: o[1], by: p.sentimentBy || "rule", reason: p.sentimentReason.slice(P.length) });
}
console.log(" R 조회", snap.size, "· 되돌림", await applySentiment(ups, known));
