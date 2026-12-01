// 1회: '현대' 기본어 제외어 보강(아파트·건설·학문·현대판 …) → 31일 다시 분류 (현대차 글 아닌 '현대' 글 저장 안 함)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const { TARGET_FIX } = await import("./src/precise.js");
const s = await getSettings(true);
const want = TARGET_FIX["현대"].split("*").filter((x) => x.startsWith("!"));
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role !== "target") return g;
  const rules = String(g.rules).split(/\s*\+\s*/).map((r) => {
    if (!/^현대(\*|$)/.test(r)) return r;
    const have = new Set(r.split("*"));
    return [r, ...want.filter((w) => !have.has(w))].join("*");
  });
  console.log("현대 규칙", rules.find((r) => /^현대(\*|$)/.test(r))?.slice(0, 300));
  return { ...g, rules: rules.join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: '현대' 제외어 보강")));
const before = (await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 31 * 86400e3)).where("excluded", "==", true).count().get()).data().count;
console.log(JSON.stringify(await reclassifyRange(31)));
const after = (await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 31 * 86400e3)).where("excluded", "==", true).count().get()).data().count;
console.log("제외된 글", before, "→", after);
