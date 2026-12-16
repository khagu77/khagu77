// 점검(읽기 전용): 냉각수·라디에이터 누수 글 수집 상태 · 검색어 · 급증 집계
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState, getSettings } = await import("./src/db.js");
const { collectQueries } = await import("./src/keywords.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await getSettings(true);
const RE = /냉각수|라디에이터|라지에이터|부동액|쿨런트|칠러/;
for (const g of s.keywordGroups || []) { const hit = String(g.rules || "").split(/\s*\+\s*/).filter((r) => RE.test(r) || /^누수$/.test(r.trim())); if (hit.length) console.log(" R 그룹", g.id, g.role, "collect", g.collect, "ch", JSON.stringify(g.channels || "all"), "|", hit.join(" + ").slice(0, 150)); }
const cafes = (s.favCafes || []).filter((c) => /아이오닉|전기차|ev/i.test(c.name || "")).map((c) => `${c.name}:${c.id}`);
console.log(" R 관심 동호회", cafes.join(" | "));
let qs; try { qs = collectQueries(s); } catch (e) { qs = e.message; }
const flat = JSON.stringify(qs);
console.log(" R 검색어 수", Array.isArray(qs) ? qs.length : typeof qs, "| 냉각수 관련 검색어", (flat.match(/"[^"]*(냉각수|라디에이터|부동액|누수)[^"]*"/g) || []).slice(0, 20).join(" "));
const since = Date.now() - 14 * 86400e3;
const seen = new Map();
for (const w of ["누수", "냉각수", "냉각수*누수", "라디에이터", "결함"]) {
  const q = await db.collection("posts").where("kw", "array-contains", w).limit(1500).select("title", "desc", "channel", "source", "collectedAt", "isIssue", "kw", "targets", "alerted").get();
  console.log(" R kw", w, q.size);
  for (const d of q.docs) seen.set(d.id, d.data());
}
const rows = [...seen.values()].filter((p) => (p.collectedAt?.toMillis?.() || 0) > since && RE.test(`${p.title} ${p.desc || ""}`)).sort((a, b) => b.collectedAt.toMillis() - a.collectedAt.toMillis());
const byDay = {}; const bySrc = {};
for (const p of rows) { const d = kst(p.collectedAt).slice(0, 5); byDay[d] = (byDay[d] || 0) + 1; const k = `${p.channel}:${p.source}`; bySrc[k] = (bySrc[k] || 0) + 1; }
console.log(" R 14일 냉각수류 글", rows.length, "| 날짜별", JSON.stringify(byDay));
console.log(" R 출처별", JSON.stringify(Object.entries(bySrc).sort((a, b) => b[1] - a[1]).slice(0, 15)));
for (const p of rows.slice(0, 40)) console.log(" R  ", kst(p.collectedAt), p.channel, String(p.source).slice(0, 12), p.isIssue ? "I" : "-", p.alerted ? "K" : "", String(p.title).slice(0, 50), "| kw", JSON.stringify(p.kw).slice(0, 60), "| tg", JSON.stringify(p.targets).slice(0, 40));
const w = (await getState("watch")).keys || {};
for (const [k, e] of Object.entries(w)) if (/아이오닉|누수|코나|캐스퍼|EV/.test(k)) console.log(" R 급증집계", k, "일별", JSON.stringify(e.d), "시간", JSON.stringify(e.h));
const er = (await getState("ext_runs")).items || [];
for (const r of er.slice(0, 5)) console.log(" R ext", kst(r.at), JSON.stringify(r).slice(0, 300));
