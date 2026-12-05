// 사용자 요청 작업: 관심 유튜브 채널명·진행자명이 나오는 글은 이슈 — 키워드 그룹 2개 추가 → 최근 31일 다시 분류
// (흔한 말·사람 이름과 겹치는 이름은 현대차 관련어가 함께 있을 때만)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const add = [
  { id: "yt_people", name: "관심 유튜브 채널·진행자 언급", role: "issue", collect: false, issue: true, alert: false, requireTarget: false,
    rules: "모카 김한용 + 김한용 기자 + 모트라인 + 윤성로 + 미디어오토 + 장진택 + 차플레이 + 오토기어 + 카비니 + 비피디 + 우파 한승훈 + 차플레이 이영빈 + 오토기어 김정민 + 카비니 비니 + 비피디 솔님" },
  { id: "yt_people_t", name: "관심 유튜브 진행자 언급 (흔한 이름 · 현대차 관련어 함께)", role: "issue", collect: false, issue: true, alert: false, requireTarget: true,
    rules: "김한용 + 한승훈 + 이영빈 + 김정민 + 재뻘 + 솔님 + 모카 + 우파 + 비니" },
];
const groups = [...(s.keywordGroups || [])];
for (const g of add) { const i = groups.findIndex((x) => x.id === g.id); if (i >= 0) groups[i] = { ...groups[i], ...g }; else { const gi = groups.findIndex((x) => x.role !== "issue"); groups.splice(gi < 0 ? groups.length : gi, 0, g); } }
console.log("저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "관심 유튜브 채널·진행자 언급 이슈 추가")));
console.log("다시 분류", JSON.stringify(await reclassifyRange(31)));
