// 점검(읽기 전용) — 카카오(다음) 웹 검색 API로 기사 제목을 찾으면 원문 날짜가 나오는지
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { getSecrets } = await import("./src/db.js");
const sec = await getSecrets();
for (const q of ["서울 관악터널 주행 중 차량서 화재", "달리던 SUV서 갑자기 연기...순식간에 불길 휩싸여 '전소'"]) {
  const r = await fetch(`https://dapi.kakao.com/v2/search/web?${new URLSearchParams({ query: q, size: "10" })}`, { headers: { Authorization: `KakaoAK ${sec.kakaoRestKey}` } });
  const j = await r.json().catch(() => ({}));
  console.log(" R", r.status, q.slice(0, 20), "| 결과", (j.documents || []).length);
  for (const d of (j.documents || []).slice(0, 6)) console.log(" R   ", d.datetime?.slice(0, 10), "|", d.url.slice(0, 70), "|", d.title.replace(/<[^>]+>/g, "").slice(0, 40));
}
