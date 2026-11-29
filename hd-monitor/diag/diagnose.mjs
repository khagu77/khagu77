// 1회 적용: [유튜브·커뮤니티] 그룹 규칙을 '불' 고치기 전(원래 그대로)으로 되돌림
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
const b = (await db.doc("settings/backup_before_acc_fix").get()).data();
const old = new Map(b.keywordGroups.map((g) => [g.id, g]));
let n = 0;
const out = s.keywordGroups.map((g) => (g.id.startsWith("yt_") && old.has(g.id) && old.get(g.id).rules !== g.rules ? (n++, { ...g, rules: old.get(g.id).rules }) : g));
await ref.update({ keywordGroups: out, updatedAt: FieldValue.serverTimestamp() });
console.log("되돌린 그룹", n, out.filter((g) => g.id.startsWith("yt_")).map((g) => g.id).join(","));
