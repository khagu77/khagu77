// 점검(읽기 전용): 평택제천 기사 — 원문 주소 풀기 + 전달용 글 확인 (데이터 안 바꿈)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const A = await import("./src/alerts.js");
const { fetchArticle } = await import("./src/alertAi.js");
const since = new Date(Date.now() - 2 * 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").limit(3000).get();
const ps = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.channel === "news" && /news\.google\./.test(p.url || ""));
const p = ps.find((x) => /평택제천/.test(x.title || ""));
if (p) {
  const o = await A.newsOrig(p);
  console.log(" R 원문", o ? `${o.orig} · 날짜 ${o.at ? new Date(o.at + 9 * 3600e3).toISOString().slice(0, 16) : "-"}` : "못 찾음");
  if (o) { p._orig = o.orig; const a = await fetchArticle(o.orig); p._body = a.text; console.log(" R 본문", a.text.slice(0, 160).replace(/\n/g, " ")); }
  console.log(" R 전달 글", A.shareText(p).replace(/\n/g, " / "));
}
// 다른 구글 뉴스 글 5건도 풀리는지
let ok = 0;
for (const x of ps.slice(0, 5)) { const u = await A.gnewsDecode(x.url); if (u) ok++; console.log(" R 풀기", u ? u.slice(0, 70) : "실패", "|", String(x.title).slice(0, 30)); }
console.log(" R 풀림", ok, "/", Math.min(5, ps.length));
