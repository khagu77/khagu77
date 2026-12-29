// 점검(읽기 전용): 새 이슈 구분 규칙(응대 강·약 불만 말)을 어제 이슈 글에 적용했을 때 분포 (저장 안 함)
import { db } from "./src/db.js";
import { autoIssueType } from "./src/issuetype.js";
const start = new Date(Date.parse("2026-12-28T00:00:00+09:00")), end = new Date(start.getTime() + 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", start).where("collectedAt", "<", end).get();
const iss = snap.docs.map((d) => d.data()).filter((p) => p.isIssue || p.must);
const before = {}, after = {};
const mv = {};
for (const p of iss) { const a = p.itype || "none", b = autoIssueType(p) || "none"; before[a] = (before[a] || 0) + 1; after[b] = (after[b] || 0) + 1; if (a !== b) mv[`${a}→${b}`] = (mv[`${a}→${b}`] || 0) + 1; }
console.log(" R 이슈", iss.length, "전", JSON.stringify(before));
console.log(" R 후", JSON.stringify(after));
console.log(" R 이동", JSON.stringify(mv));
const sh = (a) => a.sort(() => Math.random() - 0.5);
for (const p of sh(iss.filter((p) => autoIssueType(p) === "service")).slice(0, 15)) console.log(" R 응대", p.channel, "|", String(p.title).slice(0, 70), "|", String(p.desc || "").slice(0, 60).replace(/\s+/g, " "));
for (const p of sh(iss.filter((p) => autoIssueType(p) === "quality" && !p.itype)).slice(0, 20)) console.log(" R 새품질", p.channel, (p.kwGroups || []).join("/"), "|", String(p.title).slice(0, 70));
for (const p of sh(iss.filter((p) => !autoIssueType(p))).slice(0, 15)) console.log(" R 남은없음", p.channel, (p.kwGroups || []).join("/"), "|", String(p.title).slice(0, 70));
process.exit(0);
