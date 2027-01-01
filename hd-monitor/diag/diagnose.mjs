// 점검(읽기 전용): 2015년 다나와 쏘나타 시승 기사가 왜 12-30 글로 들어왔나
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const q = await db.collection("posts").where("title", "==", "쏘나타 터보 시승 중 엔진룸에서 연기발생").get();
for (const d of q.docs) {
  const x = d.data();
  const t = (v) => (v?.toDate ? v.toDate().toISOString() : v);
  console.log(" R", d.id, "|", x.url, "| via", x.via, "| ch", x.channel, "| site", x.site, "| postedAt", t(x.postedAt), "| collectedAt", t(x.collectedAt), "| dateSrc", x.dateSrc || x.dateFrom || "", "| origUrl", x.origUrl || "");
  console.log(" R keys", Object.keys(x).sort().join(","));
  console.log(" R desc", String(x.desc || "").slice(0, 200).replace(/\n/g, " "));
}
console.log(" R 끝", q.size);
