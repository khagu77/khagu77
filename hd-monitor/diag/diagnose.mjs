// 점검(읽기 전용): 자동 자가 점검이 30분마다 도는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const sc = (await db.doc("status/main").get()).data()?.selfCheck;
if (!sc) console.log(" R 기록 없음");
else {
  console.log(" R 시각", new Date(sc.at.toMillis() + 9 * 3600e3).toISOString().slice(5, 16), JSON.stringify({ ok: sc.ok, fixed: sc.fixed, warn: sc.warn }));
  for (const x of (sc.items || []).filter((x) => x.level !== "ok")) console.log(" R", x.level, x.k, "|", x.msg);
}
