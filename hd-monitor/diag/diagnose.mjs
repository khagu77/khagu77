// 수정(승인됨): 현대차 제네시스가 아닌 '제네시스' 글(제네시스네스트·제네시스코텍스·보청기·임상시험)을 가비지로 — 관리 화면 '가비지로' 와 같은 처리
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue, getSettings } = await import("./src/db.js");
const { buildContext, categoriesFor, classify } = await import("./src/classify.js");
const { statsDiff } = await import("./src/store.js");
const { kstParts } = await import("./src/util.js");
const ctx = buildContext(await getSettings());
const PRE = ["제네시스네스트", "Genesis Nest", "제네시스코텍스", "홍성보청기 할아버지", "AI가 바꾸는 장수(Longevity)"];
const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
const done = [];
for (const pre of PRE) {
  const q = await db.collection("posts").where("title", ">=", pre).where("title", "<", pre + "").limit(20).get();
  for (const doc of q.docs) {
    const p = doc.data();
    const c = classify({ channel: p.channel, title: p.title, desc: p.desc, url: p.url, source: p.source, sourceId: p.sourceId, postedAt: p.postedAt }, ctx);
    const tg = c ? c.targets : [];
    console.log(" R 후보", doc.id, p.channel, String(p.title).slice(0, 50), "| 전 tg", JSON.stringify(p.targets), "isIssue", p.isIssue, "garbage", !!p.manualGarbage, "| 새 tg", JSON.stringify(tg));
    if (p.manualGarbage || tg.some((t) => /제네시스|genesis/i.test(t))) continue;
    const next = { isIssue: false, must: false, alert: false, manualGarbage: true, manualIssue: false };
    next.cats = categoriesFor({ ...p, ...next }, ctx.categories);
    next.editedBy = "관리자 (사용자 요청)";
    next.editedAt = FieldValue.serverTimestamp();
    const d = statsDiff(p, { ...p, ...next });
    const batch = db.batch();
    batch.update(doc.ref, next);
    const inc = asInc(d);
    if (Object.keys(inc).length) batch.set(db.doc(`stats/${kstParts(p.collectedAt.toDate()).day}`), inc, { merge: true });
    await batch.commit();
    done.push(doc.id);
    console.log(" R 가비지로", doc.id, "통계 차이", JSON.stringify(d));
  }
}
if (done.length) {
  await (await import("./src/topStats.js")).syncTopFlags(done);
  const live = db.doc("status/live");
  await db.runTransaction(async (tx) => { const s = await tx.get(live); const items = s.exists ? s.data().items || [] : []; if (items.some((x) => done.includes(x.id))) tx.update(live, { items: items.map((x) => (done.includes(x.id) ? { ...x, isIssue: false } : x)) }); });
}
console.log(" R 합계", done.length);
