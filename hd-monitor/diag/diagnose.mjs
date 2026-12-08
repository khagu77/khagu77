// 점검(읽기 전용): 5시 이후 AI 성향 분석 재개 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const k = (t) => t ? new Date(+t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const st = await getState("ai");
console.log(" R state", JSON.stringify({ day: st.day, used: st.used, liteUsed: st.liteUsed, lastAt: k(st.lastAt), mainBlk: k(st.geminiBlockedUntil), liteBlk: k(st.liteBlockedUntil), lastErr: st.lastErr && { at: k(st.lastErr.at), msg: String(st.lastErr.msg).slice(0, 120) }, lastOk: st.lastOk && { ...st.lastOk, at: k(st.lastOk.at) } }));
const sm = (await db.doc("status/main").get()).data()?.ai;
console.log(" R status.ai", JSON.stringify(sm || null).slice(0, 700));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 48 * 3600e3)).where("isIssue", "==", true).select("channel", "sentimentBy").get();
const c = {};
for (const d of snap.docs) { const p = d.data(); c[p.channel] ??= {}; c[p.channel][p.sentimentBy || "none"] = (c[p.channel][p.sentimentBy || "none"] || 0) + 1; }
for (const [ch, v] of Object.entries(c).sort()) console.log(" R", ch, JSON.stringify(v));
