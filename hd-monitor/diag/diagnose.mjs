// 점검(읽기 전용): 배포 뒤 들어온 뉴스 이슈 글 주소 형태 + 서버 수집 기록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const since = new Date(Date.now() - 100 * 60e3);
const qs = await db.collection("posts").where("collectedAt", ">=", since).select("channel", "url", "isIssue", "must", "title", "via", "collectedAt").get();
const news = qs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.channel === "news");
const iss = news.filter((p) => p.isIssue || p.must);
console.log("최근 100분 글", qs.size, "· 뉴스", news.length, "· 뉴스 이슈", iss.length);
for (const p of iss.slice(0, 15)) console.log("ISS", new Date(p.collectedAt.toDate().getTime() + 9 * 3600e3).toISOString().slice(11, 16), p.via || "-", (p.url || "").slice(0, 45), "|", String(p.title).slice(0, 30));
const m = (await db.doc("status/main").get()).data() || {};
console.log("LASTRUN", JSON.stringify((m.lastRun?.log || []).slice(0, 20)));
