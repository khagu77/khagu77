// 1회: 최근 31일 다시 분류 (해시태그 예외어 수정 반영)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log(JSON.stringify(await reclassifyRange(31)));
