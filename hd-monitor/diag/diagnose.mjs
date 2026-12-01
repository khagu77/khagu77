// 1회: 조회수·댓글수 TOP 목록의 이슈 표시를 지금 게시물 상태로 맞춤
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { syncTopFlags } = await import("./src/topStats.js");
console.log("바뀐 표시", await syncTopFlags());
const items = (await db.doc("status/top").get()).data()?.items || [];
console.log("TOP 글", items.length, "이슈", items.filter((x) => x.issue).length, "전체 글만", items.filter((x) => !x.issue).length);
for (const x of items.filter((x) => /산불|정신 차려|말아 먹/.test(x.title))) console.log("T", x.issue, x.title);
