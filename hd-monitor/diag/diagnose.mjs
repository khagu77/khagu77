// 점검(읽기 전용): 하루 이슈 글 수 (stats 문서 · AI 판정 대상 규모)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("stats").orderBy("day", "desc").limit(10).get();
qs.docs.forEach((d) => { const x = d.data(); console.log("일별", x.day, "전체", x.total, "이슈", x.issue, "채널별이슈", JSON.stringify(x.chIssue || {})); });
