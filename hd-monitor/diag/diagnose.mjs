import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const s = (await db.doc("secrets/main").get()).data() || {};
console.log(" R 토큰", "수집도우미", !!s.ingestToken, "일일동향전용", !!s.dailyToken);
const st = await db.doc("state/issue_sync").get();
console.log(" R 맞춤기록", st.exists ? JSON.stringify({ ...st.data(), at: st.data().at?.toDate?.() }) : "없음");
const ext = (await db.doc("state/ext_runs").get()).data() || {};
console.log(" R 수집도우미 마지막", (ext.items || [])[0]?.at?.toDate?.(), (ext.items || [])[0]?.client);
