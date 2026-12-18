// (사용자 승인) 동기화 영상을 이슈로: 오늘(12-18) 글을 다시 분류 줄에 넣고 → 1분마다 도는 다시 분류가 처리 · 결과 확인
const { db, FieldValue } = await import("./src/db.js");
await db.doc("state/reclass").set({ days: FieldValue.arrayUnion("2026-12-18"), at: new Date() }, { merge: true });
const t0 = Date.now();
while (Date.now() - t0 < 300e3) {
  await new Promise((r) => setTimeout(r, 15e3));
  const q = (await db.doc("state/reclass").get()).data() || {};
  if (!(q.days || []).includes("2026-12-18")) { console.log(" R 다시 분류 끝", Math.round((Date.now() - t0) / 1e3), "초"); break; }
}
const s = await db.collection("posts").where("via", "==", "yt:sys").get();
s.forEach((d) => { const p = d.data(); console.log(" R 글", p.title.slice(0, 30), "| 이슈", p.isIssue, "| 알림", p.alert, "| cats", (p.cats || []).join(",")); });
