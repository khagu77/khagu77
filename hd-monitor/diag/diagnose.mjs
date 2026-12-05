// 사용자 요청 작업: 자동 AI 성향 분석 채널에서 블로그 해제 (설정 화면의 '블로그' 칩 끄기와 같음)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings, SETTINGS_REF } = await import("./src/db.js");
const s = await getSettings(true);
const ALL = ["news", "cafe", "blog", "youtube", "instagram", "bobae", "clien", "ppomppu"];
const ch = (s.ai?.autoChannels?.length ? s.ai.autoChannels : ALL).filter((c) => c !== "blog");
await SETTINGS_REF().set({ ai: { autoChannels: ch } }, { merge: true });
console.log("자동 AI 채널", JSON.stringify((await getSettings(true)).ai.autoChannels));
