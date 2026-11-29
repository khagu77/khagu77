// 점검(읽기 전용): 관심 유튜브 필수 수집·카톡 설정
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const d = (await db.doc("settings/main").get()).data();
for (const c of d.favYoutube || []) if (c.must || c.noAlert) console.log(" ", c.name, c.must ? "필수" : "", c.noAlert ? "카톡안보냄" : "");
