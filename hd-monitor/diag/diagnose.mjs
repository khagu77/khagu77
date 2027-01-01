// 점검(읽기 전용): 쏘나타 시승 옛 기사 — 이제 원문 작성일을 찾는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { newsOrig } = await import("./src/alerts.js");
const s = await db.doc("posts/665ba8abf94ddb60bed1").get();
const p = { id: s.id, ...s.data() };
const o = await newsOrig(p);
console.log(" R 원문", o?.orig, "| 작성일", o?.at ? new Date(o.at).toISOString() : "못 찾음", "| exact", o?.exact);
console.log(" R 지금 상태 isIssue", p.isIssue, "| manualGarbage", !!p.manualGarbage, "| alerted", !!p.alerted);
