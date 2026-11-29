// 1회 적용: 현대차 관련 기본어 'IONIC'(화학 용어 ionic 이 걸림) → 'IONIQ'(아이오닉 영문 표기)
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const out = s.keywordGroups.map((g) => (g.id === "target" ? { ...g, rules: String(g.rules).split(/\s*\+\s*/).map((x) => (x.trim().toLowerCase() === "ionic" ? "IONIQ" : x.trim())).join(" + ") } : g));
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
console.log(/IONIQ/.test(out.find((g) => g.id === "target").rules) ? "IONIC → IONIQ 바꿈" : "IONIC 없음");
