// 점검(읽기 전용): 최근 수집 기록에서 Gemini 오류 문구
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("runs").orderBy("at", "desc").limit(40).get().catch(() => null);
if (qs) for (const d of qs.docs) { const r = d.data(); const l = (r.log || []).filter((x) => /Gemini|AI/.test(x)); if (l.length) console.log("기록", r.at?.toDate?.().toISOString(), l.join(" | ").slice(0, 400)); }
const m = (await db.doc("status/main").get()).data() || {};
console.log("최근", JSON.stringify((m.lastRun?.log || []).filter((x) => /Gemini|AI/.test(x))).slice(0, 600));
