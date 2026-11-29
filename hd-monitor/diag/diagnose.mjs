// 점검(읽기 전용): 유튜브 — 정밀 규칙 전(백업)/후 이슈 수 비교 + 빠진 영상 표본
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
const db = getFirestore(initializeApp(), "hdmon");
const s = (await db.doc("settings/main").get()).data();
const b = (await db.doc("settings/backup_precise_202611291130").get()).data();
const nowCtx = buildContext(s), oldCtx = buildContext({ ...s, keywordGroups: b.keywordGroups });
const snap = await db.collection("posts").where("channel", "==", "youtube").get();
const since = Date.now() - 31 * 86400e3;
let tot = 0, oi = 0, ni = 0, ofv = 0, nfv = 0, stored = 0;
const lost = [];
for (const d of snap.docs) {
  const p = d.data();
  if ((p.collectedAt?.toMillis?.() || 0) < since || p.manualGarbage) continue;
  tot++; if (p.isIssue || p.must) stored++;
  const it = { ...p, desc: p.descFull || p.desc, requireMatch: false };
  const a = classify({ ...it }, oldCtx), c = classify({ ...it }, nowCtx);
  const A = a && (a.isIssue || a.must), C = c && (c.isIssue || c.must);
  oi += !!A; ni += !!C; if (p.fav) { ofv += !!A; nfv += !!C; }
  if (A && !C) lost.push({ p, a });
}
console.log(`유튜브 31일 ${tot} | 지금 저장된 이슈 ${stored} | 전 규칙 이슈 ${oi} (관심 ${ofv}) → 새 규칙 ${ni} (관심 ${nfv})`);
const byG = {}; for (const { a } of lost) for (const g of a.kwGroups) byG[g] = (byG[g] || 0) + 1;
console.log("빠진 영상의 전 그룹", JSON.stringify(byG));
for (const { p, a } of lost.slice(0, 80)) console.log(` ${p.fav ? "⭐" : ""}${String(p.title).slice(0, 60)} | ${a.kwGroups.join(",")} | ${a.kw.slice(0, 4).join(",")}`);
