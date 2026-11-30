// 1회: 최근 31일 다시 분류 (통계에 차량 안전 이슈 종류 반영)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log(JSON.stringify(await reclassifyRange(31)));
