// 1회: 최근 2일 다시 분류 — 타사 차(르노 아르카나 등) 사고 글을 차종미상 사고 이슈에서 뺌
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { reclassifyRange } = await import("./src/settingsTrack.js");
const { hash, canonicalUrl } = await import("./src/util.js");
console.log(JSON.stringify(await reclassifyRange(2)));
const p = (await db.doc(`posts/${hash(canonicalUrl("https://www.bobaedream.co.kr/view?code=freeb&No=3456423"))}`).get()).data();
console.log("아르카나", JSON.stringify({ isIssue: p?.isIssue, kw: p?.kw, cats: p?.cats }));
