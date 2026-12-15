// 점검(읽기 전용): 카페 사고 우선 줄 동작 · '전기차 화재 관련' 글 수집 여부
import { initializeApp } from "firebase-admin/app";
initializeApp();
await new Promise((r) => setTimeout(r, 6 * 60e3));
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 3)) console.log(" R", kst(r.at), (r.log || []).filter((x) => /네이버 검색 화면/.test(x)).join(" / "));
const q = await db.collection("posts").where("title", "==", "전기차 화재 관련").get();
for (const d of q.docs) { const p = d.data(); console.log(" R 찾음", p.source, p.url, kst(p.collectedAt), "isIssue", p.isIssue, "kw", JSON.stringify(p.kw), "via", p.via, "query", p.query); }
if (!q.size) console.log(" R 아직 없음");
