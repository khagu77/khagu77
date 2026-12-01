// 점검(읽기 전용): 네이버 기사 003/0014357505 · 055/0001407389 (차량 화재) 수집 여부
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const snap = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).select("title", "url", "source", "isIssue", "excluded", "kw", "kwGroups", "targets", "via", "collectedAt", "alerted", "noAlert").get();
const l = snap.docs.map((d) => d.data());
console.log("언론 3일", l.length);
for (const p of l.filter((p) => /0014357505|0001407389/.test(p.url))) console.log("URL", JSON.stringify(p));
for (const p of l.filter((p) => /화재|불/.test(p.title) && /차|트럭|버스|SUV|승용/.test(p.title)).sort((a, b) => b.collectedAt.toMillis() - a.collectedAt.toMillis()).slice(0, 25)) console.log("F", p.collectedAt.toDate().toISOString().slice(5, 16), p.isIssue ? "이슈" : p.excluded ? "제외" : "가비지", p.alerted ? "카톡" : "-", "|", p.source, "|", p.title.slice(0, 50), "|", (p.kw || []).join(","), "|", p.via);
const gn = await db.doc("state/gnews").get().catch(() => null);
