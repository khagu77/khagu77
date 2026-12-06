// 점검(읽기 전용): 보배드림 목록의 새 글들이 왜 저장 안 되는지 — 운영 설정으로 분류해 봄 · 저장 여부
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { getSettings } = await import("./src/db.js");
const { boardAdapter, parseBoardList } = await import("./src/collectors/community.js");
const { buildContext, classify } = await import("./src/classify.js");
const { fetchHtml } = await import("./src/util.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const settings = await getSettings();
console.log(" R boards", JSON.stringify((settings.boards || []).map((b) => b.url)));
const ctx = buildContext(settings);
for (const code of ["national", "freeb"]) {
  const ad = boardAdapter(`https://www.bobaedream.co.kr/list?code=${code}`);
  const rows = parseBoardList(await fetchHtml(ad.listUrl(1), { Referer: ad.listUrl(1) }), ad);
  let hit = 0;
  for (const r of rows) {
    const c = classify({ channel: "bobae", title: r.title, desc: "", url: ad.articleUrl(r.id), source: "보배", sourceId: ad.key, requireMatch: true, via: "community" }, ctx);
    if (c) hit++;
    if (r.date && Date.now() - r.date < 864e5) console.log(" R", code, kst(r.date), c ? `저장대상 tg=${JSON.stringify(c.targets)} kw=${JSON.stringify(c.kw)}` : "-", r.title.slice(0, 40));
  }
  console.log(" R", code, "rows", rows.length, "저장 대상", hit);
}
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "bobae").orderBy("collectedAt", "desc").limit(3).select("title", "collectedAt").get();
for (const d of s.docs) console.log(" R 최근 저장", kst(d.data().collectedAt), d.data().title.slice(0, 40));
