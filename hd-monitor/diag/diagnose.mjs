// 사용자 승인 작업: 오늘 가비지로 빠진 '더 뉴 싼타페' 언론 기사를 새 규칙(신차 소식)으로 다시 분류해 이슈로 (카톡은 안 보냄) (2차: 넓힌 규칙)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue, getSettings } = await import("./src/db.js");
const { Timestamp } = await import("firebase-admin/firestore");
const { buildContext, classify, categoriesFor } = await import("./src/classify.js");
const { statsDiff } = await import("./src/store.js");
const { kstParts } = await import("./src/util.js");
const ctx = buildContext(await getSettings());
const q = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 30 * 3600e3)).get();
const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
const add = (dst, src) => { for (const [k, v] of Object.entries(src)) { if (typeof v === "object") add((dst[k] ||= {}), v); else dst[k] = (dst[k] || 0) + v; } };
const batch = db.batch(); const inc = {}; const ids = []; let skip = 0;
for (const d of q.docs) {
  const p = d.data();
  if (p.channel !== "news" || !/싼타페/.test(p.title || "") || p.isIssue || p.must || p.manualGarbage) continue;
  const cls = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
  if (!cls?.isIssue) { skip++; console.log(" R 그대로(새 규칙에도 이슈 아님)", String(p.title).slice(0, 60)); continue; }
  const next = { isIssue: true, kw: cls.kw, kwGroups: cls.kwGroups, targets: cls.targets, editedBy: "관리자 (사용자 요청)", editedAt: FieldValue.serverTimestamp() };
  next.cats = categoriesFor({ ...p, ...next }, ctx.categories);
  batch.update(d.ref, next);
  if (p.collectedAt) add((inc[kstParts(p.collectedAt.toDate()).day] ||= {}), statsDiff(p, { ...p, ...next }));
  ids.push(d.id);
  console.log(" R 이슈로", String(p.title).slice(0, 60), "| kw", JSON.stringify(cls.kw));
}
for (const [day, d] of Object.entries(inc)) { const data = asInc(d); if (Object.keys(data).length) batch.set(db.doc(`stats/${day}`), data, { merge: true }); }
if (ids.length) await batch.commit();
if (ids.length) {
  try { await (await import("./src/topStats.js")).syncTopFlags(ids); } catch (e) { console.log(" R syncTopFlags 오류", e.message); }
  const live = db.doc("status/live");
  await db.runTransaction(async (tx) => { const s = await tx.get(live); const items = s.exists ? s.data().items || [] : []; if (items.some((x) => ids.includes(x.id))) tx.update(live, { items: items.map((x) => (ids.includes(x.id) ? { ...x, isIssue: true } : x)) }); });
}
console.log(" R 끝 · 이슈로 옮김", ids.length, "건 · 그대로", skip, "건");
