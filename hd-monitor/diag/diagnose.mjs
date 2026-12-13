// 점검(읽기 전용): 설정의 yt_accident 그룹 내용
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const s = (await db.doc("settings/main").get()).data();
const groups = s.keywordGroups || [];
for (const g of groups) if (/accident|crash/.test(g.id) || JSON.stringify(g.rules || "").includes("역주행")) console.log(" R", JSON.stringify(g).slice(0, 3000));
