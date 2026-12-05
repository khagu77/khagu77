// 사용자 승인 작업: 증시 글 기준 바뀐 뒤 최근 31일 다시 분류 · AI 상태 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log("다시 분류", JSON.stringify(await reclassifyRange(31)));
console.log("AI 상태", JSON.stringify(await getState("ai")));
