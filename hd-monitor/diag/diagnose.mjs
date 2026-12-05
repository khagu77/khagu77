// 사용자 승인 작업: 학습 이슈어 '주행' 빼기(다시 배우지 않게 막음) → 최근 31일 다시 분류 (블로그 증시 글 가비지로) · AI 판정 현황
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getState, setState } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => g.id === "learned" ? { ...g, rules: String(g.rules || "").split("+").map((x) => x.trim()).filter((x) => x && x !== "주행").join(" + ") } : g);
const before = (s.keywordGroups || []).find((g) => g.id === "learned")?.rules || "";
const after = groups.find((g) => g.id === "learned")?.rules || "";
console.log("학습 이슈어 전", before.slice(0, 300)); console.log("학습 이슈어 후", after.slice(0, 300));
if (before !== after) await saveTracked({ keywordGroups: groups }, "블로그 증시 글 정리 (주행 제외)");
const st = await getState("autotune_manual");
await setState("autotune_manual", { ...st, blocked: [...new Set([...(st.blocked || []), "up:주행"])].slice(-500) });
console.log("다시 분류", JSON.stringify(await reclassifyRange(31)));
const ai = await db.collection("posts").where("sentimentBy", "==", "gemini").count().get();
console.log("AI 판정 글", ai.data().count, JSON.stringify(await getState("ai")));
