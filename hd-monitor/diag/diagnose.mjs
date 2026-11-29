// 점검(읽기 전용): 사고·화재 그룹으로 저장된 이슈 글 — 저장된 분류 vs 지금 규칙
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
const db = getFirestore(initializeApp(), "hdmon");
const ctx = buildContext((await db.doc("settings/main").get()).data());
const snap = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 2 * 86400e3)).get();
const G = new Set(["accident", "acc_sudden", "acc_crash", "yt_accident"]);
let n = 0, stale = 0; const byCh = {};
const rows = [];
for (const d of snap.docs) {
  const p = d.data();
  if (!(p.kwGroups || []).some((g) => G.has(g))) continue;
  n++;
  const c = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
  const now = c ? c.kwGroups.filter((g) => G.has(g)) : [];
  if (!now.length) stale++;
  byCh[p.channel] = (byCh[p.channel] || 0) + 1;
  rows.push(`${now.length ? "유지" : "빠짐"} [${p.channel}] ${String(p.title).slice(0, 45)} | 저장 ${(p.kwGroups || []).filter((g) => G.has(g))}:${(p.kw || []).slice(0, 2)} | 지금 ${now}:${c ? c.kw.slice(0, 2) : ""}`);
}
console.log(`사고 그룹 글 ${n} | 지금 규칙이면 빠질 글 ${stale} | 채널`, JSON.stringify(byCh));
for (const r of rows.filter((r) => r.startsWith("유지")).slice(0, 50)) console.log(r);
console.log("--- 빠질 글 표본"); for (const r of rows.filter((r) => r.startsWith("빠짐")).slice(0, 25)) console.log(r);
