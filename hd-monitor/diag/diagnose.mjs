// 1회: '카운티' 제외어(해외 지명·폭풍 등) 추가 · 차량 화재 예외어 '가스폭발'(차 안 부탄가스 등은 예외 무시로 살림) — 설정만 바꿈, 다시 분류 없음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const { TARGET_FIX } = await import("./src/precise.js");
const cNeg = TARGET_FIX["카운티"].split("*").filter((x) => x.startsWith("!"));
const EXC = ["가스폭발", "가스 폭발"];
const UNLESS = ["차량 내", "차량 안", "차 안", "차내", "차량서", "차량에서", "차에서", "부탄가스"];
const split = (x) => String(x || "").split(/\s*\+\s*/).filter(Boolean);
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role === "target") {
    const rules = split(g.rules).map((r) => { if (r.split("*")[0].trim() !== "카운티") return r; const have = new Set(r.split("*")); return [r, ...cNeg.filter((w) => !have.has(w))].join("*"); });
    return { ...g, rules: rules.join(" + ") };
  }
  if (g.id === "accident") {
    console.log("전 exceptUnless", g.exceptUnless);
    const ex = split(g.except), un = split(g.exceptUnless);
    return { ...g, except: [...ex, ...EXC.filter((x) => !ex.includes(x))].join(" + "), exceptUnless: [...un, ...UNLESS.filter((x) => !un.includes(x))].join(" + ") };
  }
  return g;
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 카운티 해외 지명 제외 · 건물 가스폭발은 차량 화재 아님")));
const t = (await getSettings(true)).keywordGroups;
console.log("후 카운티", split(t.find((g) => g.role === "target").rules).find((r) => r.startsWith("카운티")));
const a = t.find((g) => g.id === "accident");
console.log("후 except 끝", split(a.except).slice(-3).join(" | "), "· exceptUnless", a.exceptUnless);
