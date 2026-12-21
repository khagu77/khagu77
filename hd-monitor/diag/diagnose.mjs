// 점검(읽기 전용): 구글 뉴스 글 → 언론사 주소(RSS source) → 그 언론사 사이트 기사 검색으로 원문 찾기 시험
const title = "[속보] 평택제천고속도로 화물차 화재발생으로 평택방향 차단 중";
const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: title, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(8000) });
const xml = await r.text();
const it = (xml.match(/<item>[\s\S]*?<\/item>/g) || []).find((x) => /평택제천/.test(x));
console.log(" R rss", r.status, it ? (it.match(/<source[^>]*>[^<]*/) || [])[0] : "없음");
const site = (it?.match(/<source url="([^"]+)"/) || [])[1];
if (site) {
  for (const path of [`/news/articleList.html?sc_area=A&view_type=sm&sc_word=`, `/news/articleList.html?sc_word=`]) {
    const u = `${site.replace(/\/$/, "")}${path}${encodeURIComponent("평택제천고속도로 화물차")}`;
    const s = await fetch(u, { signal: AbortSignal.timeout(8000) }).catch((e) => ({ ok: false, status: e.message }));
    const h = s.ok ? await s.text() : "";
    const links = [...h.matchAll(/href="([^"]*articleView\.html\?idxno=\d+)"[^>]*>([\s\S]{0,200}?)<\/a>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()]).filter((x) => /평택제천/.test(x[1])).slice(0, 4);
    console.log(" R site", s.status, "링크", (h.match(/articleView\.html\?idxno=/g) || []).length, "501029있음", h.includes("501029"), u.slice(0, 80), JSON.stringify(links).slice(0, 400));
  }
}
