// 1회: 31일 다시 분류 — 지역별 차종 표기 합침 (펠리세이드 → 팰리세이드 등)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
const { kstParts } = await import("./src/util.js");
console.log(JSON.stringify(await reclassifyRange(31)));
console.log("지역차종", JSON.stringify((await db.doc(`stats/${kstParts().day}`).get()).data()?.regionModel || {}).slice(0, 500));
