// 점검(읽기 전용): 커뮤니티 글에 적용되는 키워드 그룹 · '정신 차려야' 글 분류 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { buildContext, classify } = await import("./src/classify.js");
const s = await getSettings(true);
for (const g of s.keywordGroups || []) console.log("G", g.id, "|", g.name, "| role", g.role, "| ch", JSON.stringify(g.channels || null), "| issue", g.issue, "| reqT", g.requireTarget, "|", String(g.rules || "").slice(0, 500).replace(/\n/g, " "));
const since = new Date(Date.now() - 2 * 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", since).get();
const ctx = buildContext(s);
const cm = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => ["clien", "bobae", "ppomppu"].includes(p.channel));
console.log("커뮤니티 2일", cm.length, "이슈", cm.filter((p) => p.isIssue).length);
for (const p of cm.filter((p) => !p.isIssue).slice(0, 60)) console.log("N", p.channel, "|", p.title, "| desc:", String(p.descFull || p.desc || "").slice(0, 120).replace(/\n/g, " "), "| tg", JSON.stringify(p.targets));
for (const p of cm.filter((p) => /정신\s?차려/.test(p.title))) { console.log("X", JSON.stringify({ t: p.title, desc: String(p.descFull || p.desc || "").slice(0, 600), kw: p.kw, targets: p.targets, isIssue: p.isIssue })); console.log("C", JSON.stringify(classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx))); }
