// 1회: 조회수·댓글수 TOP 에서 관심 채널이 아닌 유튜브 영상 빼기
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { syncTopFlags } = await import("./src/topStats.js");
console.log("바뀜", await syncTopFlags());
const items = (await db.doc("status/top").get()).data()?.items || [];
console.log("TOP 유튜브", items.filter((x) => x.channel === "youtube").length, "전체", items.length);
