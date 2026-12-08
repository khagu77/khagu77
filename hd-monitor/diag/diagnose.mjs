// 점검(읽기 전용): 닉네임 3번 못 읽은 동호회 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const q = ((await getState("cafe_author_queue")).items || []).filter((x) => (x.tries || 0) >= 3);
const docs = q.length ? await db.getAll(...q.map((x) => db.doc(`posts/${x.id}`))) : [];
for (const d of docs) { const p = d.data() || {}; console.log(" R", p.url, "|", String(p.title || "").slice(0, 30), "|", p.source || ""); }
