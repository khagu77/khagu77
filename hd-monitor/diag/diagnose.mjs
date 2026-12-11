// 점검(읽기 전용) — 네이버 뉴스 검색으로 옛 기사 원래 날짜를 알 수 있나 (키 값은 출력 안 함, 저장 없음)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { getSecrets } = await import("./src/db.js");
const { parseKeys } = await import("./src/collectors/naver.js");
const sec = await getSecrets(); console.log(" R keys", Object.keys(sec).join(","), typeof sec.naverKeys, String(sec.naverKeys || "").split(/\n/).length);
const [key] = parseKeys(sec.naverKeys); if (!key) process.exit(0);
for (const query of ["양천소방서, 양천구 차량 돌진 사고 현장서 2명 구조", "양천소방서 양천구 차량 돌진 사고 현장서 2명 구조"]) {
  const r = await fetch(`https://openapi.naver.com/v1/search/news.json?${new URLSearchParams({ query, display: "10", sort: "sim" })}`, { headers: { "X-Naver-Client-Id": key.id, "X-Naver-Client-Secret": key.secret } });
  const j = await r.json();
  console.log(" R", r.status, j.total);
  for (const it of j.items || []) console.log(" R  ", it.title.replace(/<[^>]+>/g, "").slice(0, 50), "|", it.pubDate, "|", it.originallink);
}
