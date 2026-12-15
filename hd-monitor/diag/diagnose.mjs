// 점검(읽기 전용): 오전 점검 — 네이버 검색 화면 차단 · AI 성향 분석 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date(+t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const nv = await getState("naverweb");
console.log(" R 네이버 blocks", nv.blocks, "쉼 끝", kst(nv.blockedUntil), "지금", kst(Date.now()));
const st = await getState("ai");
console.log(" R AI", JSON.stringify({ day: st.day, used: st.used, liteUsed: st.liteUsed, gb: kst(st.geminiBlockedUntil), lb: kst(st.liteBlockedUntil), lastOk: st.lastOk && { ...st.lastOk, at: kst(st.lastOk.at) }, lastErr: st.lastErr && { at: kst(st.lastErr.at), msg: String(st.lastErr.msg).slice(0, 90) } }));
const m = (await db.doc("status/main").get()).data()?.ai;
console.log(" R status.ai last", kst(m?.last?.at), m?.last?.ok, m?.last?.n, String(m?.last?.msg || "").slice(0, 80));
const runs = (await getState("runs")).items || [];
for (const r of runs) { const l = (r.log || []).filter((x) => /네이버 검색 화면|AI|Gemini/.test(x)); console.log(" R", kst(r.at.toMillis()), l.join(" / ").slice(0, 200)); }
