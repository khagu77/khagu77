// 점검(읽기 전용): 다시 분류 대기 줄 · 날짜별 새 통계
import { db } from "./src/db.js";
const q = (await db.doc("state/reclass").get()).data() || {};
console.log(" R 대기", JSON.stringify(q.days || []), q.lastDay || "");
const s = await db.collection("stats").orderBy("day", "desc").limit(7).get();
for (const d of s.docs) { const x = d.data(); console.log(" R", x.day, "it", JSON.stringify(x.itype || {}), "svc", JSON.stringify(x.svcAt || {}), "q", Object.keys(x.qModel || {}).length, "sent", Object.keys(x.itypeSent || {}).length, "폭발", (x.accKw || {})["폭발"] || 0); }
process.exit(0);
