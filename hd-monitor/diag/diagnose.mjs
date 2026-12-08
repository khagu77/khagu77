// 점검(읽기 전용): 키워드 '차종'이 어느 그룹에 있고 어떤 글에 걸리는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const s = await getSettings(true);
for (const g of s.keywordGroups || []) {
  const txt = JSON.stringify(g.rules || g.words || g);
  if (/차종/.test(txt)) console.log(" R 그룹", g.id, g.name, JSON.stringify({ role: g.role, issue: g.issue, alert: g.alert, requireTarget: g.requireTarget }), "|", txt.match(/.{0,80}차종.{0,80}/g).join(" ‖ ").slice(0, 600));
}
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 6 * 3600e3)).where("kw", "array-contains", "차종").limit(400).select("channel", "title", "isIssue", "kwGroups", "kw").get();
const ch = {}; let iss = 0;
for (const d of snap.docs) { const p = d.data(); ch[p.channel] = (ch[p.channel] || 0) + 1; if (p.isIssue) iss++; }
console.log(" R 최근 6시간 '차종' 글", snap.size, "이슈", iss, JSON.stringify(ch));
for (const d of snap.docs.filter((d) => d.data().isIssue).slice(0, 25)) { const p = d.data(); console.log(" R", p.channel, String(p.title).slice(0, 50), "|", (p.kw || []).join(","), "|", (p.kwGroups || []).join(",")); }
