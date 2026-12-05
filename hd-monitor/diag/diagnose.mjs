// 사용자 승인 작업: 대시보드 '동호회 이슈 순위'용 통계(cafeModel: 동호회별 차종 수)를 최근 31일 채움 (기존 통계 항목은 그대로)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const { modelOf } = await import("./src/classify.js");
const since = new Date(Date.now() - 31 * 86400e3);
let qs;
for (let i = 0; i < 20; i++) {
  try { qs = await db.collection("posts").where("channel", "==", "cafe").where("isIssue", "==", true).where("collectedAt", ">=", since).orderBy("collectedAt", "desc").select("source", "sourceId", "collectedAt", "title", "desc", "targets").get(); break; }
  catch (e) { console.log("색인 만드는 중… 30초 뒤 다시", e.code); await new Promise((r) => setTimeout(r, 30000)); }
}
if (!qs) { console.log("실패: 색인이 아직 없음"); process.exit(0); }
const byDay = {};
let withModel = 0;
for (const d of qs.docs) {
  const x = d.data(); const m = modelOf(x);
  if (!m || m === "차종 미상") continue;
  withModel++;
  const day = kstParts(x.collectedAt.toDate()).day;
  const k = String(x.source || x.sourceId || "기타").replace(/[.~*/[\]]/g, " ").trim().slice(0, 80) || "기타";
  const dm = (byDay[day] ||= {}); const cm = (dm[k] ||= {}); cm[m] = (cm[m] || 0) + 1;
}
for (const [day, m] of Object.entries(byDay)) await db.doc(`stats/${day}`).set({ cafeModel: m }, { mergeFields: ["cafeModel"] });
const tot = {}; for (const dm of Object.values(byDay)) for (const [k, mm] of Object.entries(dm)) tot[k] = (tot[k] || 0) + Object.values(mm).reduce((a, b) => a + b, 0);
console.log("결과", JSON.stringify({ issuePosts: qs.size, withModel, days: Object.keys(byDay).length, top: Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 8) }));
