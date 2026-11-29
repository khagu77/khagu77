// 1회 작업: '자율주행·전기차 경쟁 비교' 이슈 그룹 추가 + 어제 놓친 차플레이 영상(7f9polWUUFc) 넣기
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getSettings, getSecrets } from "./src/db.js";
import { buildContext, classify } from "./src/classify.js";
import { ingest } from "./src/store.js";
const db = getFirestore(initializeApp(), "hdmon");
const RULES = [
  "FSD", "DCAS", "ADAS",
  "자율주행*테슬라", "자율주행*중국", "자율주행*비교", "자율주행*레벨",
  "테슬라*비교", "테슬라*vs", "테슬라*대비", "테슬라*현대", "테슬라*제네시스", "테슬라*아이오닉", "테슬라*기아",
  "중국*전기차*비교", "중국산*전기차", "중국산*테슬라", "중국*전기차*한국", "중국*전기차*가격", "중국차*비교", "중국차*한국", "중국*전기차*국내",
  "BYD", "샤오미*전기차", "지커", "아토3",
].join(" + ");
const ref = db.doc("settings/main");
const gs = (await ref.get()).data().keywordGroups;
const g = { id: "ev_compare", name: "자율주행·전기차 경쟁 비교 (FSD·DCAS·ADAS·중국 전기차·테슬라)", role: "issue", collect: false, issue: true, alert: false, requireTarget: false, rules: RULES };
const i = gs.findIndex((x) => x.id === g.id);
if (i >= 0) gs[i] = g; else gs.splice(Math.max(0, gs.findIndex((x) => x.id === "compare")), 0, g);
await ref.update({ keywordGroups: gs });
console.log("그룹 저장:", gs.map((x) => x.id).join(" | "));

const ctx = buildContext(await getSettings(true));
for (const t of ["DCAS 02가 발효되면, 중국산 테슬라 FSD도 저절로 허용된다는 게 사실일까?", "BYD 씰 vs 아이오닉6 비교 시승", "오늘 점심 메뉴 추천"]) { const c = classify({ channel: "youtube", title: t, desc: "", requireMatch: true }, ctx); console.log("시험:", t, "→", c ? `이슈 ${c.isIssue} · ${c.kw.join(",")}` : "저장 안 함"); }

// 영상 넣기
const sec = await getSecrets();
const key = String(sec.youtubeKeys || "").split(/\s+/).filter(Boolean)[0];
const vid = "7f9polWUUFc";
const v = (await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${vid}&key=${key}`)).json()).items[0];
const log = [];
const created = await ingest([{ channel: "youtube", title: v.snippet.title, desc: v.snippet.description.slice(0, 5000), url: `https://www.youtube.com/watch?v=${vid}`, source: v.snippet.channelTitle, sourceId: v.snippet.channelId, postedAt: new Date(v.snippet.publishedAt), thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`, vid, short: false, views: +v.statistics.viewCount, likes: +v.statistics.likeCount || null, comments: +v.statistics.commentCount || null, via: "manual:diag", requireMatch: true }], ctx, log);
console.log("영상 넣음:", created.length, created[0] ? JSON.stringify({ cats: created[0].cats, isIssue: created[0].isIssue, kw: created[0].kw }) : "", log.join(" / "));
if (created.length) await (await import("./src/topStats.js")).updateTop(created);
