// 1회: '카운티' 제외어(골프존·뉴욕 카운티 대법원 등) · 카톡 제외어 '화재*교육' 등 → 최근 2일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const { TARGET_FIX } = await import("./src/precise.js");
const NOALERT = ["화재*교육", "화재*강의", "화재*설명회", "화재*세미나", "화재*안전교육", "화재*대응 교육", "화재*간담회", "화재*캠페인"];
const cNeg = TARGET_FIX["카운티"].split("*").filter((x) => x.startsWith("!"));
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  let rules = String(g.rules || "").split(/\s*\+\s*/).filter(Boolean);
  if (g.role === "target") rules = rules.map((r) => { if (r.split("*")[0].trim() !== "카운티") return r; const have = new Set(r.split("*")); return [r, ...cNeg.filter((w) => !have.has(w))].join("*"); });
  if (g.role === "noalert") rules = [...rules, ...NOALERT.filter((x) => !rules.includes(x))];
  return { ...g, rules: rules.join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 카운티 제외어 · 화재 교육 카톡 제외")));
console.log(JSON.stringify(await reclassifyRange(2)));
