// 점검(읽기 전용) — 네이버 뉴스 기사 사진을 왜 못 읽는지 (응답 코드 · 글에 저장된 다른 주소·사진)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const p = (await db.doc("posts/52c91f5e5ea5fc36b95d").get()).data() || {};
console.log(" R 글 필드", Object.keys(p).join(","));
console.log(" R", JSON.stringify({ url: p.url, origUrl: p.origUrl, img: p.img || p.thumb || p.image, via: p.via, source: p.source, relUrls: p._relUrls }).slice(0, 500));
for (const u of [p.url, p.origUrl].filter(Boolean)) {
  try { const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(7000) }); const h = await r.text(); console.log(" R fetch", r.status, r.headers.get("content-type"), h.length, (h.match(/og:image[^>]+/) || [""])[0].slice(0, 160)); } catch (e) { console.log(" R fetch 실패", e.message); }
}
