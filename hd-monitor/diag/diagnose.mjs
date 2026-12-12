// 설정 손보기(사용자 요청) — 산재 그룹에 '극단적 선택·스스로 목숨·숨진 채 발견' 표현 더 넣기 → 최근 2일 다시 분류 (카톡 발송 없음)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF } = await import("./src/db.js");
const { saveTracked, reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
const { norm } = await import("./src/keywords.js");
const { WORK_SAFETY_GROUP } = await import("./src/defaults.js");
const s = (await SETTINGS_REF().get()).data() || {};
const split = (t) => String(t || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.id !== "work_safety") return g;
  const rs = split(g.rules); const have = new Set(rs.map(norm));
  const add = split(WORK_SAFETY_GROUP.rules).filter((r) => !have.has(norm(r)) && !/\*숨$/.test(r));
  console.log(" R work_safety 규칙 +", add.length, add.join(","));
  return { ...g, rules: [...rs, ...add].join(" + ") };
});
const ws = groups.find((g) => g.id === "work_safety");
console.log(" R 극단적 선택 규칙:", split(ws.rules).filter((r) => /극단|목숨|자살/.test(r)).join(","));
console.log(" R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "관리자 (사용자 요청)")));
console.log(" R 다시 분류", JSON.stringify(await reclassifyRange(2)), JSON.stringify(await runReclassQueue()));
