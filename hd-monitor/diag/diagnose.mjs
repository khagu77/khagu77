// 1회 적용: 사고·화재·급발진·돌진 그룹 — 차종미상 언론 기사도 카톡
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const out = s.keywordGroups.map((g) => (["accident", "acc_sudden", "acc_crash"].includes(g.id) ? { ...g, alertNoTarget: ["news"] } : g));
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
console.log(out.filter((g) => g.alertNoTarget).map((g) => `${g.id}:${g.alert}:${JSON.stringify(g.alertNoTarget)}`).join(" "));
