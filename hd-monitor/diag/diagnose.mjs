// 점검(읽기 전용) — 원문 기사에서 작성일 읽기 (외부 조회만, 저장 없음)
const { UA } = await import("./src/util.js");
const r = await fetch("http://fpn119.co.kr/186689", { headers: { "User-Agent": UA }, redirect: "follow" });
const h = await r.text();
console.log(" R", r.status, r.url, h.length);
for (const m of h.match(/<meta[^>]+(published|date|time)[^>]*>/gi) || []) console.log(" R  ", m.slice(0, 160));
console.log(" R ld", (h.match(/"datePublished"\s*:\s*"[^"]+"/) || [])[0]);
const u = `https://search.naver.com/search.naver?${new URLSearchParams({ where: "news", query: "양천소방서, 양천구 차량 돌진 사고 현장서 2명 구조", sort: "0" })}`;
const s = await (await fetch(u, { headers: { "User-Agent": UA } })).text();
const i = s.indexOf("fpn119.co.kr/186689"); console.log(" R near", s.slice(Math.max(0, i - 1500), i + 300).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 600));
