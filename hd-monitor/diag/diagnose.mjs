// 점검(읽기 전용): 알림 AI가 실제로 돌고 있는지 — 호출 수·마지막 오류·유료 사용 · 최근 사고 알림 글의 AI 판정
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const a = await getState("ai_alert");
console.log(" R ai_alert day", a.day, "used", a.used, "last", kst(a.lastAt), "blocked", kst(a.blockedUntil), "err", JSON.stringify(a.lastErr || null));
const pd = await getState("ai_paid");
console.log(" R ai_paid", JSON.stringify(pd));
const from = new Date(Date.now() - 3 * 864e5);
const s = await db.collection("posts").where("cats", "array-contains", "all").where("collectedAt", ">=", from).orderBy("collectedAt", "desc").select("title", "channel", "alert", "aiAlert", "collectedAt").get();
const xs = s.docs.map((d) => d.data()).filter((p) => p.aiAlert);
console.log(" R 3일 AI가 뺀 글", xs.length);
for (const p of xs.slice(0, 8)) console.log(" R 뺌", kst(p.collectedAt), (p.title || "").slice(0, 40), "|", p.aiAlert.reason);
const runs = (await getState("runs")).items || [];
for (const r of runs) for (const l of r.log || []) if (/알림|AI|사고/.test(l)) console.log(" R log", kst(r.at), String(l).slice(0, 200));
