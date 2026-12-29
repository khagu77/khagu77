// 점검(읽기 전용): 수집 도우미 최근 보고 (버전 · 시각 · 상태 줄)
import { db } from "./src/db.js";
const r = (await db.doc("state/ext_runs").get()).data() || {};
for (const x of (r.items || []).slice(0, 15)) console.log(" R", x.at?.toDate?.().toISOString(), "|", x.client, "| 받음", x.received, "저장", x.created, "|", String(x.naver || "").slice(0, 120));
const m = (await db.doc("status/main").get()).data() || {};
console.log(" R extLast", m.extLast?.at?.toDate?.().toISOString(), m.extLast?.client);
process.exit(0);
