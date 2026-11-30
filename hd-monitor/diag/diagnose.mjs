// 1회: 마그마(MAGMA) 규칙에 화산·용암 제외어 추가 + 제외어 그룹 보강 → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const NEG = ["화산", "용암", "분출", "분화", "화산재", "맨틀", "volcano", "lava", "eruption"];
const EXC = ["마그마*화산", "마그마*용암", "마그마*분화", "magma*volcano", "magma*lava"];
const s = await getSettings(true);
let touched = 0;
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role === "exclude") {
    const have = new Set(String(g.rules || "").split(/\s*\+\s*|\n/).map((x) => x.trim().toLowerCase()).filter(Boolean));
    const add = EXC.filter((x) => !have.has(x.toLowerCase()));
    if (add.length) { touched++; console.log("제외어 그룹 추가:", g.id, add.join(" + ")); return { ...g, rules: [String(g.rules || "").trim(), ...add].filter(Boolean).join(" + ") }; }
    return g;
  }
  let hit = false;
  const rules = String(g.rules || "").split(/(\s*\+\s*|\n)/).map((piece) => {
    const terms = piece.split("*").map((t) => t.trim());
    const pos = terms.filter((t) => t && !t.startsWith("!")).map((t) => t.toLowerCase());
    if (!pos.some((t) => t === "마그마" || t === "magma")) return piece;
    const neg = new Set(terms.filter((t) => t.startsWith("!")).map((t) => t.slice(1).toLowerCase()));
    const add = NEG.filter((w) => !neg.has(w));
    if (!add.length) return piece;
    hit = true;
    return piece.trim() + add.map((w) => "*!" + w).join("");
  }).join("");
  if (hit) { touched++; console.log("규칙 수정:", g.id, g.name, "→", rules.split(/\s*\+\s*/).filter((x) => /마그마|magma/i.test(x)).join(" | ")); }
  return hit ? { ...g, rules } : g;
});
if (touched) console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 마그마 화산 제외")));
console.log(JSON.stringify(await reclassifyRange(31)));
