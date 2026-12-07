// 1회 작업(사용자 승인한 재분류의 보정): 방금 이슈로 옮긴 커뮤니티 글 중 띄어쓰기 오인('전상현 기아'→현기 · '서포터'→포터)으로 걸린 것만 되돌림
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { buildContext, classify } = await import("./src/classify.js");
const { statsDelta } = await import("./src/store.js");
const { kstParts } = await import("./src/util.js");
const ctx = buildContext(await getSettings(true));
const { day: today } = kstParts();
const t0 = Date.parse(`${today}T00:00:00+09:00`);
for (let i = 0; i < 4; i++) {
  const day = kstParts(new Date(t0 - i * 864e5 + 3600e3)).day;
  const start = new Date(Date.parse(`${day}T00:00:00+09:00`));
  const snap = await db.collection("posts").where("collectedAt", ">=", start).where("collectedAt", "<", new Date(start.getTime() + 864e5)).get();
  const w = db.bulkWriter();
  const keep = [];
  let n = 0;
  for (const d of snap.docs) {
    const p = d.data();
    let next = p;
    if ((p.kwGroups || []).includes("comm_title") && !p.manualIssue) {
      const c = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
      if (!c?.isIssue) {
        next = { ...p, isIssue: false, kwGroups: c ? c.kwGroups : [], cats: c ? c.cats : ["all", "garbage"] };
        w.update(d.ref, { isIssue: false, kwGroups: next.kwGroups, cats: next.cats });
        n++;
        console.log(" R 되돌림", day, p.channel, "|", String(p.title).slice(0, 50), "| cats", JSON.stringify(next.cats));
      }
    }
    if (!next.excluded) keep.push(next);
  }
  if (n) w.set(db.doc(`stats/${day}`), { day, ...statsDelta(keep), rebuiltAt: new Date() });
  await w.close();
  console.log(" R 날짜", day, "되돌림", n);
}
