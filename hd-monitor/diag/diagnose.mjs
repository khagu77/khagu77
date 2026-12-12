// 점검(읽기 전용) — 'GV90 실물 보면 문부터 놀람' 인스타 글이 왜 유출로 갔는지
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { LEAK_STRONG, LEAK_NEW, LEAK_SHOW, LEAK_NOT, LEAK_LAUNCHED } = await import("./src/leak.js");
const q = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 3600e3)).get();
for (const d of q.docs) { const p = d.data(); if (!/GV90 실물/i.test(p.title || "")) continue;
  const t = `${p.title || ""} ${p.desc || ""}`; const m = (re) => (t.match(re) || [""])[0];
  console.log(" R", d.id, p.source, "| must", p.must, "| leakWatch", p.leakWatch, "| STRONG=", m(LEAK_STRONG), "NEW=", m(LEAK_NEW), "SHOW=", m(LEAK_SHOW), "NOT=", m(LEAK_NOT), "LAUNCHED=", m(LEAK_LAUNCHED));
  console.log(" R 본문:", t.replace(/\s+/g, " ").slice(0, 600)); }
