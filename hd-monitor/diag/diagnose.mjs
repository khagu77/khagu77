// 점검(읽기 전용): 자동 추적 유튜브 채널 목록 + 유튜브 검색 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getState } = await import("./src/db.js");
const s = await getSettings(true);
const st = await getState("yt_auto");
console.log("저장된 자동 목록", st.at ? new Date(st.at + 9 * 3600e3).toISOString().slice(0, 16) + " KST" : "없음", (st.list || []).length);
const favIds = new Set((s.favYoutube || []).map((c) => c.id));
const qs = await db.collection("posts").where("cats", "array-contains", "youtube").where("collectedAt", ">=", new Date(Date.now() - 30 * 86400e3)).orderBy("collectedAt", "desc").select("sourceId", "source", "fav").get();
const m = new Map();
for (const d of qs.docs) { const p = d.data(); if (p.fav || !/^UC[\w-]{20,}$/.test(p.sourceId || "") || favIds.has(p.sourceId)) continue; const e = m.get(p.sourceId) || { name: p.source, n: 0 }; e.n++; m.set(p.sourceId, e); }
const all = [...m.values()].sort((a, b) => b.n - a.n);
console.log("유튜브 이슈 영상 30일", qs.size, "관심 제외 채널", all.length, "2건 이상", all.filter((e) => e.n >= 2).length, "관심 채널", favIds.size);
console.log("목록", all.filter((e) => e.n >= 2).map((e) => `${e.name}(${e.n})`).join(", "));
const ys = await getState("yt_search");
console.log("검색", JSON.stringify({ day: ys.day, used: ys.used, dead: ys.dead }), "units설정", s.collect.youtubeDailyUnits);
