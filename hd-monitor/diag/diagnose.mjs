// 점검(읽기 전용): 강변북로 차량 화재 기사(YTN) 알림 기록
import { db } from "./src/db.js";
const s = await db.collection("posts").orderBy("collectedAt", "desc").limit(400).select("title", "url", "desc", "channel", "source", "aiBrief", "origUrl", "postedAt", "time", "alerted").get();
for (const d of s.docs) {
  const x = d.data();
  if (!/강변북로|0002453566/.test(`${x.title} ${x.url}`)) continue;
  console.log(" R id", d.id, x.channel, x.source, x.url);
  console.log(" R 제목", x.title);
  console.log(" R 설명", String(x.desc || "").slice(0, 600));
  for (const k of ["aiBrief", "aiCause", "aiCar", "aiMulti", "aiEvent", "origUrl", "postedAt", "time"]) if (x[k] !== undefined) console.log(" R", k, JSON.stringify(x[k]?.toDate ? x[k].toDate() : x[k]).slice(0, 300));
  console.log(" R 키", Object.keys(x).join(","));
}
process.exit(0);
