// 수정(승인됨): 인스타 수집 해시태그에 아반떼N·신형아반떼N 추가
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const ig = s.instagram || {};
const cur = Array.isArray(ig.hashtags) ? ig.hashtags : String(ig.hashtags || "").split(/[\s,]+/).filter(Boolean);
const add = ["아반떼N", "신형아반떼N"].filter((h) => !cur.some((c) => c.toLowerCase() === h.toLowerCase()));
const next = [...cur, ...add];
if (add.length) await saveTracked({ instagram: { ...ig, hashtags: Array.isArray(ig.hashtags) ? next : next.join(" ") } }, "관리자 (사용자 요청)");
const after = (await getSettings(true)).instagram?.hashtags;
console.log(" R 추가", add.join(", ") || "없음", "| 지금", JSON.stringify(after).slice(-80));
