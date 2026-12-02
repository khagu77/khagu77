// 1회: 최근 7일 다시 분류 — 지역별 차종 EV 구분 (스타리아·캐스퍼·코나·포터 EV · G80·GV70 전동화)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log(JSON.stringify(await reclassifyRange(7)));
