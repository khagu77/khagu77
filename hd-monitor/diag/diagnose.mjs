// 점검(읽기 전용): '가비지 포함 검색' 색인이 다 만들어졌는지 — 같은 질의를 1건씩만 읽어 봄
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const from = new Date("2026-11-30T10:00:00+09:00");
for (const [fav, sort] of [[true, "collectedAt"], [true, "time"], [true, "alertedAt"], [false, "collectedAt"], [false, "time"], [false, "alertedAt"]]) {
  let q = db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "cafe");
  if (fav) q = q.where("fav", "==", true);
  q = q.where(sort, ">=", from).orderBy(sort, "desc").limit(1);
  try { const s = await q.get(); console.log(" R", fav ? "관심" : "전체", sort, "OK", s.size); }
  catch (e) { console.log(" R", fav ? "관심" : "전체", sort, "ERR", String(e.message).slice(0, 120)); }
}
