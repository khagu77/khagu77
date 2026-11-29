// 점검(읽기 전용): 관심 유튜브 채널 설정 요약
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const d = (await db.doc("settings/main").get()).data();
for (const c of d.favYoutube || []) if (c.must || c.noAlert) console.log(" ", c.name, c.must ? "필수" : "", c.noAlert ? "카톡안보냄" : "");
