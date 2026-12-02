// 1회: 'porter' 스포츠 제외어 · 'A/S' 단독 규칙 삭제(영어 'as'에 걸림) → 최근 2일 다시 분류 · NFL 영상 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const { hash, canonicalUrl } = await import("./src/util.js");
const { TARGET_FIX } = await import("./src/precise.js");
const s = await getSettings(true);
const porterNeg = TARGET_FIX.porter.split("*").filter((x) => x.startsWith("!"));
const groups = (s.keywordGroups || []).map((g) => {
  let rules = String(g.rules || "").split(/\s*\+\s*/).filter(Boolean);
  if (g.role === "target") rules = rules.map((r) => { if (r.split("*")[0].trim().toLowerCase() !== "porter") return r; const have = new Set(r.split("*")); return [r, ...porterNeg.filter((w) => !have.has(w))].join("*"); });
  if (g.role === "issue") { const before = rules.length; rules = rules.filter((r) => !/^a\/?s$/i.test(r.trim())); if (rules.length !== before) console.log("A/S 삭제", g.id); }
  return { ...g, rules: rules.join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: porter 제외어 · A/S 단독 삭제")));
console.log(JSON.stringify(await reclassifyRange(2)));
for (const v of ["u_0oNDX8cPg", "la8GtR8KG7E"]) { const p = (await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${v}`))}`).get()).data(); console.log("V", v, JSON.stringify({ isIssue: p?.isIssue, excluded: p?.excluded })); }
const top = ((await db.doc("status/top").get()).data()?.items || []).filter((x) => /Porter|Cowboys/i.test(x.title));
console.log("TOP 남음", top.length, top.map((x) => x.issue).join(","));
