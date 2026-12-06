// 점검(읽기 전용): 뽐뿌 '현기차 진짜 ㅈ된듯' 글 수집·이슈·알림 여부
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const from = new Date(Date.now() - 864e5);
const s = await db.collection("posts").where("cats", "array-contains", "all").where("channel", "==", "ppomppu").where("collectedAt", ">=", from).orderBy("collectedAt", "desc").get();
for (const d of s.docs) { const p = d.data(); if (!/984112|현기차/.test(`${p.url} ${p.title}`)) continue;
  console.log(" R", kst(p.time), "수집", kst(p.collectedAt), p.title, "| issue", p.isIssue, "alert", p.alert, "must", p.must, "sent", p.sentiment, p.sentimentBy, "|", p.sentimentReason, "| targets", JSON.stringify(p.targets), "kw", JSON.stringify(p.kw), "alerted", p.alerted, "garbage", p.manualGarbage, "dup", p.dupOf || ""); }
console.log(" R 뽐뿌 24h", s.size);
