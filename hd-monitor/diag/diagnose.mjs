// 점검(읽기 전용): 오늘 '경기' 지역 이슈 글 수 — 대시보드 통계 vs 실제 글 (새 색인으로 조회)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const day = kstParts().day;
const st = (await db.doc(`stats/${day}`).get()).data() || {};
console.log("통계", day, JSON.stringify(st.region || {}));
const start = new Date(Date.parse(`${day}T00:00:00+09:00`));
try {
  const q = await db.collection("posts").where("cats", "array-contains", "all").where("region", "==", "경기").where("collectedAt", ">=", start).orderBy("collectedAt", "desc").get();
  const l = q.docs.map((d) => d.data());
  console.log("색인 조회 OK · 경기 글", l.length, "이슈", l.filter((p) => (p.isIssue || p.must) && !p.excluded).length);
} catch (e) { console.log("색인 조회 실패", e.message.slice(0, 200)); }
