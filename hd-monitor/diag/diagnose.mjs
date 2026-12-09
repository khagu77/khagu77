// 점검(읽기 전용): 구글 뉴스 링크에서 원문 주소·작성일을 알 수 있는지
const u = "https://news.google.com/rss/articles/CBMiVEFVX3lxTE1Fb1lxNnpkeUxPRkxoQVVLR25Eazg1UE1Fdzl5OWVDLXpVS0xLQ3JpcWdIRHFxUjV5bWRGeGhUbkhndmtFLTJkRHJqbjRFWW45NEd2OA?oc=5";
const r = await fetch(u, { redirect: "follow" });
const h = await r.text();
console.log(" R 상태", r.status, r.url.slice(0, 120), "길이", h.length);
console.log(" R jtbc 주소", [...new Set(h.match(/https?:\/\/news\.jtbc\.co\.kr[^"'<\s]*/g) || [])].slice(0, 3).join(" "));
console.log(" R data 속성", (h.match(/data-n-a-[a-z]+="[^"]{0,60}/g) || []).slice(0, 4).join(" | "));
const q = "https://news.google.com/rss/search?q=" + encodeURIComponent("손호영 번개탄") + "&hl=ko&gl=KR&ceid=KR:ko";
const x = await (await fetch(q)).text();
for (const it of (x.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 3)) console.log(" R RSS", (it.match(/<title>([^<]*)/) || [])[1]?.slice(0, 40), "|", (it.match(/<pubDate>([^<]*)/) || [])[1], "|", (it.match(/<source url="([^"]*)/) || [])[1]);
