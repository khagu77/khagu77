// 1회: 최근 7일 다시 분류 — 지역별 차종: 실제 차종만 · 글에 없으면 동호회 이름에서
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
const { kstParts } = await import("./src/util.js");
console.log(JSON.stringify(await reclassifyRange(7)));
console.log("오늘", JSON.stringify((await db.doc(`stats/${kstParts().day}`).get()).data()?.regionModel || {}).slice(0, 500));
