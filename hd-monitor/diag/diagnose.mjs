// 점검(읽기 전용): 이슈 그룹별 적용 채널 · 차종미상 카톡
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const d = (await db.doc("settings/main").get()).data();
for (const g of d.keywordGroups) if (g.role === "issue") console.log(" ", g.id, (g.channels || ["전체"]).join(","), g.alertNoTarget ? `차종미상카톡:${JSON.stringify(g.alertNoTarget)}` : "", g.name);
