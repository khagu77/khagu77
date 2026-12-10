// 사용자 승인: 새 차종 규칙(싼타페 섞어 쓴 표기·상용차 등)으로 최근 31일 글 다시 분류
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { reclassifyRange } = await import("./src/settingsTrack.js");
const r = await reclassifyRange(31);
console.log(" R", JSON.stringify(r));
