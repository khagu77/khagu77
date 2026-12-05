// 점검(읽기 전용): 지난 31일 관심 동호회 이슈 글의 지역·차종 몫 미리 세기 (쓰기 없음)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { modelOf } = await import("./src/classify.js");
const { kstParts } = await import("./src/util.js");
const since = new Date(Date.now() - 31 * 86400e3);
const snap = await db.collection("posts").where("cats", "array-contains", "cafe_fav").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").get();
const by = {}; let n = 0;
for (const d of snap.docs) {
  const p = d.data();
  if (!(p.isIssue || p.must) || p.excluded || !p.region || !p.fav || p.channel !== "cafe") continue;
  const day = kstParts(p.collectedAt.toDate()).day; n++;
  ((by[day] ||= {})[p.region] = (by[day][p.region] || 0) + 1);
}
console.log(" R 읽은 글", snap.size, "지역 있는 관심 동호회 이슈 글", n, "날짜", Object.keys(by).length, "modelOf", typeof modelOf);
console.log(" R", JSON.stringify(by).slice(0, 1500));
