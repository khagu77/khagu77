// 1회: 카톡 제외어(소방 컨설팅·영웅소방관·발전소 화재 등) → 최근 2일 다시 분류 (유튜브 검색 영상 새 기준 반영)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const ADD = ["화재*컨설팅", "화재*영웅", "영웅소방관", "화재*시상", "화재*올해의 소방관", "화재*소방경", "발전소*화재", "화재*점검 실시", "화재*안전 점검"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role !== "noalert") return g;
  const have = String(g.rules || "").split(/\s*\+\s*/).filter(Boolean);
  return { ...g, rules: [...have, ...ADD.filter((x) => !have.includes(x))].join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 소방 컨설팅·시상 카톡 제외")));
console.log(JSON.stringify(await reclassifyRange(2)));
