// 1회 작업: 설정에 '카톡 발송 제외어' 그룹 추가 (제외어 그룹 바로 뒤 · 이미 있으면 그대로)
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const gs = (await ref.get()).data().keywordGroups || [];
if (!gs.some((g) => g.role === "noalert")) {
  const at = gs.findIndex((g) => g.role === "exclude");
  gs.splice(at < 0 ? gs.length : at + 1, 0, { id: "noalert", name: "카톡 발송 제외어 (저장은 하고 알림만 안 보냄)", role: "noalert", collect: false, issue: false, alert: false, requireTarget: false, rules: "" });
  await ref.update({ keywordGroups: gs });
}
console.log((await ref.get()).data().keywordGroups.map((g) => `${g.id}:${g.role}`).join(" | "));
