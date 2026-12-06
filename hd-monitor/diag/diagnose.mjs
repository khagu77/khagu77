// 점검(읽기 전용): 유튜브 '압권' 채널 영상이 왜 수집·이슈가 안 되는지 — 채널 찾기 · 최근 영상 · DB 저장 여부 · 운영 설정 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets, getSettings } = await import("./src/db.js");
const { parseRss } = await import("./src/collectors/youtube.js");
const { buildContext, classify } = await import("./src/classify.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const sec = await getSecrets();
const key = String(sec.youtubeKeys || "").split(/\s+/).filter(Boolean)[0];
const r = await fetch(`https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({ part: "snippet", type: "channel", q: "압권", maxResults: "5", regionCode: "KR", key })}`);
const j = await r.json();
if (!r.ok) console.log(" R search rror", JSON.stringify(j.error?.message));
for (const it of j.items || []) console.log(" R ch", it.snippet.channelId, it.snippet.channelTitle, "|", String(it.snippet.description).slice(0, 60));
const ch = (j.items || [])[0]?.snippet?.channelId;
if (ch) {
  const settings = await getSettings();
  const ctx = buildContext(settings);
  const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch}`)).text();
  const vids = parseRss(xml, ch);
  console.log(" R rss", vids.length);
  for (const v of vids.slice(0, 15)) {
    const d = await db.collection("posts").where("url", "==", v.url).limit(1).get();
    const saved = d.docs[0]?.data();
    const c = classify({ ...v, via: "yt:search" }, ctx);
    console.log(" R", kst(v.postedAt || v.time), saved ? `저장(issue ${saved.isIssue} cats ${JSON.stringify(saved.cats)} via ${saved.via})` : "미저장", "| 분류:", c ? `issue ${c.isIssue} tg ${JSON.stringify(c.targets.slice(0, 3))} kw ${JSON.stringify(c.kw.slice(0, 3))}` : "저장 안 함", "|", v.title.slice(0, 50));
  }
}
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "youtube").where("collectedAt", ">=", new Date(Date.now() - 7 * 864e5)).orderBy("collectedAt", "desc").select("source", "title").get();
const hits = s.docs.map((d) => d.data()).filter((p) => /압권/.test(p.source || ""));
console.log(" R 7일 유튜브", s.size, "압권", hits.length);
const st = (await db.doc("state/yt_search").get()).data() || {};
console.log(" R yt_search", JSON.stringify({ day: st.day, used: st.used, dead: st.dead, gi: st.gi }));
