// 점검(읽기 전용): 오늘 커뮤니티 글 — 이슈/가비지, 댓글·조회수, TOP 저장 상태
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const kst = new Date(Date.now() + 9 * 3600e3); kst.setUTCHours(0, 0, 0, 0);
const start = Timestamp.fromMillis(kst.getTime() - 9 * 3600e3);
const snap = await db.collection("posts").where("collectedAt", ">=", start).get();
const com = snap.docs.map((d) => d.data()).filter((p) => ["bobae", "clien", "ppomppu"].includes(p.channel));
const iss = com.filter((p) => p.isIssue || p.must);
console.log(`오늘 커뮤니티 ${com.length} | 이슈 ${iss.length} | 댓글수 있는 글 ${com.filter((p) => p.comments > 0).length} (이슈 ${iss.filter((p) => p.comments > 0).length}) | 조회수 있는 글 ${com.filter((p) => p.views > 0).length} (이슈 ${iss.filter((p) => p.views > 0).length})`);
for (const p of com.filter((p) => p.comments > 0 || p.views > 0).slice(0, 40)) console.log(` ${p.isIssue ? "이슈" : "가비지"} [${p.channel}] v=${p.views ?? "-"} c=${p.comments ?? "-"} ${String(p.title).slice(0, 40)} | ${(p.kwGroups || []).join(",")}`);
const top = await db.collection("state").get();
for (const d of top.docs) if (/top/i.test(d.id)) { const x = d.data(); console.log("state", d.id, Object.keys(x).join(",").slice(0, 200)); }
