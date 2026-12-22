// 점검(읽기 전용): 새 동호회 차종 규칙으로 바뀐 동호회 목록 (예전 규칙과 비교)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const N = await import("./src/classify.js");
const O = await import("../diag/oldclassify.mjs");
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).select("source", "channel", "fav").get();
const srcs = new Map();
for (const d of snap.docs) { const x = d.data(); if (x.channel !== "cafe") continue; srcs.set(x.source, (srcs.get(x.source) || 0) + 1); }
let n = 0;
for (const [s, c] of srcs) {
  const a = [O.sourceModel({ source: s }, true), O.sourceModel({ source: s })], b = [N.sourceModel({ source: s }, true), N.sourceModel({ source: s })];
  if (JSON.stringify(a) !== JSON.stringify(b)) { n++; console.log(" R 바뀜", c, "건 |", String(s).slice(0, 50), "| 단일", a[0], "→", b[0], "| 대표", a[1], "→", b[1]); }
}
console.log(" R 동호회", srcs.size, "곳 중 바뀐 곳", n, "· 동호회 글", [...srcs.values()].reduce((x, y) => x + y, 0));
