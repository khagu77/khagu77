// 1회: 유튜브 조회수·댓글수 지금 바로 새로 고침 (최신 영상부터) · 우파TV 확인
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets } = await import("./src/db.js");
const { refreshYoutubeStats } = await import("./src/collect.js");
const log = [];
await refreshYoutubeStats(await getSecrets(), log, null);
console.log("LOG", log.join(" / "));
const items = ((await db.doc("status/top").get()).data()?.items || []).filter((x) => x.channel === "youtube" && /렉스턴|FSD 대한민국/.test(x.title));
for (const x of items) console.log("V", x.source, "|", String(x.title).slice(0, 24), "| 조회", x.views, "| 댓글", x.comments);
