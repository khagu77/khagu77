// 점검(읽기 전용): 동호회 순위 클릭 시 글이 안 나오는 이유 — 'NX5' 들어간 동호회 이름의 실제 글자
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const since = new Date(Date.now() - 8 * 86400e3);
const qs = await db.collection("posts").where("channel", "==", "cafe").where("isIssue", "==", true).where("collectedAt", ">=", since).orderBy("collectedAt", "desc").select("source", "sourceId", "hidden").get();
const m = new Map();
for (const d of qs.docs) { const x = d.data(); if (!/NX5|투싼 풀체인지/.test(x.source || "")) continue; const k = JSON.stringify(x.source) + " | " + x.sourceId + " | " + [...String(x.source)].filter((c) => c.charCodeAt(0) > 0x2000 && !/[가-힣★]/.test(c)).map((c) => c.charCodeAt(0).toString(16)).join(","); m.set(k, (m.get(k) || 0) + 1); }
for (const [k, n] of m) console.log("이름", n, k);
