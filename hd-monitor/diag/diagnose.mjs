// 점검(읽기 전용): 평택제천고속도로 화물차 화재 기사 — 원문 기사 주소가 찾아지는지
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const A = await import("./src/alerts.js");
const since = new Date(Date.now() - 2 * 86400e3);
const snap = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").limit(1500).get();
const hits = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => /평택제천/.test(p.title || "") && /화물차|트럭/.test(p.title || ""));
console.log(" R 찾은 글", hits.length);
for (const p of hits.slice(0, 6)) {
  const o = await A.newsOrig(p);
  console.log(" R 글", p.via || "", "|", String(p.title).slice(0, 50), "|", p.url.slice(0, 60), "| 저장된 원문", p.origUrl || "-", "| 찾은 원문", o ? `${o.orig} (제목 똑같음 ${o.exact})` : "못 찾음");
}
