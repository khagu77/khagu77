// 점검(읽기 전용): 자가 점검 결과 읽기
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const sc = (await db.doc("status/main").get()).data()?.selfCheck;
if (!sc) console.log(" R 자가 점검 기록 없음");
else {
  console.log(" R 시각", new Date(sc.at.toMillis() + 9 * 3600e3).toISOString().slice(5, 16), JSON.stringify({ ok: sc.ok, fixed: sc.fixed, warn: sc.warn }));
  for (const x of sc.items || []) console.log(" R", x.level, x.k, "|", x.msg);
}
const a = await getState("ai_selfcheck"); console.log(" R ai_selfcheck", JSON.stringify(a));
