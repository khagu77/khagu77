// 점검: 사고 알림 AI 확인을 최근 24시간 카톡 나간 사고 글에 시험 (발송·글 수정 없음 · 알림 AI 횟수만 1~2회 씀) · 국내 사고
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { alertCheck, photoModel } = await import("./src/alertAi.js");
const { issueEmoji } = await import("./src/alerts.js");
const KIND = { "🚙💨💨": "sudden", "💥🚘": "crash", "🔥": "fire" };
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 72 * 3600e3)).get();
const posts = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => KIND[issueEmoji(p)] && !/중국|中|터널|증평/.test(p.title)).slice(-10);
console.log("대상", posts.length);
const settings = await getSettings(true), secrets = await getSecrets();
const log = [];
const t0 = Date.now();
const res = await alertCheck(posts, (p) => KIND[issueEmoji(p)] || "crash", settings, secrets, log);
console.log("걸린 시간(초)", ((Date.now() - t0) / 1000).toFixed(1), "log", log.join(" / "));
if (res) for (const p of posts) { const r = res.get(p.id); console.log("R", r?.real ? "보냄" : "뺌", "|", String(p.title).slice(0, 40), "|", r?.reason, "| 차량", r?.vehicle, "해외", r?.foreign, "현대", r?.hyundai, "| 차종", r?.model, r?.conf, r?.photo ? "사진O" : "사진X", "→", photoModel(r) || "-"); }
