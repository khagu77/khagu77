// 1회 적용: 사고 그룹 정밀도 보강 (블로그·카페·인스타는 제목 기준 · '불' 한 글자 규칙을 '불이/불길/불타/불나'로 · 급발진 예외어)
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
await db.doc("settings/backup_before_acc_fix").set({ keywordGroups: s.keywordGroups, savedAt: FieldValue.serverTimestamp() });
const fixFire = (rules) => String(rules || "").split(/\s*\+\s*|\n/).map((x) => x.trim()).filter(Boolean).flatMap((r) => {
  const t = r.split("*").map((x) => x.trim());
  const i = t.findIndex((x) => x === "불");
  if (i < 0) return [r.replace(/엔진룸~불$/, "엔진룸~불이")];
  return ["불이", "불길", "불타", "불나"].map((w) => t.map((x, k) => (k === i ? w : x)).join("*"));
});
const out = s.keywordGroups.map((g) => {
  if (["accident", "acc_sudden", "acc_crash"].includes(g.id)) {
    const ng = { ...g, titleOnlyCh: ["blog", "post", "cafe", "instagram"], rules: [...new Set(fixFire(g.rules))].join(" + ") };
    if (g.id === "acc_sudden" && !/미적분/.test(g.except || "")) ng.except = `${g.except} + 수학 + 미적분 + 놀이기구 + 롤러코스터 + 유니버셜 + 어트랙션`;
    return ng;
  }
  if (g.id.startsWith("yt_")) return { ...g, rules: [...new Set(fixFire(g.rules))].join(" + ") };
  return g;
});
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
for (const g of out) if (["accident", "acc_sudden", "acc_crash", "yt_accident"].includes(g.id)) console.log(g.id, g.titleOnlyCh || "", "|", String(g.rules).slice(0, 300));
