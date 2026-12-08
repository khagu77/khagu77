// 점검(읽기 전용): 인싸케이 영상(12-08 15:00) 카톡 알림 누락 원인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 3600e3)).get();
for (const d of snap.docs) { const p = d.data(); if (p.channel === "youtube" && /인싸|케이/.test(p.source || "")) { const { desc, descFull, ...x } = p; console.log(" R 글", d.id, JSON.stringify({ ...x, time: kst(p.time), collectedAt: kst(p.collectedAt), alertedAt: kst(p.alertedAt) }).slice(0, 1500)); } }
const runs = (await getState("runs")).items || [];
for (const r of runs) { const ls = (r.log || []).filter((l) => /알림|오류|rror|유튜브|꼭/.test(l)); if (ls.length) console.log(" R run", kst(r.at), "created", r.created, "|", ls.map((l) => String(l).slice(0, 200)).join(" ‖ ")); }
const ar = await getState("alert_recent");
for (const x of (ar.items || []).slice(-15)) console.log(" R recent", kst(x.at), x.id, String(x.t).slice(0, 50));
