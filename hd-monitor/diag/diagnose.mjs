// 점검(읽기 전용): 특정 유튜브 영상이 저장됐는지 · 분류 결과
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
import { canonicalUrl, hash } from "./src/util.js";
const db = getFirestore(initializeApp(), "hdmon");
const s = (await db.doc("settings/main").get()).data();
const ctx = buildContext(s);
const vid = "IoAbvF2Q0rY";
const ids = [`https://www.youtube.com/watch?v=${vid}`, `https://www.youtube.com/shorts/${vid}`].map((u) => hash(canonicalUrl(u)));
for (const id of ids) {
  const d = await db.doc(`posts/${id}`).get();
  if (!d.exists) { console.log("없음", id); continue; }
  const p = d.data();
  console.log("저장됨", id, JSON.stringify({ title: p.title, source: p.source, sourceId: p.sourceId, fav: p.fav, isIssue: p.isIssue, must: p.must, manualGarbage: p.manualGarbage, excluded: p.excluded, kw: p.kw, kwGroups: p.kwGroups, cats: p.cats, short: p.short, collectedAt: p.collectedAt?.toDate(), via: p.via }));
  const c = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
  console.log("지금 분류", c ? JSON.stringify({ isIssue: c.isIssue, kw: c.kw, kwGroups: c.kwGroups, targets: c.targets, cats: c.cats }) : "제외");
  console.log("설명 앞", String(p.descFull || p.desc || "").slice(0, 400));
}
const q = await db.collection("posts").where("url", "in", [`https://www.youtube.com/watch?v=${vid}`, `https://www.youtube.com/shorts/${vid}`]).get();
console.log("url로 찾음", q.size, q.docs.map((d) => d.id));
// 유튜브 API로 영상 정보
const key = (s.youtubeKeys || "").split(/[\s,]+/)[0];
const sec = (await db.doc("secrets/main").get().catch(() => null))?.data?.() || {};
const k = key || String(sec.youtubeKeys || "").split(/[\s,\n]+/).filter(Boolean)[0];
if (k) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${vid}&key=${k}`);
  const j = await r.json();
  const it = j.items?.[0];
  if (it) {
    console.log("유튜브", it.snippet.channelTitle, it.snippet.channelId, it.snippet.publishedAt, "|", it.snippet.title);
    console.log("설명", String(it.snippet.description).slice(0, 300));
    const c = classify({ channel: "youtube", title: it.snippet.title, desc: it.snippet.description, sourceId: it.snippet.channelId, source: it.snippet.channelTitle, requireMatch: true }, ctx);
    console.log("이 영상 분류(새로 들어온다면)", c ? JSON.stringify({ isIssue: c.isIssue, fav: c.fav, kw: c.kw, targets: c.targets }) : "저장 안 됨(현대차 단어·이슈어 없음)");
    console.log("관심 채널 목록에 있나", (s.favYoutube || []).some((c) => c.id === it.snippet.channelId));
  } else console.log("유튜브 응답", JSON.stringify(j).slice(0, 200));
} else console.log("유튜브 키 없음 (점검에서 확인 불가)");
