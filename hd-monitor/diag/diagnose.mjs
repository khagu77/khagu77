// 점검(읽기 전용) — '달리던 SUV서 갑자기 연기' 화재 알림: 사진 차종 판별 기록
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const runs = (await db.doc("state/runs").get()).data()?.items || [];
for (const r of runs) { const l = (r.log || []).filter((x) => /사진|차종|SUV서|알림 AI/.test(x)); if (l.length) console.log(" R", r.at?.toDate?.().toISOString?.().slice(11, 16) || r.at, l.join(" | ").slice(0, 600)); }
const st = await db.doc("settings/main").get(); console.log(" R photoVerify", st.data()?.ai?.photoVerify, st.data()?.ai?.photoModel);
const since = new Date(Date.now() - 8 * 3600e3);
const q = await db.collection("posts").where("collectedAt", ">=", since).get();
for (const d of q.docs) { const p = d.data(); if (/SUV서 갑자기 연기/.test(p.title || "")) console.log(" R post", d.id, p.url, JSON.stringify(p.aiAlert || {}).slice(0, 300), p.alertModel || "", p.photoModel || ""); }
