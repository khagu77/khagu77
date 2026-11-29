// 점검(읽기 전용): 관심 유튜브 — 원래 설정(정밀 적용 전) vs 지금, 빠진 영상과 이유
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
const db = getFirestore(initializeApp(), "hdmon");
const s = (await db.doc("settings/main").get()).data();
const b = (await db.doc("settings/backup_precise_202611291130").get()).data();
const nowCtx = buildContext(s), oldCtx = buildContext({ ...s, keywordGroups: b.keywordGroups });
const snap = await db.collection("posts").where("channel", "==", "youtube").where("fav", "==", true).get();
const since = Date.now() - 31 * 86400e3;
let tot = 0, oi = 0, ni = 0, si = 0; const lost = []; const why = {};
for (const d of snap.docs) {
  const p = d.data();
  if ((p.collectedAt?.toMillis?.() || 0) < since || p.manualGarbage) continue;
  tot++; si += !!(p.isIssue || p.must);
  const it = { ...p, desc: p.descFull || p.desc, requireMatch: false };
  const a = classify({ ...it }, oldCtx), c = classify({ ...it }, nowCtx);
  const A = !!(a && (a.isIssue || a.must)), C = !!(c && (c.isIssue || c.must));
  oi += A; ni += C;
  if (A && !C) { lost.push({ p, a }); for (const k of a.kw) why[k] = (why[k] || 0) + 1; }
}
console.log(`관심 유튜브 31일 ${tot} | 저장된 이슈 ${si} | 원래 규칙 이슈 ${oi} → 지금 규칙 ${ni} | 빠진 ${lost.length}`);
console.log("빠진 영상이 원래 걸렸던 키워드", JSON.stringify(Object.entries(why).sort((x, y) => y[1] - x[1]).slice(0, 25)));
for (const { p, a } of lost.slice(0, 60)) console.log(` ${String(p.title).slice(0, 55)} | ${p.source} | 원래 ${a.kw.slice(0, 4)}`);
