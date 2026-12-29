// 점검(읽기 전용): 다시 분류 대기 줄 · 날짜별 이슈 구분 통계
import { db } from "./src/db.js";
const q = (await db.doc("state/reclass").get()).data() || {};
console.log(" R 대기", JSON.stringify(q.days || []), q.lastDay || "");
const s = await db.collection("stats").orderBy("day", "desc").limit(8).get();
for (const d of s.docs) { const x = d.data(); console.log(" R", x.day, "이슈", x.issue, JSON.stringify(x.itype || {}), JSON.stringify(x.accKw || {})); }
process.exit(0);
