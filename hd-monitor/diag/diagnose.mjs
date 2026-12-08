// 점검(읽기 전용): 채널별 AI 성향 분석 비율 (최근 48시간)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState, getSettings } = await import("./src/db.js");
const s = await getSettings(true);
console.log(" R ai설정", JSON.stringify({ autoChannels: s.ai?.autoChannels, backfill: s.ai?.backfill, daily: s.ai?.geminiDailyMax, reserve: s.ai?.geminiReserve }));
const st = await getState("ai"); const { history, ...x } = st; console.log(" R state", JSON.stringify(x).slice(0, 600));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 48 * 3600e3)).select("channel", "sentimentBy", "isIssue", "must", "manualGarbage").get();
const c = {};
for (const d of snap.docs) { const p = d.data(); const k = `${p.channel}|${p.isIssue ? "이슈" : "비이슈"}`; c[k] ??= {}; c[k][p.sentimentBy || "none"] = (c[k][p.sentimentBy || "none"] || 0) + 1; }
for (const [k, v] of Object.entries(c).sort()) console.log(" R", k, JSON.stringify(v));
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(-40)) { const ls = (r.log || []).filter((l) => /AI|성향|Gemini/.test(l)); if (ls.length) console.log(" R run", new Date(r.at + 9 * 3600e3).toISOString().slice(5, 16), ls.map((l) => String(l).slice(0, 160)).join(" ‖ ")); }
