// 점검(읽기 전용): 빠졌던 동호회 글 2건이 들어왔는지
import { db } from "./src/db.js";
const s = await db.collection("posts").where("postedAt", ">=", new Date("2026-12-28T15:00:00Z")).where("postedAt", "<", new Date("2026-12-29T15:00:00Z")).limit(6000).select("url", "via", "title", "itype").get();
let n = 0;
for (const d of s.docs) { const x = d.data(); if (/\/(allfm01\/2197825|ioniq9owners\/55116)(?!\d)/.test(String(x.url))) { n++; console.log(" R 있음", x.url, x.via, x.itype, x.title); } }
console.log(" R 찾은 수", n, "/ 12-29 글", s.size);
process.exit(0);
