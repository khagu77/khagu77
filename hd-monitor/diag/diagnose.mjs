// 점검(읽기 전용): 수집 도우미 최근 보고 · 동호회 목록으로 들어온 글
import { db } from "./src/db.js";
const r = (await db.doc("state/ext_runs").get()).data() || {};
for (const x of (r.items || []).slice(0, 6)) console.log(" R", x.at?.toDate?.().toISOString(), "|", x.client, "| 받음", x.received, "저장", x.created, "|", String(x.naver || "").slice(0, 200));
const s = await db.collection("posts").orderBy("collectedAt", "desc").limit(400).select("via", "url", "title", "itype", "isIssue", "collectedAt", "kwGroups").get();
const fl = s.docs.map((d) => d.data()).filter((x) => x.via === "ext:cafelist");
console.log(" R 동호회 목록으로 저장", fl.length);
for (const x of fl.slice(0, 10)) console.log(" R 글", x.collectedAt?.toDate?.().toISOString(), String(x.url).split("/").slice(-2).join("/"), "|", x.itype || "-", JSON.stringify(x.kwGroups || []), "|", String(x.title).slice(0, 40));
process.exit(0);
