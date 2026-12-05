// 점검(읽기 전용): Gemini 유료 키 저장 여부 · 아주 짧은 호출 1번으로 작동 확인 (키 값은 출력하지 않음)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSecrets, getState } = await import("./src/db.js");
const s = await getSecrets();
console.log(" R 무료키", !!s.geminiKey, "유료키", !!s.geminiPaidKey, "같은키", !!s.geminiPaidKey && s.geminiPaidKey === s.geminiKey);
for (const [n, k] of [["무료", s.geminiKey], ["유료", s.geminiPaidKey]]) {
  if (!k) continue;
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(k)}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "OK라고만 답해" }] }], generationConfig: { maxOutputTokens: 5 } }) });
  const j = await r.json().catch(() => ({}));
  console.log(" R", n, r.status, (j.candidates?.[0]?.content?.parts?.[0]?.text || j.error?.message || "").slice(0, 120));
}
const a = await getState("ai_alert"), p = await getState("ai_paid");
console.log(" R ai_alert", JSON.stringify({ day: a.day, used: a.used, blockedUntil: a.blockedUntil && new Date(a.blockedUntil).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }), photoBlockedUntil: a.photoBlockedUntil && new Date(a.photoBlockedUntil).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }), lastErr: a.lastErr }));
console.log(" R ai_paid", JSON.stringify(p));
