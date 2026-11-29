// 점검(읽기 전용): 자동 고도화 상태
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const st = (await db.doc("status/main").get()).data() || {};
console.log(JSON.stringify({ autoTune: st.autoTune || null }));
