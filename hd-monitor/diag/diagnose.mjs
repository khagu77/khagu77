// 1회: 예전 기준으로 뜬 급증 화면 알림 지우기 (투싼·풀체인지 등)
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const st = (await db.doc("status/main").get()).data() || {};
const keep = (st.spikes || []).filter((x) => /^sk?:/.test(String(x.id)));
console.log("지운 급증 알림:", JSON.stringify((st.spikes || []).filter((x) => !keep.includes(x)).map((x) => x.label)), "남김:", keep.length);
await db.doc("status/main").set({ spikes: keep }, { merge: true });
