// 점검(읽기 전용): 오늘 아침 언론 수집 — 사용자가 알려준 기사 2건이 있는지 · 언론 수집 경로별 최근 상황
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const from = new Date("2026-12-06T08:00:00+09:00");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await db.collection("posts").where("cats", "array-contains", "all").where("collectedAt", ">=", from).orderBy("collectedAt", "desc").select("title", "url", "channel", "via", "source", "site", "isIssue", "must", "excluded", "collectedAt", "time", "kw").get();
const ps = s.docs.map((d) => ({ id: d.id, ...d.data() }));
const news = ps.filter((p) => p.channel === "news");
console.log(" R 08시 이후 전체", ps.length, "언론", news.length, "이슈", news.filter((p) => p.isIssue || p.must).length);
const via = {}; for (const p of news) via[p.via || "?"] = (via[p.via || "?"] || 0) + 1; console.log(" R 언론 경로별", JSON.stringify(via));
const byH = {}; for (const p of news) { const h = kst(p.collectedAt).slice(6, 8); byH[h] = (byH[h] || 0) + 1; } console.log(" R 언론 수집 시각별(KST 시)", JSON.stringify(byH));
for (const p of ps.filter((p) => /0003487192|3773536|아반떼값|깎아주자/.test(`${p.url} ${p.title}`))) console.log(" R 찾음", p.channel, p.via, kst(p.time), "수집", kst(p.collectedAt), p.isIssue ? "이슈" : "가비지", p.excluded ? "제외" : "", p.title, p.url);
const ex = await db.collection("posts").where("url", ">=", "https://n.news.naver.com/mnews/article/032/0003487192").where("url", "<", "https://n.news.naver.com/mnews/article/032/0003487193").limit(3).get().catch((e) => ({ docs: [], e }));
console.log(" R url 직접 조회", ex.e ? "불가 " + String(ex.e.message).slice(0, 60) : ex.docs.length);
for (const p of news.slice(0, 8)) console.log(" R 최근 언론", kst(p.collectedAt), p.via, (p.title || "").slice(0, 40));
for (const k of ["gnews", "ext_last", "extension", "naver_ext", "collect_last"]) { const d = await db.doc(`state/${k}`).get(); if (d.exists) console.log(" R state", k, JSON.stringify(d.data()).slice(0, 200)); }
const live = await db.doc("status/live").get(); console.log(" R live", JSON.stringify(live.data() || {}).slice(0, 600));
