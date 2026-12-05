// 점검(읽기 전용): 중복 정리 결과 확인 (KBS · 노컷뉴스 예)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const since = new Date(Date.now() - 3 * 86400e3);
const qs = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", since).select("title", "source", "url", "dupOf", "dupCount", "hidden", "sameOf", "comments", "alerted").get();
for (const d of qs.docs.filter((d) => /한국만 이런 줄|눈에 안 보이는 결함/.test(d.data().title || ""))) { const x = d.data(); console.log("확인", d.id, x.source, x.hidden ? "숨김" : "보임", x.sameOf || "", "댓글", x.comments, "유사", x.dupCount, x.alerted ? "알림" : "", String(x.url).slice(0, 50)); }
