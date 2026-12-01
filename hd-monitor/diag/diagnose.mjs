// 점검(읽기 전용): 카톡 발송일 기준 목록 색인 준비 · 오늘 발송 글 수
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const start = new Date(Date.parse(`${kstParts().day}T00:00:00+09:00`));
try {
  const n = (await db.collection("posts").where("cats", "array-contains", "all").where("alertedAt", ">=", start).orderBy("alertedAt", "desc").count().get()).data().count;
  const k = (await db.doc("status/kakao").get()).data() || {};
  console.log("IDX OK 오늘 발송 글", n, "띠 오늘", k.today);
} catch (e) { console.log("IDX 준비중", e.message.slice(0, 60)); }
