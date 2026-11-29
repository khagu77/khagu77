// 1회 적용: 관심 유튜브 '인싸 케이' 필수 수집 켬 · 카톡 안 보냄 끔
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
let n = 0;
const fav = (s.favYoutube || []).map((c) => (c.id === "UCjYS1a6ENGSfUfxEJpVCOtQ" || /인싸\s*케이/.test(c.name || "") ? (n++, { ...c, must: true, noAlert: false }) : c));
if (!n) fav.push({ name: "인싸 케이", id: "UCjYS1a6ENGSfUfxEJpVCOtQ", must: true }), n++;
await ref.update({ favYoutube: fav, updatedAt: FieldValue.serverTimestamp() });
console.log("필수 수집:", fav.filter((c) => c.must).map((c) => `${c.name}(${c.id})`).join(", "));
const al = s.alert || {};
console.log("유튜브 알림 관심만:", al.favOnly?.youtube ?? true);
