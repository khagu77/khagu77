// 점검(읽기 전용): 오늘 채널별 저장 글 · 가비지 수 (가비지 줄이기 판단용)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const start = new Date(Date.parse(`${kstParts().day}T00:00:00+09:00`));
const snap = await db.collection("posts").where("collectedAt", ">=", start).select("channel", "isIssue", "must", "fav", "targets", "kw", "via", "excluded").get();
const g = {};
for (const d of snap.docs) {
  const p = d.data();
  if (p.excluded) continue;
  const c = (g[p.channel] ||= { 전체: 0, 이슈: 0, 가비지: 0, 가비지_관심: 0, 가비지_현대어3자이상: 0 });
  c.전체++;
  if (p.isIssue || p.must) c.이슈++;
  else { c.가비지++; if (p.fav) c.가비지_관심++; if ((p.targets || []).some((t) => String(t).replace(/\*.*/, "").length >= 3)) c.가비지_현대어3자이상++; }
}
console.log("오늘", kstParts().day, "저장", snap.size);
for (const [ch, c] of Object.entries(g).sort((a, b) => b[1].전체 - a[1].전체)) console.log("CH", ch, JSON.stringify(c));
