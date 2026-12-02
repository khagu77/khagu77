// 1회: 놓친 기사 1건 넣기 — Btv news '아파트 주차장서 승용차 화재…인명피해 없어'
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { buildContext } = await import("./src/classify.js");
const { ingest } = await import("./src/store.js");
const ctx = buildContext(await getSettings(true));
const log = [];
const created = await ingest([{ channel: "news", title: "아파트 주차장서 승용차 화재…인명피해 없어", desc: "2일 새벽 5시 34분쯤 전주 송천동의 한 아파트 지상 주차장에서 승용차에 불이 나 15분 만에 꺼졌습니다. 당시 운전자는 차량을 운행하던 중 경고등이 켜지고 타는 냄새가 나 확인한 결과, 엔진룸에서 불이 난 것을 발견하고 119에 신고했습니다.", url: "https://news.skbroadband.com/news/articleView.html?idxno=244795", source: "SK브로드밴드", postedAt: new Date("2026-12-02T09:05:00+09:00"), via: "manual:diag" }], ctx, log);
console.log("넣음", created.length, created.map((p) => JSON.stringify({ isIssue: p.isIssue, kw: p.kw, cats: p.cats })).join(" "), log.join(" / ").slice(0, 200));
