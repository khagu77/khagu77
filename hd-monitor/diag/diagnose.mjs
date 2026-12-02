// 점검: 등록된 알림 기기 목록 · 기기마다 시험 알림 보내고 결과 (맥 알림 확인)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const webpush = (await import("web-push")).default;
const { getVapid } = await import("./src/webpush.js");
await getVapid();
const q = await db.collection("pushSubs").get();
const users = new Map((await db.collection("users").get()).docs.map((d) => [d.id, d.data().name || d.data().email]));
for (const d of q.docs) {
  const { uid, sub, ua, at } = d.data();
  const os = /Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua) ? "맥" : /iPhone|iPad/.test(ua) ? "아이폰" : /Android/.test(ua) ? "안드로이드" : /Windows/.test(ua) ? "윈도우" : "기타";
  const br = /Edg\//.test(ua) ? "엣지" : /CriOS|Chrome\//.test(ua) ? "크롬" : /Safari/.test(ua) ? "사파리" : "?";
  let res = "";
  try { const r = await webpush.sendNotification(sub, JSON.stringify({ title: "🔔 기기 점검 알림", body: `${os} ${br} 로 온 시험 알림입니다`, url: "/#/me", tag: "diag", icon: "/img/app-kakao-192.png?v=4" }), { TTL: 600, urgency: "high" }); res = `성공 ${r.statusCode}`; } catch (e) { res = `실패 ${e.statusCode || ""} ${String(e.body || e.message).slice(0, 80)}`; }
  console.log("DEV", users.get(uid), "|", os, br, "|", new URL(sub.endpoint).host, "|", at?.toDate?.().toISOString().slice(0, 16), "|", res);
}
console.log("기기", q.size);
