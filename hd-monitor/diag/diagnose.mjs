// 점검(읽기 전용): 네이버 카페 게시판 목록 응답 모양 (전기차 동호회 · 2회 조회)
const UA = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", referer: "https://cafe.naver.com/" };
for (const u of [`https://apis.naver.com/cafe-web/cafe2/ArticleListV2dot1.json?search.clubid=21771803&search.queryType=lastArticle&search.menuid=&search.page=1&search.perPage=50`, `https://apis.naver.com/cafe-web/cafe-boardlist-api/v1/cafes/21771803/menus/0/articles?page=1&pageSize=50&sortBy=TIME&viewType=L`]) {
  const r = await fetch(u, { headers: UA }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  const list = j?.message?.result?.articleList || j?.result?.articleList || [];
  const a = list[0]?.item || list[0];
  console.log(" R", u.slice(30, 75), "| HTTP", r.status, "| 글", list.length, "| 키", a ? Object.keys(a).slice(0, 40).join(",") : t.slice(0, 200));
  if (a) console.log(" R 예", a.articleId, a.subject, a.writeDateTimestamp, a.readCount, a.commentCount);
}
process.exit(0);
