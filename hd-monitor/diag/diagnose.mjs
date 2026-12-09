// 점검(읽기 전용): 보배 유출 의심 게시물 수집·알림 여부, 신차·유출 그룹 설정
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const u = "https://www.bobaedream.co.kr/view?code=national&No=2425568";
const q = await db.collection("posts").where("url", "==", u).get();
for (const d of q.docs) { const p = d.data(); console.log(" R 글", d.id, "작성", k(p.time || p.postedAt), "수집", k(p.collectedAt), "|", p.title, "|", JSON.stringify({ g: p.kwGroups, iss: p.isIssue, ex: p.excluded, sent: p.sentiment, alert: p.alert, alerted: p.alerted, must: p.must, via: p.via, desc: String(p.desc || "").slice(0, 80) })); }
if (!q.size) console.log(" R 글 없음");
const s = await getSettings();
const g = (s.keywordGroups || s.groups || []).find((x) => x.id === "newcar");
console.log(" R 신차·유출 그룹", JSON.stringify(g || null).slice(0, 600));
console.log(" R 커뮤니티 게시판", JSON.stringify(s.collect?.boards || s.boards || s.community || "").slice(0, 400));
console.log(" R 알림 설정", JSON.stringify(s.alert || {}).slice(0, 600));
