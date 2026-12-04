// 점검(읽기 전용): 가비지로 옮긴 뽐뿌 글이 커뮤니티에 남는 이유 — 글의 cats·이슈 상태
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("url", "in", ["https://www.ppomppu.co.kr/zboard/view.php?id=freeboard&no=10211514", "https://m.ppomppu.co.kr/new/bbs_view.php?id=freeboard&no=10211514"]).limit(3).get();
for (const d of qs.docs) { const p = d.data(); console.log("POST", d.id, JSON.stringify({ cats: p.cats, isIssue: p.isIssue, must: p.must, manualGarbage: p.manualGarbage, manualIssue: p.manualIssue, channel: p.channel, editedAt: p.editedAt?.toDate?.(), collectedAt: p.collectedAt?.toDate?.(), time: p.time?.toDate?.() })); }
if (!qs.size) console.log("글 없음");
const s = (await db.doc("settings/main").get()).data() || {};
console.log("CATS", JSON.stringify((s.categories || []).map((c) => `${c.id}:${c.filter}:${(c.channels || []).join("/")}`)));
