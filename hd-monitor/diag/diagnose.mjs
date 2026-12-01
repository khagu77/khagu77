// 1회: 커뮤니티 '여론·비판' 그룹 기본 성향 = 부정 → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => (g.id === "yt_opinion" ? { ...g, sentiment: "neg" } : g));
console.log("그룹 있음", groups.some((g) => g.id === "yt_opinion"));
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 여론·비판 기본 성향 부정")));
console.log(JSON.stringify(await reclassifyRange(31)));
