// 점검(데이터 정리 · 사용자 요청): 아이폰 웹 푸시 중복 등록 중 12/3 옛 등록 2개 삭제 (오늘 등록은 유지)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const subs = await db.collection("pushSubs").get();
const iph = subs.docs.filter((d) => /iPhone/.test(d.data().ua || "")).sort((a, b) => b.data().at.toMillis() - a.data().at.toMillis());
console.log(" R 아이폰 등록", iph.map((d) => k(d.data().at)).join(", "));
const keep = iph[0];
if (keep && k(keep.data().at).startsWith("12-09")) {
  for (const d of iph.slice(1)) if (k(d.data().at).startsWith("12-03")) { await d.ref.delete(); console.log(" R 삭제", k(d.data().at)); }
  console.log(" R 유지", k(keep.data().at));
} else console.log(" R 오늘 등록이 없어 삭제 안 함");
const after = await db.collection("pushSubs").get();
for (const d of after.docs) { const x = d.data(); console.log(" R 남은 기기", k(x.at), new URL(x.sub.endpoint).hostname, /iPhone/.test(x.ua) ? "아이폰" : /Macintosh/.test(x.ua) ? "맥" : /Windows/.test(x.ua) ? "윈도우" : /Android/.test(x.ua) ? "안드로이드" : "기타"); }
