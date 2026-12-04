// 1회 실행 (사용자 요청): 최근 31일 다시 분류 + 일별 통계 다시 계산 — 오늘은 바로, 나머지 30일은 줄에 넣어 1분마다 백그라운드에서
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { reclassifyRange } = await import("./src/settingsTrack.js");
const r = await reclassifyRange(31);
console.log("다시 분류 시작", JSON.stringify(r));
