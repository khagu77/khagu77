// 점검(읽기 전용): 캠핑장 SUV 사고 — 같은 사고 다른 기사 사진으로 차종 찾기 시험 (발송·글 수정 없음 · AI 몇 회 씀)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { photoVerify, photoCands, ogImage } = await import("./src/alertAi.js");
const snap = await db.collection("posts").where("time", ">=", new Date(Date.now() - 30 * 3600e3)).where("channel", "==", "news").get().catch((e) => (console.log("R 쿼리오류", e.message.slice(0, 200)), { docs: [] }));
const rel = snap.docs.map((d) => d.data()).filter((p) => /캠핑장/.test(p.title || "") && /(SUV|차|돌진|치여)/.test(p.title || ""));
console.log("R 관련 기사", rel.length, "/ 전체", snap.size);
for (const p of rel.slice(0, 8)) console.log("R  -", String(p.title).slice(0, 50), p.url);
const imgs = [];
for (const p of rel) { if (imgs.length >= 3) break; const im = await ogImage(p.url); if (im) imgs.push(im); }
console.log("R 사진", imgs.length, "장");
const settings = await getSettings(true), secrets = await getSecrets(), log = [];
const text = "캠핑장서 SUV에 치여 어린이 3명 사상";
const cands = await photoCands(imgs, text, settings, secrets, log);
console.log("R 후보", JSON.stringify(cands));
const v = cands.length ? await photoVerify(imgs, cands, text, settings, secrets, log) : null;
console.log("R 결과", v?.model || "-", JSON.stringify(v?.raw || {}).slice(0, 500));
console.log("R log", log.join(" / "));
