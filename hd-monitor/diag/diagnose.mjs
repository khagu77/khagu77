// 1회: 화재 그룹 예외어에 축사·돈사 등 (차량에서 시작된 불은 예외 무시 조건으로 그대로) → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const ADD = ["돈사", "축사", "우사", "계사", "양돈", "양계", "양돈농가", "축산농가", "돼지농장", "양계장", "버섯재배사", "비닐하우스"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (!["accident", "yt_accident"].includes(g.id)) return g;
  const have = String(g.except || "").split(/\s*\+\s*/).filter(Boolean);
  const add = ADD.filter((x) => !have.includes(x));
  console.log("예외어 추가", g.id, add.join(","));
  return { ...g, except: [...have, ...add].join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 화재 예외어 축사·돈사")));
console.log(JSON.stringify(await reclassifyRange(31)));
