// 1회: 사진 차종 대조 켜기 (사용자 승인) — settings.ai.photoVerify = true
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
console.log(JSON.stringify(await saveTracked({ ai: { ...(s.ai || {}), photoVerify: true } }, "자동: 사진 차종 대조 켬")).slice(0, 200));
const t = await getSettings(true);
console.log("후 photoVerify", t.ai?.photoVerify, "photoModel", t.ai?.photoModel || "(기본 gemini-flash-latest)", "alertModel", t.ai?.alertModel || "(기본)");
