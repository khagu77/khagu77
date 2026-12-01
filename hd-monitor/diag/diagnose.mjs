// 1회: 노래·차트 '역주행' 글 저장 안 함 (제외어 그룹 · 실제 차량 사고 문맥은 빼고) → 31일 다시 분류 · 걸리는 글 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const { parseRules, matchRules, norm, asciiTokens } = await import("./src/keywords.js");
const CAR = "*!음주*!사고*!충돌*!차량*!운전*!고속도로*!경찰";
const ADD = ["가수", "노래", "음원", "차트", "멜론", "뮤직비디오", "뮤비", "신곡", "앨범", "음악방송", "아이돌", "걸그룹", "보이그룹", "뷰 돌파", "조회수 돌파", "만 뷰", "팬덤", "베스티", "드라마", "예능", "웹툰", "주가", "코스피", "역주행 신화", "역주행 인기", "역주행곡"]
  .map((w) => (w.startsWith("역주행") ? `${w}${CAR}` : `역주행*${w}${CAR}`));
const rules = parseRules(ADD.join(" + "));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 31 * 86400e3)).get();
const hit = snap.docs.map((d) => d.data()).filter((p) => /역주행/.test(`${p.title} ${p.desc || ""}`));
console.log("역주행 글 31일", hit.length);
for (const p of hit) { const t = `${p.title} ${p.descFull || p.desc || ""}`; const m = matchRules(norm(t), rules, asciiTokens(t)); console.log(m.length ? "X" : "O", p.channel, "|", p.isIssue ? "이슈" : "-", "|", p.title.slice(0, 70), "|", m.map((r) => r.label).join(",")); }
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.role !== "exclude") return g;
  const have = new Set(String(g.rules || "").split(/\s*\+\s*/).map((x) => x.trim()));
  return { ...g, rules: [...have, ...ADD.filter((x) => !have.has(x))].filter(Boolean).join(" + ") };
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 노래·차트 역주행 제외")));
console.log(JSON.stringify(await reclassifyRange(31)));
