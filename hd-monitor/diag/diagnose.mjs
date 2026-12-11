// 점검(읽기 전용) — 2022년 양천 돌진 기사가 왜 알림됐나
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const s = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 20 * 3600e3)).where("channel", "==", "news").select("title", "url", "extUrl", "via", "query", "postedAt", "time", "collectedAt", "source", "alerted", "must").get();
const iso = (t) => t?.toDate ? t.toDate().toISOString() : String(t);
for (const d of s.docs) { const p = d.data(); if (!/양천/.test(p.title || "")) continue;
  console.log(" R", JSON.stringify({ id: d.id, t: p.title, u: p.url, e: p.extUrl, via: p.via, q: p.query, src: p.source, posted: iso(p.postedAt), time: iso(p.time), col: iso(p.collectedAt), al: p.alerted, must: p.must })); }
console.log(" R n", s.size);
