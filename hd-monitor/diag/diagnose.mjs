// 점검(읽기 전용): 특정 유튜브 영상이 수집됐는지 · 지금 설정으로 분류하면 어떻게 되는지 · 유튜브 검색 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getState } = await import("./src/db.js");
const { buildContext, classify } = await import("./src/classify.js");
const url = "https://www.youtube.com/watch?v=ibDa_3iUiik";
const qs = await db.collection("posts").where("url", "==", url).get();
console.log("저장된 글", qs.size, qs.docs.map((d) => { const p = d.data(); return JSON.stringify({ isIssue: p.isIssue, cats: p.cats, kw: p.kw, src: p.source, via: p.via, manualGarbage: p.manualGarbage, excluded: p.excluded }); }).join(" | "));
const ctx = buildContext(await getSettings(true));
const title = "현대차 내수차별, 미국 가격표로 따져 보니 반전… 아반떼·투싼 9개 차종 한국이 쌌는데 진짜 차이는 따로 있었다";
const c = classify({ channel: "youtube", title, desc: "", source: "차수다", sourceId: "" }, ctx);
console.log("분류", c ? JSON.stringify({ isIssue: c.isIssue, kw: c.kw, targets: c.targets, cats: c.cats, fav: c.fav }) : "저장 안 함(null)");
const ch = await db.collection("posts").where("source", "==", "차수다").limit(3).get();
console.log("차수다 글", ch.size);
const st = await getState("yt_search");
console.log("유튜브 검색", JSON.stringify({ day: st.day, used: st.used, dead: st.dead, gi: st.gi, last: st.last || st.lastAt }));
