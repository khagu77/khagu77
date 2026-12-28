// (사용자 승인) 용인 아파트 화재 모음 기사 카톡 다시 보내기 — 고친 원문 주소·원인 판단으로 · 이 글 1건만
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { sendAlerts, shareText } = await import("./src/alerts.js");
const { buildContext } = await import("./src/classify.js");
const d = await db.doc("posts/2c7a0788abd21f263ddd").get();
const p0 = { id: d.id, ...d.data() };
console.log(" R 대상", String(p0.title).slice(0, 50), "| alerted", p0.alerted);
// 예전 요약·원문 주소는 버리고 새로 읽게 (글 기록은 보낸 뒤 새 값으로 바뀜)
const p = { ...p0, alerted: false };
delete p.aiBrief; delete p.origUrl;
const log = [];
const r = await sendAlerts([p], buildContext(await getSettings(true)), await getSecrets(), log, { resend: true });
console.log(" R 보냄", JSON.stringify(r));
for (const l of log) console.log(" R log", String(l).slice(0, 220));
console.log(" R 원문", p._orig || "(못 찾음)", "| brief", p._aiBrief || "", "| cause", p._aiCause || "");
console.log(" R 전달글", shareText(p).replace(/\n/g, " / "));
console.log(" R 끝");
