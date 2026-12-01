// 점검(읽기 전용): 새 색인 준비 상태 (이슈 글만 · 성향 · 지역)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const start = new Date(Date.parse(`${kstParts().day}T00:00:00+09:00`));
const P = () => db.collection("posts").where("cats", "array-contains", "all");
const tests = {
  이슈: () => P().where("isIssue", "==", true).where("collectedAt", ">=", start).orderBy("collectedAt", "desc"),
  이슈_작성일: () => P().where("isIssue", "==", true).where("time", ">=", start).orderBy("time", "desc"),
  이슈성향: () => P().where("isIssue", "==", true).where("sentiment", "in", ["neg", "abuse"]).where("collectedAt", ">=", start).orderBy("collectedAt", "desc"),
  이슈성향_작성일: () => P().where("isIssue", "==", true).where("sentiment", "in", ["neg"]).where("time", ">=", start).orderBy("time", "desc"),
  지역: () => P().where("region", "==", "경기").where("collectedAt", ">=", start).orderBy("collectedAt", "desc"),
};
for (const [k, q] of Object.entries(tests)) { try { console.log("IDX", k, "OK", (await q().count().get()).data().count); } catch (e) { console.log("IDX", k, "준비중", e.message.slice(0, 60)); } }
