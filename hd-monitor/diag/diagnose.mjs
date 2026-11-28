// 1회 작업 + 점검: 조회수·댓글수 TOP 다시 채우기(최근 7일) · 대시보드 숫자를 오늘/7일/30일마다 실제 게시물과 대조
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { updateTop } from "./src/topStats.js";
const db = getFirestore(initializeApp(), "hdmon");
const K = (t) => new Date(+t + 9 * 3600e3).toISOString().slice(0, 10);
const now = Date.now();
const today = K(now);
const mid = (d) => +new Date(`${d}T00:00:00+09:00`);
const dayList = (n, endDay = today) => Array.from({ length: n }, (_, i) => K(mid(endDay) - (n - 1 - i) * 86400e3 + 3600e3));
console.log("지금(KST)", new Date(now + 9 * 3600e3).toISOString().slice(0, 16));

// 게시물 30일치 (필요한 칸만)
const F = ["channel", "isIssue", "must", "excluded", "sentiment", "cats", "short", "collectedAt", "time", "source", "sourceId", "views", "comments", "title", "url", "postedAt", "likes", "manualGarbage"];
const start = new Date(mid(today) - 31 * 86400e3);
const [byCol, byTime] = await Promise.all([
  db.collection("posts").where("collectedAt", ">=", start).select(...F).get(),
  db.collection("posts").where("time", ">=", start).select(...F).get(),
]);
console.log("읽은 글: 수집일 기준", byCol.size, "· 작성일 기준", byTime.size);

// 1) TOP 다시 채우기 (최근 7일 · 숫자 있는 글)
const wk = byTime.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.time.toMillis() >= now - 7 * 86400e3 && (typeof p.views === "number" || typeof p.comments === "number"));
await updateTop(wk);
const top = (await db.doc("status/top").get()).data().items;
console.log("TOP 다시 채움:", wk.length, "건 반영 → 보관", top.length, "개");

// 통계 문서
const statDays = dayList(62);
const stats = {};
for (const d of await db.getAll(...statDays.map((k) => db.doc(`stats/${k}`)))) if (d.exists) stats[d.id] = d.data();
console.log("통계 문서 있는 날:", Object.keys(stats).sort()[0], "~", Object.keys(stats).sort().pop(), `(${Object.keys(stats).length}일)`);

const neg = (o) => (o?.neg || 0) + (o?.abuse || 0);
for (const n of [1, 7, 30]) {
  const days = dayList(n), set = new Set(days);
  const S = { total: 0, issue: 0, garbage: 0, neg: 0, cafe_fav: 0, youtube_fav: 0, ytShort: 0, ch: {} };
  for (const k of days) { const s = stats[k]; if (!s) continue; S.total += s.total || 0; S.issue += s.issue || 0; S.garbage += s.garbage || 0; S.neg += neg(s.sentIssue); S.cafe_fav += s.cat?.cafe_fav || 0; S.youtube_fav += s.cat?.youtube_fav || 0; S.ytShort += s.shortCat?.youtube_fav || 0; for (const [c, v] of Object.entries(s.chIssue || {})) S.ch[c] = (S.ch[c] || 0) + v; }
  const R = { total: 0, issue: 0, garbage: 0, neg: 0, cafe_fav: 0, youtube_fav: 0, ytShort: 0, ch: {} };
  for (const d of byCol.docs) { const p = d.data(); if (p.excluded || !set.has(K(p.collectedAt.toMillis()))) continue; R.total++; const iss = p.isIssue || p.must; if (iss) { R.issue++; R.ch[p.channel] = (R.ch[p.channel] || 0) + 1; if (p.sentiment === "neg" || p.sentiment === "abuse") R.neg++; } else R.garbage++; const c = p.cats || []; if (c.includes("cafe_fav")) R.cafe_fav++; if (c.includes("youtube_fav")) { R.youtube_fav++; if (p.short) R.ytShort++; } }
  const prevDays = dayList(n, K(mid(today) - n * 86400e3 + 3600e3));
  const prevTotal = prevDays.reduce((a, k) => a + (stats[k]?.total || 0), 0);
  console.log(`\n== ${n === 1 ? "오늘" : n + "일"} (${days[0]}~${days.at(-1)}) · 비교 기간 ${prevDays[0]}~${prevDays.at(-1)} 전체 ${prevTotal}`);
  for (const k of ["total", "issue", "garbage", "neg", "cafe_fav", "youtube_fav", "ytShort"]) console.log(`  ${k.padEnd(12)} 통계 ${String(S[k]).padStart(7)} | 실제 ${String(R[k]).padStart(7)} ${S[k] === R[k] ? "✔" : "✘ 차이 " + (S[k] - R[k])}`);
  console.log("  채널별 이슈 통계", JSON.stringify(S.ch)); console.log("  채널별 이슈 실제", JSON.stringify(R.ch));
  // 관심 동호회·유튜브 TOP (작성일 · 이슈) — 화면은 최대 1000건까지 읽어 셈
  const from = mid(today) - (n - 1) * 86400e3;
  const fc = {}, fy = {}; let fcN = 0, fyN = 0;
  for (const d of byTime.docs) { const p = d.data(); if (p.time.toMillis() < from) continue; const c = p.cats || []; if (c.includes("cafe_fav")) { fcN++; fc[p.source || p.sourceId] = (fc[p.source || p.sourceId] || 0) + 1; } if (c.includes("youtube_fav")) { fyN++; const k = p.source || p.sourceId; fy[k] ||= [0, 0]; fy[k][0]++; if (p.short) fy[k][1]++; } }
  const t = (o) => Object.entries(o).sort((a, b) => (Array.isArray(b[1]) ? b[1][0] - a[1][0] : b[1] - a[1])).slice(0, 7).map(([k, v]) => `${k}:${Array.isArray(v) ? `${v[0]}(숏${v[1]})` : v}`).join(", ");
  console.log(`  관심 동호회 TOP (글 ${fcN}${fcN > 1000 ? " ⚠ 1000 넘음" : ""}):`, t(fc));
  console.log(`  관심 유튜브 TOP (영상 ${fyN}${fyN > 1000 ? " ⚠ 1000 넘음" : ""}):`, t(fy));
  const tp = top.filter((x) => x.time >= from);
  const best = (k) => tp.filter((x) => x[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 3).map((x) => `${x.channel}:${x[k]}`).join(", ");
  console.log(`  조회수 TOP: ${best("views")} | 댓글수 TOP: ${best("comments")}`);
}
