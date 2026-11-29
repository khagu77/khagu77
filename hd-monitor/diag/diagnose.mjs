// 1회 적용: 유튜브는 원래(정밀 적용 전) 키워드 그룹으로, 정밀 그룹은 유튜브 빼고 나머지 채널에만
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { CHANNELS } from "./src/defaults.js";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const b = (await db.doc("settings/backup_precise_202611291130").get()).data();
if (s.keywordGroups.some((g) => g.id.startsWith("yt_"))) { console.log("이미 적용됨"); process.exit(0); }
await db.doc("settings/backup_before_yt_legacy").set({ keywordGroups: s.keywordGroups, savedAt: FieldValue.serverTimestamp() });
const notYt = Object.keys(CHANNELS).filter((c) => c !== "youtube");
const PRECISE = new Set(["accident", "acc_sudden", "acc_crash", "quality", "lx3", "q_symptom", "cs", "parts", "service", "newcar"]);
const out = [];
for (const g of s.keywordGroups) {
  out.push(PRECISE.has(g.id) ? { ...g, channels: notYt } : g);
}
// 원래 이슈 그룹(유튜브 전용 아닌 것)을 유튜브 전용 사본으로 추가
const legacy = b.keywordGroups.filter((g) => g.role === "issue" && !(Array.isArray(g.channels) && g.channels.length === 1 && g.channels[0] === "youtube"))
  .map((g) => ({ ...g, id: `yt_${g.id}`, name: `[유튜브] ${g.name}`, channels: ["youtube"], collect: false }));
const at = out.findIndex((g) => g.id === "ev_compare");
out.splice(at < 0 ? out.length : at, 0, ...legacy);
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
for (const g of out) console.log(" ", g.id, g.role, (g.channels || ["전체"]).join(","), "|", g.name);
