// 점검(읽기 전용): 많이 걸린 키워드 흔한 말 원인 2
import { db, getSettings } from "./src/db.js";
const W = ["가능","달라","겨울","예약","조건","설명서","아래","주차","대표"];
const s = await getSettings(true);
for (const g of s.keywordGroups || []) {
  const rs = String(g.rules || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);
  if (/learned/.test(g.id)) console.log(` R 학습그룹 ${g.id} ${rs.length}개 | ${rs.join(" / ").slice(0, 900)}`);
  const hit = rs.filter((r) => W.some((w) => r === w));
  if (hit.length) console.log(` R 그룹 ${g.id} | ${g.name} | ${hit.join(" / ")}`);
}
const q = await db.collection("kwlog").orderBy("at", "desc").limit(200).get();
for (const d of q.docs) { const e = d.data(); if (e.action === "add" && /learned/.test(e.gid || "")) console.log(` R 추가 ${e.at?.toDate?.().toISOString().slice(0,16)} ${e.gid} ${e.word} undone=${!!e.undone}`); }
const p = await db.collection("posts").orderBy("collectedAt", "desc").limit(300).get();
const c = {};
for (const d of p.docs) { const x = d.data(); for (const k of x.kw || []) if (W.includes(k)) { c[k] ||= { n: 0, g: {} }; c[k].n++; for (const g of x.kwGroups || []) c[k].g[g] = (c[k].g[g] || 0) + 1; } }
for (const [k, v] of Object.entries(c)) console.log(` R 글 ${k} ${v.n} | ${JSON.stringify(v.g)}`);
const st = await db.collection("stats").orderBy("__name__", "desc").limit(1).get();
for (const d of st.docs) { const k = Object.entries(d.data().kwIssue || {}).sort((a, b) => b[1] - a[1]).slice(0, 15); console.log(` R 통계 ${d.id} rebuilt=${d.data().rebuiltAt?.toDate?.().toISOString?.()} | ${k.map(([a, b]) => a + ":" + b).join(" ")}`); }
console.log(" R 끝");
