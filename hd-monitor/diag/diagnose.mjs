// 점검(읽기 전용) — iroid/5562459 닉네임·차종
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const q = await db.collection("posts").where("url", ">=", "https://cafe.naver.com/iroid/5562459").where("url", "<", "https://cafe.naver.com/iroid/5562460").get();
for (const d of q.docs) { const p = d.data(); console.log(" R", JSON.stringify({ title: p.title, desc: String(p.desc || "").slice(0, 200), author: p.author, targets: p.targets, region: p.region, source: p.source })); }
console.log(" R done", q.size);
