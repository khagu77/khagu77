// 1회: 최근 3일 유튜브 글 중 제목·설명에 #shorts 가 있는데 숏츠 표시가 없는 글 고침 (+ 날짜별 숏츠 통계)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const snap = await db.collection("posts").where("channel", "==", "youtube").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).get();
const re = /#shorts?(?![a-z0-9])/i;
const w = db.bulkWriter();
let n = 0;
for (const d of snap.docs) {
  const p = d.data();
  if (p.short === true || !re.test(`${p.title} ${p.desc || ""} ${p.descFull || ""}`)) continue;
  w.update(d.ref, { short: true });
  const inc = { shortCat: {}, favYtShort: {} };
  for (const c of p.cats || []) inc.shortCat[c] = FieldValue.increment(1);
  if (p.fav) inc.favYtShort[String(p.sourceId || p.source || "기타").replace(/[.~*/[\]]/g, " ").trim().slice(0, 100) || "기타"] = FieldValue.increment(1);
  w.set(db.doc(`stats/${kstParts(p.collectedAt.toDate()).day}`), inc, { merge: true });
  n++;
  if (n <= 10) console.log("S", p.short, "|", p.source, "|", p.title.slice(0, 50));
}
await w.close();
console.log("유튜브 3일", snap.size, "숏츠로 고침", n);
