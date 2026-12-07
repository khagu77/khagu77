// 1회 작업(사용자 승인): 최근 3일 자동차 커뮤니티 가비지 글을 새 기준(제목에 현대차 관련어 → 이슈)으로 다시 분류 + 그날 통계 다시 계산
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { buildContext, classify } = await import("./src/classify.js");
const { statsDelta } = await import("./src/store.js");
const { kstParts } = await import("./src/util.js");
const ctx = buildContext(await getSettings(true));
const { day: today } = kstParts();
const t0 = Date.parse(`${today}T00:00:00+09:00`);
let total = 0;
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
    if (["bobae", "clien", "ppomppu"].includes(p.channel) && !p.isIssue && !p.manualGarbage && !p.excluded) {
      const c = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
      if (c?.isIssue) {
        next = { ...p, targets: c.targets, kw: c.kw, kwGroups: c.kwGroups, isIssue: true, cats: c.cats, sentiment: p.sentimentBy === "rule" ? c.sentiment : p.sentiment };
        w.update(d.ref, { targets: next.targets || [], kw: next.kw || [], kwGroups: next.kwGroups || [], isIssue: true, cats: next.cats, sentiment: next.sentiment });
        n++;
        console.log(" R 이슈로", day, p.channel, "|", String(p.title).slice(0, 50));
      }
    }
    if (!next.excluded) keep.push(next);
  }
  if (n) w.set(db.doc(`stats/${day}`), { day, ...statsDelta(keep), rebuiltAt: new Date() });
  await w.close();
  total += n;
  console.log(" R 날짜", day, "읽음", snap.size, "이슈로 옮김", n);
}
console.log(" R 합계", total);
