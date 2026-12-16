// 점검(읽기 전용): 아반떼N(CN8 N) 위장막·스파이샷 글 수집·유출 판정 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { collectQueries } = await import("./src/keywords.js");
const { isLeak } = await import("./src/alerts.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await getSettings(true);
console.log(" R 인스타 감시계정", JSON.stringify(s.instagram?.watchAccounts || "").slice(0, 300), "| 해시태그", JSON.stringify(s.instagram?.hashtags || []).slice(0, 200));
let qs; try { const r = collectQueries(s); console.log(" R qs 형태", Array.isArray(r) ? "arr " + r.length : typeof r, JSON.stringify(r).slice(0, 200)); } catch (e) { console.log(" R qs err", e.message); }
let qs0; try { qs = collectQueries(s); } catch (e) { qs = e.message; }
console.log(" R 아반떼 검색어", (JSON.stringify(qs).match(/"[^"]*(아반떼|CN8|엘란트라|elantra|avante)[^"]*"/gi) || []).slice(0, 30).join(" "));
const SPY = /위장\s*막|스파이|테스트\s*(카|차)|camo|spy|spied|prototype|프로토|양산형|포착|erlk|위장/i;
const NRE = /아반떼\s*n|cn8\s*n|elantra\s*n|avante\s*n|아반떼|cn8|elantra|avante/i;
const since = Date.now() - 30 * 86400e3;
const seen = new Map();
for (const t of ["아반떼N", "CN8", "아반떼", "아반떼 N"]) {
  const q = await db.collection("posts").where("targets", "array-contains", t).limit(3000).select("title", "desc", "channel", "source", "collectedAt", "isIssue", "alerted", "kw", "kwGroups", "targets", "url", "manualGarbage", "alert", "noAlert", "must").get().catch((e) => ({ size: "ERR " + e.message, docs: [] }));
  console.log(" R target", t, q.size);
  for (const d of q.docs) seen.set(d.id, d.data());
}
const all = [...seen.values()].filter((p) => (p.collectedAt?.toMillis?.() || 0) > since);
const byCh = {}; for (const p of all) byCh[p.channel] = (byCh[p.channel] || 0) + 1;
console.log(" R 30일 아반떼류 글", all.length, JSON.stringify(byCh));
const rows = all.filter((p) => SPY.test(`${p.title} ${p.desc || ""}`) && NRE.test(`${p.title} ${p.desc || ""}`)).sort((a, b) => b.collectedAt.toMillis() - a.collectedAt.toMillis());
console.log(" R 위장막·스파이류", rows.length);
for (const p of rows.slice(0, 60)) console.log(" R  ", kst(p.collectedAt), p.channel, String(p.source).slice(0, 12), p.isIssue ? "I" : "-", p.alerted ? "K" : "", isLeak(p) ? "LEAK" : "", p.manualGarbage ? "G" : "", String(p.title).slice(0, 60), "| d", String(p.desc || "").slice(0, 50).replace(/\s+/g, " "), "| kw", JSON.stringify(p.kw).slice(0, 50), "| tg", JSON.stringify(p.targets).slice(0, 40), "|", String(p.url).slice(0, 60));
