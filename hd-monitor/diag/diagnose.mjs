// 점검(읽기 전용): 우파TV 등 오늘 관심 유튜브 영상 — 저장된 숫자 vs 지금 유튜브 숫자
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets } = await import("./src/db.js");
const { videoStats } = await import("./src/collectors/youtube.js");
const { kstParts } = await import("./src/util.js");
const start = new Date(Date.parse(`${kstParts().day}T00:00:00+09:00`));
const items = ((await db.doc("status/top").get()).data()?.items || []).filter((x) => x.channel === "youtube" && x.time >= start.getTime() - 86400e3);
const vid = (u) => (String(u).match(/[?&]v=([\w-]{6,})/) || String(u).match(/shorts\/([\w-]{6,})/) || [])[1];
const m = await videoStats(items.map((x) => vid(x.url)), await getSecrets());
console.log("받은 통계", m.size, "/", items.length, videoStats.lastError || "");
for (const x of items.slice(0, 15)) { const p = (await db.doc(`posts/${x.id}`).get()).data() || {}; const s = m.get(vid(x.url)) || {}; console.log("V", x.source, "|", String(x.title).slice(0, 24), "| TOP", x.views, "/", x.comments, "| 글", p.views, "/", p.comments, "| 지금", s.views, "/", s.comments, "| 수집", p.collectedAt?.toDate?.().toISOString().slice(5, 16), "| 작성", new Date(x.time).toISOString().slice(5, 16)); }
