// 점검(읽기 전용): 보배드림 목록 HTML 구조 · 14:3x~14:5x 알림 기록(낙뢰 화재·강풍 기사)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const { fetchHtml } = await import("./src/util.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const html = await fetchHtml("https://www.bobaedream.co.kr/list?code=national&page=1", { Referer: "https://www.bobaedream.co.kr/list?code=national&page=1" });
const hrefs = [...html.matchAll(/href=["']([^"']*(?:view|No=)[^"']*)["']/gi)].map((m) => m[1]);
console.log(" R hrefs", hrefs.length);
for (const h of [...new Set(hrefs)].slice(0, 12)) console.log(" R href", h.slice(0, 120));
const i = html.indexOf("2425192");
console.log(" R near", JSON.stringify(html.slice(Math.max(0, i - 600), i + 200)).slice(0, 900));
const tb = html.search(/<tbody|class="?pl14|bsubject/);
console.log(" R tbody at", tb, JSON.stringify(html.slice(tb, tb + 700)).slice(0, 800));
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 8)) for (const l of r.log || []) if (/알림/.test(l)) console.log(" R log", kst(r.at), l.slice(0, 220));
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "news").where("collectedAt", ">=", new Date(Date.now() - 3 * 3600e3)).orderBy("collectedAt", "desc").get();
for (const d of s.docs) { const p = d.data(); if (!/낙뢰|강풍/.test(p.title)) continue; console.log(" R post", kst(p.collectedAt), p.title, "| kw", JSON.stringify(p.kw), "grp", JSON.stringify(p.kwGroups), "targets", JSON.stringify(p.targets), "ai", JSON.stringify(p.aiAlert || null), "alerted", p.alerted, "| desc", String(p.desc || "").slice(0, 200)); }
