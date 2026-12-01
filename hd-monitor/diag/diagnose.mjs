// 점검(읽기 전용): 유튜브 수집 설정·주기
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings, getState } = await import("./src/db.js");
const { buildContext } = await import("./src/classify.js");
const s = await getSettings(true);
const c = s.collect || {};
console.log("설정", JSON.stringify({ youtubeRss: c.youtubeRss, youtubeSearch: c.youtubeSearch, youtubeDailyUnits: c.youtubeDailyUnits, youtubeRssMaxDays: c.youtubeRssMaxDays, 관심채널: (s.favYoutube || []).length }));
const ctx = buildContext(s);
console.log("검색어(현대차 관련어)", ctx.compiled.target.length);
const st = await getState("yt_search");
console.log("오늘 검색", JSON.stringify({ day: st.day, used: st.used, dead: st.dead, i: st.i, credit: st.credit }));
