// 점검(읽기 전용): 스페셜타임스 평택제천 기사 본문 확인
const { fetchArticle } = await import("./src/alertAi.js");
const a = await fetchArticle("https://www.specialtimes.co.kr/news/articleView.html?idxno=501029");
for (let i = 0; i < Math.min(a.text.length, 1400); i += 200) console.log(" R 본문", a.text.slice(i, i + 200).replace(/\n/g, " ⏎ "));
const r = await fetch("https://www.specialtimes.co.kr/news/articleView.html?idxno=501029"); const h = await r.text();
console.log(" R og", (h.match(/og:description" content="([^"]*)/) || [])[1]);
const m = h.match(/id="article-view-content-div"[\s\S]{0,1500}/); console.log(" R 기사칸", m ? m[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 600) : "없음");
