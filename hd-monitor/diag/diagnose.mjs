// 점검(읽기 전용) — 구글 뉴스가 옛 기사를 오늘 날짜로 내보낼 때 알아낼 단서 찾기 (외부 조회만, 저장 없음)
const title = "양천소방서, 양천구 차량 돌진 사고 현장서 2명 구조";
for (const q of [title, `${title} when:1d`, `"${title}"`]) {
  const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q, hl: "ko", gl: "KR", ceid: "KR:ko" })}`);
  const x = await r.text();
  for (const it of (x.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 6)) console.log(" R", q.slice(-10), (it.match(/<title>([^<]*)/) || [])[1]?.slice(0, 50), "|", (it.match(/<pubDate>([^<]*)/) || [])[1], "|", (it.match(/<source url="([^"]*)/) || [])[1]);
}
const u = "https://news.google.com/rss/articles/CBMidEFVX3lxTFBYLUt1U212dVhBZG9VQTM1S0Q5MnREeWVKVDdULVhLYkdfLUh3WEdpX0VYbnF6OFZUMWZnNlpsanNTWXNwNGxJcUtkUTNEeUNBcXg3MHJrOGE3NTU2VkNGNXVUZEZtNU5EWmxkZVJFb0xzUEs0?oc=5";
const r = await fetch(u, { redirect: "follow" }); const h = await r.text();
console.log(" R art", r.status, r.url.slice(0, 120), h.length, (h.match(/published_time[^>]{0,80}/) || [])[0], (h.match(/data-n-a-sg="[^"]+"|data-n-a-ts="[^"]+"/g) || []).join(" "));
const r2 = await fetch("https://www.fpn119.co.kr/search/?q=" + encodeURIComponent("양천소방서 차량 돌진")).catch((e) => ({ status: String(e) }));
console.log(" R fpn", r2.status);
