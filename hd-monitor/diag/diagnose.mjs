// 점검(읽기 전용): 서버의 최근 카톡 발송 기록 (성공·실패)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
const kst = (t) => new Date((t?.toMillis ? t.toMillis() : +new Date(t || 0)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const now = Date.now();
for (const k of ["runs", "ext_runs"]) for (const r of (await getState(k)).items || []) {
  const at = r.at?.toMillis?.() || +new Date(r.at || 0);
  if (now - at > 8 * 3600e3) continue;
  for (const l of r.log || []) if (/카톡|카카오|kakao|알림|보냄|명\b/i.test(l)) console.log(" R", k, kst(r.at), String(l).slice(0, 160));
}
const ar = await getState("alert_recent");
const it = (ar.items || []).slice(-8); for (const x of it) console.log(" R 보낸 알림", kst(x.at), String(x.t || x.title || JSON.stringify(x)).slice(0, 80));
