// 1회: 'Genesis'·'Hyundai' 기본어에 성경·게임·중장비 등 제외어 → 최근 2일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const GEN = ["bible", "창세기", "chapter", "verse", "scripture", "god", "lord", "jesus", "christ", "sermon", "prayer", "sega", "megadrive", "mega drive", "game", "games", "gaming", "retro", "aladdin", "anime", "passari", "phil collins", "band", "album", "evangelion", "에반게리온", "성경", "하나님", "예수"];
const HY = ["excavator", "굴착기", "굴삭기", "forklift", "지게차", "crane", "elevator", "heavy industries", "construction equipment", "steel", "현대중공업", "현대건설기계"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role !== "target") return g;
  const rules = String(g.rules).split(/\s*\+\s*/).map((r) => {
    const head = r.split("*")[0].trim().toLowerCase();
    const add = head === "genesis" ? GEN : head === "hyundai" ? HY : null;
    if (!add) return r;
    const have = new Set(r.split("*").map((x) => x.trim().toLowerCase()));
    const out = [r, ...add.filter((w) => !have.has(`!${w}`)).map((w) => `!${w}`)].join("*");
    console.log("규칙", out.slice(0, 200));
    return out;
  });
  return { ...g, rules: rules.join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: Genesis·Hyundai 제외어")));
console.log(JSON.stringify(await reclassifyRange(2)));
