// 점검(읽기 전용): 오후 5시 Gemini 초기화 뒤 AI 성향 판정 · 새 색인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const st = await getState("ai");
const k = (t) => t ? new Date((t.toMillis?.() || t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "";
console.log("AI 상태", JSON.stringify({ used: st.used, day: st.day, lastErr: st.lastErr, blocked: k(st.geminiBlockedUntil), lastAt: k(st.lastAt), errAt: k(st.lastErr?.at) }));
console.log("AI 판정 전체", (await db.collection("posts").where("sentimentBy", "==", "gemini").count().get()).data().count);
const today = new Date(Date.now() + 9 * 3600e3); today.setUTCHours(0, 0, 0, 0);
const since = new Date(today.getTime() - 9 * 3600e3);
const tq = await db.collection("posts").where("sentimentBy", "==", "gemini").where("collectedAt", ">=", since).count().get().catch((e) => ({ data: () => ({ count: "오류 " + e.code + " " + e.message.slice(0, 120) }) }));
console.log("AI 판정 오늘 수집분", tq.data().count);
// 새 색인(sentimentBy · isIssue · channel · collectedAt) — 자동 판정이 쓰는 질의 그대로
const s = (await db.doc("settings/main").get()).data()?.ai || {};
const chans = (s.channels || ["news", "cafe", "bobae"]).slice(0, 10);
try {
  const r = await db.collection("posts").where("sentimentBy", "==", "rule").where("isIssue", "==", true).where("channel", "in", chans).where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).orderBy("collectedAt", "desc").limit(5).select("title").get();
  console.log("색인 질의 OK", r.size, "건 · 채널", chans.join(","));
} catch (e) { console.log("색인 질의 오류", e.code, e.message.slice(0, 200)); }
const g = await db.collection("posts").where("sentimentBy", "==", "gemini").limit(300).select("title", "sentiment", "sentimentReason", "channel", "collectedAt", "analyzedAt").get();
const docs = g.docs.map((d) => d.data()).sort((a, b) => (b.analyzedAt?.toMillis?.() || 0) - (a.analyzedAt?.toMillis?.() || 0));
const byHour = {};
docs.forEach((p) => { const h = k(p.analyzedAt).slice(0, 13) || "?"; byHour[h] = (byHour[h] || 0) + 1; });
console.log("판정 시각(시간 단위)별", JSON.stringify(byHour));
docs.slice(0, 15).forEach((p) => console.log("샘플", k(p.analyzedAt), p.channel, p.sentiment, "|", String(p.title || "").slice(0, 45), "|", String(p.sentimentReason || "").slice(0, 60)));
