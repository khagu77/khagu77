// 1회 정리: '자동차 커뮤니티'를 다른 카테고리처럼 '이슈 글만'으로 바꾸고, 최근 31일 커뮤니티 가비지 글을 커뮤니티에서 뺌 (일별 통계도 맞춤)
import { initializeApp } from "firebase-admin/app";
import { FieldValue } from "firebase-admin/firestore";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const ref = db.doc("settings/main");
const s = (await ref.get()).data() || {};
const cats = (s.categories || []).map((c) => (c.id === "community" ? { ...c, filter: "issue" } : c));
await ref.update({ categories: cats });
console.log("설정: community →", cats.find((c) => c.id === "community")?.filter);
const since = new Date(Date.now() - 31 * 86400e3);
const qs = await db.collection("posts").where("cats", "array-contains", "community").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").select("isIssue", "must", "cats", "collectedAt").get();
const gone = qs.docs.filter((d) => { const p = d.data(); return !(p.isIssue || p.must); });
console.log("커뮤니티 글", qs.size, "· 그중 가비지(빼야 할 것)", gone.length);
const perDay = {};
for (let i = 0; i < gone.length; i += 400) {
  const b = db.batch();
  for (const d of gone.slice(i, i + 400)) {
    b.update(d.ref, { cats: FieldValue.arrayRemove("community") });
    const day = kstParts(d.data().collectedAt.toDate()).day;
    perDay[day] = (perDay[day] || 0) + 1;
  }
  await b.commit();
}
const b = db.batch();
for (const [day, n] of Object.entries(perDay)) b.set(db.doc(`stats/${day}`), { cat: { community: FieldValue.increment(-n) } }, { merge: true });
if (Object.keys(perDay).length) await b.commit();
console.log("일별 통계 고침", JSON.stringify(perDay));
