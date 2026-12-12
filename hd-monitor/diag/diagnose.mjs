// 설정 변경(사용자 승인) — ① 산재 그룹(work_safety)에 임직원 사건사고 규칙 추가 ② '노사 갈등'(labor) 그룹 새로 추가 → 최근 2일 다시 분류 (카톡 발송 없음)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF } = await import("./src/db.js");
const { saveTracked, reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
const { norm } = await import("./src/keywords.js");
const { WORK_SAFETY_GROUP, LABOR_GROUP } = await import("./src/defaults.js");
const s = (await SETTINGS_REF().get()).data() || {};
const split = (t) => String(t || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean);
let groups = (s.keywordGroups || []).map((g) => {
  if (g.id !== "work_safety") return g;
  const rs = split(g.rules); const have = new Set(rs.map(norm));
  const add = split(WORK_SAFETY_GROUP.rules).filter((r) => !have.has(norm(r)));
  console.log(" R work_safety 규칙 +", add.length, add.join(","));
  return { ...g, name: WORK_SAFETY_GROUP.name, rules: [...rs, ...add].join(" + ") };
});
if (!groups.some((g) => g.id === "labor")) {
  const i = groups.findIndex((g) => g.id === "work_safety");
  groups.splice(i >= 0 ? i + 1 : groups.length, 0, { ...LABOR_GROUP });
  console.log(" R labor 그룹 추가 · 규칙", split(LABOR_GROUP.rules).length);
} else console.log(" R labor 그룹 이미 있음");
console.log(" R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "관리자 (사용자 요청)")));
console.log(" R 다시 분류", JSON.stringify(await reclassifyRange(2)), JSON.stringify(await runReclassQueue()));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 50 * 3600e3)).select("title", "channel", "isIssue", "kwGroups").get();
const cnt = { work_safety: 0, labor: 0 }; const ex = { work_safety: [], labor: [] };
for (const d of snap.docs) { const p = d.data(); for (const k of Object.keys(cnt)) if ((p.kwGroups || []).includes(k)) { cnt[k]++; if (ex[k].length < 12) ex[k].push(`${p.channel} | ${String(p.title).slice(0, 50)}`); } }
console.log(" R 최근 50시간 글", snap.size, JSON.stringify(cnt));
for (const k of Object.keys(ex)) for (const t of ex[k]) console.log(" R", k, "|", t);
