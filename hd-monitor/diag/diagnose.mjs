// 1회: 아이오닉 AE·모델 미상·타사 차 제외 규칙 반영 — 어제·오늘 다시 분류·통계 다시 계산 + 전후 아이오닉 수치
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const { day: today } = kstParts();
const day = new Date(Date.parse(`${today}T00:00:00+09:00`) - 86400e3 + 9 * 3600e3).toISOString().slice(0, 10); // 어제 통계를 보여줌
const show = async (tag) => {
  const s = (await db.doc(`stats/${day}`).get()).data() || {};
  const rm = s.regionModel || {}, sum = {};
  for (const m of Object.values(rm)) for (const [k, v] of Object.entries(m)) if (/^아이오닉/.test(k)) sum[k] = (sum[k] || 0) + v;
  const ul = Object.entries(rm).find(([r]) => r.includes("울산"))?.[1] || {};
  console.log(tag, day, "전국", JSON.stringify(sum), "| 울산", JSON.stringify(ul));
};
await show("전");
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log("다시 분류:", JSON.stringify(await reclassifyRange(2)));
await show("후");
