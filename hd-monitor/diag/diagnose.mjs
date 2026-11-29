// 점검(읽기 전용): 네이버 뉴스 기사 화면에 댓글 수가 들어 있는지 · 틀(iframe) 허용 여부
const r = await fetch("https://n.news.naver.com/mnews/article/001/0016469544", { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36" } });
const h = await r.text();
console.log("status", r.status, "len", h.length, "x-frame-options", r.headers.get("x-frame-options"), "csp", (r.headers.get("content-security-policy") || "").slice(0, 200));
for (const re of [/comment_count[^<]{0,80}/g, /cmtcount[^<]{0,120}/g, /commentCount["']?\s*[:=]\s*["']?\d+/g, /data-comment[^>]{0,80}/g]) console.log(re, (h.match(re) || []).slice(0, 4));
