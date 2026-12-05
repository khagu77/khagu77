// 점검(읽기 전용): 동호회 순위 클릭 시 글이 안 나오는 이유 — 실제 저장된 동호회 이름 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("source", ">=", "★투싼 풀체인지").where("source", "<", "★투싼 풀체인지").limit(5).select("source", "sourceId", "channel", "isIssue", "collectedAt", "url").get();
qs.docs.forEach((d) => { const x = d.data(); console.log("이름", JSON.stringify(x.source), x.sourceId, x.channel, x.isIssue, x.collectedAt?.toDate?.().toISOString(), String(x.url).slice(0, 60)); });
