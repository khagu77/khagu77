// 설정 손보기(사용자 요청: 본문으로 파악하되 정확하게) — 산재·노사 그룹 'A*B'(글 어디든) → 'A~B'(20글자 안에 붙어 있을 때) · 끼임·끼여·끼인 단독 → 사고·공장·설비·기계 등과 붙어 있을 때 → 최근 2일 다시 분류 (카톡 발송 없음)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF } = await import("./src/db.js");
const { saveTracked, reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
const { norm, parseRules, matchRules } = await import("./src/keywords.js");
const s = (await SETTINGS_REF().get()).data() || {};
const split = (t) => String(t || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean);
const KKI = Object.fromEntries(["끼임", "끼여", "끼인"].map((w) => [w, ["사고", "공장", "설비", "기계", "작업", "의식", "숨져", "숨진", "사망"].map((c) => `${w}~${c}`)]));
const groups = (s.keywordGroups || []).map((g) => {
  if (!["work_safety", "labor"].includes(g.id)) return g;
  const out = [...new Set(split(g.rules).flatMap((r) => KKI[r] || [r.replace(/\*/g, "~")]))];
  console.log(" R", g.id, "규칙", split(g.rules).length, "→", out.length);
  return { ...g, rules: out.join(" + ") };
});
console.log(" R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "관리자 (사용자 요청)")));
console.log(" R 다시 분류", JSON.stringify(await reclassifyRange(2)), JSON.stringify(await runReclassQueue()));
const R = Object.fromEntries(groups.filter((g) => ["work_safety", "labor"].includes(g.id)).map((g) => [g.id, parseRules(g.rules)]));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 50 * 3600e3)).select("title", "desc", "channel", "kwGroups").get();
const cnt = { work_safety: 0, labor: 0 };
for (const d of snap.docs) { const p = d.data(); for (const k of Object.keys(cnt)) if ((p.kwGroups || []).includes(k)) { cnt[k]++;
  if (!/울산.{0,4}공장/.test(p.title || "")) console.log(" R", k, "|", p.channel, "|", String(p.title).slice(0, 44), "| 규칙:", matchRules(norm(`${p.title || ""} ${p.desc || ""}`), R[k]).slice(0, 4).join(",")); } }
console.log(" R 최근 50시간", snap.size, JSON.stringify(cnt));
