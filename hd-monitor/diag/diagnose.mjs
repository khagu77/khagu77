// 점검(읽기 전용) — dfstore/89991 카톡 알림 원인
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const q = await db.collection("posts").where("url", ">=", "https://cafe.naver.com/dfstore/89991").where("url", "<", "https://cafe.naver.com/dfstore/89992").get();
const docs = q.docs.length ? q.docs : (await db.collection("posts").where("channel", "==", "cafe").orderBy("collectedAt", "desc").limit(400).get()).docs.filter((d) => String(d.data().url).includes("89991"));
for (const d of docs) { const p = d.data(); const o = {}; for (const [k, v] of Object.entries(p)) { if (["descFull"].includes(k)) continue; o[k] = v?.toDate ? v.toDate().toISOString() : v; } console.log(" R ", d.id, JSON.stringify(o).slice(0, 3000)); }
const s = await db.doc("state/acc_missed").get(); console.log(" R missed", JSON.stringify(s.data() || {}).slice(0, 200));
console.log(" R done", docs.length);
