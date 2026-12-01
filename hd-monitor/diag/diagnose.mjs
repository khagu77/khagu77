// 점검(읽기 전용): 보배 글 3456423 분류 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { hash, canonicalUrl } = await import("./src/util.js");
const url = "https://www.bobaedream.co.kr/view?code=freeb&No=3456423";
let s = await db.doc(`posts/${hash(canonicalUrl(url))}`).get();
if (!s.exists) { const q = await db.collection("posts").where("channel", "==", "bobae").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).get(); s = q.docs.find((d) => /3456423/.test(d.data().url)); }
const p = s?.data?.() || s?.data;
console.log("P", JSON.stringify({ title: p?.title, desc: String(p?.descFull || p?.desc || "").slice(0, 300), kw: p?.kw, kwGroups: p?.kwGroups, targets: p?.targets, sentiment: p?.sentiment, sentimentBy: p?.sentimentBy, sentimentReason: p?.sentimentReason, isIssue: p?.isIssue }));
