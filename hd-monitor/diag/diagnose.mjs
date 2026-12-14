// 점검(읽기 전용): 숏츠 영상 ID 몇 개 (썸네일 크기 확인용)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("short", "==", true).limit(5).select("url").get();
for (const d of qs.docs) console.log(" R", d.data().url);
