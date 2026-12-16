// 자동 점검 결과 카톡 보고: 관리자(카카오 연결된 활성 관리자)에게 짧은 글 한 통 — 매시간 자동 점검 예약 작업이 보냄
//  실행: Diagnose hd-monitor 워크플로를 script=report.mjs, msg=보낼 글 로 수동 실행
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSecrets } = await import("./src/db.js");
const { kakaoSend } = await import("./src/kakao.js");
const { SITE_URL } = await import("./src/alerts.js");
const msg = String(process.env.MSG || "").trim().slice(0, 190);
if (!msg) { console.log(" R 보낼 글 없음"); process.exit(0); }
const secrets = await getSecrets();
const q = await db.collection("users").where("status", "==", "active").where("role", "==", "admin").get();
let n = 0;
// 카카오 응답이 늦어(시간 초과) 못 보내는 일이 잦아서: 사람마다 20초 간격으로 3번까지
for (const d of q.docs) if (d.data().kakaoConnected) {
  for (let i = 0; i < 3; i++) {
    try { await kakaoSend(d.id, msg, `${SITE_URL}/#/dashboard`, secrets, "시스템 열기"); n++; break; }
    catch (e) { console.log(" R 실패", i + 1, String(e.message).slice(0, 80)); if (i < 2) await new Promise((r) => setTimeout(r, 20000)); }
  }
}
console.log(" R 보냄", n, "명 |", msg.replace(/\n/g, " / "));
