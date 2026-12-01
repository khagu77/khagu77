// 1회: 최근 7일 다시 분류 — 지역별 차종 코드명을 차명으로 합침 (DN8 → 쏘나타 등) · 읽기 사용량 아끼려 7일만
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
const { kstParts } = await import("./src/util.js");
console.log(JSON.stringify(await reclassifyRange(7)));
console.log("지역차종", JSON.stringify((await db.doc(`stats/${kstParts().day}`).get()).data()?.regionModel || {}).slice(0, 500));
