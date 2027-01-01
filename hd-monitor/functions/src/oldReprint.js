// 옛 기사 재노출: 구글 뉴스가 몇 년 전 기사를 오늘 날짜로 내보낸 것 (예: 2015년 다나와 쏘나타 시승 기사가 12-30 글로)
//  원문 작성일이 확인되면 가비지로 옮김 (최근 이슈·통계에서 빠지고, 다시 분류·자가점검 다시 보내기도 가비지는 건드리지 않음)
//  일별 통계는 담당자가 가비지로 옮길 때와 같게 차이만큼 맞춤
import { db, FieldValue } from "./db.js";
import { categoriesFor } from "./classify.js";
import { statsDiff } from "./store.js";
import { itypeFields } from "./issuetype.js";
import { statDay } from "./util.js";

export const OLD_DAYS = 3;
export const isOldReprint = (postedAt, origAt, now = Date.now()) => !!origAt && now - origAt > OLD_DAYS * 86400e3 && (!postedAt || new Date(postedAt).getTime() - origAt > OLD_DAYS * 86400e3);

export async function garbageOldReprint(id, origAt, categories) {
  const ref = db.doc(`posts/${id}`);
  const s = await ref.get();
  if (!s.exists) return false;
  const p = s.data();
  if (p.manualGarbage || p.manualIssue) return false; // 담당자가 직접 정한 글은 그대로
  const next = { isIssue: false, must: false, alert: false, manualGarbage: true, oldReprint: true, origPostedAt: new Date(origAt).toISOString() };
  next.cats = categoriesFor({ ...p, ...next }, categories);
  Object.assign(next, itypeFields({ ...p, ...next }));
  const diff = statsDiff(p, { ...p, ...next });
  const asInc = (o) => { const r = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === "object") { const sub = asInc(v); if (Object.keys(sub).length) r[k] = sub; } else if (v) r[k] = FieldValue.increment(v); } return r; };
  const batch = db.batch();
  batch.update(ref, next);
  const inc = asInc(diff);
  if (Object.keys(inc).length) batch.set(db.doc(`stats/${statDay(p)}`), inc, { merge: true });
  await batch.commit();
  try { await (await import("./topStats.js")).syncTopFlags([id]); } catch {}
  return true;
}
