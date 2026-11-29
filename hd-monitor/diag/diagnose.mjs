// 1회 적용: 관심 유튜브 '한문철TV' 카톡 안 보냄
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const ref = db.doc("settings/main");
const s = (await ref.get()).data();
let n = 0;
const fav = (s.favYoutube || []).map((c) => (c.id === "UCH5U89kvHrVxxS80xpoOydw" || /한문철/.test(c.name || "") ? (n++, { ...c, noAlert: true }) : c));
if (n) await ref.update({ favYoutube: fav, updatedAt: FieldValue.serverTimestamp() });
console.log("카톡 안 보냄 설정:", n, "곳", fav.filter((c) => c.noAlert).map((c) => c.name).join(", "));
