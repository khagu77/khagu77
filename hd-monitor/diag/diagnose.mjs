// 점검(읽기 전용): KBS 캠핑장 SUV 사고 — 사진 차종이 왜 미상인지 재현 (발송·글 수정 없음 · AI 몇 회 씀)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets, getState } = await import("./src/db.js");
const { alertCheck, photoVerify, ogImage } = await import("./src/alertAi.js");
const { issueEmoji } = await import("./src/alerts.js");
const URL0 = "https://n.news.naver.com/mnews/article/056/0012307544";
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 6 * 3600e3)).get();
const p = snap.docs.map((d) => ({ id: d.id, ...d.data() })).find((x) => /0012307544/.test(x.url || ""));
console.log("R 글", p ? `${p.title} | ${p.url} | aiAlert ${JSON.stringify(p.aiAlert || null)}` : "못 찾음");
console.log("R 상태", JSON.stringify(await getState("ai_alert")).slice(0, 300));
const r0 = await fetch(p?.url || URL0); const html = await r0.text();
console.log("R og:image", (html.match(/og:image["'][^>]+content=["']([^"']+)/) || [])[1]);
const img = await ogImage(p?.url || URL0);
console.log("R 사진", img ? `${Math.round(img.data.length * 0.75 / 1024)}KB` : "못 받음");
const settings = await getSettings(true), secrets = await getSecrets();
const log = [];
if (p) { const res = await alertCheck([p], () => "sudden", settings, secrets, log); const x = res?.get(p.id); console.log("R 1단계", JSON.stringify({ ...x, img: !!x?.img, text: undefined })); }
if (img) { const v = await photoVerify(img, ["싼타페", "투싼", "팰리세이드"], p ? `${p.title} ${p.desc || ""}` : "", settings, secrets, log); console.log("R 2단계", v?.model || "-", JSON.stringify(v?.raw || {}).slice(0, 500)); }
console.log("R log", log.join(" / "));
