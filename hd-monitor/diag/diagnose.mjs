// 점검(읽기 전용): 성향 분석 현황 — 최근 3일 이슈 글의 판정 주체·분포 · 담당자가 고친 사례
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const since = new Date(Date.now() - 3 * 86400e3);
const qs = await db.collection("posts").where("collectedAt", ">=", since).select("isIssue", "must", "sentiment", "sentimentBy", "sentimentReason", "channel", "title", "manualGarbage").get();
const by = {}, dist = {}, ch = {};
const man = [];
for (const d of qs.docs) { const p = d.data(); if (!(p.isIssue || p.must) || p.manualGarbage) continue;
  const k = p.sentimentBy || "-"; by[k] = (by[k] || 0) + 1; const s = `${k}:${p.sentiment}`; dist[s] = (dist[s] || 0) + 1; ch[p.channel] = (ch[p.channel] || 0) + 1;
  if (k === "manual" && man.length < 25) man.push(`${p.sentiment} | ${String(p.title).slice(0, 60)}`); }
console.log("이슈 글", Object.values(by).reduce((a, b) => a + b, 0), "판정 주체", JSON.stringify(by));
console.log("분포", JSON.stringify(dist)); console.log("채널", JSON.stringify(ch));
console.log("담당자 수정"); man.forEach((x) => console.log("  ", x));
const rule = qs.docs.map((d) => d.data()).filter((p) => (p.isIssue || p.must) && p.sentimentBy === "rule");
for (const s of ["pos", "neu", "neg", "abuse"]) console.log(`규칙 ${s} 예시`); 
for (const s of ["pos", "neu", "neg", "abuse"]) rule.filter((p) => p.sentiment === s).slice(0, 8).forEach((p) => console.log(`  [${s}] ${String(p.title).slice(0, 70)}`));
const s = await getSettings(true);
console.log("AI 설정", JSON.stringify(s.ai || {}).slice(0, 300));
