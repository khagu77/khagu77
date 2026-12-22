// 최근 3일 다시 분류 (사용자 요청: GV80 멤버스 집계 · N 클럽 잘못 들어간 차종 되돌림) — 오늘은 바로, 나머지 2일은 줄에 넣어 1분마다 하루씩
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
const r = await reclassifyRange(3);
console.log(" R 다시 분류", JSON.stringify(r));
const q = await runReclassQueue(300e3);
console.log(" R 줄", JSON.stringify(q));
