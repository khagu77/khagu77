// 점검(읽기 전용): AI 성향 분석 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date(+t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const st = await getState("ai");
console.log(" R ai state", JSON.stringify({ day: st.day, used: st.used, liteUsed: st.liteUsed, gb: kst(st.geminiBlockedUntil), lb: kst(st.liteBlockedUntil), lastAt: kst(st.lastAt), lastOk: st.lastOk && { ...st.lastOk, at: kst(st.lastOk.at) }, lastErr: st.lastErr && { ...st.lastErr, at: kst(st.lastErr.at) } }));
const m = (await db.doc("status/main").get()).data()?.ai;
console.log(" R status.ai", JSON.stringify({ ...m, last: m?.last && { ...m.last, at: kst(m.last.at) } }));
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 30)) { const l = (r.log || []).filter((x) => /AI|Gemini|성향/.test(x)); if (l.length) console.log(" R", kst(r.at.toMillis()), l.join(" / ").slice(0, 260)); }
const rv = await getState("ai_review"); console.log(" R review", JSON.stringify(rv).slice(0, 200));
