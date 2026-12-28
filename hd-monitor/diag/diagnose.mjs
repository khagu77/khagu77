// (사용자 승인) 용인 아파트 화재 모음 기사 카톡 다시 보내기 — 고친 원문 주소·원인 판단으로 · 이 글 1건만
//  14:41에 한 번 보낸 글이라 24시간 '비슷한 제목 이미 보냄'에 걸림 → 이번 실행만 중복 확인 시간을 짧게
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { sendAlerts, shareText } = await import("./src/alerts.js");
const { buildContext } = await import("./src/classify.js");
const d = await db.doc("posts/2c7a0788abd21f263ddd").get();
const p0 = { id: d.id, ...d.data() };
console.log(" R 대상", String(p0.title).slice(0, 50), "| alerted", p0.alerted);
const p = { ...p0, alerted: false };
delete p.aiBrief; delete p.origUrl;
const s = await getSettings(true);
const ctx = buildContext({ ...s, alert: { ...(s.alert || {}), dupHours: 0.01 } });
const log = [];
const r = await sendAlerts([p], ctx, await getSecrets(), log, { resend: true });
console.log(" R 보냄", JSON.stringify(r));
for (const l of log) console.log(" R log", String(l).slice(0, 220));
console.log(" R 원문", p._orig || "(못 찾음)", "| brief", p._aiBrief || "", "| cause", p._aiCause || "", "| multi", !!p._multi);
console.log(" R 전달글", shareText(p).replace(/\n/g, " / "));
console.log(" R 끝");
