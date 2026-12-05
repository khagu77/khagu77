// 점검(읽기 전용): AI 성향 판정 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const st = await getState("ai");
const k = (t) => t ? new Date(t + 9 * 3600e3).toISOString().slice(11, 16) : "";
console.log("AI 상태", JSON.stringify({ ...st, blocked: k(st.geminiBlockedUntil), lastAt: k(st.lastAt), errAt: k(st.lastErr?.at) }));
console.log("AI 판정 글", (await db.collection("posts").where("sentimentBy", "==", "gemini").count().get()).data().count);
const g = await db.collection("posts").where("sentimentBy", "==", "gemini").limit(40).get();
g.docs.map((d) => d.data()).sort((a, b) => (b.collectedAt?.toMillis?.() || 0) - (a.collectedAt?.toMillis?.() || 0)).forEach((p) => console.log("AI글", new Date((p.collectedAt?.toMillis?.() || 0) + 9 * 3600e3).toISOString().slice(5, 16), p.channel, p.isIssue ? "이슈" : "-", p.sentiment, String(p.title || "").slice(0, 40)));
