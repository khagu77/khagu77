// 점검(읽기 전용): 보배드림 새 글 멈춤 — 목록 읽기 · 파싱 · 최근 저장 글 · 실행 기록
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const { boardAdapter, parseBoardList } = await import("./src/collectors/community.js");
const { fetchHtml } = await import("./src/util.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const seen = await getState("community_seen");
console.log(" R _ok", JSON.stringify(Object.fromEntries(Object.entries(seen._ok || {}).map(([k, v]) => [k, kst(v)]))));
for (const k of Object.keys(seen).filter((k) => k.startsWith("bobae"))) console.log(" R seen", k, seen[k].length, seen[k].slice(0, 5).join(","));
for (const code of ["national", "freeb"]) {
  const ad = boardAdapter(`https://www.bobaedream.co.kr/list?code=${code}`);
  try {
    const html = await fetchHtml(ad.listUrl(1), { Referer: ad.listUrl(1) });
    const rows = parseBoardList(html, ad);
    console.log(" R", code, "html", html.length, "rows", rows.length, "새(안 본)", rows.filter((r) => !(seen[ad.key] || []).includes(r.id)).length);
    for (const r of rows.slice(0, 6)) console.log(" R  ", r.id, kst(r.date), r.title.slice(0, 40));
  } catch (e) { console.log(" R", code, "rror", e.message); }
}
const st = await getState("watch");
console.log(" R watch.last.bobae", kst((st.last || {}).bobae));
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "bobae").orderBy("collectedAt", "desc").limit(5).select("title", "collectedAt", "time").get();
for (const d of s.docs) console.log(" R 저장", kst(d.data().collectedAt), d.data().title.slice(0, 40));
const runs = (await getState("runs")).items || [];
for (const r of runs.slice(0, 6)) for (const l of r.log || []) if (/커뮤니티/.test(l)) console.log(" R log", kst(r.at), l.slice(0, 160));
