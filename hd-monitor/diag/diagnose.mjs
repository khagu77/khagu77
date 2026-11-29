// 점검(읽기 전용): 키워드 그룹 요약
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const d = (await db.doc("settings/main").get()).data();
for (const g of d.keywordGroups) console.log(" ", g.id, g.role, g.name, "| 규칙", String(g.rules || "").split("+").length);
