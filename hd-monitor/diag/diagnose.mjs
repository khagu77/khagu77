// 점검(읽기 전용) — 구글 뉴스 RSS 'before:' 검색으로 옛 기사 재노출을 알아낼 수 있는지 (확인된 옛 기사 2건 + 진짜 새 기사 1건)
const day = (ms) => new Date(Date.now() - ms).toISOString().slice(0, 10);
for (const t of ["서울 관악터널 주행 중 차량서 화재", "손호영 번개탄 자살 시도, 차량 내부에 화재 발생하자", "약수역 인도로 승용차 돌진해 2명 사망·1명 부상"]) {
  for (const q of [`"${t}" before:${day(3 * 86400e3)}`, `"${t}"`]) {
    const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(8000) });
    const items = ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 5).map((it) => `${new Date((it.match(/<pubDate>([^<]*)/) || [])[1]).toISOString().slice(0, 10)} ${((it.match(/<title>([^<]*)/) || [])[1] || "").slice(0, 34)}`);
    console.log(" R", r.status, q.slice(0, 50), "→", items.length, "|", items.join(" / "));
  }
}
