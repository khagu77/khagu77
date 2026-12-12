// 설정 손보기(사용자 승인 작업 이어서) — 산재 그룹 '○○*숨' 규칙이 '숨기다·숨은' 등에도 걸려 '○○*숨져·○○*숨진'으로 좁힘 → 다시 분류 · 걸린 규칙 확인
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF } = await import("./src/db.js");
const { saveTracked, reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
const { norm, parseRules, matchRules } = await import("./src/keywords.js");
const s = (await SETTINGS_REF().get()).data() || {};
const split = (t) => String(t || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.id !== "work_safety") return g;
  const out = [];
  for (const r of split(g.rules)) { const m = r.match(/^(작업자|근로자|노동자|하청|협력업체|직원|연구원|노조원)\*숨$/); if (m) out.push(`${m[1]}*숨져`, `${m[1]}*숨진`); else out.push(r); }
  console.log(" R work_safety 규칙", split(g.rules).length, "→", out.length);
  return { ...g, rules: [...new Set(out)].join(" + ") };
});
console.log(" R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "관리자 (사용자 요청)")));
console.log(" R 다시 분류", JSON.stringify(await reclassifyRange(2)), JSON.stringify(await runReclassQueue()));
const R = Object.fromEntries(groups.filter((g) => ["work_safety", "labor"].includes(g.id)).map((g) => [g.id, parseRules(g.rules)]));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 50 * 3600e3)).select("title", "desc", "channel", "kwGroups").get();
const cnt = { work_safety: 0, labor: 0 };
for (const d of snap.docs) { const p = d.data(); for (const k of Object.keys(cnt)) if ((p.kwGroups || []).includes(k)) { cnt[k]++;
  console.log(" R", k, "|", p.channel, "|", String(p.title).slice(0, 44), "| 규칙:", matchRules(norm(`${p.title || ""} ${p.desc || ""}`), R[k]).slice(0, 4).join(",")); } }
console.log(" R 최근 50시간", snap.size, JSON.stringify(cnt));
