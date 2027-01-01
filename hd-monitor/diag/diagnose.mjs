// 사용자 승인: 2015년 다나와 쏘나타 시승 기사(구글 뉴스 재노출) 1건을 가비지로 (통계도 맞춤)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { garbageOldReprint } = await import("./src/oldReprint.js");
const id = "665ba8abf94ddb60bed1";
const s = await getSettings();
const ok = await garbageOldReprint(id, Date.parse("2015-03-02T00:00:00+09:00"), s.categories || []);
const p = (await db.doc(`posts/${id}`).get()).data();
console.log(" R 옮김", ok, "| isIssue", p.isIssue, "| manualGarbage", p.manualGarbage, "| oldReprint", p.oldReprint, "| 원문 작성일", p.origPostedAt);
