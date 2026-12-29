// 점검(읽기 전용): 응대로 못 잡힌 동호회 글 2건 본문
import { db } from "./src/db.js";
const s = await db.collection("posts").where("postedAt", ">=", new Date("2026-12-29T08:30:00Z")).where("postedAt", "<", new Date("2026-12-29T09:50:00Z")).limit(1500).get();
for (const d of s.docs) {
  const x = d.data(); const u = String(x.url || "");
  if (!/\D(2198007|1330021)(?!\d)/.test(u)) continue;
  console.log(" R ==", u, "| fav", x.fav, "| 성향", x.sentiment, x.sentReason || "", "| must", x.must);
  console.log(" R 제목", x.title);
  console.log(" R 본문", String(x.descFull || x.desc || "").slice(0, 900).replace(/\s+/g, " "));
}
process.exit(0);
