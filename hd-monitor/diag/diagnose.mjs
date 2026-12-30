// 점검(읽기 전용): 서산영덕고속도로 화재 기사 — 저장된 본문·AI 한 줄·전달용 글
import { db } from "./src/db.js";
import { shareText } from "./src/alerts.js";
const s = await db.collection("posts").orderBy("collectedAt", "desc").limit(1500).get();
for (const d of s.docs) {
  const x = d.data(); if (!/4379124|서산영덕고속도로 주행 중/.test(`${x.url} ${x.title}`)) continue;
  console.log(" R ==", d.id, x.url, "|", x.title);
  console.log(" R desc", String(x.desc || "").slice(0, 400));
  console.log(" R descFull", String(x.descFull || "").slice(0, 600));
  console.log(" R ai", JSON.stringify({ aiBrief: x.aiBrief, aiBriefs: x.aiBriefs, aiCar: x.aiCar, aiModel: x.aiModel, model: x.model, targets: x.targets, aiCause: x.aiCause, aiAt: x.aiAt?.toDate?.() }));
  console.log(" R keys", Object.keys(x).join(","));
  try { console.log(" R share", JSON.stringify(shareText({ id: d.id, ...x }))); } catch (e) { console.log(" R share 오류", e.message); }
}
process.exit(0);
