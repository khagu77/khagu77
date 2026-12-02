// 1회: 카톡 발송 제외어 — 전기차 화재 기술 개발·수상·장비 실증 기사 (실제 사고 아님)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const ADD = ["화재*로봇", "화재*캡스톤", "화재*공모전", "화재*수상", "화재*실증", "화재*대응 장비", "화재*대응의 변화", "화재*진압 장비", "화재*소화 장비", "화재*질식소화포", "화재*기술 개발", "화재*특허", "화재*시연", "화재*전력연구원", "화재*연구원장상", "화재*장관상", "화재*선보여", "화재*경진대회", "재발화 위험 방지", "열폭주*방지", "열폭주*대응 장비"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role !== "noalert") return g;
  const have = String(g.rules || "").split(/\s*\+\s*/).filter(Boolean);
  const add = ADD.filter((x) => !have.includes(x));
  console.log("추가", add.length);
  return { ...g, rules: [...have, ...add].join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 화재 기술·수상·실증 기사 카톡 제외")));
