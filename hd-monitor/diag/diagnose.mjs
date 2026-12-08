// 수정(승인됨): 학습된 이슈어에서 차종·새롭게·연간 빼고 다시 학습 막기 → 오늘 글 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, SETTINGS_REF, FieldValue } = await import("./src/db.js");
const DROP = ["차종", "새롭게", "연간"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.id !== "learned") return g;
  const before = String(g.rules || "");
  const rules = before.split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter((x) => x && !DROP.includes(x)).join(" + ");
  console.log(" R 학습 그룹 전:", before);
  console.log(" R 학습 그룹 후:", rules);
  return { ...g, rules };
});
await SETTINGS_REF().update({ keywordGroups: groups });
await db.doc("state/autotune_manual").set({ blocked: FieldValue.arrayUnion(...DROP.map((w) => `up:${w}`)) }, { merge: true });
console.log(" R 다시 학습 막음:", DROP.join(", "));
const { reclassifyRange } = await import("./src/settingsTrack.js");
const r = await reclassifyRange(1);
console.log(" R 오늘 글 다시 분류:", JSON.stringify(r));
const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const st = (await db.doc(`stats/${day}`).get()).data() || {};
const top = Object.entries(st.kwIssue || {}).sort((a, b) => b[1] - a[1]).slice(0, 10);
console.log(" R 오늘 통계", JSON.stringify({ total: st.total, issue: st.issue, sentIssue: st.sentIssue }), "| 키워드 TOP10", top.map(([k, n]) => `${k} ${n}`).join(" · "));
