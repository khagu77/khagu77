// 1회 적용: 자동차 커뮤니티(보배·클리앙·뽐뿌)도 유튜브처럼 원래 키워드 그룹으로 판단
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const COM = ["bobae", "clien", "ppomppu"];
if (s.keywordGroups.some((g) => g.id.startsWith("yt_") && (g.channels || []).includes("bobae"))) { console.log("이미 적용됨"); process.exit(0); }
await db.doc("settings/backup_before_community_legacy").set({ keywordGroups: s.keywordGroups, savedAt: FieldValue.serverTimestamp() });
const PRECISE = new Set(["accident", "acc_sudden", "acc_crash", "quality", "lx3", "q_symptom", "cs", "parts", "service", "newcar"]);
const out = s.keywordGroups.map((g) => {
  if (PRECISE.has(g.id)) return { ...g, channels: (g.channels || []).filter((c) => !COM.includes(c)) };
  if (g.id.startsWith("yt_")) return { ...g, channels: ["youtube", ...COM], name: g.name.replace("[유튜브]", "[유튜브·커뮤니티]") };
  return g;
});
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
for (const g of out) if (g.role === "issue") console.log(" ", g.id, (g.channels || ["전체"]).join(","), "|", g.name);
