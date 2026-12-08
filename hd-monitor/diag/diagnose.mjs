// 점검(읽기 전용): AI 성향 분석 재개 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const st = await getState("ai");
console.log(" R state ai", JSON.stringify({ ...st, lastAt: kst(st.lastAt), geminiBlockedUntil: kst(st.geminiBlockedUntil), liteBlockedUntil: kst(st.liteBlockedUntil), lastErr: st.lastErr && `${kst(st.lastErr.at)} ${st.lastErr.msg}` }).slice(0, 600));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 6 * 3600e3)).select("sentimentBy", "isIssue", "manualGarbage", "collectedAt").get();
const by = {};
for (const d of snap.docs) { const p = d.data(); if (!p.isIssue || p.manualGarbage) continue; const h = kst(p.collectedAt).slice(0, 8) + "시"; (by[h] ??= {}); by[h][p.sentimentBy || "?"] = (by[h][p.sentimentBy || "?"] || 0) + 1; }
for (const [h, v] of Object.entries(by).sort()) console.log(" R", h, JSON.stringify(v));
