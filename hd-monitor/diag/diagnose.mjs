// 1회: 전 채널 여론·비판 그룹 = 제목에도 현대차 단어 필요 · 빨대 제외 → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => g.id !== "opinion" ? g : {
  ...g, targetInTitleCh: g.channels,
  rules: String(g.rules).split(/\s*\+\s*/).filter((r) => r !== "빨대").map((r) => (r.startsWith("쓰레기*") ? r + "*!버리" : r)).join(" + "),
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 여론·비판 제목에 현대차 단어")));
console.log(JSON.stringify(await reclassifyRange(31)));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 7 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => (p.kwGroups || []).some((g) => g === "opinion" || g === "yt_opinion"));
console.log("여론·비판 7일", l.length, JSON.stringify(l.reduce((a, p) => ((a[p.channel] = (a[p.channel] || 0) + 1), a), {})));
const only = l.filter((p) => (p.kwGroups || []).every((g) => g === "opinion" || g === "yt_opinion" || g === "fav_target"));
console.log("여론·비판으로만 이슈 된 글", only.length);
for (const p of only.filter((p) => !["bobae", "clien", "ppomppu"].includes(p.channel)).slice(0, 70)) console.log("O", p.channel, "|", p.title, "|", (p.kw || []).join(","));
