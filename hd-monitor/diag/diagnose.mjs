// 점검(읽기 전용): 클리앙 19316334 글이 수집됐는지 · 오늘 클리앙 수집 현황
import { db } from "./src/db.js";
const since = new Date(Date.now() - 30 * 3600e3);
const s = await db.collection("posts").where("collectedAt", ">=", since).get();
let n = 0;
for (const d of s.docs) { const p = d.data(); if (p.channel !== "clien") continue; n++;
  if (String(p.url || "").includes("19316334") || /주행 소음 잡기/.test(p.title || "")) console.log(" R 찾음", d.id, JSON.stringify({ t: p.title, isIssue: p.isIssue, excluded: p.excluded, garbage: p.garbage, itype: p.itype, kw: p.kw, kwGroups: p.kwGroups, sent: p.sentiment, at: p.collectedAt?.toDate?.(), pub: p.publishedAt?.toDate?.(), reason: p.reason || p.dropReason || p.exReason }));
}
console.log(" R 클리앙 30시간", n);
const st = (await db.doc("state/clien").get()).data(); if (st) console.log(" R 상태", JSON.stringify(st).slice(0, 400));
process.exit(0);
