// 점검(읽기 전용): 동호회 순위 상위 줄의 차종별 수
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const book = (await db.doc("status/cafeNames").get()).data()?.names || {};
const qs = await db.collection("stats").orderBy("day", "desc").limit(31).get();
for (const n of [1, 7, 30]) {
  const cell = {};
  for (const d of qs.docs.slice(0, n)) for (const [c, mm] of Object.entries(d.data().cafeModel || {})) for (const [m, v] of Object.entries(mm)) (cell[c] ||= {})[m] = (cell[c][m] || 0) + v;
  const rows = Object.entries(cell).map(([c, mm]) => [c, Object.values(mm).reduce((a, b) => a + b, 0), mm]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log("기간", n, qs.docs[0].id, JSON.stringify(rows.map(([c, t, mm]) => [c, book[c] || "", t, mm])));
}
