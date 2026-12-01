// 1회: 31일 다시 분류 — 지역별 차종 통계 채움 · 뽐뿌 조회수 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, kstDay } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
const { kstParts } = await import("./src/util.js");
console.log(JSON.stringify(await reclassifyRange(31)));
const st = (await db.doc(`stats/${kstParts().day}`).get()).data() || {};
console.log("지역차종", JSON.stringify(st.regionModel || {}).slice(0, 600));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 2 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => p.channel === "ppomppu");
const g = {};
for (const p of l) { const k = `${p.sourceId}|views:${p.views == null ? "없음" : "있음"}`; g[k] = (g[k] || 0) + 1; }
console.log("뽐뿌", JSON.stringify(g));
