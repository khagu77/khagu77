// 점검(읽기 전용): 다시 셈 대기 줄 · 날짜별 이슈 구분 통계 (작성일 기준)
import { db } from "./src/db.js";
const q = (await db.doc("state/reclass").get()).data() || {};
console.log(" R 대기", JSON.stringify(q.days || []));
const s = await db.collection("stats").orderBy("day", "desc").limit(8).get();
for (const d of s.docs) { const x = d.data(); console.log(" R", x.day, "전체", x.total, "이슈", x.issue, JSON.stringify(x.itype || {}), x.rebuiltAt ? "다시셈" : ""); }
process.exit(0);
