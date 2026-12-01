// 1회: 차량 화재 예외어에 매장·상가 화재 추가 (다시 분류 없이 앞으로 들어오는 글부터)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const ADD = ["타이어 매장", "타이어매장", "매장서 불", "매장에서 불", "상가서 불", "상가에서 불", "공장서 불", "공장에서 불", "창고서 불", "창고에서 불"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.id !== "accident") return g;
  const have = String(g.except || "").split(/\s*\+\s*/).filter(Boolean);
  return { ...g, except: [...have, ...ADD.filter((x) => !have.includes(x))].join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 차량 화재 예외어 매장·공장")));
