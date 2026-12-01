// 점검(읽기 전용): 커뮤니티 '여론·비판' 그룹으로 이슈가 된 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => (p.kwGroups || []).includes("yt_opinion"));
console.log("여론·비판 3일", l.length);
for (const p of l.slice(0, 40)) console.log("O", p.channel, "|", p.title, "|", (p.kw || []).join(","));
