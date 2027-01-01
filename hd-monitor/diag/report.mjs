// 자동 점검 결과 카톡 보고: 관리자(카카오 연결된 활성 관리자)에게 짧은 글 한 통 — 매시간 자동 점검 예약 작업이 보냄
//  실행: Diagnose hd-monitor 워크플로를 script=report.mjs, msg=보낼 글 로 수동 실행
//  GitHub(미국)에서 카카오로 바로 보내면 연결 실패가 잦아서 → 글을 맡기면 서울 서버 1분 작업이 보냄, 결과를 기다려 출력
//  서울 서버가 4분 안에 안 보내면(서버 멈춤 등) 예전처럼 여기서 직접 보냄
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets } = await import("./src/db.js");
const msg = String(process.env.MSG || "").trim().slice(0, 190);
if (!msg) { console.log(" R 보낼 글 없음"); process.exit(0); }
const ref = db.doc("state/reclass");
const at = new Date().toISOString();
await ref.set({ report: { msg, at, claimedAt: null, result: null } }, { merge: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let result = null;
for (let i = 0; i < 24 && !result; i++) {
  await sleep(10000);
  const rep = (await ref.get()).data()?.report;
  if (rep?.at === at && rep.result) result = rep.result;
}
if (result) {
  for (const e of result.errs || []) console.log(" R 실패", e);
  console.log(" R 보냄", result.sent, "명 | 서울 |", msg.replace(/\n/g, " / "));
  process.exit(0);
}
// 서울 서버가 안 보냄 → 맡긴 글을 거두고 여기서 직접
await ref.set({ report: { result: { sent: 0, fail: 0, errs: ["서울 미처리 · GitHub 직접"], doneAt: new Date().toISOString() } } }, { merge: true });
const { kakaoSend } = await import("./src/kakao.js");
const { SITE_URL } = await import("./src/alerts.js");
const secrets = await getSecrets();
const q = await db.collection("users").where("status", "==", "active").where("role", "==", "admin").get();
let n = 0;
for (const d of q.docs) if (d.data().kakaoConnected) {
  for (let i = 0; i < 3; i++) {
    try { await kakaoSend(d.id, msg, `${SITE_URL}/#/dashboard`, secrets, "시스템 열기"); n++; break; }
    catch (e) { console.log(" R 실패", i + 1, String(e.message).slice(0, 80)); if (i < 2) await sleep(20000); }
  }
}
console.log(" R 보냄", n, "명 | 직접 |", msg.replace(/\n/g, " / "));
