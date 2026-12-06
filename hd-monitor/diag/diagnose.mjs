// 점검(읽기 전용): 유튜브 '압권' 채널 영상이 왜 수집·이슈가 안 되는지 — 채널 찾기 · 최근 영상 · DB 저장 여부 · 운영 설정 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets, getSettings } = await import("./src/db.js");
const { parseRss } = await import("./src/collectors/youtube.js");
const { buildContext, classify } = await import("./src/classify.js");
const { matchRules, norm, asciiTokens } = await import("./src/keywords.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const sec = await getSecrets();
const key = String(sec.youtubeKeys || "").split(/\s+/).filter(Boolean)[0];
const r = { ok: true }; const j = { items: [{ snippet: { channelId: "UCMY1exRtcV1hHzEe5HhSvPA", channelTitle: "압권 Apkwon", description: "" } }] };
if (!r.ok) console.log(" R search rror", JSON.stringify(j.error?.message));
for (const it of j.items || []) console.log(" R ch", it.snippet.channelId, it.snippet.channelTitle, "|", String(it.snippet.description).slice(0, 60));
const ch = (j.items || [])[0]?.snippet?.channelId;
if (ch) {
  const settings = await getSettings();
  const ctx = buildContext(settings);
  const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch}`)).text();
  const vids = parseRss(xml, ch);
  console.log(" R rss", vids.length);
  for (const v of vids.slice(0, 15).filter((v) => /투싼|GV90|벤츠|중국차|경제사/.test(v.title))) {
    const d = await db.collection("posts").where("url", "==", v.url).limit(1).get();
    const saved = d.docs[0]?.data();
    const c = classify({ ...v, via: "yt:search" }, ctx);
    const tx = norm(`${v.title} ${v.desc || ""}`);
    const ex = matchRules(tx, ctx.compiled.exclude, asciiTokens(`${v.title} ${v.desc || ""}`)).map((r) => r.label || r.raw);
    if (ex.length) console.log(" R   제외어", JSON.stringify(ex.slice(0, 6)), "| desc", JSON.stringify(String(v.desc || "").slice(0, 160)));
    if (saved) console.log(" R   저장된 글", JSON.stringify({ excluded: saved.excluded, garbage: saved.manualGarbage, kw: saved.kw, targets: saved.targets, desc: String(saved.desc || "").slice(0, 120) }));
    console.log(" R", kst(v.postedAt || v.time), saved ? `저장(issue ${saved.isIssue} cats ${JSON.stringify(saved.cats)} via ${saved.via})` : "미저장", "| 분류:", c ? `issue ${c.isIssue} tg ${JSON.stringify(c.targets.slice(0, 3))} kw ${JSON.stringify(c.kw.slice(0, 3))}` : "저장 안 함", "|", v.title.slice(0, 50));
  }
}
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "youtube").where("collectedAt", ">=", new Date(Date.now() - 7 * 864e5)).orderBy("collectedAt", "desc").select("source", "title").get();
const hits = s.docs.map((d) => d.data()).filter((p) => /압권/.test(p.source || ""));
console.log(" R 7일 유튜브", s.size, "압권", hits.length);
const st = (await db.doc("state/yt_search").get()).data() || {};
console.log(" R yt_search", JSON.stringify({ day: st.day, used: st.used, dead: st.dead, gi: st.gi }));
