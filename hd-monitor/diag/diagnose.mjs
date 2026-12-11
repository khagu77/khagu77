// 설정 변경(사용자 승인) — '공장·작업장 안전사고' 키워드 그룹 추가 (현대차 단어 함께 · 카톡 알림) · 설정 변경 기록 남김
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { SETTINGS_REF } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const { WORK_SAFETY_GROUP } = await import("./src/defaults.js");
const s = (await SETTINGS_REF().get()).data() || {};
const groups = s.keywordGroups || [];
const q = groups.find((g) => g.id === "quality") || {};
console.log(" R quality", JSON.stringify(Object.fromEntries(Object.entries(q).filter(([k]) => k !== "rules"))).slice(0, 600));
if (groups.some((g) => g.id === WORK_SAFETY_GROUP.id)) { console.log(" R 이미 있음"); process.exit(0); }
const i = groups.findIndex((g) => g.id === "quality");
const next = [...groups.slice(0, i + 1), WORK_SAFETY_GROUP, ...groups.slice(i + 1)];
const r = await saveTracked({ keywordGroups: next }, "Claude (사용자 요청)");
console.log(" R 추가", JSON.stringify(WORK_SAFETY_GROUP).slice(0, 700), "| 저장", JSON.stringify(r));
