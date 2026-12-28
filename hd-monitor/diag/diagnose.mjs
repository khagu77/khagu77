// 점검(읽기 전용): 용인 기사 다시 보내기가 안 된 이유
const { db } = await import("./src/db.js");
const d = await db.doc("posts/2c7a0788abd21f263ddd").get();
const p = d.data();
console.log(" R 필드 dupOf=", JSON.stringify(p.dupOf), "dupCount=", p.dupCount, "manualGarbage=", p.manualGarbage, "hidden=", p.hidden, "alert=", p.alert, "isIssue=", p.isIssue);
if (p.dupOf) { const o = await db.doc(`posts/${p.dupOf}`).get(); const x = o.data() || {}; console.log(" R 원글", p.dupOf, "|", x.channel, x.source, "|", String(x.title || "").slice(0, 60), "| alerted", x.alerted, "| url", x.url); }
console.log(" R 끝");
