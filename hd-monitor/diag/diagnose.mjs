// 점검(읽기 전용): 사용자가 준 12-29 동호회 응대·결품 글 8건이 어떻게 수집·분류됐는지 · 12-29 통계
import { db } from "./src/db.js";
const ids = ["allfm01/2197822", "allfm01/2197825", "allfm01/2197836", "allfm01/2197972", "allfm01/2198007", "cafeclip/1329962", "cafeclip/1330021", "ioniq9owners/55116"];
const s = await db.collection("posts").where("postedAt", ">=", new Date("2026-12-28T15:00:00Z")).where("postedAt", "<", new Date("2026-12-29T15:00:00Z")).limit(5000).select("title", "url", "source", "itype", "itypeKw", "isIssue", "garbage", "excluded", "kw", "kwGroups", "sentiment", "postedAt", "fav", "cats", "collectedAt", "channel").get();
const seen = new Set();
for (const d of s.docs) {
  const x = d.data(); const u = String(x.url || "");
  const hit = ids.find((i) => new RegExp(`\\D${i.split("/")[1]}(?!\\d)`).test(u));
  if (!hit || seen.has(hit)) continue; seen.add(hit);
  console.log(" R", hit, "| it", JSON.stringify(x.itype || ""), "| 이슈", !!x.isIssue, "| 가비지", !!x.garbage, "| 제외", !!x.excluded, "| 성향", x.sentiment, "| kw", JSON.stringify(x.kw || []).slice(0, 80), "| grp", JSON.stringify(x.kwGroups || []), "| 작성", x.postedAt?.toDate?.().toISOString(), "|", String(x.title).slice(0, 40));
}
for (const i of ids) if (!seen.has(i)) console.log(" R 없음", i);
const last = s.docs[s.docs.length - 1]?.data(); console.log(" R 범위 끝", last?.collectedAt?.toDate?.().toISOString());
const ex = s.docs.find((d) => String(d.data().url).includes("cafe.naver")); console.log(" R 동호회 주소 예", ex?.data().url);
for (const day of ["2026-12-29", "2026-12-30"]) { const st = (await db.doc(`stats/${day}`).get()).data() || {}; console.log(" R 통계", day, JSON.stringify(st.itype || {}), "svc", JSON.stringify(st.svcAt || {})); }
// 근처 글 번호가 들어왔는지 (수집은 됐는데 이 글만 빠졌는지, 그 시간대 통째로 빠졌는지)
for (const [cl, lo, hi] of [["allfm01", 2197700, 2198100], ["cafeclip", 1329900, 1330100], ["ioniq9owners", 55050, 55150]]) {
  const near = s.docs.map((d) => d.data()).filter((x) => String(x.url).includes(`/${cl}/`)).map((x) => [Number((String(x.url).match(/(\d+)(?:\D*)$/) || [])[1]), x]).filter(([n]) => n >= lo && n <= hi).sort((a, b) => a[0] - b[0]);
  console.log(" R 근처", cl, near.length, near.slice(0, 40).map(([n, x]) => `${n}${x.isIssue ? "*" : ""}${x.itype ? ":" + x.itype : ""}`).join(" "));
}
const st = (await db.doc("state/cafe_book").get().catch(() => null))?.data?.();
process.exit(0);
