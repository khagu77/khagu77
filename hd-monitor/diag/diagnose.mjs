// 점검(읽기 전용): 네이버 포스트 글이 있었는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const c = await db.collection("posts").where("channel", "==", "post").count().get();
console.log("post 채널 글 수", c.data().count);
const qs = await db.collection("posts").where("channel", "==", "post").limit(5).select("title", "url", "collectedAt").get();
for (const d of qs.docs) { const p = d.data(); console.log("-", p.collectedAt?.toDate?.().toISOString(), p.title?.slice(0, 40), p.url); }
const b = await db.collection("posts").where("url", ">=", "https://m.post.naver.com").where("url", "<", "https://post.naver.com~").limit(5).select("channel", "url").get();
console.log("post.naver URL 글", b.size, b.docs.map((d) => d.data().channel + " " + d.data().url).join(" | "));
