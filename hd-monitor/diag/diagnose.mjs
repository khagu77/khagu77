// 재분류(승인됨): 최근 5일 동호회·커뮤니티 '당첨' 결함 글 중 긍정·중립인 것만 부정으로 (담당자 지정 성향은 그대로)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { isDefectJackpot } = await import("./src/sentiment.js");
const { applySentiment } = await import("./src/sentimentApply.js");
const start = new Date(Date.now() - 5 * 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", start)
  .select("title", "desc", "channel", "source", "sentiment", "sentimentBy", "sentimentReason", "collectedAt", "isIssue", "must").get();
const known = new Map();
const hits = [];
let jack = 0;
for (const d of snap.docs) {
  const p = d.data();
  if (!String(p.title || "").includes("당첨")) continue;
  const j = isDefectJackpot(p);
  console.log(` R ${j ? "대상" : "제외"} [${p.channel}/${p.source}] ${p.sentiment}(${p.sentimentBy || "rule"}) ${String(p.title).slice(0, 60)}`);
  if (!j) continue;
  jack++;
  if (p.sentimentBy === "manual" || !["pos", "neu"].includes(p.sentiment)) continue;
  known.set(d.id, p);
  hits.push({ id: d.id, sentiment: "neg", by: p.sentimentBy || "rule", reason: `결함 '당첨' 표현 · ${p.sentimentReason || ""}`.slice(0, 80) });
}
console.log(" R 조회", snap.size, "· 제목에 당첨", jack, "건 결함 표현 · 바꿀 글", hits.length);
const n = await applySentiment(hits, known);
console.log(" R 부정으로 바꿈", n);
