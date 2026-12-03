// 1회: 아이오닉 구분 규칙 고친 뒤 최근 3일 다시 분류·통계 다시 계산 (설정의 '다시 분류' 버튼과 같은 작업) + 전후 아이오닉 수치
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { kstParts } = await import("./src/util.js");
const { day } = kstParts();
const days = [0, 1, 2].map((i) => new Date(Date.parse(`${day}T00:00:00+09:00`) - i * 86400e3 + 9 * 3600e3).toISOString().slice(0, 10));
const show = async (tag) => {
  for (const d of days) {
    const s = (await db.doc(`stats/${d}`).get()).data() || {};
    const rm = s.regionModel || {}, sum = {};
    for (const m of Object.values(rm)) for (const [k, v] of Object.entries(m)) if (/^아이오닉/.test(k)) sum[k] = (sum[k] || 0) + v;
    console.log(tag, d, "전국", JSON.stringify(sum), "| 울산", JSON.stringify(Object.fromEntries(Object.entries(Object.entries(rm).find(([r]) => r.includes("울산"))?.[1] || {}).filter(([k]) => /^아이오닉/.test(k)))));
  }
};
await show("전");
const { reclassifyRange } = await import("./src/settingsTrack.js");
console.log("다시 분류:", JSON.stringify(await reclassifyRange(3)));
await show("후");
