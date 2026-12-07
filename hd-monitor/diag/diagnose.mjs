// 점검(읽기 전용): 자동차 커뮤니티 글 이슈 분류 — 담당자가 직접 이슈로 옮긴 글 · 그룹 설정
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const s = await getSettings();
for (const g of s.keywordGroups || s.groups || []) console.log(" R group", g.id, g.name, g.role, "issue", g.issue, "req", g.requireTarget, "ch", JSON.stringify(g.channels || ""), "titleCh", JSON.stringify(g.targetInTitleCh || ""), "near", g.nearTarget || "", "rules", String(g.rules || "").slice(0, 160).replace(/\n/g, " | "));
console.log(" R keys", Object.keys(s).join(","));
const since = new Date(Date.now() - 3 * 864e5);
let n = { issue: 0, garb: 0, manual: 0 };
for (const ch of ["bobae", "clien", "ppomppu"]) {
  const q = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", ch).where("collectedAt", ">=", since).orderBy("collectedAt", "desc").get();
  for (const d of q.docs) { const p = d.data(); if (p.manualIssue) { n.manual++; console.log(" R 직접이슈", ch, "|", p.title, "| targets", JSON.stringify(p.targets), "kw", JSON.stringify(p.kw)); } else if (p.isIssue) n.issue++; else { n.garb++; if (n.garb <= 40) console.log(" R 가비지", ch, "|", p.title, "| targets", JSON.stringify(p.targets)); } }
}
console.log(" R 합계", JSON.stringify(n));
