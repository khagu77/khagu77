// 1회: 김학우 님 아이폰 알림 등록 중 가장 최근 1개만 남기고 정리
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const users = (await db.collection("users").get()).docs.filter((d) => /김학우/.test(d.data().name || ""));
for (const u of users) {
  const q = await db.collection("pushSubs").where("uid", "==", u.id).get();
  const ios = q.docs.filter((d) => /iPhone|iPad/.test(d.data().ua || "")).sort((a, b) => b.data().at.toMillis() - a.data().at.toMillis());
  for (const d of ios.slice(1)) { await d.ref.delete(); console.log("삭제", d.data().at.toDate().toISOString().slice(0, 16)); }
  console.log("남김", ios[0]?.data().at.toDate().toISOString().slice(0, 16), "| 전체 남은 기기", q.size - Math.max(0, ios.length - 1));
}
