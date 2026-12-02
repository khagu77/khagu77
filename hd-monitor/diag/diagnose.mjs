// 점검(읽기 전용): SK브로드밴드 기사 244795 수집 여부 + 최근 2일 승용차 화재 기사
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const snap = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", new Date(Date.now() - 2 * 86400e3)).select("title", "url", "source", "site", "isIssue", "excluded", "kw", "via", "collectedAt", "alerted").get();
const l = snap.docs.map((d) => d.data());
console.log("언론 2일", l.length);
for (const p of l.filter((p) => /skbroadband|244795/.test(p.url + (p.site || "")) || /SK브로드밴드|B tv|비티비/i.test(p.source || ""))) console.log("SK", p.isIssue ? "이슈" : "가비지", "|", p.source, "|", p.title.slice(0, 60), "|", p.url.slice(0, 80));
for (const p of l.filter((p) => /승용차/.test(p.title) && /화재|불/.test(p.title))) console.log("C", p.collectedAt.toDate().toISOString().slice(5, 16), p.isIssue ? "이슈" : p.excluded ? "제외" : "가비지", p.alerted ? "카톡" : "-", "|", p.source, "|", p.title.slice(0, 60), "|", (p.kw || []).join(","), "|", p.via);
