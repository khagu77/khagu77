// 점검(읽기 전용): 많이 걸린 키워드에 흔한 말이 들어간 원인
import { db, getSettings } from "./src/db.js";
const W = ["하고","사용","들어","주행거리","차는","차량 화재","차를","렌트","세대","연식"];
const s = await getSettings(true);
for (const g of s.keywordGroups || []) {
  const rs = String(g.rules || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim());
  const hit = rs.filter((r) => W.some((w) => r === w || r.includes(w)));
  if (hit.length) console.log(` R 그룹 ${g.id} | ${g.name} | role ${g.role} issue ${g.issue} | ${hit.slice(0,20).join(" / ")}`);
}
const q = await db.collection("kwlog").orderBy("at", "desc").limit(60).get();
for (const d of q.docs) { const e = d.data(); if (W.includes(e.word)) console.log(` R 기록 ${e.at?.toDate?.().toISOString()} ${e.action} ${e.gid} ${e.word} undone=${e.undone} | ${String(e.reason||"").slice(0,90)}`); }
const p = await db.collection("posts").orderBy("collectedAt", "desc").limit(300).get();
const c = {};
for (const d of p.docs) { const x = d.data(); for (const k of x.kw || []) if (W.includes(k)) { c[k] ||= { n: 0, g: {} }; c[k].n++; for (const g of x.kwGroups || []) c[k].g[g] = (c[k].g[g] || 0) + 1; } }
for (const [k, v] of Object.entries(c)) console.log(` R 글 ${k} ${v.n} | ${JSON.stringify(v.g)}`);
console.log(" R 끝");
