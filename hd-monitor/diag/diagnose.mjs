// 점검(읽기 전용): 유튜브 조회수 새로 고침 상태 · 우파TV 영상
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const m = (await db.doc("status/main").get()).data() || {};
console.log("LAST", m.lastRun?.at?.toDate?.().toISOString(), (m.lastRun?.log || []).filter((x) => /유튜브/.test(x)).join(" / ").slice(0, 400));
console.log("REFRESH_AT", JSON.stringify(await getState("yt_refresh_at")));
const top = ((await db.doc("status/top").get()).data()?.items || []).filter((x) => x.channel === "youtube").sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);
for (const x of top) { const p = (await db.doc(`posts/${x.id}`).get()).data() || {}; console.log("T", x.source, "|", String(x.title).slice(0, 30), "| TOP", x.views, "| 글", p.views, "| 수집", p.collectedAt?.toDate?.().toISOString(), "| fav", p.fav); }
