// 점검(읽기 전용): 12/10 07시 알림 — 카톡·웹 푸시 발송 기록, 등록 기기
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
for (const key of ["ext_runs", "runs"]) for (const r of (await getState(key)).items || []) { const t = k(r.at); if (t < "12-10 06:55" || t > "12-10 07:20") continue; const L = (r.log || []).filter((l) => /알림|푸시|카톡|kakao/i.test(l)); if (L.length) console.log(" R", key, t, "|", L.join(" || ").slice(0, 700)); }
const kk = (await db.doc("status/kakao").get()).data() || {};
for (const x of (kk.items || []).slice(0, 5)) console.log(" R 카톡 띠", k(x.at), String(x.title || "").slice(0, 40), JSON.stringify(x).slice(0, 160));
const s = await db.collection("pushSubs").get();
for (const d of s.docs) { const x = d.data(); console.log(" R 기기", k(x.at), /iPhone/.test(x.ua) ? "아이폰" : /Macintosh/.test(x.ua) ? "맥" : /Windows/.test(x.ua) ? "윈도우" : /Android/.test(x.ua) ? "안드로이드" : "기타", d.id.slice(0, 6)); }
const us = await db.collection("users").where("status", "==", "active").get();
for (const d of us.docs) { const u = d.data(); console.log(" R 사용자", d.id.slice(0, 6), "알림", u.alertOn, "카톡연결", u.kakaoConnected, "채널", JSON.stringify(u.alertChannels || u.channels || "").slice(0, 120), u.kakaoError || ""); }
