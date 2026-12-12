// 점검(읽기 전용) — Google 뉴스 RSS 링크를 열면 원문 주소·날짜를 알 수 있는지
const u = "https://news.google.com/rss/articles/CBMiVEFVX3lxTE5MVXkyaDdFRnpGUmpRN0wtQ1NpcmIyYWY3d1JGSElMNDdRaTlwU09EN1l0T0pMcm5RdVZTXzVqWTZYR3ItRjZCdy1sUWhiQUE3RVdvMQ?oc=5";
try { const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(8000) }); const h = await r.text();
  console.log(" R", r.status, r.url.slice(0, 120), h.length);
  console.log(" R jtbc 주소", (h.match(/https?:\/\/[^"' ]*jtbc[^"' ]*/) || [""])[0].slice(0, 160));
  console.log(" R 날짜", (h.match(/20\d\d[-.]\d\d[-.]\d\d[T ][\d:]+/g) || []).slice(0, 5).join(" , "));
} catch (e) { console.log(" R 실패", e.message); }
