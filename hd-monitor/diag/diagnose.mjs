// 1회(사용자 승인): 품질·안전 · 품질 증상 그룹에 예외 무시어(2) — 중고차 구매 뒤 고장·결함 글은 무사고·성능점검 제외어가 있어도 살림 — 다시 분류 없음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const { PRECISE_GROUPS } = await import("./src/precise.js");
const s = await getSettings(true);
const sp = (x) => String(x || "").split("+").map((w) => w.trim()).filter(Boolean);
const groups = (s.keywordGroups || []).map((g) => {
  if (!["quality", "q_symptom"].includes(g.id)) return g;
  const u = sp(g.exceptUnless); for (const w of sp(PRECISE_GROUPS.find((x) => x.id === g.id).exceptUnless)) if (!u.includes(w)) u.push(w);
  console.log("R", g.id, "예외 무시:", u.join(" + "));
  return { ...g, exceptUnless: u.join(" + ") };
});
console.log("R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 품질 그룹 중고차 구매 뒤 고장 글 살리기")).slice(0, 150));
