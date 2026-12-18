// 점검(읽기 전용): 유튜브 분석 시스템 동기화 첫 실행 결과 · 8QUa1Up9RKU 저장 여부
const { db } = await import("./src/db.js");
const { hash, canonicalUrl } = await import("./src/util.js");
const s = (await db.doc("state/yt_sync").get()).data() || {};
for (const r of (s.runs || []).slice(0, 3)) console.log(" R 실행", r.at?.toDate?.().toISOString(), r.ms + "ms", "found", r.found, "missing", r.missing, "created", r.created, "|", (r.log || []).join(" / ").slice(0, 400), "|", (r.vids || []).join(","));
console.log(" R seen", Object.keys(s.seen || {}).length);
for (const v of ["8QUa1Up9RKU", "XVJoafUwcBU", "6Lr7aId0uGc"]) {
  const d = await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${v}`))}`).get();
  const p = d.data();
  console.log(" R 글", v, d.exists ? [p.title?.slice(0, 40), p.source, p.via, "이슈", p.isIssue, "알림", p.alert, "ytSys", p.ytSys, "조회", p.views, "숏츠", p.short, "게시", p.postedAt?.toDate?.().toISOString()].join(" | ") : "없음");
}
