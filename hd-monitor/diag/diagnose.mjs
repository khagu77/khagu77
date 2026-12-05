// 점검: 강화한 사진 차종 추정을 최근 72시간 카톡 나간 사고 글에 시험 (발송·글 수정 없음 · 알림 AI 횟수만 1회 씀)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { alertCheck, photoModel } = await import("./src/alertAi.js");
const { issueEmoji } = await import("./src/alerts.js");
const KIND = { "🚙💨💨": "sudden", "💥🚘": "crash", "🔥": "fire", "🛑🚗": "stall" };
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 72 * 3600e3)).get();
const all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => KIND[issueEmoji(p)]);
const gm = all.filter((p) => /0000655507/.test(p.url || ""));
const posts = [...gm, ...all.filter((p) => !gm.includes(p)).slice(-9)];
console.log("대상", posts.length, "광명", gm.length);
const settings = await getSettings(true), secrets = await getSecrets();
const log = [];
const res = await alertCheck(posts, (p) => KIND[issueEmoji(p)] || "crash", settings, secrets, log);
console.log("log", log.join(" / "));
if (res) for (const p of posts) { const r = res.get(p.id); console.log("R", r?.real ? "보냄" : "뺌", "|", String(p.title).slice(0, 40), "| 차종", r?.model, r?.conf, r?.body, JSON.stringify(r?.evidence), r?.photo ? "사진O" : "사진X", "→", (r?.photo && photoModel(r)) || "-"); }
