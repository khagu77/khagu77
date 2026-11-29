// 1회 적용: 사고 그룹 — 언론도 제목에 핵심어 필요 · 화재 그룹 예외어(화재 감지 장비 등)
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const out = s.keywordGroups.map((g) => {
  if (!["accident", "acc_sudden", "acc_crash"].includes(g.id)) return g;
  const ng = { ...g, titleWordCh: ["news"] };
  if (g.id === "accident" && !/감지 장비/.test(g.except || "")) ng.except = `${g.except} + 화재감지 + 화재 감지 + 감지 장비 + 감지기 + 감지 센서 + 누출 감지`;
  return ng;
});
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
console.log(out.filter((g) => g.titleWordCh).map((g) => g.id).join(","));
