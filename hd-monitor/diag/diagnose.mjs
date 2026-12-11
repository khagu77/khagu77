// 점검(읽기 전용) — 네이버 뉴스 검색 화면으로 옛 기사 원래 날짜를 알 수 있나 (외부 조회만, 저장 없음)
const { parseSearchPage } = await import("./src/collectors/naverweb.js");
const { UA } = await import("./src/util.js");
for (const q of ["양천소방서, 양천구 차량 돌진 사고 현장서 2명 구조", "\"양천소방서, 양천구 차량 돌진 사고 현장서 2명 구조\""]) {
  const u = `https://search.naver.com/search.naver?${new URLSearchParams({ where: "news", query: q, sort: "0" })}`;
  const r = await fetch(u, { headers: { "User-Agent": UA } });
  const h = await r.text();
  const rows = parseSearchPage(h, "news");
  console.log(" R", r.status, h.length, rows.length);
  for (const x of rows.slice(0, 8)) console.log(" R  ", String(x.title).slice(0, 45), "|", x.date && new Date(x.date).toISOString(), "|", x.source, "|", (x.extUrl || x.url || "").slice(0, 70));
}
