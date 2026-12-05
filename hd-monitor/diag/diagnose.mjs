// 점검(읽기 전용·유료 키 사용 가능): 사진 차종 정답 시험 — 익산(아이오닉5) · SBS(YF 쏘나타) · 광명(아이오닉5 아님) · 거제(싼타페 DM)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings, getSecrets } = await import("./src/db.js");
const { photoVerify, photoCands, ogImage } = await import("./src/alertAi.js");
const T = [
  ["익산(아이오닉5)", ["https://n.news.naver.com/article/421/0009328511?sid=102"], "익산 주택가 주차 전기차 화재"],
  ["SBS(YF 쏘나타)", ["https://mnews.sbs.co.kr/news/endPage.do?newsId=N1008879070&plink=ORI&cooper=RSS"], "차량 화재"],
  ["광명(아이오닉5 아님)", ["https://n.news.naver.com/mnews/article/448/0000655507"], "식당 외부 대기실로 SUV 돌진"],
  ["거제(싼타페 DM)", ["https://n.news.naver.com/mnews/article/215/0001275107", "https://n.news.naver.com/mnews/article/003/0014365234", "https://n.news.naver.com/mnews/article/422/0000933338"], "거제 캠핑장서 SUV가 어린이 3명 치어"],
];
const settings = await getSettings(true), secrets = await getSecrets(), log = [];
for (const [name, urls, text] of T) {
  const imgs = (await Promise.all(urls.map(ogImage))).filter(Boolean);
  const cands = await photoCands(imgs, text, settings, secrets, log);
  const v = cands.length ? await photoVerify(imgs, cands, text, settings, secrets, log) : null;
  console.log("R", name, "| 사진", imgs.length, "| 후보", JSON.stringify(cands), "→", v?.model || "-", JSON.stringify(v?.raw?.match || []).slice(0, 250));
}
console.log("R log", log.join(" / "));
const p = await (await import("./src/db.js")).getState("ai_paid"); console.log("R ai_paid", JSON.stringify(p));
