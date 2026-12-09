// 점검(읽기 전용): 2013년 손호영 기사가 카톡으로 간 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "-";
const s = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 6 * 3600e3)).where("channel", "==", "news").get();
for (const d of s.docs) { const p = d.data(); if (!/손호영/.test(p.title || "")) continue;
  console.log(" R", d.id, "| 작성", k(p.time), "| 수집", k(p.collectedAt), "| 알림", p.alerted ? k(p.alertedAt || p.alerted) : "-", "|", p.title, "|", p.url, "|", p.via, p.source, JSON.stringify({ g: p.kwGroups, iss: p.isIssue, timeGuess: p.timeGuess, rawTime: p.rawTime })); }
