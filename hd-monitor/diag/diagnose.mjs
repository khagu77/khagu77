// 점검(읽기 전용): 최근 수집 기록(state/runs)의 AI 관련 문구
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
const r = await getState("runs");
for (const x of r.items || []) { const l = (x.log || []).filter((t) => /Gemini|AI|성향/.test(t)); console.log("기록", x.at?.toDate?.().toISOString?.() || "", x.created, l.join(" | ").slice(0, 300)); }
