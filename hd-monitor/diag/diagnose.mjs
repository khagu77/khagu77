// 점검(읽기 전용): AI 성향 판정 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const st = await getState("ai");
const k = (t) => t ? new Date(t + 9 * 3600e3).toISOString().slice(11, 16) : "";
console.log("AI 상태", JSON.stringify({ ...st, blocked: k(st.geminiBlockedUntil), lastAt: k(st.lastAt), errAt: k(st.lastErr?.at) }));
console.log("AI 판정 글", (await db.collection("posts").where("sentimentBy", "==", "gemini").count().get()).data().count);
