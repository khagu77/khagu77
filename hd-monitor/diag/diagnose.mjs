// 점검(읽기 전용): 인싸 케이 관심 유튜브 설정 상태
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const snap = await ref.get();
const s = snap.data();
console.log("설정 마지막 저장", new Date(snap.updateTime.toDate().getTime() + 9 * 3600e3).toISOString().slice(0, 19));
console.log(JSON.stringify((s.favYoutube || []).filter((c) => c.id === "UCjYS1a6ENGSfUfxEJpVCOtQ" || /인싸/.test(c.name))));
