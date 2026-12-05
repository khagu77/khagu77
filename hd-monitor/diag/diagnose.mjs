// 점검: 상위 모델로 사진 차종 대조만 시험(5) — 광명 돌진 기사 + 익산 전기차 화재 (발송·글 수정 없음)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { photoVerify, ogImage } = await import("./src/alertAi.js");
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 72 * 3600e3)).get();
const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const pick = [...all.filter((p) => /0000655507/.test(p.url || "")), ...all.filter((p) => /SUV.*(돌진|대기실)/.test(p.title || "")).slice(0, 2), ...all.filter((p) => /익산.*전기차/.test(p.title || "")).slice(0, 2)];
const settings = await getSettings(true), secrets = await getSecrets();
const log = [];
for (const p of pick) {
  const img = await ogImage(p.url);
  console.log("R1", String(p.title).slice(0, 40), img ? `사진 ${Math.round(img.data.length * 0.75 / 1024)}KB` : "사진X", p.url);
  if (!img) continue;
  const cands = /전기차/.test(p.title) ? ["아이오닉5", "코나 EV", "쏘나타"] : ["아이오닉5", "투싼", "코나"];
  for (const pm of ["gemini-flash-latest", "gemini-pro-latest", "gemini-flash-lite-latest"]) {
    const v = await photoVerify(img, cands, `${p.title} ${p.desc || ""}`, { ...settings, ai: { ...settings.ai, photoVerify: true, photoModel: pm } }, secrets, log);
    console.log("R2", pm, "→", v?.model || "-", JSON.stringify(v?.raw || {}).slice(0, 500));
  }
}
console.log("log2", log.join(" / "));
