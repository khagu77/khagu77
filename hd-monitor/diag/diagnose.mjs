// 점검(읽기 전용): 용인 아파트 화재 종합 기사 — 원문 주소 못 찾은 원인·요약 확인
import { db } from "./src/db.js";
import { gnewsDecode, newsOrig, shareText, shareUrl } from "./src/alerts.js";
const since = new Date(Date.now() - 6 * 3600e3);
const q = await db.collection("posts").where("collectedAt", ">=", since).get();
const hit = q.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => /용인 아파트 화재/.test(x.title || ""));
for (const p of hit) {
  console.log(` R 글 ${p.id} | ${p.channel} via=${p.via} src=${p.source} | ${p.title}`);
  console.log(` R 주소 ${p.url} | origUrl=${p.origUrl || ""}`);
  console.log(` R 요약 aiBrief=${p.aiBrief || ""} | aiCar=${p.aiCar || ""} aiCause=${p.aiCause || ""} multi=${p.multi || ""}`);
  console.log(` R 설명 ${String(p.desc || "").slice(0, 300)}`);
  console.log(` R 알림 alerted=${p.alerted} alertedAt=${p.alertedAt?.toDate?.().toISOString()} | 키 ${Object.keys(p).join(",").slice(0, 400)}`);
  console.log(` R 전달 ${shareText(p)} | ${shareUrl(p)}`);
  const t0 = Date.now(); const dec = await gnewsDecode(p.url); console.log(` R 바로풀기 ${Date.now() - t0}ms | ${dec || "실패"}`);
  if (!dec && /news\.google\./.test(p.url || "")) {
    try {
      const id = (String(p.url).match(/articles\/([\w-]+)/) || [])[1];
      const r = await fetch(`https://news.google.com/rss/articles/${id}?hl=ko&gl=KR&ceid=KR:ko`, { signal: AbortSignal.timeout(7000) });
      const h = await r.text();
      console.log(` R 페이지 ${r.status} len=${h.length} sg=${/data-n-a-sg=/.test(h)} ts=${/data-n-a-ts=/.test(h)} | ${h.slice(0, 160).replace(/\s+/g, " ")}`);
    } catch (e) { console.log(` R 페이지 오류 ${e.message}`); }
  }
  const t1 = Date.now(); const o = await newsOrig(p); console.log(` R 원문찾기 ${Date.now() - t1}ms | ${JSON.stringify(o)}`);
}
if (!hit.length) console.log(" R 글 없음");
console.log(" R 끝");
