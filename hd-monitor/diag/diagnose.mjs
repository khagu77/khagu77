// 점검(읽기 전용): Google 뉴스 수집 상태 · 우선 검색어 결과
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const m = (await db.doc("status/main").get()).data() || {};
console.log("LAST", m.lastRun?.at?.toDate?.().toISOString(), (m.lastRun?.log || []).filter((x) => /Google|네이버|저장/.test(x)).join(" / ").slice(0, 400));
const g = await getState("gnews");
console.log("GNEWS", JSON.stringify({ pauseUntil: g.pauseUntil ? new Date(g.pauseUntil).toISOString() : null, fails: g.fails, limitedAt: g.limitedAt }));
const r = await fetch("https://news.google.com/rss/search?" + new URLSearchParams({ q: '"승용차 화재" OR (차량 화재) when:1d', hl: "ko", gl: "KR", ceid: "KR:ko" }));
const t = await r.text();
console.log("RSS", r.status, (t.match(/<title>[^<]*승용차[^<]*<\/title>/g) || []).slice(0, 8).join(" | ").slice(0, 600));
