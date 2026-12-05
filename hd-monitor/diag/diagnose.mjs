// 점검(읽기 전용): 마술카 중고차 영상이 왜 이슈로 잡혔는지 — 걸린 키워드 그룹·단어 + 그 그룹의 현재 규칙
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 3600e3)).get();
const ps = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => /마술카/.test(`${p.source} ${p.title}`) || (/중고차/.test(p.title || "") && p.isIssue));
for (const p of ps.slice(0, 6)) console.log("R", p.channel, "|", String(p.title).slice(0, 40), "| 이슈", p.isIssue, "| 그룹", JSON.stringify(p.groups || p.issues), "| kw", JSON.stringify(p.kw).slice(0, 150), "| targets", JSON.stringify(p.targets).slice(0, 100), "| 성향", p.sentiment, p.sentimentBy);
const s = await getSettings(true);
for (const g of s.keywordGroups || []) { const t = JSON.stringify(g); if (/중고차/.test(t)) console.log("G", g.id, g.name, "| 채널", JSON.stringify(g.channels), "| 이슈", g.issue, "| except", String(g.except || "").slice(0, 120), "| 중고차 규칙:", (g.rules || g.keywords || []).filter?.((r) => /중고차/.test(r)).join(" , ").slice(0, 200)); }
