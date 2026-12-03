// 점검(읽기 전용): 알림 기기 목록 (등록 시각·기기 종류·푸시 서버)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const kst = (t) => new Date(t.toMillis() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
const q = await db.collection("pushSubs").get();
for (const d of q.docs.sort((a, b) => b.data().at.toMillis() - a.data().at.toMillis())) {
  const x = d.data(), ua = x.ua || "";
  const kind = /iPhone/.test(ua) ? "아이폰" : /iPad/.test(ua) ? "아이패드" : /Android/.test(ua) ? "안드로이드" : /Mac/.test(ua) ? "맥" : /Windows/.test(ua) ? "윈도우" : "기타";
  console.log(kst(x.at), kind, new URL(x.sub.endpoint).host, "uid…" + String(x.uid).slice(-4));
}
console.log("전체", q.size);
