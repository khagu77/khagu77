// 점검(읽기 전용): 오늘 작성된 자동차 커뮤니티 글 — 댓글수·이슈 여부·TOP 보관 여부
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const kst = (d) => new Date(+d + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const from = new Date(`${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)}T00:00:00+09:00`);
const top = new Set(((await db.doc("status/top").get()).data()?.items || []).map((x) => x.id));
const snap = await db.collection("posts").where("time", ">=", from).get();
for (const d of snap.docs) { const p = d.data(); if (!["bobae", "clien", "ppomppu"].includes(p.channel)) continue; console.log(p.channel, kst(p.time.toDate()), "| 이슈", !!(p.isIssue || p.must), "| 댓글", p.comments, "조회", p.views, "| TOP에", top.has(d.id), "|", p.via, "|", p.title.slice(0, 30)); }
const q = (await db.doc("state/news_cmt_queue").get()).data()?.items || [];
console.log("뉴스 댓글 대기열", q.length);
