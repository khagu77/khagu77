// 사용자 요청 작업: 흔한 이름 진행자(김한용·한승훈 등)가 FSD·SDV·자율주행 같은 주제와 함께 나오면 현대차 언급이 없어도 이슈 — 그룹 추가 → 최근 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const names = ["김한용", "한승훈", "이영빈", "김정민", "재뻘", "솔님", "모카", "우파", "비니"];
const topics = ["FSD", "SDV", "자율주행", "오토파일럿", "로보택시", "플레오스"];
const g = { id: "yt_people_tech", name: "관심 유튜브 진행자 + FSD·SDV·자율주행 주제", role: "issue", collect: false, issue: true, alert: false, requireTarget: false,
  rules: names.flatMap((n) => topics.map((t) => `${n}*${t}`)).join(" + ") };
const groups = [...(s.keywordGroups || [])];
const i = groups.findIndex((x) => x.id === g.id);
if (i >= 0) groups[i] = { ...groups[i], ...g };
else { const j = groups.findIndex((x) => x.id === "yt_people_t"); groups.splice(j < 0 ? groups.length : j + 1, 0, g); }
console.log("저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "관심 유튜브 진행자 + FSD·SDV·자율주행 이슈 추가")));
console.log("다시 분류", JSON.stringify(await reclassifyRange(31)));
