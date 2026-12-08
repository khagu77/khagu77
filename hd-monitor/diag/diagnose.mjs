// 점검(읽기 전용): AI 성향 분석 재개 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const st = await getState("ai");
console.log(" R state ai", JSON.stringify({ ...st, lastAt: kst(st.lastAt), geminiBlockedUntil: kst(st.geminiBlockedUntil), liteBlockedUntil: kst(st.liteBlockedUntil), lastErr: st.lastErr && `${kst(st.lastErr.at)} ${st.lastErr.msg}` }).slice(0, 600));
const snap = await db.collection("posts").where("analyzedAt", ">=", new Date(Date.now() - 2 * 3600e3)).select("sentimentBy").get();
console.log(" R 최근 2시간 AI 판정", snap.size);
