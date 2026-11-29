// 1회: 예전 방식(차종 없는 단어)으로 띄운 급증 화면 알림 지우기
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const st = (await db.doc("status/main").get()).data() || {};
console.log("지운 급증 알림:", JSON.stringify((st.spikes || []).map((x) => x.label)));
await db.doc("status/main").set({ spikes: [] }, { merge: true });
