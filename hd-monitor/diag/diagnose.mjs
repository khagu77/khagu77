// 점검(읽기 전용): 오늘 조회수·댓글수 TOP 재료 — status/top 과 오늘 작성된 이슈 글
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const kst = (d) => new Date(+d + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const from = new Date(`${day}T00:00:00+09:00`);
const top = (await db.doc("status/top").get()).data();
const items = top?.items || [];
console.log("status/top", items.length, "개 · 갱신", top?.at && kst(top.at.toDate()), "· 오늘 작성", items.filter((x) => x.time >= +from).length);
const g = {}; for (const x of items) g[x.channel] = (g[x.channel] || 0) + 1; console.log("채널별", g);
const snap = await db.collection("posts").where("time", ">=", from).get();
const r = { 전체: 0, 이슈: 0, 이슈_숫자있음: 0 }; const ch = {};
for (const d of snap.docs) { const p = d.data(); r.전체++; if (!(p.isIssue || p.must)) continue; r.이슈++; ch[p.channel] = (ch[p.channel] || 0) + 1; if (typeof p.views === "number" || typeof p.comments === "number") { r.이슈_숫자있음++; console.log(" ·", p.channel, kst(p.time.toDate()), "조회", p.views, "댓글", p.comments, "|", (p.title || "").slice(0, 40)); } }
console.log(r, ch);
