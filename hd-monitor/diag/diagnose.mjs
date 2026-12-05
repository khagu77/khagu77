// 점검(읽기 전용): 같은 KBS 기사가 두 번 들어온 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const since = new Date(Date.now() - 3 * 86400e3);
const qs = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", since).select("title", "url", "source", "dupOf", "dupCount", "collectedAt", "time", "via", "q", "naverLink", "isIssue").get();
const hit = qs.docs.filter((d) => /한국만 이런 줄/.test(d.data().title || ""));
for (const d of hit) { const x = d.data(); console.log("글", d.id, JSON.stringify({ ...x, collectedAt: x.collectedAt?.toDate?.(), time: x.time?.toDate?.() ?? x.time })); }
const rec = (await getState("news_recent")).items || [];
console.log("유사목록", JSON.stringify(rec.filter((r) => /한국만 이런 줄/.test(r.t))));
console.log("뉴스3일", qs.size);
