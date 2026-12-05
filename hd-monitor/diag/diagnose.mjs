// 점검(읽기 전용): 광명 식당 돌진 기사에 저장된 설명 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").orderBy("collectedAt", "desc").limit(600).select("title", "desc", "url", "channel", "source", "alertedAt", "collectedAt").get();
for (const d of qs.docs) { const x = d.data(); if (/광명|대기실|가속페달/.test(`${x.title} ${x.desc}`)) console.log("글", JSON.stringify({ t: x.title, d: x.desc, s: x.source, u: String(x.url).slice(0, 90), a: x.alertedAt?.toDate?.(), c: x.collectedAt?.toDate?.() })); }
