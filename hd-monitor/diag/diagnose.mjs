// 점검(읽기 전용): 감시 상태
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const st = (await db.doc("status/main").get()).data() || {};
console.log(JSON.stringify({ watch: st.watch || null, spikes: (st.spikes || []).map((x) => x.label) }));
