// 점검(읽기 전용): '아파트 주차장서 승용차 화재' 기사 들어왔는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const snap = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", new Date(Date.now() - 6 * 3600e3)).select("title", "source", "isIssue", "alerted", "via", "collectedAt", "kw").get();
const l = snap.docs.map((d) => d.data()).filter((p) => /승용차/.test(p.title) && /화재|불/.test(p.title));
console.log("FOUND", l.length);
for (const p of l) console.log("C", p.collectedAt.toDate().toISOString().slice(11, 16), p.isIssue ? "이슈" : "가비지", p.alerted ? "카톡" : "-", "|", p.source, "|", p.title.slice(0, 50), "|", p.via);
