// 점검(읽기 전용): 설정의 yt_accident 그룹 내용
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const s = (await db.doc("settings/main").get()).data();
const groups = s.groups || s.keywords?.groups || [];
for (const g of groups) if (/accident|crash/.test(g.id)) console.log(" R", JSON.stringify(g).slice(0, 3000));
