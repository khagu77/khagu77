// 사용자 승인 작업: 싼타페 기사 2건('혹평 탈출 싼타페' · '쏘렌토 추격 나선 싼타페')을 이슈로 (담당자 '이슈로 지정'과 같은 방식 · 카톡은 안 보냄)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue, getSettings } = await import("./src/db.js");
const { Timestamp } = await import("firebase-admin/firestore");
const { buildContext, categoriesFor } = await import("./src/classify.js");
const { statsDiff } = await import("./src/store.js");
const { kstParts } = await import("./src/util.js");
const ctx = buildContext(await getSettings());
const WANT = [/혹평\s*탈출.*싼타페/, /쏘렌토\s*추격\s*나선\s*싼타페/];
const q = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 36 * 3600e3)).get();
const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
const add = (dst, src) => { for (const [k, v] of Object.entries(src)) { if (typeof v === "object") add((dst[k] ||= {}), v); else dst[k] = (dst[k] || 0) + v; } };
const batch = db.batch(); const inc = {}; const ids = [];
for (const d of q.docs) {
  const p = d.data();
  if (p.channel !== "news" || !WANT.some((r) => r.test(p.title || "")) || p.isIssue || p.must) continue;
  const next = { isIssue: true, manualIssue: true, manualGarbage: false, editedBy: "관리자 (사용자 요청)", editedAt: FieldValue.serverTimestamp() };
  next.cats = categoriesFor({ ...p, ...next }, ctx.categories);
  batch.update(d.ref, next);
  if (p.collectedAt) add((inc[kstParts(p.collectedAt.toDate()).day] ||= {}), statsDiff(p, { ...p, ...next }));
  ids.push(d.id);
  console.log(" R 이슈로", String(p.title).slice(0, 70));
}
for (const [day, d] of Object.entries(inc)) { const data = asInc(d); if (Object.keys(data).length) batch.set(db.doc(`stats/${day}`), data, { merge: true }); }
if (ids.length) {
  await batch.commit();
  try { await (await import("./src/topStats.js")).syncTopFlags(ids); } catch (e) { console.log(" R syncTopFlags 오류", e.message); }
  const live = db.doc("status/live");
  await db.runTransaction(async (tx) => { const s = await tx.get(live); const items = s.exists ? s.data().items || [] : []; if (items.some((x) => ids.includes(x.id))) tx.update(live, { items: items.map((x) => (ids.includes(x.id) ? { ...x, isIssue: true } : x)) }); });
}
console.log(" R 끝 · 이슈로 옮김", ids.length, "건");
