// 1회: 산불 예외어는 화재 그룹에만 (급발진·돌진/역주행 그룹에서는 뺌 — '역주행 충돌…전국 곳곳 산불' 같은 종합 기사) → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const WF = new Set(["산불", "들불", "산림 화재", "산림화재", "임야 화재", "임야화재", "야산", "산림청", "진화율", "대피령"]);
const groups = (s.keywordGroups || []).map((g) => {
  if (!["acc_sudden", "acc_crash"].includes(g.id)) return g;
  const ex = String(g.except || "").split(/\s*\+\s*/).filter((x) => x && !WF.has(x)).join(" + ");
  const { exceptUnless, ...rest } = g;
  return { ...rest, except: ex };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 산불 예외어는 화재 그룹에만")));
console.log(JSON.stringify(await reclassifyRange(31)));
