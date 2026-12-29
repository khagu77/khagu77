// 점검(읽기 전용): 사용자가 준 12-29 동호회 응대·결품 글 8건이 어떻게 수집·분류됐는지 · 12-29 통계
import { db } from "./src/db.js";
const ids = ["allfm01/2197822", "allfm01/2197825", "allfm01/2197836", "allfm01/2197972", "allfm01/2198007", "cafeclip/1329962", "cafeclip/1330021", "ioniq9owners/55116"];
const s = await db.collection("posts").orderBy("collectedAt", "desc").limit(2500).select("title", "url", "source", "itype", "itypeKw", "isIssue", "garbage", "excluded", "kw", "kwGroups", "sentiment", "postedAt", "fav", "cats").get();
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
process.exit(0);
