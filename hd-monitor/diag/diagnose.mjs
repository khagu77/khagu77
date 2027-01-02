// 점검(읽기 전용): 관심 동호회·커뮤니티 — 어제 07:30 ~ 오늘 07:30 수집·이슈 수 (부정 이슈 확장 프로그램 수치와 비교용)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getState } = await import("./src/db.js");
const s = await getSettings();
const fav = s.favCafes || [];
console.log(" R 관심 동호회", fav.length, "곳");
const end = Date.parse("2027-01-02T07:30:00+09:00"), start = end - 864e5;
const snap = await db.collection("posts").where("postedAt", ">=", new Date(start)).where("postedAt", "<", new Date(end)).select("channel", "via", "fav", "favList", "isIssue", "must", "itype", "sentiment", "sourceId", "source", "manualGarbage", "dupOf").get();
const P = snap.docs.map((d) => d.data());
console.log(" R 기간 글 전체", P.length);
const cafe = P.filter((p) => p.channel === "cafe"), comm = P.filter((p) => p.channel === "community");
const fv = cafe.filter((p) => p.fav);
const cnt = (a, f) => { const m = {}; for (const p of a) { const k = f(p); m[k] = (m[k] || 0) + 1; } return JSON.stringify(m); };
console.log(" R 동호회 글", cafe.length, "| 관심 동호회", fv.length, "| 그중 게시판 목록으로", fv.filter((p) => p.favList || /cafelist/.test(p.via || "")).length, "| 경로", cnt(fv, (p) => p.via || "-"));
const iss = (p) => (p.isIssue || p.must) && !p.manualGarbage;
console.log(" R 관심 동호회 이슈", fv.filter(iss).length, "| 부정", fv.filter((p) => iss(p) && p.sentiment === "negative").length, "| 구분", cnt(fv.filter(iss), (p) => p.itype || "없음"));
console.log(" R 관심 동호회 카페별 글수", cnt(fv, (p) => p.sourceId).slice(0, 700));
console.log(" R 커뮤니티 글", comm.length, "| 이슈", comm.filter(iss).length, "| 부정", comm.filter((p) => iss(p) && p.sentiment === "negative").length, "| 출처", cnt(comm, (p) => p.source).slice(0, 300));
const ext = (await getState("ext_runs")).items || [];
{ const rs = ext.filter((r) => { const t = r.at?.toMillis?.() || +new Date(r.at || 0); return t >= start && t < end; }); const L = rs.flatMap((r) => (r.log || []).filter((l) => /관심 동호회/.test(l))); console.log(" R 도우미 기록 수", rs.length, "| 관심 동호회 줄", L.length, "| 쉼", L.filter((l) => /쉼/.test(l)).length, "| 막힘", L.filter((l) => /막혀/.test(l)).length, "| 새 글 합", L.reduce((a, l) => a + (+(l.match(/새 글 (\d+)건 \(본문/) || [])[1] || 0), 0)); }
console.log(" R 끝");
