// 1회: 최근 7일 다시 분류 — 지역별 차종에서 아이오닉 세부 구분 (5·6·9·5 N·6 N·AE)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
const { kstParts } = await import("./src/util.js");
console.log(JSON.stringify(await reclassifyRange(7)));
const rm = (await db.doc(`stats/${kstParts().day}`).get()).data()?.regionModel || {};
console.log("아이오닉", JSON.stringify(Object.fromEntries(Object.entries(rm).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([n]) => /아이오닉/.test(n)))]).filter(([, v]) => Object.keys(v).length))));
