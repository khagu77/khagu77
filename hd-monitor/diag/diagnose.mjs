// 점검(읽기 전용): 웹 푸시 등록 기기 목록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await db.collection("pushSubs").get();
for (const d of s.docs) { const x = d.data(); console.log(" R 기기", k(x.at), new URL(x.sub.endpoint).hostname, /iPhone/.test(x.ua) ? "아이폰" : /Macintosh/.test(x.ua) ? "맥" : /Windows/.test(x.ua) ? "윈도우" : /Android/.test(x.ua) ? "안드로이드" : "기타", d.id.slice(0, 6)); }
