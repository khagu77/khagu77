// 1회: 화재 예외어 '계사'·'우사'(회계사·설계사·우사인 등과 겹침) → '계사 화재'·'우사 화재'로 · 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (!["accident", "yt_accident"].includes(g.id)) return g;
  const ex = String(g.except || "").split(/\s*\+\s*/).filter(Boolean).map((x) => (x === "계사" ? "계사 화재" : x === "우사" ? "우사 화재" : x));
  return { ...g, except: [...new Set(ex)].join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 화재 예외어 다듬기")));
console.log(JSON.stringify(await reclassifyRange(31)));
