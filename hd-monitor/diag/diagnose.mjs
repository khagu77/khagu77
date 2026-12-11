// 설정 변경(사용자 요청) — 어제·오늘(한국 시간) 저장된 글 다시 분류 (설정 화면 '다시 분류'와 같은 방식 · 카톡은 안 보냄)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange, runReclassQueue } = await import("./src/settingsTrack.js");
console.log(" R 결과", JSON.stringify(await reclassifyRange(2)));
console.log(" R 어제", JSON.stringify(await runReclassQueue()));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 30 * 3600e3)).select("title", "channel", "isIssue", "kwGroups").get();
for (const d of snap.docs) { const p = d.data(); if (!/울산.{0,4}공장/.test(p.title || "") || !/협착|끼|의식|사고/.test(p.title || "")) continue;
  console.log(" R", p.channel, "| 이슈", p.isIssue, "|", (p.kwGroups || []).join(","), "|", String(p.title).slice(0, 50)); }
