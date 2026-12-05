// 점검: 사진 차종 대조 정답 시험 — 익산(아이오닉5) · SBS(YF 쏘나타) · 광명(아이오닉5 아님) (발송·글 수정 없음 · AI 몇 회만 씀)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings, getSecrets } = await import("./src/db.js");
const { photoVerify, ogImage } = await import("./src/alertAi.js");
const T = [
  ["익산(정답 아이오닉5)", "https://n.news.naver.com/article/421/0009328511?sid=102", "익산 주택가 주차 전기차 화재 배터리 열폭주 추정", ["아이오닉5", "코나 EV", "아이오닉6"]],
  ["SBS(정답 YF 쏘나타)", "https://mnews.sbs.co.kr/news/endPage.do?newsId=N1008879070&plink=ORI&cooper=RSS", "차량 화재", ["쏘나타", "그랜저", "아반떼"]],
  ["광명(정답 아이오닉5 아님)", "https://n.news.naver.com/mnews/article/448/0000655507", "식당 외부 대기실로 SUV 돌진…이용객 4명 부상", ["아이오닉5", "투싼", "코나"]],
];
const settings = await getSettings(true), secrets = await getSecrets();
const log = [];
for (const [name, url, text, cands] of T) {
  const img = await ogImage(url);
  console.log("R1", name, img ? `사진 ${Math.round(img.data.length * 0.75 / 1024)}KB` : "사진X");
  if (!img) continue;
  for (const pm of ["gemini-flash-latest", "gemini-flash-lite-latest"]) {
    const v = await photoVerify(img, cands, text, { ...settings, ai: { ...settings.ai, photoVerify: true, photoModel: pm } }, secrets, log);
    console.log("R2", name, pm, "→", v?.model || "-", JSON.stringify(v?.raw || {}).slice(0, 500));
  }
}
console.log("log2", log.join(" / "));
