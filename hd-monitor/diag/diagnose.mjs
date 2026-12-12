// 점검(읽기 전용 · 무료 Gemini 호출만) — 다 탄 GV80 화재 기사 사진으로 새 차종 도감·지시문 판별 확인
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { getSettings, getSecrets } = await import("./src/db.js");
const { fetchArticle, photoCands, photoVerify } = await import("./src/alertAi.js");
const settings = await getSettings(true), secrets = await getSecrets();
const a = await fetchArticle("https://n.news.naver.com/mnews/article/661/0000087929");
console.log(" R 사진", !!a.img, "| 본문", a.text.slice(0, 80));
const text = "달리던 SUV서 갑자기 연기...순식간에 불길 휩싸여 '전소'";
const log = [];
const cands = a.img ? await photoCands([a.img], text, settings, secrets, log) : [];
console.log(" R 후보", JSON.stringify(cands), log.join(" / "));
const v = cands.length ? await photoVerify([a.img], cands, text, settings, secrets, log) : null;
console.log(" R 대조", v?.model, JSON.stringify(v?.raw || {}).slice(0, 500), log.join(" / "));
