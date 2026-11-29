// 점검(읽기 전용): 유튜브 7f9polWUUFc 가 왜 없는지 — 저장 여부 · 영상 정보 · 관심 채널 여부 · 지금 설정으로 분류
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { canonicalUrl, hash } from "./src/util.js";
import { getSettings, getSecrets } from "./src/db.js";
import { buildContext, classify } from "./src/classify.js";
import { norm, matchRules } from "./src/keywords.js";
const db = getFirestore(initializeApp(), "hdmon");
const kst = (d) => new Date(+new Date(d) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const vid = "7f9polWUUFc";
const s = await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${vid}`))}`).get();
console.log("저장됨:", s.exists, s.exists ? JSON.stringify({ cats: s.data().cats, isIssue: s.data().isIssue, excluded: s.data().excluded, kw: s.data().kw, targets: s.data().targets }) : "");
const short = await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/shorts/${vid}`))}`).get();
console.log("숏츠 주소로 저장됨:", short.exists);
const sec = await getSecrets();
const key = String(sec.youtubeKeys || "").split(/\s+/).filter(Boolean)[0];
const j = await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${vid}&key=${key}`)).json();
const v = j.items?.[0];
if (!v) { console.log("영상 정보 못 받음", JSON.stringify(j).slice(0, 200)); process.exit(0); }
const sn = v.snippet;
console.log("영상:", sn.title, "| 채널", sn.channelTitle, sn.channelId, "| 올라온 시각", kst(sn.publishedAt), "| 길이", v.contentDetails.duration, "| 조회", v.statistics.viewCount);
console.log("설명 앞부분:", sn.description.slice(0, 300).replace(/\s+/g, " "));
const st = await getSettings(true);
const fav = (st.favYoutube || []).find((y) => y.id === sn.channelId);
console.log("관심 채널:", fav ? `${fav.name} (필수 ${!!fav.must})` : "아님");
const ctx = buildContext(st);
const c = classify({ channel: "youtube", title: sn.title, desc: sn.description, sourceId: sn.channelId, source: sn.channelTitle, requireMatch: true }, ctx);
console.log("지금 설정으로 분류(관심 채널 영상처럼):", c ? JSON.stringify({ isIssue: c.isIssue, cats: c.cats, kw: c.kw, targets: c.targets }) : "저장 안 함(null)");
const t = norm(`${sn.title} ${sn.description}`);
console.log("제외어 걸림:", matchRules(t, ctx.compiled.exclude), "| 관련어 걸림:", matchRules(t, ctx.compiled.target).slice(0, 8));
const ytState = (await db.doc("state/yt_rss").get()).data();
if (fav) console.log("이 채널 RSS 상태:", JSON.stringify(ytState?.[sn.channelId] || ytState?.ch?.[sn.channelId] || "기록 없음").slice(0, 200));
const runs = (await db.doc("state/runs").get()).data()?.items || [];
for (const r of runs.slice(0, 40)) { const l = (r.log || []).filter((x) => /유튜브|YouTube/.test(x)); if (l.length) { console.log("최근 수집", kst(r.at.toDate()), l.join(" / ").slice(0, 250)); break; } }
