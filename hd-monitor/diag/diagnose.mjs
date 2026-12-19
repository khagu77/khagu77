// (사용자 승인) 어제 빠진 인싸케이 영상 카톡 다시 보내기 — 이 글 1건만
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { sendAlerts } = await import("./src/alerts.js");
const { buildContext } = await import("./src/classify.js");
const d = await db.doc("posts/573c9be3d5db2dc21845").get();
const p = { id: d.id, ...d.data() };
console.log(" R 대상", String(p.title).slice(0, 40), "| alerted", p.alerted);
if (!p.alerted) {
  const log = [];
  const r = await sendAlerts([p], buildContext(await getSettings(true)), await getSecrets(), log, { resend: true });
  console.log(" R 보냄", JSON.stringify(r));
  for (const l of log) console.log(" R log", String(l).slice(0, 200));
}
