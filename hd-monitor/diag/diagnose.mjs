// 1회 채우기(사용자 승인): 지난 31일 하루 통계에 관심 동호회 지역·지역별 차종(regionFav · regionModelFav)만 다시 계산해 넣음 — 다른 값·글은 안 건드림
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { modelOf } = await import("./src/classify.js");
const { kstParts } = await import("./src/util.js");
const since = new Date(Date.now() - 31 * 86400e3);
const snap = await db.collection("posts").where("cats", "array-contains", "cafe_fav").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").get();
const by = {};
for (const d of snap.docs) {
  const p = d.data();
  if (!(p.isIssue || p.must) || p.excluded || !p.region || !p.fav || p.channel !== "cafe") continue;
  const day = kstParts(p.collectedAt.toDate()).day;
  const o = (by[day] ||= { regionFav: {}, regionModelFav: {} });
  o.regionFav[p.region] = (o.regionFav[p.region] || 0) + 1;
  const m = modelOf(p);
  if (m) { const r = (o.regionModelFav[p.region] ||= {}); r[m] = (r[m] || 0) + 1; }
}
let n = 0;
for (const [day, o] of Object.entries(by)) {
  const ref = db.doc(`stats/${day}`);
  if (!(await ref.get()).exists) { console.log(" R 통계 없음", day); continue; }
  await ref.update({ regionFav: o.regionFav, regionModelFav: o.regionModelFav });
  n++;
  console.log(" R", day, Object.values(o.regionFav).reduce((a, b) => a + b, 0), "건");
}
console.log(" R 채운 날", n);
