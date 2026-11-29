// 정밀 이슈 판단 키워드 적용: 지금 설정을 settings/backup_* 에 백업한 뒤 키워드 그룹만 교체
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { applyPrecise } from "./src/precise.js";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const d = (await ref.get()).data();
const id = `backup_precise_${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
await db.doc(`settings/${id}`).set({ keywordGroups: d.keywordGroups, savedAt: FieldValue.serverTimestamp(), note: "정밀 이슈 판단 적용 전 키워드 그룹" });
const next = applyPrecise(d.keywordGroups);
await ref.update({ keywordGroups: next, updatedAt: FieldValue.serverTimestamp() });
console.log("백업", id, "| 그룹", d.keywordGroups.length, "→", next.length);
for (const g of next) console.log(" ", g.id, g.role, g.name);
