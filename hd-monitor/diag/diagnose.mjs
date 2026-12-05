// 점검: 사진 차종 2단계 대조(공식 기준 사진·휠) 시험(4: 상위 모델·후보 고정) — 최근 72시간 카톡 나간 사고 글 (발송·글 수정 없음 · 알림 AI 횟수만 몇 회 씀)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { alertCheck, photoVerify } = await import("./src/alertAi.js");
const { issueEmoji } = await import("./src/alerts.js");
const KIND = { "🚙💨💨": "sudden", "💥🚘": "crash", "🔥": "fire", "🛑🚗": "stall" };
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 72 * 3600e3)).get();
const all = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => KIND[issueEmoji(p)] && !/중국|中|터널|카운티|산타버스/.test(p.title));
const gm = all.filter((p) => /0000655507/.test(p.url || ""));
const posts = [...gm, ...all.filter((p) => !gm.includes(p)).slice(-7)];
console.log("대상", posts.length);
const settings = await getSettings(true), secrets = await getSecrets();
const log = [];
const res = await alertCheck(posts, (p) => KIND[issueEmoji(p)] || "crash", settings, secrets, log);
console.log("log", log.join(" / "));
const done = new Set();
for (const p of posts) {
  const r = res?.get(p.id);
  console.log("R1", r?.real ? "보냄" : "뺌", "|", String(p.title).slice(0, 40), "| 후보", JSON.stringify(r?.cands), r?.img ? "사진O" : "사진X");
  if (r?.img && /SUV/.test(p.title) && !done.has(p.title.slice(0, 6))) { done.add(p.title.slice(0, 6));
    for (const pm of ["gemini-flash-latest", "gemini-pro-latest"]) { const v = await photoVerify(r.img, ["아이오닉5", "투싼", "코나"], `${p.title} ${p.desc || ""}`, { ...settings, ai: { ...settings.ai, photoVerify: true, photoModel: pm } }, secrets, log); console.log("R2", pm, "→", v?.model || "-", JSON.stringify(v?.raw || {}).slice(0, 400)); } }
}
console.log("log2", log.join(" / "));
