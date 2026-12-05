// 점검(읽기 전용): 동호회 순위 클릭 시 글이 안 나오는 이유 — 같은 이름 글 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("source", ">=", "★투싼 풀체인지 공식 동호회 투").where("source", "<", "★투싼 풀체인지 공식 동호회 투").limit(30).select("source", "sourceId", "isIssue", "must", "hidden", "collectedAt", "time", "targets").get();
console.log("건수", qs.size);
qs.docs.forEach((d) => { const x = d.data(); console.log("글", JSON.stringify(x.source), x.sourceId, x.isIssue, x.must, x.hidden, x.collectedAt?.toDate?.().toISOString(), x.time?.toDate?.().toISOString(), JSON.stringify(x.targets)); });
