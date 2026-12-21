// 점검(읽기 전용): KNN 화재 기사 — 글 정보 · 기사 본문 앞부분 · 전달용 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const url = "https://news.knn.co.kr/news/article/196072";
const q = await db.collection("posts").where("url", "==", url).limit(3).get();
const { fetchArticle } = await import("./src/alertAi.js");
const A = await import("./src/alerts.js");
for (const d of q.docs) {
  const p = { id: d.id, ...d.data() };
  console.log(" R 글", JSON.stringify({ title: p.title, desc: String(p.desc || "").slice(0, 300), source: p.source, kw: p.kw, issues: p.issues, aiBrief: p.aiBrief || "", alerted: p.alerted, photoCheck: p.photoCheck ? { aiModel: p.photoCheck.aiModel, why: p.photoCheck.why } : null }));
  const a = await fetchArticle(url);
  console.log(" R 본문길이", a.text.length);
  for (const s of a.text.split(/(?<=다\.)\s+|\n+/).slice(0, 8)) console.log(" R B", s.slice(0, 200));
  p._body = a.text;
  console.log(" R 전달글", JSON.stringify(A.shareText(p)));
}
if (q.empty) console.log(" R 글 없음");
