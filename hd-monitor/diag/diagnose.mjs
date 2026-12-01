// 1회: 31일 다시 분류 — 현대차 글 아닌 '현대' 글(압구정 현대·현대건설 등) 제외 처리 · 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log(JSON.stringify(await reclassifyRange(31)));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 31 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => /압구정|현대아파트|현대건설/.test(p.title || ""));
console.log("압구정·현대아파트·현대건설 제목 글", l.length, "제외됨", l.filter((p) => p.excluded).length, "남음", l.filter((p) => !p.excluded).length);
for (const p of l.filter((p) => !p.excluded).slice(0, 15)) console.log("남은", p.channel, "|", p.title.slice(0, 60), "|", (p.targets || []).join(","), "|", (p.kw || []).join(","));
