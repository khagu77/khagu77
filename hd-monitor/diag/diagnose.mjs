// 사용자 승인 작업(같은 작업 바로잡기): '동호회 이슈 순위' 통계(cafeModel)를 동호회 이름 대신 카페 주소 ID 기준으로 최근 31일 다시 채움
// (이름의 [ ] 가 빈칸으로 바뀌어 눌러도 글이 안 나오고, 같은 동호회가 이름 두 개로 나뉘던 문제)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const { modelOf } = await import("./src/classify.js");
const { cafeClub } = await import("./src/store.js");
const since = new Date(Date.now() - 31 * 86400e3);
const qs = await db.collection("posts").where("channel", "==", "cafe").where("isIssue", "==", true).where("collectedAt", ">=", since).orderBy("collectedAt", "desc").select("source", "sourceId", "url", "collectedAt", "title", "desc", "targets").get();
const byDay = {};
for (const d of qs.docs) {
  const x = d.data(); const m = modelOf(x);
  if (!m || m === "차종 미상") continue;
  const day = kstParts(x.collectedAt.toDate()).day;
  const dm = (byDay[day] ||= {}); const cm = (dm[cafeClub(x)] ||= {}); cm[m] = (cm[m] || 0) + 1;
}
for (const [day, m] of Object.entries(byDay)) await db.doc(`stats/${day}`).set({ cafeModel: m }, { mergeFields: ["cafeModel"] });
const tot = {}; for (const dm of Object.values(byDay)) for (const [k, mm] of Object.entries(dm)) tot[k] = (tot[k] || 0) + Object.values(mm).reduce((a, b) => a + b, 0);
console.log("결과", JSON.stringify({ issuePosts: qs.size, days: Object.keys(byDay).length, top: Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 8) }));
