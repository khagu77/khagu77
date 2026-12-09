// 점검(읽기 전용): '옛 기사 재노출' 판정을 실제 구글 뉴스로 시험
const { _crashTest } = await import("./src/alerts.js");
const { norm } = await import("./src/keywords.js");
const now = Date.now();
for (const title of ["손호영 번개탄 자살 시도, 차량 내부에 화재 발생하자…", "울산 남구서 차량 화재…30대 남성 경상", "충남 천안서 차량 화재...인명피해 없어"]) {
  const x = await (await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: title, hl: "ko", gl: "KR", ceid: "KR:ko" })}`)).text();
  let fresh = 0, old = 0;
  for (const it of (x.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20)) {
    const t = ((it.match(/<title>([^<]*)/) || [])[1] || "").replace(/&amp;/g, "&").replace(/\s+-\s+[^-]+$/, "");
    const at = Date.parse((it.match(/<pubDate>([^<]*)/) || [])[1] || "");
    if (!t || !at || !_crashTest(title, t)) continue;
    const age = now - at;
    if (age < 3 * 86400e3) { if (norm(t) !== norm(title)) fresh++; } else if (age > 30 * 86400e3) old++;
  }
  console.log(" R", title.slice(0, 24), "| 최근 같은 사고", fresh, "| 30일 넘은", old, "→", !fresh && old >= 2 ? "옛 기사로 뺌" : "보냄");
}
