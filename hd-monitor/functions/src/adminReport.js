// 자동 점검 보고 카톡: GitHub(미국)에서 카카오로 바로 보내면 연결 실패·시간 초과가 잦아서
//  보낼 글을 state/reclass 문서의 report 칸에 두면, 서울 서버의 1분 작업(reclassTick)이 그 문서를 읽을 때 같이 보냄
//  (문서를 따로 읽지 않으니 Firestore 읽기 늘지 않음)
import { db, getSecrets } from "./db.js";
import { kakaoSend } from "./kakao.js";
import { SITE_URL } from "./alerts.js";

export const REPORT_REF = () => db.doc("state/reclass");

// 보낼 차례인지: 글이 있고, 아직 결과가 없고, 다른 실행이 3분 안에 잡은 게 아님 · 30분 지난 글은 버림
export function reportDue(rep, now = Date.now()) {
  if (!rep?.msg || rep.result) return false;
  if (now - new Date(rep.at || 0).getTime() > 30 * 60e3) return false;
  if (rep.claimedAt && now - new Date(rep.claimedAt).getTime() < 3 * 60e3) return false;
  return true;
}

export async function sendPendingReport(rep) {
  if (!reportDue(rep)) return null;
  await REPORT_REF().set({ report: { claimedAt: new Date().toISOString() } }, { merge: true });
  const secrets = await getSecrets();
  const q = await db.collection("users").where("status", "==", "active").where("role", "==", "admin").get();
  let sent = 0, fail = 0; const errs = [];
  for (const d of q.docs) {
    if (!d.data().kakaoConnected) continue;
    let ok = false;
    for (let i = 0; i < 2 && !ok; i++) { // kakaoSend 안에서 이미 3번 · 그래도 안 되면 5초 쉬고 한 번 더
      try { await kakaoSend(d.id, rep.msg, `${SITE_URL}/#/dashboard`, secrets, "시스템 열기"); ok = true; }
      catch (e) { if (i === 0) await new Promise((r) => setTimeout(r, 5000)); else errs.push(String(e.message).slice(0, 80)); }
    }
    ok ? sent++ : fail++;
  }
  const result = { sent, fail, errs, doneAt: new Date().toISOString() };
  await REPORT_REF().set({ report: { result } }, { merge: true });
  return result;
}
