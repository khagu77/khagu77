import { db } from "./src/db.js";
const s = (await db.doc("status/main").get()).data() || {};
const e = s.extLast || {};
const t = (v) => v?.toDate ? v.toDate().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : String(v);
console.log(" R extLast at", t(e.at), "|", JSON.stringify({ ...e, at: undefined }).slice(0, 600));
const runs = await db.collection("runs").orderBy("at", "desc").limit(40).get().catch(() => null);
if (runs) for (const d of runs.docs) { const r = d.data(); if (/ext|크롬|도우미/i.test(JSON.stringify(r.source || r.kind || r.by || ""))) console.log(" R run", t(r.at), JSON.stringify(r).slice(0, 300)); }
console.log(" R 끝");
