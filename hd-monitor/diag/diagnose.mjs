// 점검(읽기 전용): 오늘 '싼타페' 언론 기사 수집 여부
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const u = "https://n.news.naver.com/mnews/article/468/0001286502";
for (const f of ["url", "naverUrl", "extUrl"]) { const s = await db.collection("posts").where(f, "==", u).get(); for (const d of s.docs) { const p = d.data(); console.log(" R 이 기사", f, d.id, k(p.collectedAt), p.title, JSON.stringify({ iss: p.isIssue, ex: p.excluded, g: p.kwGroups, via: p.via })); } }
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 12 * 3600e3)).where("channel", "==", "news").select("title", "collectedAt", "time", "isIssue", "excluded", "via", "source").get();
const rows = snap.docs.map((d) => d.data()).filter((p) => /싼타페|산타페|santa\s*fe/i.test(p.title || ""));
console.log(" R 12시간 언론", snap.size, "건 · 싼타페 제목", rows.length);
for (const p of rows.slice(0, 30)) console.log(" R", k(p.time), "수집", k(p.collectedAt), p.isIssue ? "이슈" : "가비지", p.excluded ? "제외" : "", "|", String(p.title).slice(0, 50), "|", p.source, p.via);
const s = (await db.doc("settings/main").get()).data() || {};
const qs = JSON.stringify(s).match(/싼타페[^"]{0,20}/g) || [];
console.log(" R 설정 속 싼타페", [...new Set(qs)].slice(0, 10).join(" / "));
const st = (await db.doc("status/main").get()).data() || {};
console.log(" R 마지막 수집", k(st.lastRun?.at), JSON.stringify({ fetched: st.lastRun?.fetched, created: st.lastRun?.created }));
const runs = (await getState("runs")).items || [];
for (const l of runs.slice(0, 4).flatMap((r) => (r.log || []).map((l) => `${k(r.at)} ${l}`)).filter((l) => /뉴스|news|언론|오류|막힘|네이버/.test(l)).slice(0, 15)) console.log(" R 로그", l.slice(0, 200));
