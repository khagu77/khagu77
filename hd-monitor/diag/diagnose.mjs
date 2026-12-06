// 점검(읽기 전용): 언론 수집 한 바퀴 길이 · 사용자가 알려준 기사 2건
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getState } = await import("./src/db.js");
const { buildContext } = await import("./src/classify.js");
const { collectQueries } = await import("./src/keywords.js");
const st = await getSettings(true);
const qs = collectQueries(buildContext(st).compiled);
const kinds = ["news", "blog", "cafe"].filter((k) => st.collect.naver?.[k]);
console.log(" R 검색어", qs.length, "네이버 종류", kinds.join(","), "도우미 1회", Number(st.collect.extNaverPerRun) || 12, "| 구글 1회", Number(st.collect.googleNewsPerTick) || 20, "googleNews", st.collect.googleNews);
console.log(" R 검색어 예", qs.slice(0, 40).join(" / "));
const g = await getState("gnews"); console.log(" R gnews", JSON.stringify({ i: g.i, strikes: g.strikes, pause: g.pauseUntil ? new Date(g.pauseUntil + 9 * 3600e3).toISOString().slice(11, 16) : null }));
const from = new Date("2026-12-06T09:30:00+09:00");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await db.collection("posts").where("cats", "array-contains", "all").where("collectedAt", ">=", from).orderBy("collectedAt", "desc").select("title", "url", "channel", "via", "isIssue", "collectedAt", "time", "kw", "query").get();
for (const d of s.docs) { const p = d.data(); if (/봉평|아반떼값|깎아주자|3중 추돌|0003487192|3773536/.test(`${p.title} ${p.url}`)) console.log(" R 찾음", p.channel, p.via, "게시", kst(p.time), "수집", kst(p.collectedAt), p.isIssue ? "이슈" : "가비지", p.title, p.url); }
console.log(" R 09:30 이후 글", s.size);
