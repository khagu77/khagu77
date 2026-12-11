// 설정 변경(사용자 요청) — ① 공장·작업장 안전사고 그룹 예외어(사고율·무사고·무재해) ② LX3 그룹에서 '끼임' 단독·'끼임*사고' 규칙 빼기 → 어제·오늘 다시 분류
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF } = await import("./src/db.js");
const { saveTracked, reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
const { parseRules, norm } = await import("./src/keywords.js");
const s = (await SETTINGS_REF().get()).data() || {};
const split = (t) => String(t || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean);
const DROP = new Set(["끼임", "끼임*사고"].map(norm));
const next = (s.keywordGroups || []).map((g) => {
  if (g.id === "work_safety") { const ex = split(g.except); const add = ["사고율", "무사고", "무재해"].filter((w) => !ex.includes(w)); console.log(" R work_safety 예외어 +", add.join(",")); return { ...g, except: [...ex, ...add].join(" + ") }; }
  if (g.id === "lx3" || g.id === "yt_lx3") { const rs = split(g.rules); const out = rs.filter((r) => !DROP.has(norm(r))); console.log(" R", g.id, "뺌", rs.filter((r) => DROP.has(norm(r))).join(",")); return { ...g, rules: out.join(" + ") }; }
  return g;
});
console.log(" R 저장", JSON.stringify(await saveTracked({ keywordGroups: next }, "관리자 (사용자 요청)")));
console.log(" R 다시 분류", JSON.stringify(await reclassifyRange(2)), JSON.stringify(await runReclassQueue()));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 40 * 3600e3)).select("title", "channel", "isIssue", "kwGroups").get();
for (const d of snap.docs) { const p = d.data(); if (!/울산.{0,4}공장/.test(p.title || "") || !/협착|끼|의식|사고/.test(p.title || "")) continue;
  console.log(" R", p.channel, "| 이슈", p.isIssue, "|", (p.kwGroups || []).join(","), "|", String(p.title).slice(0, 40)); }
let lx = 0; for (const d of snap.docs) if ((d.data().kwGroups || []).includes("lx3")) lx++; console.log(" R lx3 글", lx);
