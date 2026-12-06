// 점검(읽기 전용): 보배드림 최근 7일 날짜별 저장 글 수
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "bobae").where("collectedAt", ">=", new Date(Date.now() - 8 * 864e5)).orderBy("collectedAt", "desc").select("collectedAt", "sourceId").get();
const by = {};
for (const d of s.docs) { const k = new Date(d.data().collectedAt.toDate().getTime() + 9 * 3600e3).toISOString().slice(5, 10) + " " + (d.data().sourceId || ""); by[k] = (by[k] || 0) + 1; }
for (const [k, v] of Object.entries(by).sort()) console.log(" R", k, v);
