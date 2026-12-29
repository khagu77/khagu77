// 점검(읽기 전용): 수집 안 된 동호회 글 2건 원인 — 근처 저장 글의 수집 경로·검색어 · 두 글 공개 여부·제목 (네이버 카페 글 정보 4회 조회)
import { db } from "./src/db.js";
const s0 = 0; const s = await db.collection("posts").where("postedAt", ">=", new Date("2026-12-29T00:00:00Z")).where("postedAt", "<", new Date("2026-12-29T12:00:00Z")).limit(5000).select("url", "via", "query", "title", "source", "fav").get();
const viaN = {};
for (const d of s.docs) {
  const x = d.data(); const u = String(x.url || "");
  if (!/cafe\.naver\.com\/(allfm01|ioniq9owners|cafeclip)\//.test(u)) continue;
  viaN[x.via || "?"] = (viaN[x.via || "?"] || 0) + 1;
  if (/\D(2197822|2197836|2197972|2198007|1329962|1330021|55130)(?!\d)/.test(u)) console.log(" R 저장글", u.split("/").slice(-2).join("/"), "| via", x.via, "| 검색어", JSON.stringify(x.query || ""), "|", String(x.title).slice(0, 30));
}
console.log(" R 세 동호회 수집 경로", JSON.stringify(viaN));
const UA = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", referer: "https://cafe.naver.com/" };
for (const [club, aid] of [["allfm01", 2197825], ["ioniq9owners", 55116], ["allfm01", 2197836], ["ioniq9owners", 55130]]) {
  try {
    const g = await (await fetch(`https://apis.naver.com/cafe-web/cafe2/CafeGateInfo.json?cluburl=${club}`, { headers: UA })).json();
    const cid = g?.message?.result?.cafeInfoView?.cafeId;
    const r = await fetch(`https://apis.naver.com/cafe-web/cafe-articleapi/v2.1/cafes/${cid}/articles/${aid}?useCafeId=true`, { headers: UA });
    const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {}
    const a = j?.result?.article;
    console.log(" R 글", club, aid, "| cafeId", cid, "| HTTP", r.status, "| 제목", a?.subject || "", "| 게시판", a?.menu?.name || "", "| 공개", a ? "읽힘" : "", "| 오류", JSON.stringify(j?.result?.errorCode || j?.message?.error || "").slice(0, 120), j?.result?.reason || "");
    if (a) console.log(" R 본문", String(a.contentHtml || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 400));
  } catch (e) { console.log(" R 글 조회 실패", club, aid, e.message); }
}
process.exit(0);
