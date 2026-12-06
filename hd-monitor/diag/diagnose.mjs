// 점검(읽기 전용): 수집 도우미 1.7.0 언론 전용 줄 동작 확인 — 최근 실행 기록 · 묶음(|) 검색으로 들어온 언론 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const runs = (await getState("ext_runs")).items || [];
for (const r of runs.slice(0, 10)) console.log(" R 실행", kst(r.at), r.client, "| 받음", r.received, "새", r.created, "|", r.naver);
const from = new Date(Date.now() - 90 * 60e3);
const s = await db.collection("posts").where("cats", "array-contains", "all").where("collectedAt", ">=", from).orderBy("collectedAt", "desc").select("title", "channel", "via", "query", "isIssue", "collectedAt", "alert").get();
const news = s.docs.map((d) => d.data()).filter((p) => p.channel === "news");
const byQ = {}; for (const p of news) { const k = (p.query || "?").includes("|") ? "묶음(|)" : (p.via || "?"); byQ[k] = (byQ[k] || 0) + 1; }
console.log(" R 최근 90분 언론", news.length, "이슈", news.filter((p) => p.isIssue).length, JSON.stringify(byQ));
for (const p of news.filter((p) => (p.query || "").includes("|")).slice(0, 6)) console.log(" R 묶음", kst(p.collectedAt), "[", p.query, "]", (p.title || "").slice(0, 40));
const qs = {}; for (const p of news.filter((p) => p.via?.startsWith("ext"))) qs[p.query] = (qs[p.query] || 0) + 1;
console.log(" R 도우미 언론 검색어별", JSON.stringify(qs).slice(0, 600));
