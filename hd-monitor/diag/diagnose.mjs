// 점검(읽기 전용): 어제 이슈 글의 이슈 구분 분포 · 구분 없음/응대 글 표본 · 키워드 그룹
import { db } from "./src/db.js";
const start = new Date(Date.parse("2026-12-28T00:00:00+09:00")), end = new Date(start.getTime() + 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", start).where("collectedAt", "<", end).get();
const iss = snap.docs.map((d) => d.data()).filter((p) => p.isIssue || p.must);
const by = {}, grpNone = {}, grpAll = {}, chNone = {};
for (const p of iss) { const t = p.itype || "none"; by[t] = (by[t] || 0) + 1; for (const g of p.kwGroups || []) { grpAll[g] = (grpAll[g] || 0) + 1; if (t === "none") grpNone[g] = (grpNone[g] || 0) + 1; } if (t === "none") chNone[p.channel] = (chNone[p.channel] || 0) + 1; }
console.log(" R 이슈", iss.length, JSON.stringify(by));
console.log(" R 그룹 전체", JSON.stringify(grpAll));
console.log(" R 그룹 구분없음", JSON.stringify(grpNone), JSON.stringify(chNone));
const sh = (a) => a.sort(() => Math.random() - 0.5);
for (const p of sh(iss.filter((p) => !p.itype)).slice(0, 45)) console.log(" R 없음", p.channel, (p.kwGroups || []).join("/"), "|", (p.kw || []).slice(0, 3).join(","), "|", String(p.title).slice(0, 70), "|", String(p.desc || "").slice(0, 60).replace(/\s+/g, " "));
for (const p of sh(iss.filter((p) => p.itype === "service")).slice(0, 25)) console.log(" R 응대", p.channel, (p.kwGroups || []).join("/"), "|", String(p.title).slice(0, 70), "|", String(p.desc || "").slice(0, 80).replace(/\s+/g, " "));
for (const p of sh(iss.filter((p) => p.itype === "accident")).slice(0, 15)) console.log(" R 사고", p.channel, (p.kwGroups || []).join("/"), "|", String(p.title).slice(0, 70));
process.exit(0);
