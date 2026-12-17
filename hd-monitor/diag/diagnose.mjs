// 사용자 승인 작업: 효성 노조 인스타 글(현대차 아님)을 이슈에서 가비지로 (담당자 '이슈 제외'와 같은 방식)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue, getSettings } = await import("./src/db.js");
const { buildContext, categoriesFor } = await import("./src/classify.js");
const { statsDiff } = await import("./src/store.js");
const { kstParts } = await import("./src/util.js");
const ctx = buildContext(await getSettings());
const q = await db.collection("posts").where("url", "in", ["https://www.instagram.com/p/DhBBKqauvYn/", "https://www.instagram.com/p/DhBBKqauvYn"]).get();
const ids = [];
for (const s of q.docs) {
  const p = s.data();
  if (!/효성/.test(`${p.title} ${p.desc}`)) { console.log(" R 건너뜀(효성 글 아님)", s.id); continue; }
  if (!(p.isIssue || p.must) && p.manualGarbage) { console.log(" R 이미 가비지", s.id); continue; }
  const next = { isIssue: false, must: false, alert: false, manualGarbage: true, manualIssue: false };
  next.cats = categoriesFor({ ...p, ...next }, ctx.categories);
  next.editedBy = "관리자 (사용자 요청)";
  next.editedAt = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.update(s.ref, next);
  if (p.collectedAt) {
    const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
    const data = asInc(statsDiff(p, { ...p, ...next }));
    if (Object.keys(data).length) batch.set(db.doc(`stats/${kstParts(p.collectedAt.toDate()).day}`), data, { merge: true });
  }
  await batch.commit();
  ids.push(s.id);
  console.log(" R 가비지로 옮김", s.id, "|", String(p.title).slice(0, 60));
}
if (ids.length) {
  try { await (await import("./src/topStats.js")).syncTopFlags(ids); } catch (e) { console.log(" R syncTopFlags 오류", e.message); }
  const live = db.doc("status/live");
  await db.runTransaction(async (tx) => { const s = await tx.get(live); const items = s.exists ? s.data().items || [] : []; if (items.some((x) => ids.includes(x.id))) tx.update(live, { items: items.map((x) => (ids.includes(x.id) ? { ...x, isIssue: false } : x)) }); });
  const p = (await db.doc(`posts/${ids[0]}`).get()).data();
  console.log(" R 확인 isIssue", p.isIssue, "| must", p.must, "| manualGarbage", p.manualGarbage, "| cats", JSON.stringify(p.cats));
}
