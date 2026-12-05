// 점검(읽기 전용): Gemini 차단 해제 뒤 AI 상태 · 오늘 판정 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const st = await getState("ai");
const k = (t) => t ? new Date(t + 9 * 3600e3).toISOString().slice(11, 16) : "";
console.log("AI 상태", JSON.stringify({ ...st, blocked: k(st.geminiBlockedUntil), lastAt: k(st.lastAt), errAt: k(st.lastErr?.at) }));
const today = new Date(Date.now() + 9 * 3600e3); today.setUTCHours(0, 0, 0, 0);
const since = new Date(today.getTime() - 9 * 3600e3);
console.log("AI 판정 전체", (await db.collection("posts").where("sentimentBy", "==", "gemini").count().get()).data().count);
const tq = await db.collection("posts").where("sentimentBy", "==", "gemini").where("collectedAt", ">=", since).count().get().catch((e) => ({ data: () => ({ count: "색인 없음 " + e.code }) }));
console.log("AI 판정 오늘", tq.data().count);
const s = (await db.doc("settings/main").get()).data()?.ai || {};
console.log("AI 설정", JSON.stringify({ model: s.geminiModel, max: s.geminiDailyMax, fb: s.claudeFallback }));
