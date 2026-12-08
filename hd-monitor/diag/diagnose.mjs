// 점검(읽기 전용): 유료 Gemini 키 사용량 (예산 알림 원인 확인)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
console.log(" R ai_paid", JSON.stringify(await getState("ai_paid")));
console.log(" R ai_alert", JSON.stringify(await getState("ai_alert")).slice(0, 300));
