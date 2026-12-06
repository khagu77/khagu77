// 점검(읽기 전용): 압권 채널 영상 — 걸린 제외어 · 사용자가 준 영상 4개 저장 여부·분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets, getSettings } = await import("./src/db.js");
const { buildContext, classify } = await import("./src/classify.js");
const { matchRules, norm, asciiTokens } = await import("./src/keywords.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const sec = await getSecrets();
const key = String(sec.youtubeKeys || "").split(/\s+/).filter(Boolean)[0];
const ctx = buildContext(await getSettings());
const ids = ["n_E6ZKke0cI", "C4PtyXllYqQ", "4UkRXS9hjiI", "JYrq0oKlm-k"];
const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: "snippet", id: ids.join(","), key })}`);
const j = await r.json();
if (!r.ok) console.log(" R rror", j.error?.message);
for (const it of j.items || []) {
  const sn = it.snippet;
  const v = { channel: "youtube", title: sn.title, desc: sn.description, url: `https://www.youtube.com/watch?v=${it.id}`, source: sn.channelTitle, sourceId: sn.channelId, via: "yt:search" };
  const t = `${v.title} ${v.desc}`;
  const ex = matchRules(norm(t), ctx.compiled.exclude, asciiTokens(t));
  const c = classify({ ...v }, ctx);
  const d = await db.collection("posts").where("url", "==", v.url).limit(1).get();
  const s = d.docs[0]?.data();
  console.log(" R", it.id, kst(sn.publishedAt), sn.channelTitle, sn.channelId, "|", sn.title.slice(0, 50));
  console.log(" R   제외어", JSON.stringify(ex), "| 분류", c ? `issue ${c.isIssue} tg ${JSON.stringify(c.targets.slice(0, 4))} kw ${JSON.stringify(c.kw.slice(0, 4))}` : "저장 안 함", "| DB", s ? JSON.stringify({ excluded: s.excluded, isIssue: s.isIssue, cats: s.cats, at: kst(s.collectedAt) }) : "없음");
  // 제목만으로 분류하면?
  const c2 = classify({ ...v, desc: "" }, ctx);
  console.log(" R   제목만 분류", c2 ? `issue ${c2.isIssue} kw ${JSON.stringify(c2.kw.slice(0, 4))}` : "저장 안 함");
}
