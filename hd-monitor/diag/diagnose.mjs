// 데이터 정리(사용자 승인) — 같은 맥 크롬·아이폰에 두 번 등록된 웹 푸시 중 예전(12/9) 등록 2개 지우기
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
for (const id of ["fc00eb1f109a83a9ca0cfe9e", "d4f4a727d6b402cb1d03ede0"]) {
  const r = db.doc(`pushSubs/${id}`); const s = await r.get();
  if (s.exists) { await r.delete(); console.log(" R 지움", id, String(s.data().ua).slice(13, 50)); } else console.log(" R 없음", id);
}
console.log(" R 남은 등록", (await db.collection("pushSubs").get()).size);
