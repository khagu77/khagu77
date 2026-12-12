// 점검(읽기 전용) — '서울 관악터널 주행 중 차량서 화재'(2020년 기사)가 왜 새 글로 알림됐는지
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const q = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 10 * 3600e3)).get();
for (const d of q.docs) { const p = d.data(); if (!/관악터널/.test(p.title || "")) continue;
  const f = (x) => x?.toDate?.().toISOString?.() || x;
  console.log(" R", d.id, "|", p.url, "| via", p.via, "| query", p.query, "| source", p.source, "| site", p.site);
  console.log(" R  postedAt", f(p.postedAt), "| postedDay", p.postedDay, "| time", JSON.stringify(p.time), "| collectedAt", f(p.collectedAt), "| desc", String(p.desc || "").slice(0, 120)); }
